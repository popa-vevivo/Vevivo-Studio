// Local intake shared by the site and Telegram, and an authenticated writer for scheduled web discovery.
const agentConfigured=env=>Boolean(env.DB);
const agentLocales={
 ru:{notice:'Я автоматический помощник Vevivo Studio. Расскажите, какой сайт вам нужен. Не отправляйте пароли, документы и платёжные данные.',linked:'Чат привязан к сайту. Можете продолжить разговор здесь.',quote:'Предварительная смета',ready:'ТЗ сохранено в кабинете студии. Окончательную цену и срок согласует специалист.',unavailable:'Помощник временно недоступен. Попробуйте отправить сообщение ещё раз.',busy:'Обрабатываю предыдущее сообщение. Повторите через несколько секунд.',limit:'Достигнут лимит сообщений. Попробуйте позже.'},
 en:{notice:'I’m Vevivo Studio’s automated assistant. Tell me about the website you need. Keep passwords, payment details and identity documents out of the chat.',linked:'Your website conversation is linked. You can continue it here.',quote:'Preliminary estimate',ready:'Your brief is in the studio’s dashboard. A team member will confirm the final price and timeline.',unavailable:'The assistant is temporarily unavailable. Try sending your message again.',busy:'Your previous message is still being processed. Try again shortly.',limit:'The message limit has been reached. Try again later.'},
 uz:{notice:'Men Vevivo Studio avtomatik yordamchisiman. Sizga qanday sayt kerakligini yozing. Parol, hujjat va to‘lov ma’lumotlarini yubormang.',linked:'Suhbat saytdagi kabinetga ulandi. Shu yerda davom etishingiz mumkin.',quote:'Dastlabki smeta',ready:'Texnik topshiriq studiya kabinetiga saqlandi. Yakuniy narx va muddatni mutaxassis tasdiqlaydi.',unavailable:'Yordamchi vaqtincha ishlamayapti. Xabarni yana yuborib ko‘ring.',busy:'Oldingi xabaringiz qayta ishlanmoqda. Birozdan keyin qayta urinib ko‘ring.',limit:'Xabarlar limiti tugadi. Keyinroq qayta urinib ko‘ring.'}
};
function agentLanguage(value){
 const locale=String(value||'').split('-')[0].toLowerCase();
 return Object.hasOwn(agentLocales,locale)?locale:'ru';
}
function agentHistory(thread){
 return thread?JSON.parse(thread.history):[];
}
function agentClientView(thread){
 return {messages:agentHistory(thread).map(({question,reply})=>({question,reply})),telegramLinked:!!thread?.telegram_chat};
}
async function agentThread(env,identity,create=false){
 const field=identity.user?'user_id':'telegram_chat';
 const value=identity.user||identity.chat;
 if(create)await env.DB.prepare('INSERT OR IGNORE INTO studio_agent_threads(id,'+field+',updated_at) VALUES (?,?,?)').bind(crypto.randomUUID(),value,new Date().toISOString()).run();
 return env.DB.prepare('SELECT * FROM studio_agent_threads WHERE '+field+'=?').bind(value).first();
}
async function agentLink(env,thread,target){
 const token=randomToken().slice(0,40);
 await env.DB.prepare('DELETE FROM studio_agent_links WHERE expires_at<=?').bind(Date.now()).run();
 await env.DB.prepare('INSERT INTO studio_agent_links(token,thread_id,target,expires_at) VALUES (?,?,?,?) ON CONFLICT(thread_id,target) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at').bind(await digest(token),thread.id,target,Date.now()+600000).run();
 return token;
}
async function agentAttach(env,token,identity,target){
 if(!/^[a-f0-9]{40}$/.test(token))return false;
 const key=await digest(token);
 const field=target==='web'?'user_id':'telegram_chat';
 const value=identity.user||identity.chat;
 const result=await env.DB.prepare('UPDATE OR IGNORE studio_agent_threads SET '+field+'=? WHERE '+field+' IS NULL AND id=(SELECT thread_id FROM studio_agent_links WHERE token=? AND target=? AND expires_at>?) RETURNING id').bind(value,key,target,Date.now()).first();
 if(!result)return false;
 await env.DB.prepare('DELETE FROM studio_agent_links WHERE token=?').bind(key).run();
 return true;
}

