// Account moderation: only the studio owner can inspect or control accounts.
// No per-person tracking of page URLs, raw IP addresses, message bodies or credentials.
const registeredId=s=>typeof s==='string'&&/^google:[A-Za-z0-9_-]{1,128}$/.test(s);
async function actorRate(env,user,kind,max,seconds){
 if(user.admin)return true;
 const window=Math.floor(Date.now()/1000/seconds)*seconds,key=await digest((env.STUDIO_STORAGE_KEY||'vevivo-limit')+':actor:'+kind+':'+window+':'+user.id);
 const row=await env.DB.prepare('INSERT INTO studio_limits(key,window,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,window).first();
 return Number(row?.count||1)<=max;
}
async function trackUser(env,user,action){
 if(user.guest||!registeredId(user.id))return;
 const now=new Date().toISOString(),prior=await env.DB.prepare('SELECT last_seen FROM studio_users WHERE user_id=?').bind(user.id).first();
 // The server records deliberate account actions and a coarse last-active time, not browsing history.
 if(prior&&action==='visit'&&Date.now()-Date.parse(prior.last_seen)<5*60000)return;
 await env.DB.prepare('INSERT INTO studio_users(user_id,email,created_at,last_seen) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,last_seen=excluded.last_seen').bind(user.id,user.email||'',now,now).run();
 if(action==='visit'||action==='login'||action==='logout')await activity(env,user,action,'',true);
}
async function activity(env,user,action,target='',known=false){
 if(user.guest||!registeredId(user.id))return;
 if(!known)await trackUser(env,user,'active');
 const now=new Date().toISOString();
 await env.DB.batch([
  env.DB.prepare('INSERT INTO studio_activity(id,user_id,action,target,created_at) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),user.id,action,target,now),
  env.DB.prepare('DELETE FROM studio_activity WHERE created_at<?').bind(new Date(Date.now()-90*86400000).toISOString())
 ]);
}
async function allStudioUsers(env,{id="",q="",state="all",offset=0}={}){
 // Legacy accounts appear from existing requests and Google session records until their next login.
 const {results}=await env.DB.prepare(`WITH identities AS (
 SELECT user_id FROM studio_users
 UNION SELECT 'google:'||google_sub FROM google_sessions
 UNION SELECT user_id FROM requests WHERE user_id LIKE 'google:%'
 ), user_rows AS (
 SELECT i.user_id AS id,
 COALESCE(NULLIF(u.email,''),(SELECT s.email FROM google_sessions s WHERE 'google:'||s.google_sub=i.user_id ORDER BY s.expires_at DESC LIMIT 1),'') AS email,
 COALESCE(p.display_name,(SELECT r.name FROM requests r WHERE r.user_id=i.user_id ORDER BY r.created_at DESC LIMIT 1),'') AS name,
 COALESCE(u.created_at,(SELECT MIN(r.created_at) FROM requests r WHERE r.user_id=i.user_id),'') AS created_at,
 COALESCE(u.last_seen,(SELECT MAX(r.updated_at) FROM requests r WHERE r.user_id=i.user_id),'') AS last_seen,
 COALESCE(u.state,'active') AS state,
 (SELECT COUNT(*) FROM requests r WHERE r.user_id=i.user_id) AS requests,
 (SELECT COUNT(*) FROM studio_activity a WHERE a.user_id=i.user_id AND a.created_at>=?) AS activity,
 (SELECT COUNT(*) FROM studio_public_reviews a WHERE a.user_id=i.user_id) AS reviews
 FROM identities i LEFT JOIN studio_users u ON u.user_id=i.user_id LEFT JOIN studio_profiles p ON p.user_id=i.user_id
 ) SELECT * FROM user_rows
 WHERE (?='' OR id=?) AND (?='all' OR state=?) AND (?='' OR instr(lower(email),lower(?))>0 OR instr(lower(name),lower(?))>0)
 ORDER BY last_seen DESC,id ASC LIMIT 101 OFFSET ?`).bind(new Date(Date.now()-7*86400000).toISOString(),id,id,state,state,q,q,q,offset).all();
 return results.map(r=>({...r,owner:isAdminEmail(env,r.email),requests:Number(r.requests||0),activity:Number(r.activity||0),reviews:Number(r.reviews||0)}));
}
async function moderationApi(request,env,url,user){
 const path=url.pathname,method=request.method;
 if(path==='/api/reviews'){
  if(user.guest)return error('Google account required',401);
  if(method==='GET')return j({review:await env.DB.prepare('SELECT rating,body,approved,created_at,updated_at FROM studio_public_reviews WHERE user_id=?').bind(user.id).first()});
  if(method==='POST'){
   if(user.admin)return error('Owner cannot review own studio',403);
   const d=await readJson(request),body=clean(d.body,1200);
   if(d.website||!body||!Number.isInteger(d.rating)||d.rating<1||d.rating>5)return error('Invalid review',400);
   if(!(await actorRate(env,user,'site_review',3,86400))||!(await rateLimit(env,request,'site_review',12,86400)))return error('Review limit reached',429);
   const previous=await env.DB.prepare('SELECT updated_at FROM studio_public_reviews WHERE user_id=?').bind(user.id).first();
   if(previous&&Date.now()-Date.parse(previous.updated_at)<60000)return error('Please wait before editing',429);
   const now=new Date().toISOString();
   await env.DB.prepare('INSERT INTO studio_public_reviews(user_id,rating,body,approved,created_at,updated_at) VALUES (?,?,?,0,?,?) ON CONFLICT(user_id) DO UPDATE SET rating=excluded.rating,body=excluded.body,approved=0,updated_at=excluded.updated_at').bind(user.id,d.rating,body,now,now).run();
   await activity(env,user,'site.review').catch(()=>{});return j({ok:true});
  }
  return error('Method not allowed',405);
 }
 if(path==='/api/admin/users'||path==='/api/admin/site-reviews'||path==='/api/admin/user-activity'){
  if(!user.admin)return error('Forbidden',403);
  if(path==='/api/admin/users'&&method==='GET'){
   const rawOffset=Number(url.searchParams.get('offset')||0),offset=Number.isSafeInteger(rawOffset)&&rawOffset>=0?rawOffset:0;
   const q=clean(url.searchParams.get('q')||'',160),state=url.searchParams.get('state')||'all';
   if(!['all','active','restricted','blocked'].includes(state))return error('Invalid filter',400);
   const rows=await allStudioUsers(env,{q,state,offset});
   return j({users:rows.slice(0,100),nextOffset:rows.length>100?offset+100:null});
  }
  if(path==='/api/admin/user-activity'&&method==='GET'){
   const id=url.searchParams.get('user');if(!registeredId(id))return error('Invalid user',400);
   const {results}=await env.DB.prepare('SELECT action,target,created_at FROM studio_activity WHERE user_id=? ORDER BY created_at DESC LIMIT 200').bind(id).all();
   const {results:projects}=await env.DB.prepare('SELECT id,service,status,created_at,updated_at FROM requests WHERE user_id=? ORDER BY updated_at DESC LIMIT 100').bind(id).all();
   return j({events:results,projects});
  }
  if(path==='/api/admin/users'&&method==='PATCH'){
   const d=await readJson(request);if(!registeredId(d.id)||!['active','restricted','blocked','revoke'].includes(d.action)||d.id===user.id)return error('Invalid action',400);
   const row=(await allStudioUsers(env,{id:d.id}))[0];if(!row)return error('Not found',404);if(row.owner)return error('Owner protected',403);
   const now=new Date().toISOString(),state=d.action==='revoke'?row.state:d.action;
   const updates=[env.DB.prepare('INSERT INTO studio_users(user_id,email,created_at,last_seen,state) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET state=excluded.state').bind(d.id,row.email,row.created_at||now,row.last_seen||now,state),audit(env,'user.'+d.action,d.id)];
   if(d.action==='blocked'||d.action==='revoke')updates.push(env.DB.prepare('UPDATE google_sessions SET revoked=1 WHERE google_sub=?').bind(d.id.slice(7)));
   if(state==='blocked')updates.push(env.DB.prepare('UPDATE studio_public_reviews SET approved=0 WHERE user_id=?').bind(d.id),env.DB.prepare('UPDATE studio_reviews SET approved=0 WHERE request_id IN (SELECT id FROM requests WHERE user_id=?)').bind(d.id));
   await env.DB.batch(updates);return j({ok:true,state});
  }
  if(path==='/api/admin/site-reviews'&&method==='GET'){
   const {results}=await env.DB.prepare('SELECT r.user_id,r.rating,r.body,r.approved,r.created_at,u.state FROM studio_public_reviews r LEFT JOIN studio_users u ON u.user_id=r.user_id ORDER BY r.updated_at DESC LIMIT 200').all();return j({reviews:results});
  }
  if(path==='/api/admin/site-reviews'&&method==='PATCH'){
   const d=await readJson(request);if(!registeredId(d.id)||typeof d.approved!=='boolean')return error('Invalid review',400);
   const row=await env.DB.prepare('SELECT state FROM studio_users WHERE user_id=?').bind(d.id).first();
   if(d.approved&&row?.state==='blocked')return error('Blocked account',403);
   await env.DB.batch([env.DB.prepare('UPDATE studio_public_reviews SET approved=? WHERE user_id=?').bind(d.approved?1:0,d.id),audit(env,'site.review.moderate',d.id)]);return j({ok:true});
  }
  return error('Method not allowed',405);
 }
 return null;
}
