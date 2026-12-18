// Project workspace. Every project operation is authorized server-side.
const PROGRESS_BY_STATUS={new:0,review:20,design:40,development:70,done:100,cancelled:0};
const projectProgress=r=>Number.isInteger(r.progress)?r.progress:(PROGRESS_BY_STATUS[r.status]??0);
const projectUuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/i.test(s);
const todayKey=(offset=0)=>new Date(Date.now()+5*3600000+offset*86400000).toISOString().slice(0,10);
const eventRole=u=>u.admin?'admin':'client';
const oppositeRole=u=>u.admin?'client':'admin';
const eventInsert=(db,id,kind,role,body,status,progress,created,eventId=crypto.randomUUID())=>db.prepare(
 'INSERT INTO project_events (id,request_id,kind,actor_role,body,status,progress,created_at,seen) VALUES (?,?,?,?,?,?,?,?,0)'
).bind(eventId,id,kind,role,body,status,progress,created);
const telegramReady=env=>typeof env.TELEGRAM_BOT_TOKEN==='string'&&/^\d{5,16}:[A-Za-z0-9_-]{20,100}$/.test(env.TELEGRAM_BOT_TOKEN)&&typeof env.TELEGRAM_CHAT_ID==='string'&&/^-?\d{3,20}$/.test(env.TELEGRAM_CHAT_ID);
// Run the first delivery within the mutation's request lifetime. The durable outbox
// was committed with the project event, so Telegram failure never rolls back the order.
async function notifyStudio(env,ctx,entry){
 try{
  await deliverStudioNotification(env,entry,false,8000);
  if(ctx?.waitUntil)ctx.waitUntil(maybeRetryTelegram(env).catch(()=>console.warn('telegram: retry task interrupted')));
 }catch{console.warn('telegram: delivery task interrupted');}
}
async function registerPageView(request,env){
 if(!sameOrigin(request))return error('Origin rejected',403);
 let kind='page';const data=request.body?await readJson(request,1024):{};if(['calculator','direct','search','social','referral'].includes(data.kind))kind=data.kind;
 if(kind==='calculator'){await incrementMetric(env,kind);return j({ok:true});}
 if(kind!=='page')await incrementMetric(env,kind);
 await env.DB.prepare('INSERT INTO daily_page_views (day,views) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET views=views+1').bind(todayKey()).run();
 return j({ok:true});
}
async function availableProject(env,user,id){
 if(!projectUuid(id))return null;
 const row=await env.DB.prepare('SELECT id,user_id,status,progress FROM requests WHERE id=?').bind(id).first();
 return row&&(user.admin||row.user_id===user.id)?row:null;
}
async function crmApi(request,env,url,user,ctx){
 const path=url.pathname,method=request.method;
 if(path==='/api/dashboard'&&method==='GET'){
   if(!user.admin)return error('Forbidden',403);
   if(ctx?.waitUntil){ctx.waitUntil(backupDaily(env).catch(()=>{}));ctx.waitUntil(maybeRetryTelegram(env).catch(()=>console.warn('telegram: retry task interrupted')));}
   const {results:counts}=await env.DB.prepare('SELECT status,COUNT(*) AS count FROM requests GROUP BY status').all();
   const {results:days}=await env.DB.prepare('SELECT day,views FROM daily_page_views WHERE day>=? ORDER BY day').bind(todayKey(-6)).all();
   const unread=await env.DB.prepare("SELECT COUNT(*) AS total FROM project_events WHERE actor_role='client' AND seen=0").first();
   const countMap=Object.fromEntries(counts.map(r=>[r.status,Number(r.count)]));
   const views=Array.from({length:7},(_,i)=>{const day=todayKey(i-6);return {day,views:Number(days.find(r=>r.day===day)?.views||0)}});
   return j({counts:countMap,views,unread:Number(unread?.total||0),telegramConfigured:!!(await telegramConfig(env)),metrics:await studioMetrics(env)});
 }
 const match=path.match(/^\/api\/requests\/([^/]+)\/(events|read)$/);
 if(!match)return null;
 const [,id,action]=match;const project=await availableProject(env,user,id);
 if(!project)return error('Not found',404);
 if(action==='events'&&method==='GET'){
   const {results}=await env.DB.prepare('SELECT id,kind,actor_role,body,status,progress,created_at,seen FROM project_events WHERE request_id=? ORDER BY created_at DESC,id DESC LIMIT 150').bind(id).all();
   return j({events:results.reverse()});
 }
 if(action==='read'&&method==='POST'){
   // Only mark notifications from the other party in this same authorized project as seen.
   await env.DB.prepare('UPDATE project_events SET seen=1 WHERE request_id=? AND actor_role=? AND seen=0').bind(id,oppositeRole(user)).run();
   return j({ok:true});
 }
 if(action==='events'&&method==='POST'){
   if(!await actorRate(env,user,'chat',20,600))return error('Message limit reached',429);
   const data=await readJson(request);const body=clean(data.body,2000);
   if(!body)return error('Empty message',400);
   const role=eventRole(user),since=new Date(Date.now()-3600000).toISOString(),now=new Date().toISOString();
   const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM project_events WHERE request_id=? AND actor_role=? AND kind='message' AND created_at>=?").bind(id,role,since).first();
   if(Number(count?.total)>=30)return error('Message limit reached',429);
   const eventId=crypto.randomUUID();
   const statements=[eventInsert(env.DB,id,'message',role,body,null,null,now,eventId),env.DB.prepare('UPDATE requests SET updated_at=? WHERE id=?').bind(now,id)];
   if(!user.admin)statements.push(telegramEventInsert(env,'message',id,eventId,now));
   const results=await env.DB.batch(statements);
   if(!user.admin&&results.at(-1)?.meta?.changes)await notifyStudio(env,ctx,eventId);
   await activity(env,user,'chat.message',id).catch(()=>{});
   return j({ok:true},201);
 }
 return error('Method not allowed',405);
}
