import assert from 'node:assert/strict';
import {localD1,loadWorker} from './tests/local-d1.mjs';
const worker=await loadWorker(),{sqlite,DB}=localD1();
const env={DB,GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com'},origin='https://vevivo.cc.cd';
const originalFetch=globalThis.fetch;
const call=(path,opts={})=>worker.fetch(new Request(origin+path,opts),env);
const setup=await call('/api/auth/config');
assert.equal(setup.status,200);
const cookie=setup.headers.get('set-cookie').split(';')[0];
const {nonce}=await setup.json();
let calls=0,respond;
globalThis.fetch=async(url,options)=>{
 calls++;
 assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');
 assert.equal(options.redirect,'manual');
 return respond();
};
async function ready(){return (await call('/api/auth/ready',{headers:{cookie}})).json()}
for(const [code,load] of [
 ['G06N',()=>{throw Error('Simulated network failure')}],
 ['G06D',()=>new Response(null,{status:403})],
 ['G06R',()=>Response.redirect('https://example.invalid/not-google')],
 ['G06F',()=>new Response('<invalid>')],
 ['G06K',()=>Response.json({keys:[{kid:'x',kty:'RSA',n:'AQ',e:'AQAB'}]})]
]){
 respond=load;
 assert.deepEqual(await ready(),{ready:true,keysReady:false,code});
}
const makePair=async kid=>{
 const {privateKey,publicKey}=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',hash:'SHA-256',modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,['sign','verify']);
 return {privateKey,jwk:{...await crypto.subtle.exportKey('jwk',publicKey),kid,use:'sig',alg:'RS256'}};
};
let pair=await makePair('first');
respond=()=>Response.json({keys:[pair.jwk]},{headers:{'Cache-Control':'public, max-age=300'}});
assert.deepEqual(await ready(),{ready:true,keysReady:true});
const afterFirst=calls;await ready();assert.equal(calls,afterFirst);
pair=await makePair('rotated');
const now=Math.floor(Date.now()/1000);
const part=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const payload=part({alg:'RS256',kid:pair.jwk.kid})+'.'+part({aud:env.GOOGLE_CLIENT_ID,iss:'https://accounts.google.com',sub:'local-test',email:'test@example.test',email_verified:true,iat:now,exp:now+3600,nonce});
const signature=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(payload))).toString('base64url');
const res=await call('/api/auth/google',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},body:JSON.stringify({credential:payload+'.'+signature,nonce})});
assert.equal(res.status,200);assert.equal(calls,afterFirst+1);
const session=res.headers.get('set-cookie').split(';')[0];
const headers={cookie:cookie+'; '+session};
assert.deepEqual(await (await call('/api/me',{headers})).json(),{signedIn:true,email:'test@example.test',admin:false});
assert.equal((await call('/api/requests',{headers})).status,200);
assert.equal((await call('/api/auth/logout',{method:'POST',headers:{...headers,origin}})).status,200);
assert.equal((await call('/api/requests',{headers})).status,401);
globalThis.fetch=originalFetch;sqlite.close();
console.log('Keys service, manual redirects, malformed responses, cache, key rotation, signed login, local SQLite session, account access and logout passed.');