async function agentTurn(env,identity,message,turnId,locale,ctx){
 const strings=agentLocales[locale];
 if(!agentConfigured(env))throw bodyFault('Assistant unavailable',503);
 const config=await publicStudio(env);
 if(config.maintenance)throw bodyFault('Assistant unavailable',503);
 const thread=await agentThread(env,identity,true);
 const leaseKey='agent_thread:'+thread.id;
 const lease=await acquireSettingLease(env,leaseKey,40000);
 if(!lease)throw bodyFault('Conversation busy',409);
 try{
  const current=await agentThread(env,identity);
  if(!current||current.id!==thread.id)throw bodyFault('Conversation changed',409);
  if(current.user_id){
   const account=await env.DB.prepare('SELECT state FROM studio_users WHERE user_id=?').bind(current.user_id).first();
   if(['restricted','blocked'].includes(account?.state))throw bodyFault('Account is restricted',403);
  }
  const history=agentHistory(current);
  const prior=history.find(turn=>turn.id===turnId);
  if(prior)return {...agentClientView(current),reply:prior.reply};
  const actor={id:'agent:'+current.id};
  if(!await actorRate(env,actor,'intake',16,86400)||!await actorRate(env,{id:'agents'},'intake',120,86400))throw bodyFault('Rate limit',429);
  const previous=current.draft?JSON.parse(current.draft):null;
  const prices=await studioPrices(env);
  const {details,reply,estimate,ready}=evolveIntake(previous,message,locale,{
   disabledServices:config.disabledServices,disabledExtras:config.disabledExtras,prices,days:config.days,
   calculate:(brief,options)=>computeEstimate(prices,{kind:brief.kind,pages:brief.pages,options},config)
  });
  const summary=[...new Set([details.goal,details.scope,...details.additional,details.handoffNote].filter(Boolean))].join('\n');
  const draft=summary?{details,summary:clean(summary,3200),budget:details.budget,deadline:details.deadline,estimate,ready,needsHuman:details.needsHuman}:null;
  const updatedAt=new Date().toISOString();
  const nextHistory=[...history,{id:turnId,question:message,reply}].slice(-24);
  const updated=await env.DB.prepare('UPDATE studio_agent_threads SET history=?,draft=?,updated_at=? WHERE id=?').bind(JSON.stringify(nextHistory),draft?JSON.stringify(draft):null,updatedAt,current.id).run();
  if(!updated.meta?.changes)throw bodyFault('Conversation changed',409);
  if(draft&&ctx?.waitUntil){
   const notice=draft.needsHuman&&!previous?.needsHuman?'Клиент попросил связаться со специалистом.':
    draft.ready&&!previous?.ready?'Помощник подготовил ТЗ. Проверьте заявку в кабинете.':'';
   if(notice)ctx.waitUntil(agentNotify(env,notice).catch(()=>{}));
  }
  return {...agentClientView({...current,history:JSON.stringify(nextHistory)}),reply};
 }finally{await releaseSettingLease(env,leaseKey,lease);}
}

async function agentNotify(env,text){
 const cfg=await telegramConfig(env);
 if(!cfg?.chat||await telegramPaused(env))return false;
 const body={...telegramMessage(cfg.chat,text),reply_markup:{inline_keyboard:[[{text:'Открыть агентов',url:SITE_ORIGIN+'/account#studio-agents'}]]}};
 await telegramSend(cfg,body,8000);
 return true;
}

