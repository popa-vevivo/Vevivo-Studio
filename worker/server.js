const DEFAULT_PRICES={visit:300000,landing:450000,edit:70000,multi:650000,page:70000,lang:100000,forms:80000,cms:150000,hosting:70000};
function isAdminEmail(env,email){
 const owner=typeof env.ADMIN_EMAIL==='string'?env.ADMIN_EMAIL.trim().toLowerCase():'';
 return Boolean(owner&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner)&&typeof email==='string'&&email.toLowerCase()===owner);
}
const SERVICES=['Не определён','Сайт-визитка','Лендинг','Правки сайта','Многостраничный сайт'];
const CONCEPTS=['','cafe','studio','product'];
const STATUS=['new','review','design','development','done','cancelled'];
const j=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
const error=(message,status)=>j({error:message},status);
const clean=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
function sameOrigin(request){const o=request.headers.get('origin');return o===new URL(request.url).origin;}
const bodyFault=(message,status)=>Object.assign(Error(message),{httpStatus:status});
async function readLimitedBytes(request,max){
 const length=request.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw bodyFault('Too large',413);
 if(!request.body)return new Uint8Array();
 const reader=request.body.getReader(),chunks=[];let size=0;
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;
   if(size>max){void reader.cancel().catch(()=>{});throw bodyFault('Too large',413);}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 if(length!==null&&Number(length)!==size)throw bodyFault('Invalid request size',400);
 return bytes;
}
async function readJson(request,max=14000){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))throw bodyFault('Bad content type',415);
 const bytes=await readLimitedBytes(request,max);
 try{const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw bodyFault('Invalid JSON',400);}
}
async function api(request,env,url,ctx){
 const path=url.pathname, method=request.method;
 if(path==='/api/telegram/webhook')return telegramWebhook(request,env,ctx);
 if(env.DB&&!(await rateLimit(env,request,'api',180,60)))return error('Too many requests',429);
 if(path.startsWith('/api/auth/')){
   if(path==='/api/auth/google'&&!(await rateLimit(env,request,'login',30,3600)))return error('Too many login attempts',429);
   return googleAuthApi(request,env,path,method);
 }
 if(path==='/api/visits'&&method==='POST'){if(!await rateLimit(env,request,'metric',80,3600))return error('Too many requests',429);const response=await registerPageView(request,env);if(response.ok&&ctx?.waitUntil)ctx.waitUntil(maybeRetryTelegram(env).catch(()=>console.warn('telegram: retry task interrupted')));return response;}
 if(path==='/api/guest/start'&&method==='POST')return startGuest(request,env);
 const user=await googleUser(request,env)||await guestUser(request);
 if(path==='/api/studio'&&method==='GET'){const {notifyCreated,notifyMessage,...publicSettings}=await publicStudio(env);return j(publicSettings);}
 if(path==='/api/me'&&method==='GET'&&user?.guest)return j({signedIn:true,guest:true,admin:false,email:''});
 if(path==='/api/me'&&method==='GET'){
   if(user)await trackUser(env,user,'visit');
   return j(user?{signedIn:true,email:user.email,admin:user.admin,...(user.state==='restricted'?{restricted:true}:{})}:{signedIn:false,admin:false});
 }
 if(path==='/api/prices'&&method==='GET'){
   return j({prices:await studioPrices(env)});
 }
 if(!user)return error('Sign in required',401);
 if(!['GET','HEAD'].includes(method)&&!sameOrigin(request))return error('Origin rejected',403);
 if(!['GET','HEAD'].includes(method)&&!user.admin&&path!=='/api/profile/delete'&&path!=='/api/guest/logout'&&path!=='/api/security/sessions/revoke'){
   if(user.state==='restricted')return error('Account is restricted',403);
   if(!(await actorRate(env,user,'mutation',65,600)))return error('Too many requests',429);
 }
 const agents=await studioAgentsApi(request,env,url,user,ctx);if(agents)return agents;
 const security=await sessionSecurityApi(request,env,url,user);if(security)return security;
 const moderation=await moderationApi(request,env,url,user);if(moderation)return moderation;
 const extra=await studioApi(request,env,url,user,ctx);if(extra)return extra;
 const workflow=await projectWorkflowApi(request,env,url,user,ctx);if(workflow)return workflow;
 const workspace=await crmApi(request,env,url,user,ctx);if(workspace)return workspace;
 if(path==='/api/prices'&&method==='PATCH'){
   if(!user.admin)return error('Forbidden',403);
   const data=await readJson(request),keys=Object.keys(data);
   if(!keys.length||keys.some(k=>!Object.hasOwn(DEFAULT_PRICES,k)||!Number.isInteger(data[k])||data[k]<1||data[k]>100000000))return error('Invalid price',400);
   await env.DB.batch([...keys.map(k=>env.DB.prepare('INSERT INTO pricing (kind,amount) VALUES (?,?) ON CONFLICT(kind) DO UPDATE SET amount=excluded.amount').bind(k,data[k])),audit(env,'prices')]);return j({ok:true});
 }
 if(path==='/api/requests'&&method==='GET'){
   const fields='id,name,service,concept,budget,deadline,details,status,progress,created_at,updated_at,estimate_json,agreed_price,agreed_deadline,contact_method,contact_value,'+
     '(SELECT COUNT(*) FROM project_events e WHERE e.request_id=requests.id AND e.actor_role=\''+oppositeRole(user)+'\' AND e.seen=0) AS unread';
   const query=user.admin?env.DB.prepare('SELECT '+fields+' FROM requests ORDER BY updated_at DESC LIMIT 100'):env.DB.prepare('SELECT '+fields+' FROM requests WHERE user_id=? ORDER BY updated_at DESC LIMIT 100').bind(user.id);
   const {results}=await query.all();return j({requests:results.map(row=>({...row,progress:projectProgress(row),unread:Number(row.unread||0)}))});
 }
 if(path==='/api/requests'&&method==='POST'){
   if(user.guest)return error('Google account required',401);
   const d=await readJson(request);
   const name=clean(d.name,100),details=clean(d.details,3000),service=clean(d.service,100),concept=clean(d.concept,20),budget=clean(d.budget,100),deadline=clean(d.deadline,100);
   if(!name||!details||!CONCEPTS.includes(concept)||d.website)return error('Invalid enquiry',400);
   const config=await publicStudio(env);if(config.maintenance&&!user.admin)return error('Maintenance',503);
   const customService=config.catalog.find(x=>x.type==='main'&&x.enabled&&x.name.ru===service);
   if(!SERVICES.includes(service)&&!customService)return error('Invalid service',400);
   const serviceKind=Object.keys(SERVICE_NAMES).find(k=>SERVICE_NAMES[k]===service)||customService?.id;
   if(serviceKind&&config.disabledServices.includes(serviceKind))return error('Service unavailable',400);
   const submission=projectUuid(d.submission_id)?d.submission_id:null;
   if(submission){const old=await env.DB.prepare('SELECT id,status FROM requests WHERE user_id=? AND submission_id=?').bind(user.id,submission).first();if(old)return j(old);}
   let estimate=null;if(d.estimate){estimate=computeEstimate(await studioPrices(env),d.estimate,config);if(!estimate||catalogName(config,estimate.kind)!==service)return error('Invalid estimate',400);if(Number(d.estimate.total)!==estimate.total)return j({error:'Price changed',estimate},409);}
   const contactMethod=['chat','telegram','email'].includes(d.contact_method)?d.contact_method:'chat';
   const contactValue=contactMethod==='chat'?'':clean(d.contact_value,160);
   if(contactMethod==='telegram'&&!/^@?[a-zA-Z0-9_]{5,32}$/.test(contactValue)||contactMethod==='email'&&!/^\S+@\S+\.\S+$/.test(contactValue))return error('Invalid contact',400);
   if(!(await rateLimit(env,request,'request',12,3600)))return error('Request limit reached',429);
   const dayAgo=new Date(Date.now()-86400000).toISOString();const count=await env.DB.prepare('SELECT COUNT(*) AS total FROM requests WHERE user_id=? AND created_at>=?').bind(user.id,dayAgo).first();
   if(Number(count?.total)>=10)return error('Daily request limit reached',429);
   const id=crypto.randomUUID(),eventId=crypto.randomUUID(),now=new Date().toISOString();
   let queued=false;try{const results=await env.DB.batch([env.DB.prepare('INSERT INTO requests (id,user_id,name,service,concept,budget,deadline,details,status,created_at,updated_at,estimate_json,submission_id,contact_method,contact_value) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,user.id,name,service,concept,budget,deadline,details,'new',now,now,estimate?JSON.stringify(estimate):'',submission,contactMethod,contactValue),eventInsert(env.DB,id,'created','client','','new',0,now,eventId),telegramEventInsert(env,'created',id,eventId,now)]);queued=!!results.at(-1)?.meta?.changes;}catch(e){if(submission){const old=await env.DB.prepare('SELECT id,status FROM requests WHERE user_id=? AND submission_id=?').bind(user.id,submission).first();if(old)return j(old);}throw e;}
   if(queued)await notifyStudio(env,ctx,eventId);await activity(env,user,'request.create',id).catch(()=>{});
   if(ctx?.waitUntil)ctx.waitUntil(incrementMetric(env,'submitted').catch(()=>{}));
   return j({id,status:'new'},201);
 }
 if(path.startsWith('/api/requests/')&&method==='PATCH'){
   const id=path.split('/').pop(),data=await readJson(request);
   if(!user.admin&&data.status!=='cancelled')return error('Forbidden',403);
   if(!projectUuid(id)||!STATUS.includes(data.status)||('progress' in data&&(!Number.isInteger(data.progress)||data.progress<0||data.progress>100)))return error('Invalid status or progress',400);
   const previous=await availableProject(env,user,id);if(!previous)return error('Not found',404);
   if(!user.admin&&!['new','review'].includes(previous.status))return error('Forbidden',403);
   if(!user.admin&&('progress' in data||'agreed_price' in data||'agreed_deadline' in data))return error('Forbidden',403);
   if('agreed_price' in data&&data.agreed_price!==null&&(!Number.isSafeInteger(data.agreed_price)||data.agreed_price<1||data.agreed_price>1000000000))return error('Invalid agreed price',400);
   const progress=data.status==='done'?100:data.status==='cancelled'?projectProgress(previous):('progress' in data?data.progress:(data.status===previous.status?projectProgress(previous):PROGRESS_BY_STATUS[data.status]));
   if(previous.status===data.status&&projectProgress(previous)===progress&&!('agreed_price' in data)&&!('agreed_deadline' in data))return j({ok:true,status:data.status,progress});
   const now=new Date().toISOString();
   const changes=[env.DB.prepare('UPDATE requests SET status=?,progress=?,updated_at=? WHERE id=?').bind(data.status,progress,now,id),eventInsert(env.DB,id,'status',user.admin?'admin':'client','',data.status,progress,now)];
   if(user.admin){if('agreed_price' in data)changes.push(env.DB.prepare('UPDATE requests SET agreed_price=? WHERE id=?').bind(data.agreed_price,id));if('agreed_deadline' in data)changes.push(env.DB.prepare('UPDATE requests SET agreed_deadline=? WHERE id=?').bind(clean(data.agreed_deadline,100),id));changes.push(audit(env,'project.update',id));}
   await env.DB.batch(changes);await activity(env,user,user.admin?'project.update':'request.cancel',id).catch(()=>{});
   return j({ok:true,status:data.status,progress});
 }
 return error('Not found',404);
}
async function handleRequest(request,env,ctx){
 const url=new URL(request.url);
 if(url.pathname.startsWith('/api/')){try{return await api(request,env,url,ctx)}catch(e){return e?.httpStatus?error(e.message,e.httpStatus):error('Request could not be completed',500);}}
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 const key=url.pathname==='/account/'?'/account':url.pathname==='/privacy/'?'/privacy':url.pathname;
 const localizable=key==='/'||key==='/privacy';const lang=url.searchParams.get('lang');
 if(key==='/'&&env.DB){try{const settings=await getSetting(env,'public',{});if(settings.maintenance){const owner=await googleUser(request,env);if(!owner?.admin)return new Response(ASSETS['/maintenance'][1],{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Retry-After':'1800','Cache-Control':'no-store'}});}}catch{}}

 const assetKey=localizable&&['en','uz'].includes(lang)?key+'?lang='+lang:key;const item=ASSETS[assetKey];
 if(item)return new Response(request.method==='HEAD'?null:item[2]==='base64'?Uint8Array.from(atob(item[1]),c=>c.charCodeAt(0)):item[1],{headers:{'Content-Type':item[0],'X-Content-Type-Options':'nosniff','Cache-Control':item[0].startsWith('image/')?'public, max-age=86400':url.searchParams.has('v')&&/\.(?:js|css)$/.test(key)?'public, max-age=31536000, immutable':'no-cache','Referrer-Policy':'strict-origin-when-cross-origin',...((key==='/account'||key.startsWith('/demo/'))?{'X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'}:{}),...(localizable?{'Content-Language':['en','uz'].includes(lang)?lang:'ru'}:{}),...(key==='/account'?{'Cross-Origin-Opener-Policy':'same-origin-allow-popups'}:{}),'Content-Security-Policy':key==='/account'?"default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; img-src 'self' data: https://*.googleusercontent.com; frame-src 'self' https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; form-action 'self'; base-uri 'none'; object-src 'none'":"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; object-src 'none'"}});
 return new Response(ASSETS['/404'][1],{status:404,headers:{'Content-Type':'text/html; charset=utf-8','X-Robots-Tag':'noindex'}});
}
function securityHeaders(response,request){
 const path=new URL(request.url).pathname,headers=response.headers,privatePage=path==='/account'||path==='/account/';
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()');
 if(new URL(request.url).protocol==='https:')headers.set('Strict-Transport-Security','max-age=31536000');
 if(path.startsWith('/api/')||privatePage){
  headers.set('Cache-Control','no-store');headers.set('Referrer-Policy',privatePage?'strict-origin-when-cross-origin':'no-referrer');
  headers.set('X-Frame-Options','SAMEORIGIN');
  const csp=headers.get('Content-Security-Policy')||"default-src 'none'; base-uri 'none'; form-action 'none'";
  headers.set('Content-Security-Policy',csp+"; frame-ancestors 'self'");
 }else if(!headers.has('Referrer-Policy'))headers.set('Referrer-Policy','strict-origin-when-cross-origin');
 return response;
}
export default {
 async fetch(request,env,ctx){return securityHeaders(await handleRequest(request,env,ctx),request);},
 scheduled(_event,env,ctx){ctx.waitUntil(discoverStudioLeads(env));}
};
