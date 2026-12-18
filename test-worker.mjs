import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
const source=readFileSync('dist/server/index.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const base='https://vevivo.test';
const clientId='123-test.apps.googleusercontent.com';
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);
jwk.kid='test-key';jwk.alg='RS256';jwk.use='sig';
globalThis.fetch=async url=>{assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');return new Response(JSON.stringify({keys:[jwk]}),{headers:{'Content-Type':'application/json'}})};
const b64=s=>Buffer.from(s).toString('base64url');
async function token(sub,email,nonce,extra={}){
 const h=b64(JSON.stringify({alg:'RS256',kid:jwk.kid})),now=Math.floor(Date.now()/1000);
 const c=b64(JSON.stringify({iss:'https://accounts.google.com',aud:clientId,sub,email,email_verified:true,iat:now,exp:now+3600,nonce,...extra}));
 return h+'.'+c+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(h+'.'+c)));
}
const sessions=new Map(),saved=[{id:'old-test',user_id:'old-u1',name:'Old test', service:'Лендинг',concept:'product',budget:'',deadline:'',details:'old',status:'new',created_at:new Date().toISOString(),updated_at:new Date().toISOString()}];
const DB={prepare(sql){const q={sql,args:[],bind(...args){this.args=args;return this},async all(){return {results:sql.includes('pricing')?[]:saved.filter(x=>!sql.includes('WHERE user_id=')||x.user_id===this.args[0])}},async first(){if(sql.includes('google_sessions'))return sessions.get(this.args[0])||null;return {total:0}},async run(){
 if(sql.startsWith('INSERT INTO google_sessions')){const [session_hash,nonce_hash,google_sub,email,expires_at]=this.args;if([...sessions.values()].some(s=>s.nonce_hash===nonce_hash))throw Error('Duplicate nonce');sessions.set(session_hash,{nonce_hash,google_sub,email,expires_at,revoked:0});}
 if(sql.startsWith('UPDATE google_sessions SET revoked=1')){const s=sessions.get(this.args[0]);if(s)s.revoked=1}
 if(sql.startsWith('UPDATE requests SET user_id=')){let changes=0;for(const row of saved)if(row.user_id===this.args[1]){row.user_id=this.args[0];changes++;}return {meta:{changes}}}
 if(sql.startsWith('INSERT INTO requests')){const [id,user_id,name,service,concept,budget,deadline,details,status,created_at,updated_at]=this.args;saved.push({id,user_id,name,service,concept,budget,deadline,details,status,created_at,updated_at})}
 return {meta:{changes:1}}}};return q},async batch(q){return q.map(()=>({success:true}))}};
