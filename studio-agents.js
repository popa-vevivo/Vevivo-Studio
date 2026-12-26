(() => {
 const client=document.querySelector('#studio-assistant');
 const admin=document.querySelector('#studio-agents');
 const clientForm=document.querySelector('#agent-message-form');
 const clientLog=document.querySelector('#agent-conversation');
 const clientStatus=document.querySelector('#agent-client-status');
 const linkButton=document.querySelector('#agent-telegram-link');
 const linkAnchor=document.querySelector('#agent-telegram-open');
 const refreshButton=document.querySelector('#agent-client-refresh');
 const searchButton=document.querySelector('#agent-discover');
 const adminStatus=document.querySelector('#agent-admin-status');
 const translations={
  ru:{heading:'Обсудить проект с ИИ',notice:'ИИ-помощник уточнит задачу и предложит предварительную смету. Сообщения обрабатываются OpenAI. Не отправляйте пароли, документы и платёжные данные.',privacy:'Конфиденциальность',message:'Расскажите о проекте',submit:'Отправить',refresh:'Обновить чат',link:'Продолжить в Telegram',open:'Открыть Telegram',linked:'Telegram привязан',loading:'Помощник готовит ответ…',missing:'Помощник временно недоступен. Попробуйте ещё раз.',limit:'Достигнут лимит сообщений. Попробуйте позже.',busy:'Предыдущее сообщение ещё обрабатывается.',invalid:'Ссылка истекла или кабинет уже связан с другим разговором.',you:'Вы',assistant:'ИИ-помощник'},
  en:{heading:'Discuss a project with AI',notice:'The AI assistant will clarify the brief and prepare a preliminary estimate. OpenAI processes messages. Keep passwords, identity documents and payment details out of this chat.',privacy:'Privacy',message:'Tell us about the project',submit:'Send',refresh:'Refresh conversation',link:'Continue in Telegram',open:'Open Telegram',linked:'Telegram linked',loading:'The assistant is preparing a reply…',missing:'The assistant is temporarily unavailable. Try again.',limit:'The message limit has been reached. Try again later.',busy:'Your previous message is still being processed.',invalid:'The link expired or this account is linked to a different conversation.',you:'You',assistant:'AI assistant'},
  uz:{heading:'Loyihani sun’iy intellekt bilan muhokama qilish',notice:'Yordamchi vazifani aniqlashtiradi va dastlabki smetani tayyorlaydi. Xabarlar OpenAI orqali qayta ishlanadi. Parol, hujjat va to‘lov ma’lumotlarini yubormang.',privacy:'Maxfiylik',message:'Loyiha haqida yozing',submit:'Yuborish',refresh:'Suhbatni yangilash',link:'Telegram’da davom etish',open:'Telegram’ni ochish',linked:'Telegram ulandi',loading:'Yordamchi javob tayyorlamoqda…',missing:'Yordamchi vaqtincha ishlamayapti. Qayta urinib ko‘ring.',limit:'Xabarlar limiti tugadi. Keyinroq urinib ko‘ring.',busy:'Avvalgi xabar qayta ishlanmoqda.',invalid:'Havola eskirgan yoki kabinet boshqa suhbatga ulangan.',you:'Siz',assistant:'Sun’iy intellekt yordamchisi'}
 };
 const locale=()=>Object.hasOwn(translations,document.documentElement.lang)?document.documentElement.lang:'ru';
 const t=key=>translations[locale()][key];
 let sendPending=false,turnId='',turnText='',current=null,shownHistory='',clientLoad=0;
 let adminLoad=0,adminSearchPending=false;
 const element=(tag,text,className)=>{
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(className)node.className=className;
  return node;
 };
 async function api(path,method='GET',data){
  const r=await fetch(path,{method,headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
  if(!r.ok)throw Object.assign(Error(),{status:r.status});
  return r.json();
 }
 function chatStatus(message){
  clientStatus.dataset.status=message||'';
  clientStatus.textContent=message?t(message):'';
 }
 function renderClient(data){
  current=data;
  const signature=locale()+JSON.stringify(data.messages);
  if(signature!==shownHistory){
   shownHistory=signature;
   const messages=data.messages.flatMap(turn=>[
    element('p',t('you')+' · '+turn.question,'agent-line'),
    element('p',t('assistant')+' · '+turn.reply,'agent-line')
   ]);
   clientLog.replaceChildren(...messages);
   clientLog.scrollTop=clientLog.scrollHeight;
  }
  linkButton.hidden=data.telegramLinked||!data.telegramAvailable;
  document.querySelector('#agent-telegram-connected').hidden=!data.telegramLinked;
  if(data.telegramLinked)linkAnchor.hidden=true;
 }
 async function loadClient(showErrors=false){
  const seq=++clientLoad;
  try{
   const result=await api('/api/assistant');
   if(seq!==clientLoad||sendPending)return;
   if(!result.enabled){client.hidden=true;return;}
   client.hidden=false;
   renderClient(result);
  }catch{if(showErrors)chatStatus('missing');}
 }
 refreshButton.addEventListener('click',()=>loadClient(true));
 clientForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const input=clientForm.elements.message;
  const message=input.value.trim();
  if(sendPending||!message)return;
  if(turnText!==message||!turnId){turnId=crypto.randomUUID();turnText=message;}
  sendPending=true;
  input.readOnly=true;
  clientForm.querySelector('button').disabled=true;
  chatStatus('loading');
  try{
   const data=await api('/api/assistant','POST',{message,id:turnId,locale:locale()});
   renderClient({...current,...data});
   input.value='';
   turnId='';
   chatStatus();
  }catch(e){chatStatus(e.status===429?'limit':e.status===409?'busy':'missing');}
  finally{
   sendPending=false;
   input.readOnly=false;
   clientForm.querySelector('button').disabled=false;
   input.focus();
  }
 });
 linkButton.addEventListener('click',async ()=>{
  linkButton.disabled=true;
  try{
   const {url}=await api('/api/assistant','POST',{action:'telegram'});
   linkAnchor.href=url;
   linkAnchor.hidden=false;
   linkAnchor.focus();
   chatStatus();
  }catch{chatStatus('missing');}
  finally{linkButton.disabled=false;}
 });
 function renderAdmin(data){
  const {leads,threads,discovery,enabled}=data;
  searchButton.disabled=!enabled||adminSearchPending;
  if(!enabled)adminStatus.textContent='Агенты ждут настройки ключа OpenAI на сервере.';
  else if(discovery)adminStatus.textContent=(discovery.ok?'Последний поиск успешно завершён':'Последний поиск завершился с ошибкой')+' · '+new Date(discovery.at).toLocaleString();
  else adminStatus.textContent='Поиск запускается автоматически каждые 6 часов.';
  const list=document.querySelector('#agent-leads');
  list.replaceChildren(...leads.map(lead=>{
   const item=element('article',undefined,'agent-card');
   const source=element('a','Оригинал заявки','text-link');
   source.href=lead.url;source.target='_blank';source.rel='noreferrer noopener';
   const archive=element('button','Архивировать','crm-secondary');
   archive.type='button';
   archive.addEventListener('click',async ()=>{
    archive.disabled=true;
    try{await api('/api/admin/agents','PATCH',{id:lead.id});await loadAdmin();}
    catch{adminStatus.textContent='Не удалось убрать заявку в архив.';archive.disabled=false;}
   });
   item.append(element('h4',lead.title),element('small',lead.published,'fine'),element('p',lead.summary),element('p','Черновик отклика: '+lead.reply,'agent-line'),source,archive);
   return item;
  }));
  if(!leads.length)list.append(element('p','Пока подходящих заказов нет.','fine'));
  const drafts=document.querySelector('#agent-drafts');
  drafts.replaceChildren(...threads.map(thread=>{
   const {draft}=thread;
   const card=element('article',undefined,'agent-card');
   card.append(element('h4',draft.ready?'ТЗ готово':'Требования уточняются'),element('small',new Date(thread.updated_at).toLocaleString()+(thread.telegram?' · Telegram':''),'fine'),element('p',draft.summary,'agent-line'));
   if(draft.estimate)card.append(element('p','Предварительная смета: '+new Intl.NumberFormat('ru-RU').format(draft.estimate.total)+' UZS'));
   if(draft.budget)card.append(element('p','Бюджет клиента: '+draft.budget));
   if(draft.deadline)card.append(element('p','Желаемый срок: '+draft.deadline));
   return card;
  }));
  if(!threads.length)drafts.append(element('p','Пока черновиков нет.','fine'));
 }
 async function loadAdmin(){
  const seq=++adminLoad;
  try{
   const result=await api('/api/admin/agents');
   if(seq===adminLoad&&!adminSearchPending)renderAdmin(result);
  }catch{if(seq===adminLoad)adminStatus.textContent='Не удалось загрузить данные агентов.';}
 }
 searchButton.addEventListener('click',async ()=>{
  adminSearchPending=true;
  searchButton.disabled=true;
  adminStatus.textContent='Идёт поиск заказов…';
  try{
   await api('/api/admin/agents','POST',{});
   adminSearchPending=false;
   await loadAdmin();
  }catch(e){
   adminStatus.textContent=e.status===409?'Поиск уже выполняется. Обновите список позже.':e.status===429?'Достигнут лимит поиска.':'Не удалось завершить поиск.';
   adminSearchPending=false;
   searchButton.disabled=false;
  }
 });
 document.querySelector('#agent-admin-refresh').addEventListener('click',loadAdmin);
 document.addEventListener('vevivo-language',()=>{
  for(const node of client.querySelectorAll('[data-agent-text]'))node.textContent=t(node.dataset.agentText);
  chatStatus(clientStatus.dataset.status);
  if(current)renderClient(current);
 });
 document.addEventListener('studio-account-ready',async ({detail:identity})=>{
  if(identity.admin){
   admin.hidden=false;
   if(location.hash==='#studio-agents'){admin.open=true;admin.scrollIntoView();}
   admin.addEventListener('toggle',()=>{if(admin.open)void loadAdmin();});
   if(admin.open)void loadAdmin();
   return;
  }
  if(identity.guest||identity.restricted)return;
  await loadClient();
  if(client.hidden)return;
  const link=location.hash.match(/^#studio-assistant-link=([a-f0-9]{40})$/);
  if(link){
   history.replaceState(history.state,'','#studio-assistant');
   try{await api('/api/assistant','POST',{action:'claim',token:link[1]});await loadClient(true);}
   catch{chatStatus('invalid');}
  }
  if(location.hash==='#studio-assistant'){client.open=true;client.scrollIntoView();}
  window.setInterval(()=>{if(client.open&&!document.hidden&&!sendPending)void loadClient();},20000);
 });
})();