async function saveStudioLeads(env,items){
 if(!Array.isArray(items)||items.length>8)throw bodyFault('Up to 8 lead records are accepted',400);
 const lease=await acquireSettingLease(env,'agent_discovery_lease',30000);
 if(!lease)throw bodyFault('Import in progress',409);
 try{
  const now=new Date();
  const cutoff=new Date(now.getTime()-7*86400000).toISOString().slice(0,10);
  const prepared=prepareLeads(items,{now});
  let added=0;
  for(const lead of prepared){
   const result=await env.DB.prepare('INSERT OR IGNORE INTO studio_agent_leads(id,url,title,summary,published,reply,found_at) VALUES (?,?,?,?,?,?,?)').bind(crypto.randomUUID(),lead.url,lead.title,lead.summary,lead.published,lead.reply,now.toISOString()).run();
   added+=Number(result.meta?.changes||0);
  }
  const {results}=await env.DB.prepare("SELECT id,title,url,summary,reply,published FROM studio_agent_leads WHERE state='new' AND notified=0 AND published>=? ORDER BY found_at DESC LIMIT 12").bind(cutoff).all();
  const digest=rankLeads(results).slice(0,3);
  if(digest.length){
   try{
    const delivered=await agentNotify(env,makeLeadDigest(digest));
    if(delivered)await env.DB.batch(digest.map(lead=>env.DB.prepare('UPDATE studio_agent_leads SET notified=1 WHERE id=?').bind(lead.id)));
   }catch{console.warn('Studio agents: Telegram lead notification pending');}
  }
  const state={at:now.toISOString(),ok:true,added,accepted:prepared.length};
  await setSetting(env,'agent_discovery_status',state).run();
  return state;
 }finally{await releaseSettingLease(env,'agent_discovery_lease',lease);}
}

async function studioAgentsApi(request,env,url,user,ctx){
 const path=url.pathname,method=request.method;
 if(path==='/api/admin/agents'){
  if(!user.admin)return error('Forbidden',403);
  if(method==='GET'){
   const [leads,threads,discovery]=await Promise.all([
    env.DB.prepare("SELECT id,url,title,summary,published,reply FROM studio_agent_leads WHERE state='new' ORDER BY published DESC,found_at DESC LIMIT 30").all(),
    env.DB.prepare("SELECT id,telegram_chat IS NOT NULL AS telegram,updated_at,draft FROM studio_agent_threads WHERE draft IS NOT NULL ORDER BY updated_at DESC LIMIT 30").all(),
    getSetting(env,'agent_discovery_status',null)
   ]);
   return j({enabled:agentConfigured(env),leads:rankLeads(leads.results),threads:threads.results.map(row=>({...row,draft:JSON.parse(row.draft)})),discovery});
  }
  if(method==='PATCH'){
   const {id}=await readJson(request);
   if(!projectUuid(id))return error('Invalid lead',400);
   await env.DB.prepare("UPDATE studio_agent_leads SET state='archived' WHERE id=?").bind(id).run();
   return j({ok:true});
  }
  return error('Method not allowed',405);
 }
 if(path!=='/api/assistant')return null;
 if(method==='GET'){
  const enabled=agentConfigured(env)&&!user.admin&&!user.guest;
  const thread=enabled?await agentThread(env,{user:user.id}):null;
  const cfg=enabled?await telegramConfig(env):null;
  return j({enabled,telegramAvailable:!!(cfg?.commands&&cfg.username),...agentClientView(thread)});
 }
 if(user.guest||user.admin)return error('Forbidden',403);
 if(method!=='POST')return error('Method not allowed',405);
 if(!agentConfigured(env))return error('Assistant unavailable',503);
 const data=await readJson(request,9000),identity={user:user.id};
 if(data.action==='telegram'){
  const cfg=await telegramConfig(env);
  if(!cfg?.commands||!/^[A-Za-z0-9_]{5,32}$/.test(cfg.username))return error('Telegram unavailable',409);
  const thread=await agentThread(env,identity,true);
  if(thread.telegram_chat)return error('Already linked',409);
  return j({url:'https://t.me/'+cfg.username+'?start=ag_'+await agentLink(env,thread,'telegram')});
 }
 if(data.action==='claim'){
  if(!await agentAttach(env,typeof data.token==='string'?data.token:'',identity,'web'))return error('Link unavailable',409);
  return j({ok:true});
 }
 const message=clean(data.message,1600);
 if(!projectUuid(data.id)||!message||data.message.length>1600)return error('Invalid message',400);
 try{return j(await agentTurn(env,identity,message,data.id,agentLanguage(data.locale),ctx));}
 catch(e){return e?.httpStatus?error(e.message,e.httpStatus):error('Assistant unavailable',503);}
}

