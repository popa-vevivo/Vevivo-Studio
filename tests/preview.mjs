// Managed preview only: disposable data, no production credentials.
import http from 'node:http';
import {localD1,loadWorker,testSession} from './local-d1.mjs';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
execFileSync(process.execPath,['build-worker.cjs']);
const {DB,sqlite}=localD1(),worker=await loadWorker(),objects=new Map();
const BUCKET={async put(k,v){objects.set(k,v)},async get(k){return objects.has(k)?{body:objects.get(k)}:null},async delete(k){objects.delete(k)}};
const localClient=testSession(sqlite,'e'.repeat(64),'preview-client','preview-client@example.test');
const localAdmin=testSession(sqlite,'d'.repeat(64),'preview-admin','owner@example.test');
// Disposable preview fixtures only. No real Telegram credentials, network calls, or messages.
testSession(sqlite,'f'.repeat(64),'preview-admin','owner@example.test');
const previewKey='1'.repeat(64),previewToken='123456789:preview_only_mock_abcdefghijklmnop',previewEnv={DB,ADMIN_EMAIL:"owner@example.test",BUCKET,STUDIO_STORAGE_KEY:previewKey};
const realFetch=globalThis.fetch;
globalThis.fetch=async (input,init)=>{
 const url=String(input);
 if(url.startsWith('https://api.telegram.org/')){
  if(url==='https://api.telegram.org/bot'+previewToken+'/getMe')return Response.json({ok:true,result:{is_bot:true,username:'preview_only_mock_bot'}});
  if(url==='https://api.telegram.org/bot'+previewToken+'/getWebhookInfo')return Response.json({ok:true,result:{url:'https://vevivo.cc.cd/api/telegram/webhook',pending_update_count:0}});
  throw Error('Preview: Telegram delivery simulated as unavailable');
 }
 return realFetch(input,init);
};
async function seedTelegramPreview(){
 const config={token:previewToken,chat:'123456789',username:'preview_only_mock_bot',webhookSecret:'2'.repeat(64),commands:true};
 const key=await crypto.subtle.importKey('raw',Buffer.from(previewKey,'hex'),{name:'AES-GCM'},false,['encrypt']),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,Buffer.from(JSON.stringify(config)));
 sqlite.prepare("INSERT OR REPLACE INTO studio_settings(key,value) VALUES ('telegram',?)").run(JSON.stringify({iv:Buffer.from(iv).toString('hex'),cipher:Buffer.from(cipher).toString('hex')}));
 sqlite.prepare("INSERT OR REPLACE INTO studio_settings(key,value) VALUES ('telegram_last_inbound',?)").run(JSON.stringify({at:new Date().toISOString(),command:'/ping'}));
 sqlite.prepare("INSERT OR REPLACE INTO notification_log(id,kind,project_id,ok,created_at,error_code,receipt) VALUES ('preview-log','test','',0,?,'Telegram network unavailable',NULL)").run(new Date().toISOString());
}

let workflowProject='';
async function seedWorkflowPreview(){
 if(workflowProject)return;
 const origin='https://vevivo.cc.cd',mutation=(path,cookie,method,body,headers={})=>worker.fetch(new Request(origin+path,{method,headers:{cookie,origin,...(body instanceof Uint8Array?{'Content-Type':'application/octet-stream'}:{'Content-Type':'application/json'}),...headers},body:body instanceof Uint8Array?body:JSON.stringify(body)}),previewEnv);
 const created=await mutation('/api/requests',localClient,'POST',{name:'Тестовый клиент',service:'Многостраничный сайт',details:'Тестовый проект для проверки согласования дизайна',concept:'',budget:'',deadline:''});
 if(!created.ok)throw Error('Preview order failed');workflowProject=(await created.json()).id;
 const path='/api/requests/'+workflowProject;
 await mutation(path,localAdmin,'PATCH',{status:'design',progress:40,agreed_price:850000,agreed_deadline:'2026-12-24'});
 await mutation(path+'/files',localAdmin,'POST',readFileSync('photo-cafe.webp'),{'X-File-Name':'mockup.webp'});
}
const srv=http.createServer(async (req,res)=>{
 const chunks=[];for await(const c of req)chunks.push(c);
 const origin='http://'+req.headers.host;
 // Local QA fixture. These paths belong exclusively to this disposable preview server, never the deployed worker.
 const url=new URL(req.url,origin);
 if(url.pathname==='/__preview/client'){if(url.searchParams.has('workflow'))await seedWorkflowPreview();res.writeHead(303,{'Set-Cookie':localClient+'; Path=/; Secure; HttpOnly; SameSite=Lax','Location':'/account'});res.end();return;}
 if(url.pathname==='/__preview/admin'){if(url.searchParams.has('telegram'))await seedTelegramPreview();if(url.searchParams.has('workflow'))await seedWorkflowPreview();res.writeHead(303,{'Set-Cookie':localAdmin+'; Path=/; Secure; HttpOnly; SameSite=Lax','Location':'/account'});res.end();return;}
 if(url.pathname==='/__preview/mobile'){const width=[320,390,768].includes(Number(url.searchParams.get('width')))?Number(url.searchParams.get('width')):390;const page=url.searchParams.get('account')==='1'?'/account':'/';res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><html><body style="background:#222;text-align:center;margin:12px"><iframe title="Responsive preview" style="width:'+width+'px;height:calc(100vh - 30px);background:#fff;border:0" src="'+page+'"></iframe></body></html>');return;}

 const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(', '):value);
 const body=chunks.length?Buffer.concat(chunks):undefined;
 try{
 const result=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,...(body&&req.method!=='GET'&&req.method!=='HEAD'?{body}:{})}),previewEnv,{waitUntil:p=>p.catch(()=>{})});
 for(const [k,v] of result.headers)if(k!=='set-cookie')res.setHeader(k,v);
 if(result.headers.getSetCookie().length)res.setHeader('set-cookie',result.headers.getSetCookie());
 res.statusCode=result.status;res.end(Buffer.from(await result.arrayBuffer()));
 }catch{res.statusCode=500;res.end('Preview error');}
});
const argPort=process.argv.indexOf('--port');const port=Number(argPort>=0?process.argv[argPort+1]:process.env.PORT||5173);srv.listen(port,'127.0.0.1',()=>console.log('Preview ready: '+port));