const call=(path,opts={},configured=true)=>worker.fetch(new Request(base+path,opts),configured?{DB,ADMIN_EMAIL:"owner@example.test",GOOGLE_CLIENT_ID:clientId}:{DB,ADMIN_EMAIL:"owner@example.test"});
const json=(data,headers={},method='POST')=>({method,headers:{...headers,'Content-Type':'application/json',Origin:base},body:JSON.stringify(data)});
const cookies=response=>response.headers.getSetCookie?.()||[response.headers.get('set-cookie')];
const cookie=(response,name)=>{const raw=cookies(response).join(', ');const m=raw.match(new RegExp(name+'=([0-9a-f]+)'));assert(m,name);return name+'='+m[1]};
async function challenge(existingCookie=''){const r=await call('/api/auth/config',{headers:existingCookie?{cookie:existingCookie}:{}});assert.equal(r.status,200);const config=await r.json();assert(config.configured);const c=cookie(r,'__Host-vevivo_login_nonce');assert.equal((await (await call('/api/auth/ready',{headers:{cookie:c}})).json()).keysReady,true);assert.notEqual(config.nonce,c.split('=')[1]);return {nonce:config.nonce,cookie:c}}
async function login(sub,email,legacy={}){const c=await challenge();const jwt=await token(sub,email,c.nonce);const r=await call('/api/auth/google',json({credential:jwt,nonce:c.nonce},{cookie:c.cookie,...legacy}));assert.equal(r.status,200);assert(cookies(r).join(', ').includes('HttpOnly'));assert.equal(cookies(r).length,1);return {cookie:cookie(r,'__Host-vevivo_session')}}
for(const url of ['/','/account','/demo/cafe','/demo/studio','/demo/product','/styles.css','/translations.js'])assert.equal((await call(url)).status,200,url);
const page=await (await call('/account')).text();assert(page.includes('Войдите или зарегистрируйтесь'));assert(!page.includes('Войти через ChatGPT'));
assert.equal((await (await call('/api/auth/config',{},false)).json()).configured,false);
assert.equal((await call('/api/requests')).status,401);assert.equal((await (await call('/api/auth/ready')).json()).ready,false);
assert.equal((await call('/api/requests',{headers:{'oai-authenticated-user-id':'old-u1','oai-authenticated-user-email':'client@gmail.com'}})).status,401);
assert.equal((await call('/api/auth/google',json({credential:'no-token'}))).status,401);
const c=await challenge();
assert.equal((await call('/api/auth/google',json({credential:await token('u1','client@gmail.com',c.nonce,{aud:'wrong'})},{cookie:c.cookie}))).status,401);
assert.equal((await call('/api/auth/google',json({credential:await token('u1','client@gmail.com',c.nonce,{email_verified:false})},{cookie:c.cookie}))).status,401);
assert.equal((await call('/api/auth/google',json({credential:await token('u1','client@gmail.com','bad-nonce')},{cookie:c.cookie}))).status,401);
let tampered=(await token('u1','client@gmail.com',c.nonce)).split('.');tampered[2]=(tampered[2][0]==='a'?'b':'a')+tampered[2].slice(1);
assert.equal((await call('/api/auth/google',json({credential:tampered.join('.')},{cookie:c.cookie}))).status,401);
const replayJwt=await token('test-replay','replay@gmail.com',c.nonce);
assert.equal((await call('/api/auth/google',json({credential:replayJwt},{cookie:c.cookie}))).status,200);
assert.equal((await call('/api/auth/google',json({credential:replayJwt},{cookie:c.cookie}))).status,401);
// Two independent tabs use different signed challenges without overwriting the browser cookie.
const tabA=await challenge(),tabB=await challenge(tabA.cookie);
assert.equal(tabA.cookie,tabB.cookie);assert.notEqual(tabA.nonce,tabB.nonce);
const attempt=(c,opts={})=>token('tabs','tabs@gmail.com',c.nonce,opts).then(jwt=>call('/api/auth/google',json({credential:jwt,nonce:c.nonce},{cookie:c.cookie})));
assert.equal((await attempt(tabA)).status,200);
assert.equal((await attempt(tabB)).status,200);
const replay=await attempt(tabA);assert.equal(replay.status,401);assert.equal((await replay.json()).code,'G08');
const misbound=await challenge(),otherBrowser=await challenge();
const invalidBinding=await call('/api/auth/google',json({credential:await token('tabs','tabs@gmail.com',misbound.nonce),nonce:misbound.nonce},{cookie:otherBrowser.cookie}));assert.equal(invalidBinding.status,401);assert.equal((await invalidBinding.json()).code,'G04B');
const badClaims=await challenge();const wrongSignedNonce=await call('/api/auth/google',json({credential:await token('tabs','tabs@gmail.com',otherBrowser.nonce),nonce:badClaims.nonce},{cookie:badClaims.cookie}));assert.equal(wrongSignedNonce.status,401);assert.equal((await wrongSignedNonce.json()).code,'G04C');
const skew=await challenge(),now=Math.floor(Date.now()/1000);
assert.equal((await attempt(skew,{iat:now+120})).status,200);
const expired=await challenge(),expiredResult=await attempt(expired,{iat:now-3600,exp:now-1});assert.equal(expiredResult.status,401);assert.equal((await expiredResult.json()).code,'G03');
const wrongAud=await challenge(),badAud=await attempt(wrongAud,{aud:'another-client.apps.googleusercontent.com'});assert.equal(badAud.status,401);assert.equal((await badAud.json()).code,'G02');
const user=await login('u1','client@gmail.com',{'oai-authenticated-user-id':'old-u1','oai-authenticated-user-email':'client@gmail.com'});assert.equal(saved[0].user_id,'old-u1');
assert.equal((await (await call('/api/me',{headers:user})).json()).admin,false);
const other=await login('u2','other@gmail.com');const owner=await login('admin','owner@example.test');
assert.equal((await (await call('/api/me',{headers:owner})).json()).admin,true);
assert.equal((await (await call('/api/requests',{headers:other})).json()).requests.length,0);
assert.equal((await (await call('/api/requests',{headers:user})).json()).requests.length,0);
assert.equal((await (await call('/api/requests',{headers:owner})).json()).requests.length,1);
const body={name:'Тест',service:'Лендинг',concept:'product',budget:'',deadline:'',details:'Тестовая заявка'};
const created=await call('/api/requests',json(body,user));assert.equal(created.status,201);const id=(await created.json()).id;assert.equal(saved.at(-1).concept,'product');
for(const [headers,expected] of [[user,403],[owner,200]])assert.equal((await call('/api/requests/'+id,json({status:'done'},headers,'PATCH'))).status,expected);
for(const [headers,expected] of [[user,403],[owner,200]])assert.equal((await call('/api/prices',json({visit:300000,landing:450000,edit:70000},headers,'PATCH'))).status,expected);
assert.equal((await call('/api/auth/link-legacy',json({},other))).status,404);
assert.equal((await call('/api/auth/logout',json({},user))).status,200);
assert.equal((await call('/api/requests',{headers:user})).status,401);
console.log('Google JWT verification, nonce replay prevention, cookie sessions, admin, retained legacy test records and order isolation passed.');