async function agentTelegramReply(env,ctx,msg,cfg,command,parts,updateId){
 if(!agentConfigured(env))return null;
 const chat=String(msg.chat.id),identity={chat},locale=agentLanguage(msg.from?.language_code),strings=agentLocales[locale];
 const send=text=>({chat_id:chat,text,link_preview_options:{is_disabled:true}});
 if(command==='/start'&&/^ag_[a-f0-9]{40}$/.test(parts[1]||'')){
  return send(await agentAttach(env,parts[1].slice(3),identity,'telegram')?strings.linked+'\n\n'+strings.notice:'Ссылка истекла или этот чат уже привязан. Создайте новую ссылку в кабинете.');
 }
 if(command==='/project'){
  await agentThread(env,identity,true);
  return send(strings.notice+'\n\n'+SITE_ORIGIN+'/privacy\n/link · /forget');
 }
 if(command==='/leads'&&chat===String(cfg.chat)){
  const {results}=await env.DB.prepare("SELECT title,url,summary,published,reply FROM studio_agent_leads WHERE state='new' ORDER BY published DESC LIMIT 12").all();
  const text=results.length?makeLeadDigest(results):'Пока подходящих заказов нет.';
  return send(text.slice(0,3600)+'\n\n'+SITE_ORIGIN+'/account#studio-agents');
 }
 if(command.startsWith('/')&&!['/link','/forget'].includes(command))return null;
 const thread=await agentThread(env,identity);
 if(!thread)return null;
 if(command==='/forget'){
  await env.DB.prepare('DELETE FROM studio_agent_threads WHERE id=? AND telegram_chat=?').bind(thread.id,chat).run();
  return send('Переписка с помощником удалена из базы студии.');
 }
 if(command==='/link'){
  if(thread.user_id)return send(SITE_ORIGIN+'/account#studio-assistant');
  const token=await agentLink(env,thread,'web');
  return send(SITE_ORIGIN+'/account#studio-assistant-link='+token);
 }
 const message=clean(msg.text,1600);
 if(!message)return null;
 if(msg.text.length>1600)return send('До 1600 символов в одном сообщении.');
 try{
  const result=await agentTurn(env,identity,message,'telegram:'+updateId,locale,ctx);
  return send(result.reply);
 }catch(e){
  return send(e.httpStatus===429?strings.limit:e.httpStatus===409?strings.busy:strings.unavailable);
 }
}


async function studioLeadImport(request,env){
 if(request.method!=='POST')return error('Method not allowed',405);
 const token=env.STUDIO_LEAD_IMPORT_TOKEN;
 const supplied=(request.headers.get('authorization')||'').slice(7);
 if(!env.DB||!request.headers.get('authorization')?.startsWith('Bearer ')||!validToken(token)||!validToken(supplied))return error('Forbidden',403);
 let difference=0;
 for(let i=0;i<64;i++)difference|=token.charCodeAt(i)^supplied.charCodeAt(i);
 if(difference)return error('Forbidden',403);
 if(!await rateLimit(env,request,'lead-import',12,3600))return error('Rate limit',429);
 const data=await readJson(request,24000);
 return j(await saveStudioLeads(env,data.leads));
}
