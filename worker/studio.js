// Private studio operations, server-authoritative quotes and device-bound guest sessions.
const SERVICE_NAMES={visit:'Сайт-визитка',landing:'Лендинг',edit:'Правки сайта',multi:'Многостраничный сайт'};
const EXTRA_BY_KIND={visit:['lang','forms','cms','hosting'],landing:['lang','forms','hosting'],multi:['lang','forms','cms','hosting'],edit:['lang','forms','cms']};
const customId=s=>typeof s==='string'&&/^custom_[a-f0-9]{12}$/.test(s);
const GUEST_COOKIE='__Host-vevivo_guest';
async function guestUser(request){const token=cookieValue(request,GUEST_COOKIE);return validToken(token)?{id:'guest:'+await digest(token),guest:true,admin:false,email:''}:null;}
async function startGuest(request,env){
 if(!sameOrigin(request))return error('Origin rejected',403);
 if(await googleUser(request,env)||await guestUser(request))return j({ok:true});
 if(!await rateLimit(env,request,'guest',15,3600))return error('Rate limit',429);
 const resp=j({ok:true});resp.headers.append('Set-Cookie',googleCookie(GUEST_COOKIE,randomToken(),30*86400));return resp;
}
async function rateLimit(env,request,kind,max,seconds){
 // Limit by edge-provided IP; store an expiring pseudonymous hash, not the address.
 const ip=request.headers.get('cf-connecting-ip')||'local';
 const window=Math.floor(Date.now()/1000/seconds)*seconds,key=await digest((env.STUDIO_STORAGE_KEY||'vevivo-limit')+':'+kind+':'+window+':'+ip);
 await env.DB.prepare('DELETE FROM studio_limits WHERE window<?').bind(Math.floor(Date.now()/1000)-172800).run();
 const row=await env.DB.prepare('INSERT INTO studio_limits (key,window,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,window).first();
 return Number(row?.count||1)<=max;
}
async function studioPrices(env){
 const {results}=await env.DB.prepare('SELECT kind, amount FROM pricing').all();
 const prices={...DEFAULT_PRICES};for(const row of results)if(Object.hasOwn(prices,row.kind)&&Number.isInteger(row.amount)&&row.amount>0)prices[row.kind]=row.amount;
 const cfg=await getSetting(env,'public',{});for(const item of cfg.catalog||[])if(customId(item.id)&&Number.isSafeInteger(item.price)&&item.price>0)prices[item.id]=item.price;return prices;
}
async function getSetting(env,key,fallback){const row=await env.DB.prepare('SELECT value FROM studio_settings WHERE key=?').bind(key).first();if(!row)return fallback;try{return JSON.parse(row.value)}catch{return fallback}}
const setSetting=(env,key,value)=>env.DB.prepare('INSERT INTO studio_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,JSON.stringify(value));
async function acquireSettingLease(env,key,ttl=120000){
 const prior=await env.DB.prepare('SELECT value FROM studio_settings WHERE key=?').bind(key).first();
 let state=null;try{state=prior?JSON.parse(prior.value):null;}catch{}
 if(state?.until>Date.now())return null;
 const raw=JSON.stringify({id:randomToken().slice(0,24),until:Date.now()+ttl});
 const result=await env.DB.prepare('INSERT INTO studio_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE studio_settings.value=? RETURNING value').bind(key,raw,prior?.value||'').first();
 return result?raw:null;
}
const releaseSettingLease=(env,key,raw)=>env.DB.prepare('DELETE FROM studio_settings WHERE key=? AND value=?').bind(key,raw).run();
const audit=(env,action,id='')=>env.DB.prepare('INSERT INTO studio_audit(id,action,project_id,created_at) VALUES (?,?,?,?)').bind(crypto.randomUUID(),action,id,new Date().toISOString());
const defaultStudio=()=>({disabledServices:[],disabledExtras:[],disabledDemos:[],telegram:'vevivo_studio',maintenance:false,days:{visit:5,landing:7,multi:14,edit:3},headline:{ru:'',en:'',uz:''},faq:{ru:'',en:'',uz:''},terms:{ru:'',en:'',uz:''},notifyCreated:true,notifyMessage:true,catalog:[],portfolio:[],faqs:[],demoCopy:{},serviceCopy:{}});
async function publicStudio(env){
 const settings={...defaultStudio(),...await getSetting(env,'public',{})};
 const {results}=await env.DB.prepare("SELECT v.rating,v.body,v.created_at,'project' AS kind FROM studio_reviews v JOIN requests r ON r.id=v.request_id LEFT JOIN studio_users u ON u.user_id=r.user_id WHERE v.approved=1 AND COALESCE(u.state,'active')!='blocked' UNION ALL SELECT v.rating,v.body,v.created_at,'site' AS kind FROM studio_public_reviews v LEFT JOIN studio_users u ON u.user_id=v.user_id WHERE v.approved=1 AND COALESCE(u.state,'active')!='blocked' ORDER BY 3 DESC LIMIT 40").all();
 return {...settings,reviews:results};
}
const localized=(obj,max)=>Object.fromEntries(['ru','en','uz'].map(l=>[l,clean(obj?.[l],max)]));
const catalogItem=(entry)=>entry&&customId(entry.id)&&(entry.type==='main'||entry.type==='extra')&&Number.isSafeInteger(entry.price)&&entry.price>=1&&entry.price<=100000000&&clean(entry.name?.ru,85)?{id:entry.id,type:entry.type,name:localized(entry.name,85),description:localized(entry.description,600),price:entry.price,days:Number.isInteger(entry.days)&&entry.days>=1&&entry.days<=365?entry.days:7,enabled:entry.enabled!==false,multi:entry.type==='main'&&entry.multi===true}:null;
const catalogName=(cfg,k)=>SERVICE_NAMES[k]||cfg.catalog.find(x=>x.id===k&&x.type==='main')?.name.ru;
function validateStudio(d){
 const s=defaultStudio();
 for(const [field,values] of [['disabledServices',Object.keys(SERVICE_NAMES)],['disabledExtras',['lang','forms','cms','hosting']],['disabledDemos',['cafe','studio','product']]])if(Array.isArray(d[field]))s[field]=[...new Set(d[field].filter(x=>values.includes(x)))];
 s.telegram=typeof d.telegram==='string'&&/^[a-zA-Z0-9_]{5,32}$/.test(d.telegram.replace(/^@/,''))?d.telegram.replace(/^@/,''):'';
 for(const k of ['maintenance','notifyCreated','notifyMessage'])if(typeof d[k]==='boolean')s[k]=d[k];
 for(const k of Object.keys(s.days))if(Number.isInteger(d.days?.[k])&&d.days[k]>=1&&d.days[k]<=365)s.days[k]=d.days[k];
 for(const field of ['headline','faq','terms'])for(const lang of ['ru','en','uz'])s[field][lang]=clean(d[field]?.[lang],field==='headline'?180:1600);
 s.catalog=Array.isArray(d.catalog)?d.catalog.slice(0,25).map(catalogItem).filter(Boolean):[];
 s.catalog=s.catalog.filter((item,i,all)=>all.findIndex(x=>x.id===item.id)===i);
 s.portfolio=Array.isArray(d.portfolio)?d.portfolio.slice(0,15).filter(x=>clean(x?.name?.ru,100)).map(x=>({name:localized(x.name,100),description:localized(x.description,600),type:x.type==='client'?'client':'own',url:typeof x.url==='string'&&/^https:\/\/[a-z0-9.-]+(?::443)?(?:[/?#][^\s]*)?$/i.test(x.url)&&x.url.length<=300?x.url:''})): [];
 s.faqs=Array.isArray(d.faqs)?d.faqs.slice(0,20).filter(x=>clean(x?.q?.ru,200)&&clean(x?.a?.ru,1000)).map(x=>({q:localized(x.q,200),a:localized(x.a,1000)})):[];
 for(const key of ['cafe','studio','product']){const item=d.demoCopy?.[key];if(item)s.demoCopy[key]={name:localized(item.name,100),description:localized(item.description,500)};}
 for(const key of Object.keys(SERVICE_NAMES)){const item=d.serviceCopy?.[key];if(item)s.serviceCopy[key]={name:localized(item.name,100),description:localized(item.description,500)};}
 return s;
}
function computeEstimate(prices,d,cfg){
 if(!d)return null;
 const custom=cfg.catalog.find(x=>x.id===d.kind&&x.type==='main'&&x.enabled);
 if(!Object.hasOwn(SERVICE_NAMES,d.kind)&&!custom||cfg.disabledServices.includes(d.kind))return null;
 const multi=d.kind==='multi'||(!Object.hasOwn(SERVICE_NAMES,d.kind)&&custom?.multi===true),pages=Number(d.pages),min=multi?2:1,max=multi?100:1;
 if(!Number.isInteger(pages)||pages<min||pages>max||!Array.isArray(d.options)||d.options.length>30)return null;
 const options=[...new Set(d.options)],customExtras=cfg.catalog.filter(x=>x.type==='extra'&&x.enabled);
 const allowed=[...(EXTRA_BY_KIND[d.kind]||EXTRA_BY_KIND.multi),...customExtras.map(x=>x.id)];
 if(options.some(k=>!allowed.includes(k)||cfg.disabledExtras.includes(k)))return null;
 const base=prices[d.kind],pageCost=(pages-min)*prices.page,extras=Object.fromEntries(options.map(k=>[k,prices[k]])),total=base+pageCost+Object.values(extras).reduce((a,b)=>a+b,0);
 if(!Number.isSafeInteger(total)||total>100000000000)return null;
 const optionNames=Object.fromEntries(customExtras.filter(x=>options.includes(x.id)).map(x=>[x.id,x.name]));
 return {kind:d.kind,pages,options,base,pageCost,extras,total,days:custom?.days||cfg.days[d.kind],optionNames,serviceName:custom?.name||cfg.serviceCopy[d.kind]?.name||null};
}
async function incrementMetric(env,kind){await env.DB.prepare('INSERT INTO studio_metrics(day,kind,count) VALUES (?,?,1) ON CONFLICT(day,kind) DO UPDATE SET count=count+1').bind(todayKey(),kind).run();}
async function studioMetrics(env){const {results}=await env.DB.prepare('SELECT kind,SUM(count) AS count FROM studio_metrics WHERE day>=? GROUP BY kind').bind(todayKey(-6)).all();return Object.fromEntries(results.map(x=>[x.kind,Number(x.count)]));}
const limitFile=8*1024*1024;
function fileType(bytes){
 if(bytes[0]===0x25&&bytes[1]===0x50&&bytes[2]===0x44&&bytes[3]===0x46&&bytes[4]===0x2d)return 'application/pdf';
 if(bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return 'image/png';
 if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'image/jpeg';
 if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
 if(bytes[0]===80&&bytes[1]===75&&bytes[2]===3&&bytes[3]===4)return 'application/zip';
 return null;
}
async function filesApi(request,env,user,id,fileId,ctx){
 if(!await availableProject(env,user,id))return error('Not found',404);
 if(!env.BUCKET)return error('File storage unavailable',503);
 if(fileId&&request.method==='GET'){
  const row=await env.DB.prepare('SELECT * FROM studio_files WHERE id=? AND request_id=?').bind(fileId,id).first();if(!row)return error('Not found',404);
  const obj=await env.BUCKET.get('projects/'+id+'/'+row.id);if(!obj)return error('Not found',404);
  if(new URL(request.url).searchParams.get('preview')==='1'&&['image/png','image/jpeg','image/webp'].includes(row.mime))return new Response(obj.body,{headers:{'Content-Type':row.mime,'Content-Disposition':'inline','X-Content-Type-Options':'nosniff','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
  return new Response(obj.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(row.name),'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
 }
 if(!fileId&&request.method==='GET'){const {results}=await env.DB.prepare('SELECT id,name,mime,size,role,kind,created_at FROM studio_files WHERE request_id=? ORDER BY created_at DESC').bind(id).all();return j({files:results});}
 if(!fileId&&request.method==='POST'){
  const length=request.headers.get('content-length');if(length!==null&&Number(length)>limitFile)return error('File too large',413);
  let decodedName='';try{decodedName=decodeURIComponent(request.headers.get('x-file-name')||'');}catch{return error('Invalid filename',400);}
  const name=clean(decodedName,160).replace(/[\\/\x00-\x1f\x7f]/g,'_');
  if(!name||(length!==null&&(!/^\d+$/.test(length)||Number(length)<1)))return error('Invalid file size',400);
  const count=await env.DB.prepare('SELECT COUNT(*) AS total FROM studio_files WHERE request_id=?').bind(id).first();if(Number(count.total)>=12)return error('File limit reached',429);
  if(!await rateLimit(env,request,'upload',25,3600)||!await actorRate(env,user,'upload',15,3600))return error('Upload limit',429);
  const bytes=await readLimitedBytes(request,limitFile);if(bytes.length<1)return error('Invalid file size',400);
  const mime=fileType(bytes),kind=user.admin&&request.headers.get('x-file-kind')==='deliverable'?'deliverable':'reference';
  if(!mime||!({ 'application/pdf':/\.pdf$/i,'image/png':/\.png$/i,'image/jpeg':/\.jpe?g$/i,'image/webp':/\.webp$/i,'application/zip':/\.zip$/i }[mime]?.test(name))||mime==='application/zip'&&kind!=='deliverable')return error('Unsupported file',400);
  const file=crypto.randomUUID(),eventId=crypto.randomUUID(),key='projects/'+id+'/'+file,now=new Date().toISOString();await env.BUCKET.put(key,bytes);
  let queued=false;
  try{const statements=[env.DB.prepare('INSERT INTO studio_files(id,request_id,name,mime,size,role,kind,created_at) VALUES (?,?,?,?,?,?,?,?)').bind(file,id,name,mime,bytes.length,eventRole(user),kind,now),eventInsert(env.DB,id,'message',eventRole(user),'Файл: '+name,null,null,now,eventId),env.DB.prepare('UPDATE requests SET updated_at=? WHERE id=?').bind(now,id)];
   if(!user.admin)statements.push(telegramEventInsert(env,'message',id,eventId,now));
   const results=await env.DB.batch(statements);queued=!user.admin&&!!results.at(-1)?.meta?.changes;
  }catch(e){await env.BUCKET.delete(key);throw e;}
  if(queued)await notifyStudio(env,ctx,eventId);await activity(env,user,'file.upload',id).catch(()=>{});return j({id:file},201);
 }
 return error('Method not allowed',405);
}
async function secretKey(env){if(!validToken(env.STUDIO_STORAGE_KEY))throw Error('Storage key not set');return crypto.subtle.importKey('raw',hexBytes(env.STUDIO_STORAGE_KEY),'AES-GCM',false,['encrypt','decrypt']);}
async function encryptSetting(env,object){const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await secretKey(env),encoder.encode(JSON.stringify(object)));return {iv:hex(iv),cipher:hex(new Uint8Array(data))};}
async function decryptSetting(env,object){if(!object)return null;try{return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:hexBytes(object.iv)},await secretKey(env),hexBytes(object.cipher))))}catch{return null}}
const TELEGRAM_WEBHOOK=SITE_ORIGIN+'/api/telegram/webhook';
const telegramMenu=[
 {command:'start',description:'Меню Vevivo Studio'},
 {command:'status',description:'Новые заявки и непрочитанные сообщения'},
 {command:'inbox',description:'Новые события и очередь уведомлений'},
 {command:'alerts',description:'Ожидающие уведомления и ссылки на заявки'},
 {command:'site',description:'Открыть сайт'},
 {command:'admin',description:'Открыть панель управления'},
 {command:'ping',description:'Проверить связь с сайтом'},
 {command:'help',description:'Доступные команды'}
];
const publicTelegramMenu=[
 {command:'start',description:'Vevivo Studio'},
 {command:'site',description:'Открыть сайт и отправить заявку'},
 {command:'help',description:'Как связаться со студией'},
 {command:'ping',description:'Проверить связь и привязку'}
];
const telegramErrors=new Set(['Invalid bot token','Telegram webhook conflict','Telegram rate limit','Telegram bot blocked','Telegram chat unavailable','Telegram request rejected','Telegram network unavailable','Telegram timeout','Telegram service unavailable','Telegram invalid receipt','Telegram unavailable']);
const safeTelegramError=e=>telegramErrors.has(e?.message)?e.message:'Telegram unavailable';
const botToken=t=>typeof t==='string'&&/^\d{5,16}:[A-Za-z0-9_-]{20,100}$/.test(t);
async function telegramConfig(env){
 if(telegramReady(env))return {token:env.TELEGRAM_BOT_TOKEN,chat:env.TELEGRAM_CHAT_ID,username:'',source:'environment'};
 return decryptSetting(env,await getSetting(env,'telegram',null));
}
async function telegramCall(token,method,body,timeout=22000){
 if(!botToken(token))throw Error('Invalid bot token');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  let res;
  try{res=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:controller.signal});}
  catch{throw Error(controller.signal.aborted?'Telegram timeout':'Telegram network unavailable');}
  if(res.status>=300&&res.status<400)throw Error('Telegram unavailable');
  const data=await res.json().catch(()=>null);
  if(controller.signal.aborted)throw Error('Telegram timeout');
  if(!res.ok||data?.ok!==true){
   const code=Number(data?.error_code||res.status),desc=typeof data?.description==='string'?data.description.toLowerCase():'';
   const fault=Error(code===401||code===404?'Invalid bot token':code===409?'Telegram webhook conflict':code===429?'Telegram rate limit':code===403&&/blocked|deactivated/.test(desc)?'Telegram bot blocked':code===403||code===400&&/chat not found|chat_id|can't initiate|cannot initiate/.test(desc)?'Telegram chat unavailable':code>=500?'Telegram service unavailable':code===400?'Telegram request rejected':'Telegram unavailable');
   if(code===429)fault.retryAfter=Math.min(86400,Math.max(1,Number(data?.parameters?.retry_after)||60));
   throw fault;
  }
  return data.result;
 }finally{clearTimeout(timer);}
}
const telegramLink=id=>SITE_ORIGIN+'/account'+(projectUuid(id)?'?project='+id:'');
function telegramMessage(chat,text,id){
 return {chat_id:chat,text,link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:[[{text:'Открыть кабинет',url:telegramLink(id)}]]}};
}
// Persist delivery attempts; no Telegram response is treated as a confirmed receipt.
async function telegramSend(cfg,body,timeout=22000){
 let result;
 try{result=await telegramCall(cfg.token,'sendMessage',body,timeout);}
 catch(e){
  // Retry only a definitive rejection of optional formatting, never an ambiguous timeout.
  if(e.message!=='Telegram request rejected'||(!body.reply_markup&&!body.link_preview_options))throw e;
  result=await telegramCall(cfg.token,'sendMessage',{chat_id:body.chat_id,text:body.text},timeout);
 }
 if(!Number.isSafeInteger(result?.message_id)||result.message_id<1||String(result.chat?.id)!==String(body.chat_id))throw Error('Telegram invalid receipt');
 return result.message_id;
}
async function logTelegramDelivery(env,kind,id,ok,reason='',receipt=null){
 await env.DB.prepare('INSERT INTO notification_log(id,kind,project_id,ok,created_at,error_code,receipt) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),kind,id,ok?1:0,new Date().toISOString(),reason,receipt).run();
 if(!ok)console.warn('telegram: '+kind+' '+reason);
}
async function telegramQueueSummary(env){
 const r=await env.DB.prepare("SELECT COUNT(*) AS pending,SUM(CASE WHEN kind='created' THEN 1 ELSE 0 END) AS created,SUM(CASE WHEN kind='message' THEN 1 ELSE 0 END) AS messages,SUM(CASE WHEN state='failed' THEN 1 ELSE 0 END) AS failed,SUM(CASE WHEN attempts>=4 THEN 1 ELSE 0 END) AS exhausted FROM telegram_outbox WHERE state!='sent'").first();
 return {pending:Number(r?.pending||0),created:Number(r?.created||0),messages:Number(r?.messages||0),failed:Number(r?.failed||0),exhausted:Number(r?.exhausted||0)};
}
// Same transaction and stable ID as the project event. No queue gap and no
// notification for a duplicate submission. The encrypted config remains server-side.
function telegramEventInsert(env,kind,projectId,eventId,createdAt){
 const flag=kind==='created'?'$.notifyCreated':'$.notifyMessage';
 return env.DB.prepare("INSERT OR IGNORE INTO telegram_outbox(id,kind,project_id,created_at) SELECT ?,?,?,? WHERE (?=1 OR EXISTS(SELECT 1 FROM studio_settings WHERE key='telegram')) AND COALESCE((SELECT json_extract(value,?) FROM studio_settings WHERE key='public'),1)=1").bind(eventId,kind,projectId,createdAt,telegramReady(env)?1:0,flag);
}
function eventAlert(cfg,kind,id,eventId,test=false){
 const title=kind==='created'?'📩 Новая заявка':'💬 Новое сообщение от клиента';
 const text=(test?'ТЕСТ • ':'')+title+'\nVevivo Studio\n'+(test?'Проверка доставки. Реальная заявка или переписка не создаётся.\n':'')+telegramLink(id)+'\nID: '+eventId.slice(0,8);
 return telegramMessage(cfg.chat,text,id);
}
async function telegramThrottle(env,error){
 if(error?.retryAfter){
  const until=Date.now()+error.retryAfter*1000;
  await env.DB.prepare("INSERT INTO studio_settings(key,value) VALUES ('telegram_throttle',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(json_extract(studio_settings.value,'$.until'),0)<?").bind(JSON.stringify({until}),until).run();
  return until;
 }
 return 0;
}
async function telegramPaused(env){return Number((await getSetting(env,'telegram_throttle',{})).until||0)>Date.now();}
async function deliverStudioNotification(env,entry='',manual=false,timeout=22000){
 const cfg=await telegramConfig(env);if(!cfg?.chat)return {sent:false};
 if(await telegramPaused(env))return {sent:false,reason:'Telegram rate limit'};
 const now=Date.now(),settings={...defaultStudio(),...await getSetting(env,'public',{})};
 // One entry per invocation; timeouts may be ambiguous, so retry at most four times
 // automatically on later site activity. A manual retry can resume a failed entry.
 const filters="state!='sent' AND (state!='sending' OR next_attempt<=?) AND (?=1 OR (attempts<4 AND next_attempt<=?)) AND ((kind='created' AND ?=1) OR (kind='message' AND ?=1))";
 const row=await env.DB.prepare("UPDATE telegram_outbox SET state='sending',attempts=attempts+1,next_attempt=? WHERE id=(SELECT id FROM telegram_outbox WHERE "+filters+" AND (?='' OR id=?) ORDER BY created_at LIMIT 1) RETURNING id,kind,project_id,attempts").bind(now+60000,now,manual?1:0,now,settings.notifyCreated?1:0,settings.notifyMessage?1:0,entry,entry).first();
 if(!row)return {sent:false};
 const kind=row.kind,id=row.project_id;
 let receipt=null,reason='',throttle=0;
 try{
  receipt=await telegramSend(cfg,eventAlert(cfg,kind,id,row.id),timeout);
 }catch(e){reason=safeTelegramError(e);throttle=await telegramThrottle(env,e);}
 const ok=receipt!==null;
 const terminal=['Invalid bot token','Telegram bot blocked','Telegram chat unavailable'].includes(reason);
 await env.DB.batch([
  env.DB.prepare("UPDATE telegram_outbox SET state=?,next_attempt=?,error_code=?,receipt=?,attempts=CASE WHEN ?=1 THEN MAX(attempts,4) ELSE attempts END WHERE id=? AND state='sending' AND attempts=?").bind(ok?'sent':'failed',ok?0:Math.max(throttle,Date.now()+Math.min(15,Math.pow(2,row.attempts-1))*60000),reason,receipt,terminal?1:0,row.id,row.attempts),
  env.DB.prepare("INSERT INTO notification_log(id,kind,project_id,ok,created_at,error_code,receipt) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM telegram_outbox WHERE id=? AND state=?)").bind(crypto.randomUUID(),kind,id,ok?1:0,new Date().toISOString(),reason,receipt,row.id,ok?'sent':'failed')
 ]);
 if(!ok)console.warn('telegram: '+kind+' '+reason);
 await env.DB.prepare("DELETE FROM telegram_outbox WHERE state='sent' AND created_at<?").bind(new Date(Date.now()-30*86400000).toISOString()).run();
 return {sent:ok,reason};
}
// Retry due entries on normal site traffic or on an admin dashboard visit.
async function maybeRetryTelegram(env){
 const now=Date.now();
 if(await telegramPaused(env))return;
 if(!await env.DB.prepare("SELECT id FROM telegram_outbox WHERE state!='sent' AND attempts<4 AND next_attempt<=? LIMIT 1").bind(now).first())return;
 const window=Math.floor(now/60000)*60,key=await digest('telegram-outbox-retry:'+window);
 const lock=await env.DB.prepare("INSERT INTO studio_limits(key,window,count) VALUES (?, ?, 1) ON CONFLICT(key) DO NOTHING").bind(key,window).run();
 if(lock.meta?.changes){for(let i=0;i<2;i++){const result=await deliverStudioNotification(env);if(!result.sent)break;}}
}
// Only a dedicated bot may be attached. Do not replace another service's webhook.
async function enableTelegramCommands(env,cfg){
 if(!cfg?.chat||cfg.source==='environment')return false;
 const current=await telegramCall(cfg.token,'getWebhookInfo',{});
 if(current?.url&&current.url!==TELEGRAM_WEBHOOK)throw Error('Telegram webhook conflict');
 const secret=validToken(cfg.webhookSecret)?cfg.webhookSecret:randomToken();
 const next={...cfg,webhookSecret:secret,commands:false};
 await setSetting(env,'telegram',await encryptSetting(env,next)).run();
 // Outgoing alerts continue working even if Telegram cannot reach the webhook.
 await telegramCall(cfg.token,'setWebhook',{url:TELEGRAM_WEBHOOK,secret_token:secret,allowed_updates:['message'],max_connections:2});
 await setSetting(env,'telegram',await encryptSetting(env,{...next,commands:true})).run();
 await setTelegramMenus(cfg);
 return true;
}
async function setTelegramMenus(cfg,oldChat=''){
 // Public menu has no administrative commands. Previous recipient loses private command hints.
 const calls=[telegramCall(cfg.token,'setMyCommands',{commands:publicTelegramMenu,scope:{type:'default'}}),telegramCall(cfg.token,'setMyCommands',{commands:telegramMenu,scope:{type:'chat',chat_id:cfg.chat}})];
 if(oldChat&&oldChat!==cfg.chat)calls.push(telegramCall(cfg.token,'deleteMyCommands',{scope:{type:'chat',chat_id:oldChat}}));
 await Promise.allSettled(calls);
}
function publicBotMessage(chat,restricted=false){
 return {chat_id:chat,text:(restricted?'Административные команды доступны только привязанному аккаунту.\n\n':'')+'Добро пожаловать в Vevivo Studio! Создаём сайты для бизнеса. Посмотрите примеры, рассчитайте стоимость или оставьте заявку на сайте.',link_preview_options:{is_disabled:true},reply_markup:{inline_keyboard:[[{text:'Сайт Vevivo',url:SITE_ORIGIN+'/'}],[{text:'Рассчитать стоимость',url:SITE_ORIGIN+'/#calculator'}],[{text:'Оставить заявку',url:SITE_ORIGIN+'/#contact'}]]}};
}
async function publicTelegramRate(env,cfg,chat,owner=false,agent=false){
 const window=Math.floor(Date.now()/60000)*60;
 for(const [suffix,max] of (owner?[['owner:'+chat,40]]:[[agent?'intake:'+chat:'public:'+chat,agent?10:5],['public:all',60]])){
  const key=await digest(cfg.webhookSecret+':'+window+':'+suffix);
  const row=await env.DB.prepare('INSERT INTO studio_limits(key,window,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,window).first();
  if(Number(row?.count||1)>max)return false;
 }
 return true;
}
async function rebindPending(env){
 const row=await env.DB.prepare("SELECT value FROM studio_settings WHERE key='telegram_rebind'").first();
 if(!row)return null;let state;try{state=await decryptSetting(env,JSON.parse(row.value));}catch{return null;}
 return state&&state.expires>Date.now()?{state,raw:row.value}:null;
}
async function acceptRebind(env,cfg,chat,code){
 const pending=await rebindPending(env);
 if(!pending||pending.state.code!==code||pending.state.secret!==cfg.webhookSecret)return null;
 const p=pending.state;
 if(p.candidate&&p.candidate!==chat)return {chat_id:chat,text:'Эта ссылка уже использована. Создайте новую ссылку в админ-панели.'};
 if(!p.candidate){
  const pin=String(100000+(crypto.getRandomValues(new Uint32Array(1))[0]%900000));
  const next={...p,candidate:chat,pin,attempts:0};
  const encrypted=JSON.stringify(await encryptSetting(env,next));
  const updated=await env.DB.prepare("UPDATE studio_settings SET value=? WHERE key='telegram_rebind' AND value=?").bind(encrypted,pending.raw).run();
  if(!updated.meta?.changes)return {chat_id:chat,text:'Ссылка уже обработана. Откройте её повторно.'};
  p.pin=pin;
 }
 return {chat_id:chat,text:'Vevivo Studio: код смены получателя '+p.pin+'\nВведите этот код только в своей админ-панели. До подтверждения уведомления остаются на прежнем аккаунте.'};
}
async function telegramAlertDigest(env,chat){
 const queue=await telegramQueueSummary(env);
 const {results}=await env.DB.prepare("SELECT kind,project_id,created_at FROM telegram_outbox WHERE state!='sent' AND EXISTS(SELECT 1 FROM requests r WHERE r.id=telegram_outbox.project_id) ORDER BY created_at DESC LIMIT 5").all();
 const body=telegramMessage(chat,'Ожидают отправки в Telegram: '+queue.pending+'\n'+(results.length?'Последние события в очереди. Нажмите на нужную заявку.':'Очередь пуста.')+'\nПроверить автоматическую отправку можно в админ-панели.');
 if(results.length)body.reply_markup.inline_keyboard.unshift(...results.map((r,i)=>[{text:(i+1)+'. '+(r.kind==='created'?'Новая заявка':'Новое сообщение'),url:telegramLink(r.project_id)}]));
 return body;
}
async function telegramWebhook(request,env,ctx){
 if(request.method!=='POST')return error('Method not allowed',405);
 if(!await rateLimit(env,request,'telegram-webhook',240,60))return error('Too many requests',429);
 const cfg=await telegramConfig(env),supplied=request.headers.get('x-telegram-bot-api-secret-token')||'';
 if(!cfg?.chat||!validToken(cfg.webhookSecret)||!validToken(supplied))return error('Forbidden',403);
 let diff=0;for(let i=0;i<64;i++)diff|=cfg.webhookSecret.charCodeAt(i)^supplied.charCodeAt(i);
 if(diff)return error('Forbidden',403);
 const update=await readJson(request,32000),msg=update.message,chat=String(msg?.chat?.id||'');
 if(!Number.isSafeInteger(update.update_id)||!msg||msg.chat?.type!=='private'||!/^\d{1,20}$/.test(chat)||String(msg.from?.id)!==chat||msg.from?.is_bot||typeof msg.text!=='string')return j({ok:true});
 const parts=msg.text.trim().split(/\s+/),command=parts[0].split('@')[0];
 const owner=chat===cfg.chat;
 const knownCommand=[...publicTelegramMenu,...telegramMenu].some(x=>'/'+x.command===command);
 const agentEnabled=agentConfigured(env);
 const agentCommand=['/project','/link','/forget','/leads'].includes(command);
 const agentMessage=agentEnabled&&(!command.startsWith('/')||agentCommand||command==='/start'&&/^ag_[a-f0-9]{40}$/.test(parts[1]||''));
 if(!knownCommand&&!agentMessage)return j({ok:true});
 const key=await digest(cfg.webhookSecret+':'+update.update_id);
 const now=new Date().toISOString(),insert=await env.DB.prepare('INSERT OR IGNORE INTO studio_telegram_updates(id,created_at) VALUES (?,?)').bind(key,now).run();
 if(!insert.meta?.changes)return j({ok:true});
 try{
  if(!await publicTelegramRate(env,cfg,chat,owner,agentMessage)){
   if(agentMessage)return j({method:'sendMessage',chat_id:chat,text:agentLocales[agentLanguage(msg.from?.language_code)].limit});
   return j({ok:true});
  }
  if(owner)await setSetting(env,'telegram_last_inbound',{at:now,command}).run();
  // Use Telegram's documented webhook response to reply directly without a second HTTP request.
  let reply=agentMessage?await agentTelegramReply(env,ctx,msg,cfg,command,parts,update.update_id):null;
  if(!reply&&!knownCommand)return j({ok:true});
  if(command==='/start'&&/^rb_[0-9a-f]{24}$/.test(parts[1]||''))reply=await acceptRebind(env,cfg,chat,parts[1]);
  if(!reply){
   if(!owner){
    reply=publicBotMessage(chat,!publicTelegramMenu.some(x=>'/'+x.command===command));
    if(command==='/ping')reply.text='Связь с сайтом работает. Этот Telegram-аккаунт не является получателем уведомлений студии. Если вы владелец, откройте кабинет и выберите «Сменить получателя уведомлений».';
    if(command==='/help')reply.text='Чтобы заказать сайт, откройте страницу студии, выберите услугу и оставьте заявку. /site - сайт, /ping - проверка связи.';
    if(agentEnabled&&['/start','/help','/site'].includes(command))reply.text+='\n\n/project — обсудить проект с помощником.';
   }else if(command==='/site'){
    reply=publicBotMessage(chat);
   }else if(command==='/alerts'){
    reply=await telegramAlertDigest(env,chat);if(ctx?.waitUntil)ctx.waitUntil(maybeRetryTelegram(env).catch(()=>{}));
   }else{
    let message='Vevivo Studio\n\n/start или /help - меню команд\n/status - новые заявки и непрочитанные уведомления\n/admin - открыть кабинет\n/ping - проверить связь\n/inbox - новые события и очередь\n/alerts - ожидающие уведомления и ссылки\n/site - открыть сайт';
    if(agentEnabled&&['/start','/help'].includes(command))message+='\n/leads — найденные заказы';
    if(command==='/ping')message='Vevivo Studio: связь с сайтом работает. Этот чат подтверждён как получатель уведомлений. Автоматическая отправка проверяется отдельно в админ-панели.';
    if(command==='/admin')message='Панель управления Vevivo Studio. Для входа потребуется аккаунт администратора.';
    if(command==='/status'||command==='/inbox'){
     const counts=await env.DB.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN status='new' THEN 1 ELSE 0 END) AS fresh,SUM(CASE WHEN status IN ('review','design','development') THEN 1 ELSE 0 END) AS active FROM requests").first();
     const unread=await env.DB.prepare("SELECT COUNT(*) AS total FROM project_events WHERE actor_role='client' AND seen=0").first();
     const queue=await telegramQueueSummary(env);
     message='Vevivo Studio\nНовые заявки: '+Number(counts?.fresh||0)+'\nВ работе: '+Number(counts?.active||0)+'\nВсего заявок: '+Number(counts?.total||0)+'\nНепрочитанные уведомления: '+Number(unread?.total||0)+'\nОжидают отправки в Telegram: '+queue.pending;
    }
    reply=telegramMessage(chat,message);
    if(command==='/start'||command==='/help')reply.reply_markup={keyboard:[[{text:'/status'},{text:'/inbox'}],[{text:'/alerts'},{text:'/ping'}],[{text:'/admin'},{text:'/site'}]],resize_keyboard:true,is_persistent:true};
   }
  }
  await env.DB.prepare('DELETE FROM studio_telegram_updates WHERE created_at<?').bind(new Date(Date.now()-7*86400000).toISOString()).run();
  return j({method:'sendMessage',...reply});
 }catch{
  await env.DB.prepare('DELETE FROM studio_telegram_updates WHERE id=?').bind(key).run();
  return error('Retry later',503);
 }
}
async function telegramAdmin(request,env,ctx){
 if(request.method==='GET'){
  const cfg=await telegramConfig(env),pending=await decryptSetting(env,await getSetting(env,'telegram_pending',null)),last=await env.DB.prepare('SELECT kind,ok,created_at,error_code,receipt FROM notification_log WHERE created_at>=? ORDER BY created_at DESC LIMIT 1').bind(cfg?.recipientSince||'').first();
  const rebind=await rebindPending(env);
  const settings={...defaultStudio(),...await getSetting(env,'public',{})},queue=await telegramQueueSummary(env),inbound=await getSetting(env,'telegram_last_inbound',null);
  const confirmed=await env.DB.prepare('SELECT created_at,receipt FROM notification_log WHERE ok=1 AND receipt IS NOT NULL AND created_at>=? ORDER BY created_at DESC LIMIT 1').bind(cfg?.recipientSince||'').first();
  const eventReceipts={};
  for(const kind of ['created','message'])eventReceipts[kind]=await env.DB.prepare("SELECT created_at,receipt FROM notification_log WHERE kind=? AND ok=1 AND receipt IS NOT NULL AND created_at>=? ORDER BY created_at DESC LIMIT 1").bind(kind,cfg?.recipientSince||'').first();
  return j({queue,confirmed,eventReceipts,inbound:inbound?.at||null,paused:await telegramPaused(env),notifyCreated:settings.notifyCreated,notifyMessage:settings.notifyMessage,configured:!!cfg?.chat,commands:!!cfg?.commands,source:cfg?.source||'panel',username:cfg?.username||'',pairing:pending&&pending.expires>Date.now()?{username:pending.username,code:pending.code}:null,rebind:cfg?.chat&&rebind?{username:cfg.username,code:rebind.state.code,ready:!!rebind.state.candidate}:null,last});
 }
 if(request.method!=='POST')return error('Method not allowed',405);
 const d=await readJson(request);
 const exclusive=['start','finish','commands','rebind_start','rebind_confirm','rebind_cancel','disconnect'].includes(d.action);
 if(!exclusive)return telegramAdminAction(request,env,ctx,d);
 const lease=await acquireSettingLease(env,'telegram_action_lock');
 if(!lease)return error('Telegram busy',409);
 try{return await telegramAdminAction(request,env,ctx,d);}
 finally{await releaseSettingLease(env,'telegram_action_lock',lease);}
}
async function telegramAdminAction(request,env,ctx,d){
 if(d.action==='start'){
  const token=clean(d.token,150);if(!botToken(token))return error('Invalid bot token',400);
  if(!validToken(env.STUDIO_STORAGE_KEY))return error('Secure storage not configured',503);
  if((await telegramConfig(env))?.chat)return error('Bot already connected',409);
  try{
   const bot=await telegramCall(token,'getMe',{});if(!bot.is_bot||!bot.username)return error('Invalid bot token',400);
   const info=await telegramCall(token,'getWebhookInfo',{});if(info?.url&&info.url!==TELEGRAM_WEBHOOK)return error('Telegram webhook conflict',409);
   if(info?.url===TELEGRAM_WEBHOOK)await telegramCall(token,'deleteWebhook',{drop_pending_updates:false});
   const pending={token,username:bot.username,code:randomToken().slice(0,24),expires:Date.now()+15*60000};
   await env.DB.batch([setSetting(env,'telegram_pending',await encryptSetting(env,pending)),audit(env,'telegram.pair')]);return j({username:pending.username,code:pending.code});
  }catch(e){return error(safeTelegramError(e),400);}
 }
 if(d.action==='finish'){
  const pending=await decryptSetting(env,await getSetting(env,'telegram_pending',null));if(!pending||pending.expires<Date.now())return error('Pairing expired',400);
  if((await telegramConfig(env))?.chat)return error('Bot already connected',409);
  try{
   // Consume older batches only for this dedicated bot. Look for the exact private Start code.
   let offset=undefined,match=null;
   for(let i=0;i<3&&!match;i++){
    const updates=await telegramCall(pending.token,'getUpdates',{limit:100,timeout:0,allowed_updates:['message'],...(offset===undefined?{}:{offset})});
    match=updates.find(u=>u.message?.chat?.type==='private'&&u.message?.text==='/start '+pending.code&&u.message.from?.id===u.message.chat.id&&!u.message.from.is_bot);
    if(match||updates.length<100)break;offset=updates.at(-1).update_id+1;
   }
   if(!match)return error('Pairing message not found',404);
   const chat=String(match.message.chat.id);if(!/^\d{1,20}$/.test(chat))return error('Invalid private chat',400);
   const recipientSince=new Date().toISOString();let receipt=null,sendReason='';try{receipt=await telegramSend({token:pending.token},telegramMessage(chat,'Vevivo Studio: уведомления подключены.'));}catch(e){sendReason=safeTelegramError(e);await telegramThrottle(env,e);}
   await logTelegramDelivery(env,'pair','',receipt!==null,sendReason,receipt);
   const cfg={token:pending.token,chat,username:pending.username,recipientSince};
   await env.DB.batch([setSetting(env,'telegram',await encryptSetting(env,cfg)),env.DB.prepare("DELETE FROM studio_settings WHERE key='telegram_pending'"),audit(env,'telegram.connected')]);
   const commands=await enableTelegramCommands(env,cfg).catch(()=>false);
   return j({ok:true,commands,deliveryConfirmed:receipt!==null,reason:sendReason});
  }catch(e){return error(safeTelegramError(e),400);}
 }
 if(d.action==='commands'){
  const cfg=await telegramConfig(env);if(!cfg?.chat)return error('Not configured',400);
  if(cfg.source==='environment')return error('Environment configuration',409);
  try{await enableTelegramCommands(env,cfg);return j({ok:true,commands:true});}catch(e){return error(safeTelegramError(e),503);}
 }
 if(d.action==='diagnose'){
  const cfg=await telegramConfig(env);if(!cfg?.chat)return error('Not configured',400);
  try{
   const [bot,info]=await Promise.allSettled([telegramCall(cfg.token,'getMe',{}),telegramCall(cfg.token,'getWebhookInfo',{})]);
   const hook=info.status==='fulfilled'?info.value:null,lastError=String(hook?.last_error_message||'');
   const issue=/timeout|timed out/i.test(lastError)?'timeout':/ssl|certificate/i.test(lastError)?'tls':/403|forbidden|401/i.test(lastError)?'forbidden':lastError?'response':'';
   const inbound=await getSetting(env,'telegram_last_inbound',null);
   const confirmed=await env.DB.prepare('SELECT created_at,receipt FROM notification_log WHERE ok=1 AND receipt IS NOT NULL AND created_at>=? ORDER BY created_at DESC LIMIT 1').bind(cfg?.recipientSince||'').first();
   const last=await env.DB.prepare('SELECT error_code,ok,created_at FROM notification_log WHERE created_at>=? ORDER BY created_at DESC LIMIT 1').bind(cfg?.recipientSince||'').first();
   return j({ok:true,username:bot.status==='fulfilled'?bot.value?.username||cfg.username:cfg.username,api:bot.status==='fulfilled'?'reachable':safeTelegramError(bot.reason),webhook:hook?(hook.url===TELEGRAM_WEBHOOK?'connected':hook.url?'other':'missing'):'unknown',webhookError:info.status==='rejected'?safeTelegramError(info.reason):'',pending:hook?Math.max(0,Number(hook.pending_update_count)||0):null,issue,inbound:inbound?.at||null,confirmed,last,queue:await telegramQueueSummary(env)});
  }catch(e){return error(safeTelegramError(e),503);}
 }
 if(d.action==='rebind_start'){
  let cfg=await telegramConfig(env);if(!cfg?.chat)return error('Not configured',400);
  if(cfg.source==='environment')return error('Environment configuration',409);
  try{
   if(!cfg.commands||!validToken(cfg.webhookSecret)){await enableTelegramCommands(env,cfg);cfg=await telegramConfig(env);}
   const code='rb_'+randomToken().slice(0,24);
   await setSetting(env,'telegram_rebind',await encryptSetting(env,{code,secret:cfg.webhookSecret,expires:Date.now()+15*60000,candidate:'',pin:'',attempts:0})).run();
   return j({ok:true,username:cfg.username,code});
  }catch(e){return error(safeTelegramError(e),503);}
 }
 if(d.action==='rebind_confirm'){
  const cfg=await telegramConfig(env),pending=await rebindPending(env);
  if(!cfg?.chat||!pending||pending.state.secret!==cfg.webhookSecret)return error('Pairing expired',400);
  const p=pending.state;
  if(!p.candidate)return error('Pairing message not found',404);
  if(p.attempts>=5)return error('Pairing expired',400);
  if(!/^\d{6}$/.test(d.pin||'')||d.pin!==p.pin){
   const next={...p,attempts:p.attempts+1},encrypted=JSON.stringify(await encryptSetting(env,next));
   await env.DB.prepare("UPDATE studio_settings SET value=? WHERE key='telegram_rebind' AND value=?").bind(encrypted,pending.raw).run();
   return error('Invalid recipient code',400);
  }
  try{
   // The signed private webhook and PIN prove control of the new chat.
   // Outbound API reachability must not prevent switching a verified recipient.
   const next={...cfg,chat:p.candidate,recipientSince:new Date().toISOString()};
   const encrypted=JSON.stringify(await encryptSetting(env,next));
   const changed=await env.DB.batch([
    env.DB.prepare("UPDATE studio_settings SET value=? WHERE key='telegram' AND EXISTS(SELECT 1 FROM studio_settings WHERE key='telegram_rebind' AND value=?)").bind(encrypted,pending.raw),
    env.DB.prepare("DELETE FROM studio_settings WHERE key='telegram_rebind' AND value=?").bind(pending.raw)
   ]);
   if(!changed[0].meta?.changes)return error('Pairing expired',409);
   await env.DB.batch([audit(env,'telegram.recipient.changed'),setSetting(env,'telegram_last_inbound',{at:new Date().toISOString(),command:'/start'}),env.DB.prepare("UPDATE telegram_outbox SET state='pending',attempts=0,next_attempt=0 WHERE state='failed' AND error_code IN ('Telegram bot blocked','Telegram chat unavailable')")]);
   if(ctx?.waitUntil){ctx.waitUntil(setTelegramMenus(next,cfg.chat).catch(()=>{}));ctx.waitUntil(maybeRetryTelegram(env).catch(()=>{}));}
   return j({ok:true,verified:true});
  }catch(e){return error(safeTelegramError(e),503);}
 }
 if(d.action==='rebind_cancel'){await env.DB.prepare("DELETE FROM studio_settings WHERE key='telegram_rebind'").run();return j({ok:true});}
 if(d.action==='retry'){
  if(!await rateLimit(env,request,'telegram-retry',3,60))return error('Telegram rate limit',429);
  const result=await deliverStudioNotification(env,'',true);
  return j({ok:result.sent,reason:result.reason||'',queue:await telegramQueueSummary(env)});
 }
 if(d.action==='test_events'){
  const cfg=await telegramConfig(env);if(!cfg?.chat)return error('Not configured',400);
  if(!await rateLimit(env,request,'telegram-test',3,60))return error('Telegram rate limit',429);
  const results=[];
  for(const kind of ['created','message']){
   const ref=crypto.randomUUID(),record={kind,ref:ref.slice(0,8),ok:false,receipt:null,reason:''};
   if(await telegramPaused(env))record.reason='Telegram rate limit';
   else {
    try{record.receipt=await telegramSend(cfg,eventAlert(cfg,kind,'',ref,true),8000);record.ok=true;}
    catch(e){record.reason=safeTelegramError(e);await telegramThrottle(env,e);}
    await logTelegramDelivery(env,'test_'+kind,'',record.ok,record.reason,record.receipt);
   }
   results.push(record);
  }
  return j({ok:results.every(x=>x.ok),results});
 }
 if(d.action==='enable_alerts'){
  // Update only the notification switches; the rest of the studio settings are untouched.
  if(!(await telegramConfig(env))?.chat)return error('Not configured',400);
  await env.DB.batch([
   env.DB.prepare("INSERT INTO studio_settings(key,value) VALUES ('public',?) ON CONFLICT(key) DO UPDATE SET value=json_set(studio_settings.value,'$.notifyCreated',json('true'),'$.notifyMessage',json('true'))").bind(JSON.stringify(defaultStudio())),
   audit(env,'telegram.alerts.enabled')
  ]);return j({ok:true});
 }
 if(d.action==='test'){
  const cfg=await telegramConfig(env);if(!cfg?.chat)return error('Not configured',400);
  if(!await rateLimit(env,request,'telegram-test',3,60))return error('Telegram rate limit',429);
  if(await telegramPaused(env))return error('Telegram rate limit',429);
  const ref=crypto.randomUUID().slice(0,8);
  try{const receipt=await telegramSend(cfg,telegramMessage(cfg.chat,'Vevivo Studio: проверка уведомлений.\nID: '+ref));await logTelegramDelivery(env,'test','',true,'',receipt);return j({ok:true,receipt,ref});}
  catch(e){const reason=safeTelegramError(e);await telegramThrottle(env,e);await logTelegramDelivery(env,'test','',false,reason);return error(reason,503);}
 }
 if(d.action==='disconnect'){
  const cfg=await telegramConfig(env);if(cfg?.source==='environment')return error('Environment configuration',409);
  if(cfg?.webhookSecret){
   // Invalidate our Telegram webhook without touching a different integration.
   try{const info=await telegramCall(cfg.token,'getWebhookInfo',{});if(info?.url===TELEGRAM_WEBHOOK)await telegramCall(cfg.token,'deleteWebhook',{drop_pending_updates:false});}catch{}
  }
  await env.DB.batch([env.DB.prepare("DELETE FROM studio_settings WHERE key IN ('telegram','telegram_pending','telegram_rebind','telegram_last_inbound','telegram_throttle')"),env.DB.prepare("DELETE FROM telegram_outbox"),audit(env,'telegram.disconnected')]);return j({ok:true});
 }
 return error('Invalid action',400);
}
async function studioApi(request,env,url,user,ctx){
 const path=url.pathname,method=request.method;
 if(path==='/api/guest/logout'&&method==='POST'){const resp=j({ok:true});resp.headers.append('Set-Cookie',googleCookie(GUEST_COOKIE,'',0));return resp;}
 if(path==='/api/guest/claim'&&method==='POST'){
  if(user.guest||user.admin)return error('Forbidden',403);
  const guest=await guestUser(request);if(guest){await env.DB.prepare('UPDATE requests SET user_id=? WHERE user_id=?').bind(user.id,guest.id).run();}
  const resp=j({ok:true});resp.headers.append('Set-Cookie',googleCookie(GUEST_COOKIE,'',0));return resp;
 }
 if(path==='/api/profile'&&method==='GET'){const row=await env.DB.prepare('SELECT display_name FROM studio_profiles WHERE user_id=?').bind(user.id).first();return j({name:row?.display_name||''});}
 if(path==='/api/profile'&&method==='PATCH'){if(user.guest)return error('Google account required',401);if(!await actorRate(env,user,'profile',10,3600))return error('Too many requests',429);const d=await readJson(request);const name=clean(d.name,100);if(!name)return error('Invalid name',400);await env.DB.prepare('INSERT INTO studio_profiles(user_id,display_name) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name').bind(user.id,name).run();await activity(env,user,'profile.update').catch(()=>{});return j({ok:true});}
 if(path==='/api/profile/delete'&&method==='POST'){
  if(user.admin)return error('Forbidden',403);
  const d=await readJson(request);if(d.confirm!==true)return error('Confirmation required',400);
  const {results}=await env.DB.prepare('SELECT id FROM requests WHERE user_id=?').bind(user.id).all();
  const requiresRedaction=!user.guest||!!results.length,lease=requiresRedaction?await acquireSettingLease(env,'backup_action_lock',300000):null;
  if(requiresRedaction&&!lease)return error('Data operation in progress',409);
  try{
  const files=await env.DB.prepare('SELECT f.id,f.request_id FROM studio_files f JOIN requests r ON r.id=f.request_id WHERE r.user_id=?').bind(user.id).all();
  if(env.BUCKET)for(const f of files.results)await env.BUCKET.delete('projects/'+f.request_id+'/'+f.id);
  await env.DB.batch(['studio_design_versions','studio_project_notes','studio_files','studio_reviews','project_events'].map(t=>env.DB.prepare('DELETE FROM '+t+' WHERE request_id IN (SELECT id FROM requests WHERE user_id=?)').bind(user.id)).concat(['notification_log','telegram_outbox'].map(t=>env.DB.prepare('DELETE FROM '+t+' WHERE project_id IN (SELECT id FROM requests WHERE user_id=?)').bind(user.id)),[env.DB.prepare('DELETE FROM requests WHERE user_id=?').bind(user.id),env.DB.prepare('DELETE FROM studio_profiles WHERE user_id=?').bind(user.id),env.DB.prepare('DELETE FROM studio_agent_threads WHERE user_id=?').bind(user.id),env.DB.prepare('DELETE FROM studio_activity WHERE user_id=?').bind(user.id),env.DB.prepare('DELETE FROM studio_public_reviews WHERE user_id=?').bind(user.id),env.DB.prepare('DELETE FROM studio_users WHERE user_id=?').bind(user.id),...(user.guest?[]:[env.DB.prepare('DELETE FROM google_sessions WHERE google_sub=?').bind(user.id.slice(7))])]));
  if(requiresRedaction)await redactPrivateBackups(env,user.id,results.map(r=>r.id));return j({ok:true,deleted:results.length});
  }finally{if(lease)await releaseSettingLease(env,'backup_action_lock',lease);}
 }
 if(path==='/api/admin/settings'||path==='/api/admin/telegram'||path==='/api/admin/backup'||path==='/api/admin/reviews'||path==='/api/admin/audit'){
  if(!user.admin)return error('Forbidden',403);
  if(path==='/api/admin/telegram')return telegramAdmin(request,env,ctx);
  if(path==='/api/admin/settings'&&method==='GET')return j({settings:await publicStudio(env)});
  if(path==='/api/admin/settings'&&method==='PATCH'){const settings=validateStudio(await readJson(request,150000));await env.DB.batch([setSetting(env,'public',settings),audit(env,'settings')]);return j({ok:true});}
  if(path==='/api/admin/audit'&&method==='GET'){const {results}=await env.DB.prepare('SELECT action,project_id,created_at FROM studio_audit ORDER BY created_at DESC LIMIT 100').all();return j({entries:results});}
  if(path==='/api/admin/backup'&&method==='GET'){
   const data=await databaseExport(env);return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','Content-Disposition':'attachment; filename="vevivo-backup.json"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(path==='/api/admin/reviews'&&method==='GET'){return j({reviews:(await env.DB.prepare('SELECT * FROM studio_reviews ORDER BY created_at DESC').all()).results});}
  if(path==='/api/admin/reviews'&&method==='PATCH'){const d=await readJson(request);if(!projectUuid(d.id)||typeof d.approved!=='boolean')return error('Invalid review',400);const review=await env.DB.prepare("SELECT v.request_id,COALESCE(u.state,'active') AS state FROM studio_reviews v JOIN requests r ON r.id=v.request_id LEFT JOIN studio_users u ON u.user_id=r.user_id WHERE v.request_id=?").bind(d.id).first();if(!review)return error('Not found',404);if(d.approved&&review.state==='blocked')return error('Account blocked',403);await env.DB.batch([env.DB.prepare('UPDATE studio_reviews SET approved=? WHERE request_id=?').bind(d.approved?1:0,d.id),audit(env,'review.moderate',d.id)]);return j({ok:true});}
  return error('Method not allowed',405);
 }
 const f=path.match(/^\/api\/requests\/([^/]+)\/files(?:\/([^/]+))?$/);
 if(f)return filesApi(request,env,user,f[1],f[2],ctx);
 const review=path.match(/^\/api\/requests\/([^/]+)\/review$/);
 if(review){const project=await availableProject(env,user,review[1]);if(!project)return error('Not found',404);if(method==='GET')return j({review:await env.DB.prepare('SELECT rating,body,approved FROM studio_reviews WHERE request_id=?').bind(project.id).first()});
  if(method==='POST'&&!user.admin&&!user.guest&&project.status==='done'){if(!await actorRate(env,user,'review',5,86400))return error('Review limit',429);const d=await readJson(request),body=clean(d.body,1200);if(!body||!Number.isInteger(d.rating)||d.rating<1||d.rating>5)return error('Invalid review',400);await env.DB.prepare('INSERT INTO studio_reviews(request_id,rating,body,approved,created_at) VALUES (?,?,?,0,?) ON CONFLICT(request_id) DO UPDATE SET rating=excluded.rating,body=excluded.body,approved=0').bind(project.id,d.rating,body,new Date().toISOString()).run();await activity(env,user,'project.review',project.id).catch(()=>{});return j({ok:true});}
  return error('Forbidden',403);
 }
 return null;
}

async function databaseExport(env){
 const data={created:new Date().toISOString()};
 for(const table of ['requests','pricing','project_events','studio_files','studio_design_versions','studio_project_notes','studio_reviews','studio_profiles','studio_users','studio_activity','studio_public_reviews','studio_audit','daily_page_views','studio_metrics'])data[table]=(await env.DB.prepare('SELECT * FROM '+table).all()).results;
 data.settings=await publicStudio(env);
 return data;
}
async function backupDaily(env){
 if(!env.BUCKET||!validToken(env.STUDIO_STORAGE_KEY))return;
 const lease=await acquireSettingLease(env,'backup_action_lock',300000);if(!lease)return;
 try{return await writeBackupDaily(env);}
 finally{await releaseSettingLease(env,'backup_action_lock',lease);}
}
async function writeBackupDaily(env){
 const day=todayKey(),row=await getSetting(env,'backup_state',null);
 if(row?.day===day&&(row.ok===true||Date.now()-Number(row.at||0)<300000))return;
 const lock={day,at:Date.now(),ok:false};
 // D1 lock prevents duplicate concurrent snapshots; reclaim interrupted attempts after five minutes.
 const previous=JSON.stringify(row);
 const acquired=await env.DB.prepare("INSERT INTO studio_settings(key,value) VALUES ('backup_state',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE studio_settings.value=? RETURNING value").bind(JSON.stringify(lock),previous).first();
 if(!acquired)return;
 try{
   const data=await databaseExport(env),serialized=JSON.stringify(data);
   if(serialized.length>5000000)throw Error('Backup exceeds size limit');
   const encrypted=await encryptSetting(env,data);
   const state=await getSetting(env,'backup_state',null);if(state?.at!==lock.at)return;
   await env.BUCKET.put('private-backups/'+day+'.json',JSON.stringify(encrypted));
   const stateAfter=await getSetting(env,'backup_state',null);if(stateAfter?.at!==lock.at){await env.BUCKET.delete('private-backups/'+day+'.json');return;}

   // A seven-day rolling set, without credentials or copies of uploaded project files.
   if(typeof env.BUCKET.list==='function'){
    const items=await env.BUCKET.list({prefix:'private-backups/',limit:100});
    for(const item of items.objects||[])if(item.key.slice('private-backups/'.length, 'private-backups/'.length+10)<todayKey(-6))await env.BUCKET.delete(item.key);
   }
   await env.DB.batch([setSetting(env,'backup_state',{day,at:Date.now(),ok:true}),audit(env,'backup.daily')]);
 }catch{await env.DB.batch([setSetting(env,'backup_state',{day,at:Date.now(),ok:false}),audit(env,'backup.failed')]);}
}
async function redactPrivateBackups(env,userId,knownProjects=[]){
 if(!env.BUCKET)return;
 // Invalidate simultaneous snapshot creation before editing existing snapshots.
 await env.DB.prepare("DELETE FROM studio_settings WHERE key='backup_state'").run();
 const names=[];
 if(typeof env.BUCKET.list==='function'){const items=await env.BUCKET.list({prefix:'private-backups/',limit:100});for(const item of items.objects||[])names.push(item.key);}
 else for(let offset=-7;offset<=0;offset++)names.push('private-backups/'+todayKey(offset)+'.json');
 for(const key of names){
  const object=await env.BUCKET.get(key);if(!object)continue;
  try{
   const raw=typeof object.text==='function'?await object.text():typeof object.body==='string'?object.body:new TextDecoder().decode(object.body);
   const data=await decryptSetting(env,JSON.parse(raw));if(!data||!Array.isArray(data.requests))throw Error('Invalid snapshot');
   const ids=new Set([...knownProjects,...data.requests.filter(r=>r.user_id===userId).map(r=>r.id)]);
   data.requests=data.requests.filter(r=>r.user_id!==userId);
   for(const table of ['project_events','studio_files','studio_design_versions','studio_project_notes','studio_reviews'])if(Array.isArray(data[table]))data[table]=data[table].filter(r=>!ids.has(r.request_id));
   for(const table of ['studio_profiles','studio_users','studio_activity','studio_public_reviews'])if(Array.isArray(data[table]))data[table]=data[table].filter(r=>r.user_id!==userId);
   if(Array.isArray(data.studio_audit))data.studio_audit=data.studio_audit.filter(r=>r.project_id!==userId&&!ids.has(r.project_id));
   if(data.settings?.reviews)data.settings.reviews=[...(data.studio_reviews||[]).filter(r=>r.approved).map(r=>({rating:r.rating,body:r.body,created_at:r.created_at,kind:'project'})),...(data.studio_public_reviews||[]).filter(r=>r.approved).map(r=>({rating:r.rating,body:r.body,created_at:r.created_at,kind:'site'}))].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,40);
   await env.BUCKET.put(key,JSON.stringify(await encryptSetting(env,data)));
  }catch{await env.BUCKET.delete(key);} // Never retain a snapshot that could not be safely redacted.
 }
}
