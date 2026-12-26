import assert from 'node:assert/strict';
import {localD1,loadWorker,testSession} from './tests/local-d1.mjs';

const {DB,sqlite}=localD1();
const worker=await loadWorker();
const origin='https://vevivo.cc.cd';
const ownerEmail='owner@example.test';
const owner=testSession(sqlite,'a'.repeat(64),'owner',ownerEmail);
const client=testSession(sqlite,'b'.repeat(64),'client','client@example.test');
const other=testSession(sqlite,'c'.repeat(64),'other','other@example.test');
const blocked=testSession(sqlite,'d'.repeat(64),'blocked','blocked@example.test');
const token='123456789:agent_test_only_abcdefghijklmnop';
const webhook='2'.repeat(64);
const storageKey='1'.repeat(64);
const bot={token,chat:'123456789',username:'preview_studio_bot',webhookSecret:webhook,commands:true};
const importToken='5'.repeat(64);
const env={DB,ADMIN_EMAIL:ownerEmail,STUDIO_STORAGE_KEY:storageKey,STUDIO_LEAD_IMPORT_TOKEN:importToken};
const encryptedKey=await crypto.subtle.importKey('raw',Buffer.from(storageKey,'hex'),'AES-GCM',false,['encrypt']);
const iv=Buffer.alloc(12,3);
const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},encryptedKey,Buffer.from(JSON.stringify(bot)));
sqlite.prepare("INSERT INTO studio_settings(key,value) VALUES ('telegram',?)").run(JSON.stringify({iv:iv.toString('hex'),cipher:Buffer.from(sealed).toString('hex')}));
sqlite.prepare("INSERT INTO pricing(kind,amount) VALUES ('landing',510000) ON CONFLICT(kind) DO UPDATE SET amount=excluded.amount").run();
const tasks=[];
const ctx={waitUntil(task){tasks.push(task);}};
const settle=async ()=>{while(tasks.length)await Promise.all(tasks.splice(0));};
const sent=[];
const day=new Date().toISOString().slice(0,10);
const leadUrl='https://example.com/projects/cafe-site';
const original=globalThis.fetch;
globalThis.fetch=async (url,init)=>{
 const body=JSON.parse(init.body);
 assert.equal(url,'https://api.telegram.org/bot'+token+'/sendMessage');
 assert.equal(String(body.chat_id),bot.chat);
 sent.push(body);
 return Response.json({ok:true,result:{message_id:sent.length,chat:{id:Number(bot.chat)}}});
};

function http(path,cookie='',method='GET',body,environment=env){
 const headers={cookie,origin};
 if(body!==undefined)headers['Content-Type']='application/json';
 return worker.fetch(new Request(origin+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),environment,ctx);
}
function telegram(id,chat,text,secret=webhook){
 return worker.fetch(new Request(origin+'/api/telegram/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-telegram-bot-api-secret-token':secret},
  body:JSON.stringify({update_id:id,message:{chat:{type:'private',id:chat},from:{id:chat,language_code:'ru'},text}})}),env,ctx);
}

