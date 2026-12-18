// Google Identity Services. Google-signed ID tokens are always verified server-side.
// A browser-bound, expiring HMAC challenge prevents replay and permits several sign-in tabs.
// A separate HttpOnly session cookie stores only a random token (its hash is stored in D1).
const GOOGLE_SESSION_COOKIE='__Host-vevivo_session';
const GOOGLE_NONCE_COOKIE='__Host-vevivo_login_nonce';
const GOOGLE_COOKIE_TTL=7*86400;
const GOOGLE_NONCE_TTL=600;
const GOOGLE_KEYS_URL='https://www.googleapis.com/oauth2/v3/certs';
const googleClientId=env=>typeof env.GOOGLE_CLIENT_ID==='string'&&/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID.trim())?env.GOOGLE_CLIENT_ID.trim():null;
const cookieValue=(request,name)=>{
 const values=(request.headers.get('cookie')||'').split(';');
 for(const v of values){const i=v.indexOf('=');if(i>0&&v.slice(0,i).trim()===name)return v.slice(i+1).trim();}
 return '';
};
const googleCookie=(name,value,age)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const randomToken=()=>{const bytes=crypto.getRandomValues(new Uint8Array(32));return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');};
const validToken=t=>typeof t==='string'&&/^[0-9a-f]{64}$/.test(t);
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async t=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(t)));
const nowSeconds=()=>Math.floor(Date.now()/1000);
const hexBytes=s=>Uint8Array.from(s.match(/.{2}/g)||[],x=>parseInt(x,16));
const authFault=(code,status=401)=>Object.assign(Error(code),{authCode:code,authStatus:status});
const fail=(condition,code,status)=>{if(condition)throw authFault(code,status);};
const challengeKey=secret=>crypto.subtle.importKey('raw',hexBytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
async function makeChallenge(secret){
 const payload='v2.'+nowSeconds()+'.'+randomToken();
 return payload+'.'+hex(await crypto.subtle.sign('HMAC',await challengeKey(secret),encoder.encode(payload)));
}
async function checkChallenge(nonce,secret){
 if(!validToken(secret)||typeof nonce!=='string'||nonce.length>180)return false;
 // Temporary compatibility with the prior browser-bound nonce cookie during rollout.
 if(validToken(nonce))return nonce===secret;
 const parts=nonce.split('.');
 if(parts.length!==4||parts[0]!=='v2'||!/^\d{9,12}$/.test(parts[1])||!validToken(parts[2])||!validToken(parts[3]))return false;
 const issued=Number(parts[1]),age=nowSeconds()-issued;
 if(age<0||age>GOOGLE_NONCE_TTL)return false;
 return crypto.subtle.verify('HMAC',await challengeKey(secret),hexBytes(parts[3]),encoder.encode(parts.slice(0,3).join('.')));
}
const decodeJwtPart=s=>{
 if(!/^[A-Za-z0-9_-]+$/.test(s))throw authFault('G01');
 const raw=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));
 return Uint8Array.from(raw,c=>c.charCodeAt(0));
};
const parseJwtPart=s=>JSON.parse(new TextDecoder().decode(decodeJwtPart(s)));
function parseCredential(credential){
 fail(typeof credential!=='string'||credential.length>12000,'G01');
 const parts=credential.split('.');fail(parts.length!==3,'G01');
 try{
   const header=parseJwtPart(parts[0]),claims=parseJwtPart(parts[1]);
   fail(!header||typeof header!=='object'||Array.isArray(header)||!claims||typeof claims!=='object'||Array.isArray(claims),'G01');
   return {parts,header,claims};
 }catch{throw authFault('G01');}
}
let googleKeysCache=null;
async function fetchGoogleKeys(force=false){
 if(!force&&googleKeysCache&&googleKeysCache.expires>nowSeconds())return googleKeysCache.keys;
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
 try{
   let r;
   // Older Workers reject redirect: "error" before sending any request.
   // Never follow redirects to a different provider of verification keys.
   try{r=await fetch(GOOGLE_KEYS_URL,{redirect:'manual',headers:{Accept:'application/json'},signal:controller.signal});}
   catch(e){
     if(controller.signal.aborted)throw authFault('G06T',503);
     if(/(?:not allowed|denied|blocked|permission|prohibited|forbidden|egress)/i.test(String(e?.message||'')))throw authFault('G06D',503);
     throw authFault('G06N',503);
   }
   if(r.status>=300&&r.status<400)throw authFault('G06R',503);
   if(!r.ok)throw authFault(r.status===403||r.status===401?'G06D':r.status===429?'G06L':'G06H',503);
   let data;try{data=await r.json();}catch{throw authFault('G06F',503);}
   if(!Array.isArray(data?.keys)||!data.keys.length||data.keys.length>25)throw authFault('G06F',503);
   const candidates=data.keys.filter(k=>k&&k.kty==='RSA'&&typeof k.kid==='string'&&typeof k.n==='string'&&typeof k.e==='string'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
   if(!candidates.length)throw authFault('G06F',503);
   // Readiness requires at least one usable verification key.
   const keys=new Map();
   for(const candidate of candidates){
     if(!candidate.kid||candidate.kid.length>128)continue;
     try{
       const key=await crypto.subtle.importKey('jwk',candidate,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
       if(key.algorithm.modulusLength>=2048)keys.set(candidate.kid,key);
     }catch{ /* Ignore unusable keys in the set. */ }
   }
   if(!keys.size)throw authFault('G06K',503);
   const maxAge=Number(r.headers.get('cache-control')?.match(/(?:^|,\s*)max-age\s*=\s*(\d+)/i)?.[1]??300);
   const age=Number(r.headers.get('age')||0);
   googleKeysCache={keys,expires:nowSeconds()+Math.max(0,Math.min(maxAge-age,3600))};return keys;
 }catch(e){throw e?.authCode?e:authFault('G06',503);}
 finally{clearTimeout(timeout);}
}
async function verifyGoogleCredential(parsed,audience,nonce){
 const {parts,header,claims}=parsed;
 fail(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>128,'G01');
 const audValid=claims.aud===audience||(Array.isArray(claims.aud)&&claims.aud.length===1&&claims.aud[0]===audience);
 fail(!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||!audValid||(claims.azp!==undefined&&claims.azp!==audience),'G02');
 const now=nowSeconds();
 // The HMAC challenge, not a redundant iat cutoff, enforces a fresh login.
 // Allow reasonable issuer clock skew while requiring an unexpired signed token.
 fail(!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+300||claims.iat>=claims.exp||(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now+300)),'G03');
 fail(typeof nonce!=='string'||claims.nonce!==nonce,'G04C');
 fail(typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255||(claims.email_verified!==true&&claims.email_verified!=='true')||typeof claims.email!=='string'||!claims.email.includes('@')||claims.email.length>320,'G05');
 let keys=await fetchGoogleKeys();let key=keys.get(header.kid);
 if(!key){keys=await fetchGoogleKeys(true);key=keys.get(header.kid);}
 fail(!key,'G07K');
 try{
  const verified=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decodeJwtPart(parts[2]),encoder.encode(parts[0]+'.'+parts[1]));
  fail(!verified,'G07S');
 }catch{throw authFault('G07S');}
 return {sub:claims.sub,email:claims.email.toLowerCase()};
}
async function googleUser(request,env){
 const raw=cookieValue(request,GOOGLE_SESSION_COOKIE);if(!validToken(raw))return null;
 const hash=await digest(raw);
 const row=await env.DB.prepare("SELECT s.google_sub,s.email,s.expires_at,s.revoked,u.state FROM google_sessions s LEFT JOIN studio_users u ON u.user_id=('google:'||s.google_sub) WHERE s.session_hash=?").bind(hash).first();
 if(!row||row.revoked||row.expires_at<=nowSeconds()||(row.state==='blocked'&&!isAdminEmail(env,row.email)))return null;
 return {id:'google:'+row.google_sub,email:row.email,admin:isAdminEmail(env,row.email),state:isAdminEmail(env,row.email)?'active':row.state||'active'};
}
function cookieJson(data,cookies,status=200){
 const response=j(data,status);for(const cookie of cookies)response.headers.append('Set-Cookie',cookie);return response;
}
function authProblem(code,status=401){
 // Fixed diagnostics only: never log or expose claims, cookies or credentials.
 console.warn('auth: '+code);
 return j({error:'Login could not be completed',code},status);
}
async function googleAuthApi(request,env,path,method){
 if(path==='/api/auth/config'&&method==='GET'){
   const clientId=googleClientId(env);if(!clientId)return j({configured:false});
   const previous=cookieValue(request,GOOGLE_NONCE_COOKIE);
   const secret=validToken(previous)?previous:randomToken();
   const nonce=await makeChallenge(secret);
   return cookieJson({configured:true,clientId,nonce},[googleCookie(GOOGLE_NONCE_COOKIE,secret,GOOGLE_NONCE_TTL)]);
 }
 if(path==='/api/auth/ready'&&method==='GET'){
   if(!validToken(cookieValue(request,GOOGLE_NONCE_COOKIE)))return j({ready:false,code:'G04A'});
   // Verify the live service can retrieve Google's public verification keys before auth.
   try{await fetchGoogleKeys();return j({ready:true,keysReady:true});}catch(e){const code=e?.authCode||'G06';console.warn('auth: '+code);return j({ready:true,keysReady:false,code});}
 }
 if(path==='/api/auth/google'&&method==='POST'){
   if(!sameOrigin(request))return authProblem('G10',403);
   const clientId=googleClientId(env);if(!clientId)return authProblem('G11',503);
   const secret=cookieValue(request,GOOGLE_NONCE_COOKIE);
   if(!validToken(secret))return authProblem('G04A');
   let identity,nonce;
   try{
     const data=await readJson(request),parsed=parseCredential(data.credential);
     nonce=data.nonce===undefined?parsed.claims.nonce:data.nonce;
     fail(!await checkChallenge(nonce,secret),'G04B');
     identity=await verifyGoogleCredential(parsed,clientId,nonce);
   }catch(e){return authProblem(e?.authCode||'G01',e?.authStatus||401);}
   const prospective={id:'google:'+identity.sub,email:identity.email,admin:isAdminEmail(env,identity.email)};
   const state=await env.DB.prepare('SELECT state FROM studio_users WHERE user_id=?').bind(prospective.id).first();
   if(state?.state==='blocked'&&!prospective.admin)return authProblem('G13',403);
   const raw=randomToken(),sessionHash=await digest(raw),nonceHash=await digest(nonce),oldCookie=cookieValue(request,GOOGLE_SESSION_COOKIE);
   // A unique nonce hash makes each verified challenge one-time even across tabs.
   try{
    await env.DB.prepare('DELETE FROM google_sessions WHERE expires_at<=?').bind(nowSeconds()).run();
    await env.DB.prepare('INSERT INTO google_sessions (session_hash,nonce_hash,google_sub,email,expires_at,revoked) VALUES (?,?,?,?,?,0)').bind(sessionHash,nonceHash,identity.sub,identity.email,nowSeconds()+GOOGLE_COOKIE_TTL).run();
    if(validToken(oldCookie))await env.DB.prepare('UPDATE google_sessions SET revoked=1 WHERE session_hash=?').bind(await digest(oldCookie)).run();
   }catch(e){
    if(/unique|constraint|duplicate/i.test(String(e?.message||'')))return authProblem('G08');
    return authProblem('G09',503);
   }
   try{await trackUser(env,prospective,'login');}catch{}
   return cookieJson({ok:true},[googleCookie(GOOGLE_SESSION_COOKIE,raw,GOOGLE_COOKIE_TTL)]);
 }
 if(path==='/api/auth/logout'&&method==='POST'){
   if(!sameOrigin(request))return error('Origin rejected',403);
   const identity=await googleUser(request,env);if(identity)try{await trackUser(env,identity,'logout');}catch{}
   const raw=cookieValue(request,GOOGLE_SESSION_COOKIE);
   if(validToken(raw))await env.DB.prepare('UPDATE google_sessions SET revoked=1 WHERE session_hash=?').bind(await digest(raw)).run();
   return cookieJson({ok:true},[googleCookie(GOOGLE_SESSION_COOKIE,'',0)]);
 }
 return error('Not found',404);
}

// Session identifiers are keyed to the signed-in account and never expose a cookie or full hash.
async function sessionSecurityApi(request,env,url,user){
 const path=url.pathname,method=request.method;
 if(path!=='/api/security/sessions'&&path!=='/api/security/sessions/revoke')return null;
 if(user.guest)return error('Google account required',401);
 const current=await digest(cookieValue(request,GOOGLE_SESSION_COOKIE)),sub=user.id.slice(7);
 if(path==='/api/security/sessions'&&method==='GET'){
  const {results}=await env.DB.prepare('SELECT session_hash,expires_at FROM google_sessions WHERE google_sub=? AND revoked=0 AND expires_at>? ORDER BY expires_at DESC LIMIT 100').bind(sub,nowSeconds()).all();
  return j({sessions:results.map(r=>({id:r.session_hash.slice(0,24),current:r.session_hash===current,expiresAt:new Date(r.expires_at*1000).toISOString()}))});
 }
 if(path==='/api/security/sessions/revoke'&&method==='POST'){
  if(!await rateLimit(env,request,'session-revoke',20,600))return error('Too many requests',429);
  const d=await readJson(request,1024);let result;
  if(d.allOthers===true){
   result=await env.DB.prepare('UPDATE google_sessions SET revoked=1 WHERE google_sub=? AND session_hash<>? AND revoked=0 AND expires_at>?').bind(sub,current,nowSeconds()).run();
  }else{
   if(typeof d.id!=='string'||!/^([0-9a-f]{24})$/.test(d.id)||current.startsWith(d.id))return error('Invalid session',400);
   result=await env.DB.prepare('UPDATE google_sessions SET revoked=1 WHERE google_sub=? AND substr(session_hash,1,24)=? AND session_hash<>? AND revoked=0 AND expires_at>?').bind(sub,d.id,current,nowSeconds()).run();
  }
  if(!result.meta?.changes&&d.allOthers!==true)return error('Not found',404);
  await activity(env,user,'session.revoke').catch(()=>{});
  if(user.admin)await audit(env,'session.revoke').run().catch(()=>{});
  return j({ok:true,revoked:Number(result.meta?.changes||0)});
 }
 return error('Method not allowed',405);
}