function leadsRequest(leads,token=''){
 return worker.fetch(new Request(origin+'/api/leads/import',{method:'POST',headers:{'Content-Type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({leads})}),env,ctx);
}

try{
 assert.equal((await leadsRequest([])).status,403);
 assert.equal((await leadsRequest([],'6'.repeat(64))).status,403);
 assert.equal((await http('/api/admin/agents',client)).status,403);
 assert.equal((await http('/api/assistant')).status,401);
 assert.equal((await (await http('/api/assistant',client,'GET',undefined,{DB})).json()).enabled,true);
 assert.equal((await http('/studio-agents.js')).status,200);
 const msg={id:crypto.randomUUID(),message:'Нужен лендинг для кофейни',locale:'ru'};
 const first=await http('/api/assistant',client,'POST',msg);
 assert.equal(first.status,200);
 assert.match((await first.json()).reply,/Какие разделы/);
 const duplicate=await http('/api/assistant',client,'POST',msg);
 assert.equal(duplicate.status,200);
 assert.equal((await duplicate.json()).messages.length,1);
 assert.deepEqual((await (await http('/api/assistant',other)).json()).messages,[]);
 const link=(await (await http('/api/assistant',client,'POST',{action:'telegram'})).json()).url;
 const payload=new URL(link).searchParams.get('start');
 assert.equal((await telegram(1,456789012,'/start '+payload,'0'.repeat(64))).status,403);
 const linked=await telegram(1,456789012,'/start '+payload);
 assert.match((await linked.json()).text,/Чат привязан/);
 const reused=await telegram(2,567890123,'/start '+payload);
 assert.match((await reused.json()).text,/Ссылка истекла/);
 const tgReply=await telegram(3,456789012,'Нужно меню и форма заявки');
 assert.match((await tgReply.json()).text,/К какому сроку/);
 const quote=await telegram(4,456789012,'До середины января');
 assert.match((await quote.json()).text,/590[\s\u00a0]000 UZS/);
 await settle();
 assert.ok(sent.some(body=>body.text.includes('подготовил ТЗ')));
 const webHistory=await (await http('/api/assistant',client)).json();
 assert.equal(webHistory.telegramLinked,true);
 assert.equal(webHistory.messages[1].question,'Нужно меню и форма заявки');
 const extra={id:crypto.randomUUID(),message:'Добавьте адрес'};
 assert.match((await (await http('/api/assistant',client,'POST',extra)).json()).reply,/Обновил бриф/);
 const corrected=await telegram(30,456789012,'Уберите форму заявки');
 assert.match((await corrected.json()).text,/510[\s\u00a0]000 UZS/);
 const escalated=await telegram(31,456789012,'Можно с менеджером?');
 assert.match((await escalated.json()).text,/специалистом/);
 await settle();
 assert.ok(sent.some(body=>body.text.includes('Клиент попросил связаться со специалистом')));
 assert.match((await (await telegram(5,567890123,'/project')).json()).text,/автоматический помощник/);
 assert.match((await (await telegram(6,567890123,'Хочу лендинг')).json()).text,/Какие разделы/);
 const reverse=(await (await telegram(7,567890123,'/link')).json()).text.split('=')[1];
 assert.equal((await http('/api/assistant',other,'POST',{action:'claim',token:reverse})).status,200);
 assert.equal((await http('/api/assistant',blocked,'POST',{action:'claim',token:reverse})).status,409);
 assert.equal((await (await http('/api/assistant',other)).json()).messages[0].question,'Хочу лендинг');

 const lead={url:leadUrl+'?utm_source=search',published:day,title:'Заказ для кофейни',summary:'Нужен лендинг',reply:'Можем обсудить сайт для кофейни.'};
 const leads=[lead,{...lead,url:'https://localhost.local/project'},{...lead,url:'https://example.com/expired',published:'2000-01-01'}];
 const job=await leadsRequest(leads,importToken);
 assert.equal(job.status,200);
 assert.equal((await job.json()).added,1);
 const repeat=await leadsRequest(leads,importToken);
 assert.equal((await repeat.json()).added,0);
 const unnamed={id:crypto.randomUUID(),message:'Need a website for my shop',locale:'en'};
 const en=await (await http('/api/assistant',blocked,'POST',unnamed)).json();
 assert.match(en.reply,/Which kind/);
 const multi=await (await http('/api/assistant',blocked,'POST',{id:crypto.randomUUID(),message:'multi-page website',locale:'en'})).json();
 assert.match(multi.reply,/How many pages/);
 const dashboard=await (await http('/api/admin/agents',owner)).json();
 assert.equal(dashboard.discovery.ok,true);
 assert.equal(dashboard.leads.length,1);
 assert.equal(dashboard.leads[0].url,leadUrl);
 assert.equal(dashboard.threads.length,3);
 const correctedDraft=dashboard.threads.find(thread=>thread.draft.needsHuman).draft;
 assert.equal(correctedDraft.estimate.total,510000);
 assert.equal(dashboard.leads[0].profile.kind,'landing');

 assert.equal(sent.filter(body=>body.text.includes('Заказ для кофейни')).length,1);
 assert.match((await (await telegram(8,Number(bot.chat),'/leads')).json()).text,/Заказ для кофейни/);
 assert.equal((await http('/api/admin/agents',owner,'PATCH',{id:dashboard.leads[0].id})).status,200);
 assert.deepEqual((await (await http('/api/admin/agents',owner)).json()).leads,[]);
 assert.equal((await http('/api/profile/delete',other,'POST',{confirm:true})).status,200);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM studio_agent_threads WHERE telegram_chat=?').get('567890123').count,0);
 assert.match((await (await telegram(9,456789012,'/forget')).json()).text,/удалена/);
 assert.deepEqual((await (await http('/api/assistant',client)).json()).messages,[]);
 console.log('Studio agents: web and Telegram intake, estimates, one-time linking, private history, keyless processing, authorized lead import, dedupe and removal passed.');
}finally{globalThis.fetch=original;}
