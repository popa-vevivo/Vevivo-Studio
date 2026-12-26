(() => {
const $=s=>document.querySelector(s);
const tr=t=>window.tr?window.tr(t):t;
const states={new:'Новая',review:'Обсуждение',design:'Дизайн',development:'Разработка',done:'Готово',cancelled:'Отменена'};
const stages=['new','review','design','development','done'];
const concepts={cafe:'MOKA - кофейня',studio:'MONO - портфолио',product:'FORME - продукт'};
let admin=false,requests=[],user=null,loaded=false;
const status=$('#account-status');
const upgrade=new URLSearchParams(location.search).get('upgrade')==='1';
const requestedProject=new URLSearchParams(location.search).get('project');
const nextPage=new URLSearchParams(location.search).get('next');const nextContact=nextPage==='contact';
let googleConfig=null,googleBusy=false,googleLibrary=null;
let googleStatusText='Загрузка…',googleStatusCode='',loginTimer=0,useFedcm=false;
function setGoogleStatus(msg,retry=false,code=''){
 googleStatusText=msg;googleStatusCode=code;$('#google-status').textContent=tr(msg)+(code?' ('+code+')':'');
 $('#google-retry').hidden=!retry;
}
function renderGoogleButton(){
 if(!googleConfig||!window.google?.accounts?.id||googleBusy===true)return;
 const container=$('#google-signin');container.replaceChildren();
 const width=Math.min(340,Math.max(120,Math.floor(container.getBoundingClientRect().width)));
 google.accounts.id.renderButton(container,{type:'standard',theme:document.documentElement.dataset.theme==='dark'?'filled_black':'outline',size:'large',text:'continue_with',shape:'rectangular',logo_alignment:'left',width,locale:document.documentElement.lang,
  click_listener:()=>{
   setGoogleStatus('Выберите аккаунт Google.');
   clearTimeout(loginTimer);
   loginTimer=setTimeout(()=>{if(!googleBusy&&!user?.signedIn){useFedcm=!useFedcm;setGoogleStatus('Если окно Google закрылось, попробуйте войти ещё раз.',true);}},20000);
  }});
}
function googleScript(){
 if(window.google?.accounts?.id)return Promise.resolve();
 if(!googleLibrary)googleLibrary=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=resolve;script.onerror=()=>{script.remove();googleLibrary=null;reject(Error('Google unavailable'))};document.head.append(script);
 });
 return googleLibrary;
}
async function verifySession(){
 // Do not leave the sign-in page until the browser has sent back its session cookie.
 for(let i=0;i<3;i++){
   const me=await requestJson('/api/me');if(me.signedIn&&!me.guest)return me;
   if(i<2)await new Promise(resolve=>setTimeout(resolve,400*(i+1)));
 }
 return null;
}
async function googleCredential(response){
 if(googleBusy||user?.signedIn)return;
 clearTimeout(loginTimer);googleBusy=true;setGoogleStatus('Выполняется вход…');
 try{
   const r=await fetch('/api/auth/google',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential:response.credential,nonce:googleConfig?.nonce})});
   if(!r.ok){
     const data=await r.json().catch(()=>({}));
     const code=typeof data.code==='string'&&/^G[0-9]{2}[A-Z]?$/.test(data.code)?data.code:'HTTP '+r.status;
     const messages={
       G01:'Google не передал данные для входа.',
       G02:'Google-клиент не совпадает с настройками сайта.',
       G03:'Срок действия подтверждения Google истёк.',
       G04A:'Браузер не сохранил данные входа. Откройте сайт в Chrome и попробуйте ещё раз.',
       G04B:'Время входа истекло. Попробуйте ещё раз.',
       G04C:'Подтверждение Google не совпало с запросом. Попробуйте ещё раз.',
       G05:'Google не подтвердил адрес электронной почты.',
       G06:'Сервис проверки Google временно недоступен.',
       G07K:'Не удалось найти ключ проверки Google.',
       G07S:'Не удалось проверить подпись Google.',
       G08:'Этот вход уже был обработан. Попробуйте ещё раз.',
       G09:'Не удалось сохранить сеанс на сервере.',
       G10:'Домен сайта не прошёл проверку.',
       G11:'Вход через Google пока не настроен.',G13:'Аккаунт заблокирован администратором.'
     };
     if(code==='G01'||code==='G04C')useFedcm=!useFedcm;
     setGoogleStatus(messages[code]||(code.startsWith('G06')?'Сервис проверки Google временно недоступен.':null)||(r.status>=500?'Сервис входа временно недоступен.':'Не удалось подтвердить вход.'),true,code);return;
   }
   const me=await verifySession();
   if(!me){setGoogleStatus('Браузер не сохранил сеанс. Откройте сайт в Chrome и попробуйте ещё раз.',true,'G12');return;}
   // Open the authenticated workspace directly instead of reloading back into the sign-in screen.
   if(upgrade&&!me.admin)await requestJson('/api/guest/claim','POST',{});
   await enterAccount(me);
 }catch{setGoogleStatus('Не удалось войти. Проверьте подключение и попробуйте ещё раз.',true)}
 finally{googleBusy=false;}
}
async function mountGoogle(){
 if(googleBusy||user?.signedIn)return;
 googleBusy=true;googleConfig=null;clearTimeout(loginTimer);$('#google-signin').replaceChildren();setGoogleStatus('Загрузка…');
 try{
  const config=await requestJson('/api/auth/config');
  if(!config.configured){setGoogleStatus('Вход через Google пока не настроен.',true);return;}
  const ready=await requestJson('/api/auth/ready');
  if(!ready.ready){setGoogleStatus('Браузер не сохранил данные входа. Откройте сайт в Chrome и попробуйте ещё раз.',true,'G04A');return;}
  if(ready.keysReady===false){setGoogleStatus('Сервис проверки Google временно недоступен.',true,typeof ready.code==='string'&&/^G06[A-Z]?$/.test(ready.code)?ready.code:'G06');return;}
  await googleScript();
  googleConfig=config;
  google.accounts.id.initialize({client_id:config.clientId,nonce:config.nonce,ux_mode:'popup',auto_select:false,use_fedcm_for_button:useFedcm,callback:googleCredential});
  setGoogleStatus('');
 }catch{setGoogleStatus('Не удалось загрузить Google. Попробуйте ещё раз.',true);}
 finally{googleBusy=false;if(googleConfig)renderGoogleButton();}
}
$('#sign-in-guest').addEventListener('click',()=>{try{localStorage.setItem('vevivo-welcome-v1','1')}catch{}});
$('#google-retry').addEventListener('click',mountGoogle);
$('#logout').addEventListener('click',async()=>{const button=$('#logout');button.disabled=true;try{if(user?.guest&&!confirm(tr('Если выйти из гостевого кабинета, доступ к заявкам будет потерян. Продолжить?'))){button.disabled=false;return;}const r=await fetch(user?.guest?'/api/guest/logout':'/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(!r.ok)throw Error();location.replace('/account');}catch{status.hidden=false;status.textContent=tr('Не удалось сохранить изменения.');button.disabled=false;}});
document.addEventListener('vevivo-language',()=>{if(!user?.signedIn){setGoogleStatus(googleStatusText,!$('#google-retry').hidden,googleStatusCode);renderGoogleButton();}});
$('#theme').addEventListener('click',()=>{if(!user?.signedIn)renderGoogleButton();});

function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
const defaults={new:0,review:20,design:40,development:70,done:100,cancelled:0};
const number=n=>new Intl.NumberFormat(document.documentElement.lang==='en'?'en-US':document.documentElement.lang==='uz'?'uz-UZ':'ru-RU').format(Number(n)||0);
const date=(stamp,withTime=false)=>new Intl.DateTimeFormat(document.documentElement.lang==='en'?'en-GB':document.documentElement.lang==='uz'?'uz-UZ':'ru-RU',{day:'numeric',month:'2-digit',timeZone:'Asia/Tashkent',...(withTime?{hour:'2-digit',minute:'2-digit'}:{year:'numeric'})}).format(new Date(stamp));
const localizedName=o=>o?.[document.documentElement.lang]||o?.ru||'';
const displayService=r=>{try{return localizedName(JSON.parse(r.estimate_json||'null')?.serviceName)||tr(r.service)}catch{return tr(r.service)}};
const stateName=s=>tr(states[s]||states.new);
const roleName=r=>tr(r==='admin'?'Студия':'Клиент');
const activeStates=['review','design','development'];
let selectedId='',events=[],dashboard=null,projectDirty=false,reloading=false,eventLoading=false,sending=false,uploadBusy=false,reviewBusy=false,filesSeq=0,filesSignature='',reviewProject='',renderedStatus='';
const drafts=new Map();
const eventContainer=$('#project-events'),messageBody=$('#message-body');
const project=()=>requests.find(r=>r.id===selectedId);
function messageStatus(t){$('#message-status').textContent=t?tr(t):'';}
function showStatus(t){status.hidden=!t;status.textContent=t?tr(t):'';}
async function requestJson(path,method='GET',data){
 const resp=await fetch(path,{method,credentials:'same-origin',cache:'no-store',...(data===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});
 if(!resp.ok)throw Error(String(resp.status));return resp.json();
}
function roleBadge(type,text){const e=node('span',text,'crm-status');e.dataset.status=type;return e;}
function renderList(){
 const q=$('#project-search').value.trim().toLocaleLowerCase(),filter=$('#project-filter').value;
 const list=$('#request-list');list.replaceChildren();
 const filtered=requests.filter(r=>(filter==='all'||(filter==='unread'?r.unread>0:r.status===filter))&&(!q||[r.name,r.service,r.details,stateName(r.status),displayService(r)].some(t=>String(t||'').toLocaleLowerCase().includes(q))));
 $('#project-count').textContent=number(filtered.length);renderOverview();
 $('#list-limit').hidden=requests.length<100;
 if(!filtered.length){list.append(node('p',tr(requests.length?'Не найдено проектов.':'Заявок пока нет.'),'fine'));return}
 for(const r of filtered){
  const button=node('button',undefined,'crm-project-item');button.type='button';button.setAttribute('aria-current',String(r.id===selectedId));
  const title=node('strong',displayService(r)||tr('Не определён'));button.append(title);
  if(admin)button.append(node('span',r.name,'fine'));
  const row=node('span',undefined,'crm-item-bottom');row.append(roleBadge(r.status,stateName(r.status)));
  if(r.unread>0)row.append(node('span',number(r.unread)+' '+tr('новых'),'crm-unread'));
  button.append(row,node('span',date(r.updated_at,true),'fine'));
  button.addEventListener('click',()=>selectProject(r.id,true));list.append(button);
 }
}
function renderStats(){
 if(!admin||!dashboard)return;
 const counts=dashboard.counts||{};
 const total=Object.values(counts).reduce((a,b)=>a+Number(b),0);
 [['stat-total',total],['stat-active',activeStates.reduce((a,k)=>a+Number(counts[k]||0),0)],['stat-completed',Number(counts.done||0)],['stat-unread',dashboard.unread]].forEach(([id,value])=>$('#'+id).textContent=number(value));
 const views=dashboard.views||[];$('#views-total').textContent=number(views.reduce((a,b)=>a+Number(b.views),0));const chart=$('#views-chart');chart.replaceChildren();
 const max=Math.max(1,...views.map(r=>Number(r.views)));
 for(const v of views){const row=node('div',undefined,'crm-view'),bar=node('progress');bar.max=max;bar.value=Number(v.views);bar.setAttribute('aria-label',v.day+': '+v.views);row.append(node('span',new Intl.DateTimeFormat(document.documentElement.lang==='en'?'en-GB':document.documentElement.lang==='uz'?'uz-UZ':'ru-RU',{day:'2-digit',month:'2-digit',timeZone:'Asia/Tashkent'}).format(new Date(v.day+'T12:00:00Z'))),bar,node('strong',number(v.views)));chart.append(row)}
 $('#telegram-state').textContent=tr(dashboard.telegramConfigured?'Telegram настроен':'Telegram ещё не подключён');
 const metrics=$('#metric-list');metrics.replaceChildren();const names={direct:'Прямые переходы',search:'Поисковики',social:'Социальные сети',referral:'Другие сайты',calculator:'Открытия калькулятора',submitted:'Отправленные заявки'};for(const [key,title] of Object.entries(names)){const group=node('div');group.append(node('dt',tr(title)),node('dd',number(dashboard.metrics?.[key]||0)));metrics.append(group);}

}
function renderProject(force=false){
 const r=project();$('#project-empty').hidden=!!r;$('#project-detail').hidden=!r;if(!r)return;
 $('#detail-client').textContent=admin?r.name:'';
 $('#detail-title').textContent=displayService(r);$('#detail-date').textContent=tr('Создана')+': '+date(r.created_at);
 const state=$('#detail-status');state.dataset.status=r.status;state.textContent=stateName(r.status);
 $('#detail-progress-value').textContent=number(r.progress)+'%';$('#detail-progress').value=r.progress;
 const stageList=$('#project-stages');stageList.replaceChildren();const idx=stages.indexOf(r.status);
 for(let i=0;i<stages.length;i++){const li=node('li',stateName(stages[i]));li.dataset.state=idx<0?'waiting':i<idx?'done':i===idx?'current':'waiting';stageList.append(li)}
 const meta=$('#project-meta');meta.replaceChildren();const add=(label,val)=>{if(!val)return;const group=node('div');group.append(node('dt',tr(label)),node('dd',val));meta.append(group)};
 add('Выбранный эскиз',r.concept?tr(concepts[r.concept]||r.concept):'');add('Бюджет',/^\d[\d ]* сум$/.test(r.budget||'')?number(Number(r.budget.replace(/[^0-9]/g,'')))+(document.documentElement.lang==='en'?' UZS':document.documentElement.lang==='uz'?" so'm":' сум'):tr(String(r.budget||'').replace(/[\u2013\u2014]/g,'-')));add('Желаемый срок',r.deadline);add('Последнее обновление',date(r.updated_at,true));
 $('#detail-description').textContent=r.details;
 try{const quote=JSON.parse(r.estimate_json||'null');if(quote){add('Предварительная стоимость',number(quote.total)+' UZS');add('Страницы:',String(quote.pages));const options={lang:'Дополнительный язык',forms:'Формы и интеграции',cms:'Управление контентом',hosting:'Помощь с размещением'};add('Выбранные функции:',quote.options.map(k=>localizedName(quote.optionNames?.[k])||tr(options[k]||k)).join(', '));}}catch{}
 add('Согласованная стоимость',r.agreed_price?number(r.agreed_price)+' UZS':'');add('Согласованный срок',r.agreed_deadline);add('Способ связи',tr(({chat:'Чат проекта',telegram:'Telegram',email:'Электронная почта'})[r.contact_method]||'Чат проекта'));if(r.contact_value)add('Контакт для связи',r.contact_value);
 $('#cancel-project').hidden=admin||!['new','review'].includes(r.status);$('#cancel-project').disabled=!!user?.restricted;$('#send-message').disabled=sending||!!user?.restricted;$('#file-form button').disabled=uploadBusy||!!user?.restricted;$('#review-form button').disabled=reviewBusy||!!user?.restricted;$('#review-panel').hidden=admin||r.status!=='done';$('#deliverable-label').hidden=!admin;
 if(force){loadFiles(r.id);loadDesigns(r.id,true);if(admin&&noteProject!==r.id)loadPrivateNote(r.id);}
 if(renderedStatus!==r.status){renderedStatus=r.status;renderDesigns();}
 if(!admin&&r.status==='done'&&reviewProject!==r.id){reviewProject=r.id;loadReview(r.id);}
 if(r.status!=='done')reviewProject='';
 $('#private-note-panel').hidden=!admin;$('#reply-template-label').hidden=!admin;

 $('#project-admin-form').hidden=!admin;
 if(admin&&(force||!projectDirty)){$('#project-status-select').value=r.status;$('#project-progress-input').value=r.progress;$('#agreed-price').value=r.agreed_price||'';$('#agreed-deadline').value=r.agreed_deadline||'';$('#agreed-date-picker').value=isoDay(r.agreed_deadline)||'';}
}
function renderEvents(){
 const r=project();if(!r)return;
 const nearBottom=eventContainer.scrollHeight-eventContainer.scrollTop-eventContainer.clientHeight<65;
 eventContainer.replaceChildren();
 if(!events.length)eventContainer.append(node('p',tr('История пока пуста. Напишите первое сообщение.'),'fine'));
 for(const ev of events){
  if(ev.kind==='message'){
   const bubble=node('article',undefined,'crm-event'+(ev.actor_role===(admin?'admin':'client')?' own':''));
   const row=node('div',undefined,'crm-event-meta');row.append(node('strong',roleName(ev.actor_role)),node('time',date(ev.created_at,true)));
   bubble.append(row,node('p',ev.body));eventContainer.append(bubble);
  }else{
   const content=ev.kind==='created'?tr('Заявка создана'):tr('Статус обновлён')+': '+stateName(ev.status)+' · '+number(ev.progress)+'%';
   eventContainer.append(node('p',date(ev.created_at,true)+' · '+content,'crm-event-system'));
  }
 }
 if(nearBottom)eventContainer.scrollTop=eventContainer.scrollHeight;
}
async function readSelectedEvents(force=false){
 if(!selectedId||eventLoading)return;const id=selectedId;eventLoading=true;
 try{
  const data=await requestJson('/api/requests/'+encodeURIComponent(id)+'/events');
  if(selectedId!==id)return;
  const changed=JSON.stringify(data.events)!==JSON.stringify(events);events=data.events;if(changed||force){renderEvents();loadDesigns(id);loadFiles(id);}
  const other=admin?'client':'admin';
  if(events.some(e=>e.actor_role===other&&!e.seen)){
   if(document.visibilityState==='visible'){
    await requestJson('/api/requests/'+encodeURIComponent(id)+'/read','POST',{});
    if(selectedId===id){events=events.map(e=>e.actor_role===other?{...e,seen:1}:e);const r=project();if(r)r.unread=0;renderList();if(admin)loadStats().catch(()=>{});}
   }
  }
 }catch{if(selectedId===id&&force)eventContainer.replaceChildren(node('p',tr('Не удалось загрузить данные.'),'fine'));}
 finally{eventLoading=false;if(selectedId&&selectedId!==id)readSelectedEvents(true);}
}
function selectProject(id,scroll=false){
 if(selectedId===id&&project()){readSelectedEvents(true);return}
 if(selectedId)drafts.set(selectedId,messageBody.value);
 selectedId=id;events=[];projectDirty=false;filesSignature='';reviewProject='';renderedStatus='';
 $('#file-form').reset();$('#file-status').textContent='';$('#file-list').replaceChildren(node('p',tr('Загрузка…'),'fine'));$('#review-form').reset();$('#review-status').textContent='';designVersions=[];designFiles=[];designLoaded=false;$('#design-status').textContent='';$('#design-publish-form').reset();renderDesigns();messageBody.value=drafts.get(id)||'';messageStatus('');$('#project-update-status').textContent='';
 renderList();renderProject(true);eventContainer.replaceChildren(node('p',tr('Загрузка…'),'fine'));readSelectedEvents(true);
 if(scroll&&matchMedia('(max-width:650px)').matches)$('#project-detail').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth',block:'start'});
}
async function loadStats(){if(!admin)return;dashboard=await requestJson('/api/dashboard');renderStats();}
async function refreshProjects(interactive=false){
 if(reloading)return;reloading=true;const refresh=$('#refresh-projects');refresh.disabled=true;
 try{
  const response=await requestJson('/api/requests');requests=response.requests;loaded=true;renderList();
  if(!project()&&requests.length)selectProject(requests.some(r=>r.id===requestedProject)?requestedProject:requests[0].id);
  else if(project()){renderProject();readSelectedEvents(interactive);}
  else renderProject();
  showStatus('');
  if(admin)try{await loadStats()}catch{if(interactive)showStatus('Не удалось загрузить статистику.')}
 }catch(err){if(err.message==='401'){location.replace('/account');return;}if(interactive||!loaded)showStatus('Не удалось загрузить данные.');}
 finally{refresh.disabled=false;reloading=false}
}
$('#project-search').addEventListener('input',renderList);
$('#project-filter').addEventListener('change',renderList);
$('#refresh-projects').addEventListener('click',()=>refreshProjects(true));
$('#refresh-events').addEventListener('click',()=>readSelectedEvents(true));
$('#project-status-select').addEventListener('change',()=>{projectDirty=true;const selected=$('#project-status-select').value;$('#project-progress-input').value=selected==='cancelled'?(project()?.progress||0):defaults[selected]});
$('#agreed-date-picker').addEventListener('change',()=>{projectDirty=true;$('#agreed-deadline').value=$('#agreed-date-picker').value;});
$('#agreed-deadline').addEventListener('input',()=>{$('#agreed-date-picker').value=isoDay($('#agreed-deadline').value)||'';});
$('#project-progress-input').addEventListener('input',()=>{projectDirty=true;});for(const k of ['agreed-price','agreed-deadline'])$('#'+k).addEventListener('input',()=>{projectDirty=true;});
$('#project-admin-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!admin||!selectedId)return;const id=selectedId,form=e.currentTarget,button=form.querySelector('button');button.disabled=true;
 try{
  const changes={status:$('#project-status-select').value,progress:Number($('#project-progress-input').value),agreed_price:$('#agreed-price').value?Number($('#agreed-price').value):null,agreed_deadline:$('#agreed-deadline').value};const data=await requestJson('/api/requests/'+encodeURIComponent(id),'PATCH',changes);
  if(selectedId===id){projectDirty=false;$('#project-update-status').textContent=tr('Изменения сохранены.');const r=project();if(r){r.progress=data.progress;r.status=data.status;r.agreed_price=changes.agreed_price;r.agreed_deadline=changes.agreed_deadline;renderProject(true);renderList();}}
  await refreshProjects(true);
 }catch{if(selectedId===id)$('#project-update-status').textContent=tr('Не удалось сохранить изменения.');}
 finally{button.disabled=false}
});
$('#message-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!selectedId||sending||user?.restricted)return;
 const id=selectedId,body=messageBody.value.trim();if(!body)return;const button=$('#send-message');sending=true;button.disabled=true;messageStatus('Отправляем…');
 try{await requestJson('/api/requests/'+encodeURIComponent(id)+'/events','POST',{body});
  drafts.delete(id);if(selectedId===id){messageBody.value='';messageStatus('Сообщение отправлено.');await readSelectedEvents(true);eventContainer.scrollTop=eventContainer.scrollHeight;}
  await refreshProjects();
 }catch{if(selectedId===id)messageStatus('Не удалось отправить сообщение.');}
 finally{sending=false;button.disabled=!!user?.restricted;}
});
document.addEventListener('vevivo-language',()=>{if(loaded){$('#account-title').textContent=tr(admin?'Панель управления':'Личный кабинет');$('#requests-heading').textContent=tr(admin?'Все заявки':'Мои заявки');$('#user-role').textContent=tr(admin?'Администратор':'Клиент');if(user?.guest)$('#user-email').textContent=tr('Гостевой кабинет');renderList();renderProject();renderEvents();renderStats();renderDesigns();}});
async function enterAccount(identity){
 user=identity;status.hidden=true;if(identity.guest&&upgrade){user={signedIn:false};$('#guest-upgrade-notice').hidden=false;}
 if(!user.signedIn){$('#signed-out').hidden=false;mountGoogle();return}
 $('#signed-out').hidden=true;
 if(!user.guest&&['home','contact'].includes(nextPage)){location.replace(window.vevivoPublicHref?.(nextContact?'/#contact':'/')||(nextContact?'/#contact':'/'));return}
 admin=user.admin===true;$('#signed-in').hidden=false;$('#user-email').textContent=user.guest?tr('Гостевой кабинет'):user.email||'';$('#guest-info').hidden=!user.guest;$('#delete-data').hidden=admin;$('#security-panel').hidden=!!user.guest;$('#site-review-panel').hidden=admin||!!user.guest;$('#site-review-form').querySelector('button').disabled=!!user.restricted;$('#user-role').textContent=tr(admin?'Администратор':'Клиент');
 $('#account-title').textContent=tr(admin?'Панель управления':'Личный кабинет');$('#requests-heading').textContent=tr(admin?'Все заявки':'Мои заявки');
 if(admin)$('#admin-dashboard').hidden=false;
 document.dispatchEvent(new CustomEvent('studio-account-ready',{detail:user}));
 if(admin){try{const p=await requestJson('/api/prices');for(const k of Object.keys(p.prices))if($('#price-form').elements[k])$('#price-form').elements[k].value=p.prices[k];}catch{}}
 try{const profile=await requestJson('/api/profile');$('#profile-form').elements.name.value=profile.name||'';}catch{}
 if(admin){loadSettings();loadTelegram();loadReviews();loadUsers();if(location.hash==='#telegram-bot'||nextPage==='telegram')openTelegramPanel();}else if(!user.guest){loadSiteReview();if(nextPage==='review')$('#site-review-panel').scrollIntoView({block:'start'});}
 await refreshProjects(true);
 setInterval(()=>{if(document.visibilityState==='visible'&&!sending)refreshProjects();},30000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshProjects();});
}
async function loadFiles(id){
 const list=$('#file-list'),seq=++filesSeq;try{const data=await requestJson('/api/requests/'+id+'/files');if(selectedId!==id||seq!==filesSeq)return;const signature=JSON.stringify(data.files);if(filesSignature===signature)return;filesSignature=signature;list.replaceChildren();designFiles=data.files.filter(f=>f.role==='admin'&&['application/pdf','image/png','image/jpeg','image/webp'].includes(f.mime));renderDesignFileOptions();for(const f of data.files){const line=node('div',undefined,'file-row'),a=node('a',f.name,'text-link');a.href='/api/requests/'+id+'/files/'+f.id;a.download=f.name;line.append(a,node('small',Math.ceil(f.size/1024)+' KB'+(f.kind==='deliverable'?' · '+tr('Готовые материалы'):'')));list.append(line);}}catch{if(selectedId===id&&seq===filesSeq&&!filesSignature)list.textContent=tr('Не удалось загрузить файлы.');}
}
$('#file-form').addEventListener('submit',async e=>{e.preventDefault();if(!selectedId||uploadBusy||user?.restricted)return;const file=$('#project-file').files[0],id=selectedId;if(!file||file.size<1||file.size>8*1024*1024){$('#file-status').textContent=tr('Проверьте размер и количество файлов.');return;}const button=e.currentTarget.querySelector('button');uploadBusy=true;button.disabled=true;try{const r=await fetch('/api/requests/'+id+'/files',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-File-Kind':$('#deliverable').checked?'deliverable':'reference'},body:file});if(!r.ok)throw Error();if(selectedId===id){$('#project-file').value='';$('#file-status').textContent=tr('Файл загружен.');loadFiles(id);readSelectedEvents(true);}}catch{if(selectedId===id)$('#file-status').textContent=tr('Не удалось загрузить файл.');}finally{uploadBusy=false;button.disabled=!!user?.restricted;}});
$('#cancel-project').addEventListener('click',async()=>{if(!selectedId||!confirm(tr('Отменить эту заявку?')))return;try{await requestJson('/api/requests/'+selectedId,'PATCH',{status:'cancelled'});await refreshProjects(true);}catch{showStatus('Не удалось сохранить изменения.');}});
async function loadReview(id){try{const data=await requestJson('/api/requests/'+id+'/review');if(selectedId!==id||reviewProject!==id||reviewBusy)return;const f=$('#review-form');if(!f.elements.body.value){f.elements.rating.value=data.review?.rating||5;f.elements.body.value=data.review?.body||'';}}catch{if(selectedId===id)reviewProject='';}}
$('#review-form').addEventListener('submit',async e=>{e.preventDefault();if(!selectedId||reviewBusy||user?.restricted)return;const id=selectedId,f=e.currentTarget,b=f.querySelector('button');reviewBusy=true;b.disabled=true;try{await requestJson('/api/requests/'+id+'/review','POST',{rating:Number(f.elements.rating.value),body:f.elements.body.value});if(selectedId===id)$('#review-status').textContent=tr('Отзыв отправлен на модерацию.');}catch{if(selectedId===id)$('#review-status').textContent=tr('Не удалось сохранить изменения.');}finally{reviewBusy=false;b.disabled=!!user?.restricted;}});
// Admin overview: no drag-only actions; keyboard and phone users select cards.
let overviewMode='board';
function isoDay(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
 const stamp=Date.parse(value+'T12:00:00Z');return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value?value:'';
}
function overviewCard(r){
 const b=node('button',undefined,'crm-project-item');b.type='button';b.setAttribute('aria-current',String(r.id===selectedId));
 b.append(node('strong',displayService(r)),node('span',r.name,'fine'));
 const row=node('span',undefined,'crm-item-bottom');row.append(node('span',number(r.progress)+'%','fine'));
 if(r.unread>0)row.append(node('span',number(r.unread)+' '+tr('новых'),'crm-unread'));
 b.append(row);if(r.agreed_deadline)b.append(node('span',tr('Согласованный срок')+': '+r.agreed_deadline,'fine'));
 b.onclick=()=>{selectProject(r.id);$('#project-detail').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});};
 return b;
}
function renderOverview(){
 if(!admin||!$('#project-overview').open)return;
 const board=$('#kanban-board'),calendar=$('#calendar-board');board.hidden=overviewMode!=='board';calendar.hidden=overviewMode!=='calendar';
 $('#overview-board').setAttribute('aria-pressed',String(overviewMode==='board'));$('#overview-calendar').setAttribute('aria-pressed',String(overviewMode==='calendar'));
 if(overviewMode==='board'){
  board.replaceChildren();
  for(const stage of [...stages,'cancelled']){
   const group=requests.filter(r=>r.status===stage),column=node('section',undefined,'kanban-col'),header=node('div',undefined,'kanban-head');
   header.append(node('strong',stateName(stage)),node('span',number(group.length),'crm-count'));column.append(header);
   if(!group.length)column.append(node('p',tr('Нет заказов'),'fine'));
   else group.forEach(r=>column.append(overviewCard(r)));board.append(column);
  }
 }else{
  calendar.replaceChildren();const active=requests.filter(r=>!['done','cancelled'].includes(r.status)),dates=new Map();
  for(const r of active){const key=isoDay(r.agreed_deadline)||'';if(!dates.has(key))dates.set(key,[]);dates.get(key).push(r);}
  const today=new Date(Date.now()+5*3600000).toISOString().slice(0,10);
  const sorted=[...dates.keys()].sort((a,b)=>a===''?1:b===''?-1:a.localeCompare(b));
  for(const day of sorted){const box=node('section',undefined,'calendar-group'),heading=node('h4',day?date(day+'T12:00:00Z'):tr('Без точной даты'));if(day&&day<today)heading.append(node('span',' · '+tr('Срок прошёл'),'calendar-overdue'));box.append(heading);dates.get(day).forEach(r=>box.append(overviewCard(r)));calendar.append(box);}
  if(!active.length)calendar.append(node('p',tr('Нет активных заказов'),'fine'));
 }
}
$('#project-overview').addEventListener('toggle',renderOverview);
$('#overview-board').addEventListener('click',()=>{overviewMode='board';renderOverview();});
$('#overview-calendar').addEventListener('click',()=>{overviewMode='calendar';renderOverview();});

// Notes are fetched only through the administrator-only endpoint.
let noteProject='',noteReady=false;
async function loadPrivateNote(id){
 noteProject=id;noteReady=false;const f=$('#private-note-form'),b=f.querySelector('button');f.elements.body.value='';f.elements.body.disabled=true;b.disabled=true;$('#private-note-status').textContent=tr('Загрузка…');
 try{const d=await requestJson('/api/requests/'+id+'/note');if(selectedId!==id||noteProject!==id)return;f.elements.body.value=d.note.body||'';f.elements.body.disabled=false;b.disabled=false;noteReady=true;$('#private-note-status').textContent='';}
 catch{if(selectedId===id)$('#private-note-status').textContent=tr('Не удалось загрузить данные.');}
}
$('#private-note-panel').addEventListener('toggle',()=>{if(admin&&selectedId&&$('#private-note-panel').open&&!noteReady)loadPrivateNote(selectedId);});
$('#private-note-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!admin||!selectedId||!noteReady||noteProject!==selectedId)return;
 const id=selectedId,f=e.currentTarget,b=f.querySelector('button');b.disabled=true;
 try{await requestJson('/api/requests/'+id+'/note','PATCH',{body:f.elements.body.value});if(id===selectedId)$('#private-note-status').textContent=tr('Изменения сохранены.');}
 catch{if(id===selectedId)$('#private-note-status').textContent=tr('Не удалось сохранить изменения.');}
 finally{if(id===selectedId)b.disabled=false;}
});

// Version approvals and revision requests are linked to real uploaded files.
let designVersions=[],designFiles=[],designLoaded=false,designSeq=0,designBusy=false;
const designDrafts=new Map(),designLabels={pending:'На согласовании',approved:'Согласовано',revision:'Нужны правки'};
function renderDesignFileOptions(){
 const f=$('#design-file'),selected=f.value;f.replaceChildren(new Option(tr('Выберите файл'),''));
 for(const file of designFiles)f.append(new Option(file.name,file.id));if(designFiles.some(x=>x.id===selected))f.value=selected;
 const r=project(),pending=designVersions.some(v=>v.state==='pending');
 const form=$('#design-publish-form');form.hidden=!admin||!r||['done','cancelled'].includes(r.status)||pending;
 form.querySelector('button').disabled=designBusy||!designLoaded||!designFiles.length;
}
function renderDesigns(){
 const list=$('#design-list');list.replaceChildren();const r=project();
 if(!r)return;
 if(!designLoaded)list.append(node('p',tr('Загрузка…'),'fine'));
 else if(!designVersions.length)list.append(node('p',tr('Макетов пока нет.'),'fine'));
 for(const [i,v] of designVersions.entries()){
  const card=node('article',undefined,'design-card'),head=node('div',undefined,'design-meta');head.append(node('h4','v'+v.version+' · '+v.title),roleBadge(v.state==='approved'?'done':v.state==='revision'?'cancelled':'pending',tr(designLabels[v.state]||designLabels.pending)));card.append(head,node('p',date(v.created_at,true),'fine'));
  if(v.description)card.append(node('p',v.description));
  const path='/api/requests/'+r.id+'/files/'+v.file_id;
  if(i===0&&v.mime?.startsWith('image/')){const img=node('img',undefined,'design-preview');img.src=path+'?preview=1';img.alt=v.title;img.loading='lazy';card.append(img);}
  const fileLink=node('a',tr('Скачать макет')+' · '+v.filename,'text-link');fileLink.href=path;fileLink.download=v.filename;card.append(fileLink);
  if(v.feedback)card.append(node('p',tr('Комментарий клиента')+': '+v.feedback));
  if(v.decided_at)card.append(node('p',tr('Решение принято')+': '+date(v.decided_at,true),'fine'));
  if(!admin&&!user?.guest&&!user?.restricted&&v.state==='pending'&&!['done','cancelled'].includes(r.status)){
   const form=node('form'),label=node('label',tr('Комментарий к макету'),'crm-field'),field=node('textarea');field.rows=3;field.maxLength=1500;field.placeholder=tr('Что изменить?');field.value=designDrafts.get(v.id)||'';field.oninput=()=>designDrafts.set(v.id,field.value);label.append(field);form.append(label);
   const buttons=node('div',undefined,'crm-tools');
   for(const [action,title,style] of [['approve','Согласовать макет','button dark'],['revise','Запросить правки','button outline']]){
    const b=node('button',tr(title),style);b.type='button';b.disabled=designBusy;b.onclick=()=>decideDesign(r.id,v.id,action,field,b);buttons.append(b);
   }
   form.addEventListener('submit',e=>e.preventDefault());form.append(buttons);card.append(form);
  }
  list.append(card);
 }
 renderDesignFileOptions();
}
async function loadDesigns(id,force=false){
 if(!id)return;const seq=++designSeq;
 try{const data=await requestJson('/api/requests/'+id+'/design');if(id!==selectedId||seq!==designSeq)return;const next=data.versions||[],changed=!designLoaded||JSON.stringify(next)!==JSON.stringify(designVersions);designLoaded=true;designVersions=next;if(changed||force)renderDesigns();}
 catch{if(id===selectedId&&seq===designSeq&&!designLoaded){$('#design-list').replaceChildren(node('p',tr('Не удалось загрузить данные.'),'fine'));}}
}
$('#refresh-designs').addEventListener('click',()=>selectedId&&loadDesigns(selectedId,true));
$('#design-publish-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,id=selectedId;if(!id||!admin||designBusy||!designLoaded)return;designBusy=true;renderDesignFileOptions();$('#design-status').textContent=tr('Отправляем…');
 try{await requestJson('/api/requests/'+id+'/design','POST',{action:'publish',title:f.elements.title.value,description:f.elements.description.value,file_id:$('#design-file').value});if(id===selectedId){f.reset();$('#design-status').textContent=tr('Макет отправлен на согласование.');await loadDesigns(id,true);await readSelectedEvents(true);}}
 catch(err){if(id===selectedId)$('#design-status').textContent=tr(err.message==='409'?'Сначала дождитесь решения по текущему макету.':'Не удалось сохранить изменения.');}
 finally{designBusy=false;if(id===selectedId)renderDesignFileOptions();}
});
async function decideDesign(id,vid,action,field,button){
 if(designBusy||id!==selectedId)return;
 const feedback=field.value.trim();if(action==='revise'&&!feedback){$('#design-status').textContent=tr('Опишите, что нужно изменить.');field.focus();return;}
 designBusy=true;renderDesigns();$('#design-status').textContent=tr('Отправляем…');
 try{await requestJson('/api/requests/'+id+'/design','POST',{action,version_id:vid,feedback});designDrafts.delete(vid);if(id===selectedId){$('#design-status').textContent=tr(action==='approve'?'Макет согласован.':'Запрос на правки отправлен.');await loadDesigns(id,true);await readSelectedEvents(true);}}
 catch(err){if(id===selectedId){$('#design-status').textContent=tr(err.message==='409'?'Решение по этой версии уже принято.':'Не удалось сохранить изменения.');await loadDesigns(id,true);}}
 finally{designBusy=false;renderDesigns();}
}
const replies={welcome:'Здравствуйте! Получили вашу заявку. Уточним детали проекта и свяжемся здесь.',materials:'Пожалуйста, прикрепите тексты, фотографии и примеры сайтов, которые вам нравятся.',review:'Макет готов к согласованию. Посмотрите его в разделе согласования дизайна.',work:'Продолжаем работу над проектом. Следующее обновление отправим в этом чате.',done:'Проект готов. Проверьте материалы в разделе файлов проекта.'};
$('#reply-template').addEventListener('change',e=>{
 if(!admin)return;const text=replies[e.target.value];e.target.value='';if(!text)return;const combined=[messageBody.value.trim(),tr(text)].filter(Boolean).join('\n\n');if(combined.length>2000){messageStatus('Сообщение слишком длинное.');return;}messageBody.value=combined;messageBody.focus();messageStatus('');
});
$('#print-proposal').addEventListener('click',()=>{
 const r=project();if(!r)return;const print=$('#proposal-print');print.replaceChildren(node('h1','vevivo. studio'),node('h2',tr('Коммерческое предложение')),node('p',tr('Заявка')+' '+r.id.slice(0,8)+' · '+date(r.created_at)),node('p',tr('Формат проекта')+': '+displayService(r)));
 const dl=node('dl'),add=(title,value)=>{const row=node('div');row.append(node('dt',tr(title)),node('dd',value||tr('Пока не определён')));dl.append(row);};
 try{const q=JSON.parse(r.estimate_json||'null');if(q){add('Предварительная стоимость',number(q.total)+' UZS');add('Количество страниц',String(q.pages));}}catch{}
 add('Согласованная стоимость',r.agreed_price?number(r.agreed_price)+' UZS':'');add('Согласованный срок',r.agreed_deadline);print.append(dl,node('h3',tr('Задача проекта')),node('p',r.details),node('p',tr('Предложение носит предварительный характер. Окончательные условия согласуются отдельно.')));
 document.body.classList.add('print-proposal');window.print();
});
window.addEventListener('afterprint',()=>{document.body.classList.remove('print-proposal');$('#proposal-print').replaceChildren();});

let ownSessions=[];
function renderOwnSessions(){
 const list=$('#sessions-list');list.replaceChildren();
 $('#sessions-revoke-all').disabled=!ownSessions.some(x=>!x.current);
 for(const session of [...ownSessions].sort((a,b)=>Number(b.current)-Number(a.current))){
  const row=node('div',undefined,'session-row'),info=node('div');
  info.append(node('strong',tr(session.current?'Текущий сеанс':'Другой сеанс')),node('p',tr('Действует до')+': '+date(session.expiresAt,true),'fine'));
  row.append(info);
  if(!session.current){const btn=node('button',tr('Завершить сеанс'),'button outline');btn.type='button';btn.onclick=()=>revokeOwnSessions({id:session.id},btn);row.append(btn);}
  list.append(row);
 }
 if(!ownSessions.length)list.append(node('p',tr('Активных сеансов нет.'),'fine'));
}
async function loadOwnSessions(){
 if(!user?.signedIn||user.guest)return;
 const refresh=$('#sessions-refresh');refresh.disabled=true;$('#sessions-status').textContent=tr('Загрузка…');
 try{const data=await requestJson('/api/security/sessions');ownSessions=data.sessions||[];renderOwnSessions();$('#sessions-status').textContent=tr('Активные сеансы')+': '+number(ownSessions.length);}
 catch{$('#sessions-status').textContent=tr('Не удалось загрузить данные.');}
 finally{refresh.disabled=false;}
}
async function revokeOwnSessions(body,button){
 if(!confirm(tr(body.allOthers?'Завершить все сеансы, кроме текущего?':'Завершить этот сеанс?')))return;
 button.disabled=true;
 try{await requestJson('/api/security/sessions/revoke','POST',body);await loadOwnSessions();$('#sessions-status').textContent=tr('Сеансы завершены.');}
 catch{$('#sessions-status').textContent=tr('Не удалось сохранить изменения.');button.disabled=false;}
}
$('#security-panel').addEventListener('toggle',()=>{if($('#security-panel').open)loadOwnSessions();});
$('#sessions-refresh').onclick=loadOwnSessions;
$('#sessions-revoke-all').onclick=()=>revokeOwnSessions({allOthers:true},$('#sessions-revoke-all'));
document.addEventListener('vevivo-language',()=>{if($('#security-panel').open)renderOwnSessions();});
$('#profile-form').addEventListener('submit',async e=>{e.preventDefault();try{await requestJson('/api/profile','PATCH',{name:e.currentTarget.elements.name.value});$('#profile-status').textContent=tr('Изменения сохранены.');}catch{$('#profile-status').textContent=tr('Не удалось сохранить изменения.');}});
$('#delete-data').addEventListener('click',async()=>{if(!confirm(tr('Удалить все свои заявки, сообщения, файлы и отзывы? Действие необратимо.')))return;try{await requestJson('/api/profile/delete','POST',{confirm:true});if(user.guest)await requestJson('/api/guest/logout','POST',{});else await requestJson('/api/auth/logout','POST',{});location.replace('/account');}catch{showStatus('Не удалось сохранить изменения.');}});
let siteSettings=null,contentLang='ru';
const settingsLabels={visit:'Сайт-визитка',landing:'Лендинг',multi:'Многостраничный сайт',edit:'Правки сайта',lang:'Дополнительный язык',forms:'Формы и интеграции',cms:'Управление контентом',hosting:'Помощь с размещением',cafe:'MOKA',studio:'MONO',product:'FORME'};
function settingChecks(id,keys,disabled,days){
 const container=$('#'+id);container.replaceChildren();for(const k of keys){const group=node('div',undefined,'setting-row'),label=node('label',undefined,'setting-check'),input=node('input');input.type='checkbox';input.dataset.key=k;input.checked=!disabled.includes(k);label.append(input,document.createTextNode(tr(settingsLabels[k])));group.append(label);
 if(days){const duration=node('label',tr('дн.'),'crm-field'),input=node('input');input.type='number';input.min=1;input.max=365;input.required=true;input.value=days[k];input.dataset.day=k;duration.append(input);group.append(duration);}container.append(group);}
}
function saveContent(){if(!siteSettings)return;captureEditors();for(const field of ['headline','faq','terms'])siteSettings[field][contentLang]=$('#content-'+field).value;}
function showContent(){for(const field of ['headline','faq','terms'])$('#content-'+field).value=siteSettings[field][contentLang]||'';renderEditors();}
const emptyLocale=()=>({ru:'',en:'',uz:''});
function editorField(row,label,value,handler,multi=false){const lab=node('label',tr(label),'crm-field'),input=node(multi?'textarea':'input');if(multi)input.rows=2;input.value=value||'';input.addEventListener('input',()=>handler(input.value));lab.append(input);row.append(lab);return input;}
function editorRow(container,heading,remove){const row=node('div',undefined,'setting-row');if(heading)row.append(node('strong',tr(heading)));if(remove){const button=node('button',tr('Удалить'),'button outline');button.type='button';button.onclick=()=>{remove();renderEditors();};row.append(button);}container.append(row);return row;}
function renderEditors(){
 if(!siteSettings)return;
 const cat=$('#custom-catalog'),faq=$('#custom-faqs'),portfolio=$('#custom-portfolio'),cards=$('#content-cards');for(const el of [cat,faq,portfolio,cards])el.replaceChildren();
 for(const item of siteSettings.catalog){const row=editorRow(cat,item.type==='main'?'Формат проекта':'Дополнительная услуга',()=>{siteSettings.catalog=siteSettings.catalog.filter(x=>x!==item);});
  editorField(row,'Название',item.name[contentLang],v=>item.name[contentLang]=v);
  editorField(row,'Описание',item.description[contentLang],v=>item.description[contentLang]=v,true);
  const price=editorField(row,'Стоимость',item.price,v=>item.price=Number(v));price.type='number';price.min=1;price.max=100000000;
  if(item.type==='main'){const days=editorField(row,'дн.',item.days,v=>item.days=Number(v));days.type='number';days.min=1;days.max=365;}
  for(const [field,title] of [['enabled','Активно'],...(item.type==='main'?[['multi','Многостраничный сайт']]:[])]){const label=node('label',undefined,'setting-check'),input=node('input');input.type='checkbox';input.checked=!!item[field];input.onchange=()=>item[field]=input.checked;label.append(input,document.createTextNode(tr(title)));row.append(label);}
 }
 for(const [key,group] of [['serviceCopy',['visit','landing','multi','edit']],['demoCopy',['cafe','studio','product']]])for(const k of group){const current=siteSettings[key][k]||(siteSettings[key][k]={name:emptyLocale(),description:emptyLocale()}),row=editorRow(cards,settingsLabels[k]);editorField(row,'Название',current.name[contentLang],v=>current.name[contentLang]=v);editorField(row,'Описание',current.description[contentLang],v=>current.description[contentLang]=v,true);}
 for(const item of siteSettings.faqs){const row=editorRow(faq,'Вопрос',()=>{siteSettings.faqs=siteSettings.faqs.filter(x=>x!==item);});editorField(row,'Вопрос',item.q[contentLang],v=>item.q[contentLang]=v);editorField(row,'Ответ',item.a[contentLang],v=>item.a[contentLang]=v,true);}
 for(const item of siteSettings.portfolio){const row=editorRow(portfolio,'Проект',()=>{siteSettings.portfolio=siteSettings.portfolio.filter(x=>x!==item);});editorField(row,'Название',item.name[contentLang],v=>item.name[contentLang]=v);editorField(row,'Описание',item.description[contentLang],v=>item.description[contentLang]=v,true);const link=editorField(row,'Ссылка',item.url,v=>item.url=v);link.type='url';const label=node('label',tr('Тип проекта'),'crm-field'),select=node('select');for(const [value,title] of [['own','Собственный проект'],['client','Клиентский проект']]){const option=node('option',tr(title));option.value=value;select.append(option);}select.value=item.type;select.onchange=()=>item.type=select.value;label.append(select);row.append(label);}
}
function captureEditors(){} // Each editor field updates the settings object while typing.
for(const [id,type] of [['add-main','main'],['add-extra','extra']])$('#'+id).onclick=()=>{if(!siteSettings||siteSettings.catalog.length>=25)return;siteSettings.catalog.push({id:'custom_'+crypto.randomUUID().replaceAll('-','').slice(0,12),type,name:emptyLocale(),description:emptyLocale(),days:7,price:100000,enabled:true,multi:false});renderEditors();};
$('#add-faq').onclick=()=>{if(siteSettings&&siteSettings.faqs.length<20){siteSettings.faqs.push({q:emptyLocale(),a:emptyLocale()});renderEditors();}};
$('#add-portfolio').onclick=()=>{if(siteSettings&&siteSettings.portfolio.length<15){siteSettings.portfolio.push({name:emptyLocale(),description:emptyLocale(),url:'',type:'own'});renderEditors();}};
$('#content-language').addEventListener('change',e=>{if(!siteSettings)return;saveContent();contentLang=e.target.value;showContent();});
async function loadSettings(){try{const data=await requestJson('/api/admin/settings');siteSettings=data.settings;const form=$('#studio-settings-form');form.elements.telegram.value=siteSettings.telegram;for(const k of ['maintenance','notifyCreated','notifyMessage'])form.elements[k].checked=siteSettings[k];settingChecks('service-settings',['visit','landing','multi','edit'],siteSettings.disabledServices,siteSettings.days);settingChecks('extra-settings',['lang','forms','cms','hosting'],siteSettings.disabledExtras);settingChecks('demo-settings',['cafe','studio','product'],siteSettings.disabledDemos);showContent();}catch{$('#studio-settings-status').textContent=tr('Не удалось загрузить данные.');}}
$('#studio-settings-form').addEventListener('submit',async e=>{e.preventDefault();if(!siteSettings)return;const form=e.currentTarget;saveContent();if(siteSettings.catalog.some(x=>!x.name.ru.trim()||!Number.isSafeInteger(x.price)||x.price<1||x.price>100000000)||siteSettings.faqs.some(x=>!x.q.ru.trim()||!x.a.ru.trim())||siteSettings.portfolio.some(x=>!x.name.ru.trim())){$('#studio-settings-status').textContent=tr('Заполните название и обязательные поля на русском языке.');return;}for(const [field,id] of [['disabledServices','service-settings'],['disabledExtras','extra-settings'],['disabledDemos','demo-settings']])siteSettings[field]=[...$('#'+id).querySelectorAll('input[data-key]:not(:checked)')].map(el=>el.dataset.key);for(const el of form.querySelectorAll('[data-day]'))siteSettings.days[el.dataset.day]=Number(el.value);siteSettings.telegram=form.elements.telegram.value;for(const k of ['maintenance','notifyCreated','notifyMessage'])siteSettings[k]=form.elements[k].checked;try{await requestJson('/api/admin/settings','PATCH',siteSettings);$('#studio-settings-status').textContent=tr('Изменения сохранены.');}catch{$('#studio-settings-status').textContent=tr('Не удалось сохранить изменения.');}});
function openTelegramPanel(){const panel=$('#telegram-bot');if(!admin||!panel)return;panel.open=true;requestAnimationFrame(()=>panel.scrollIntoView({block:'start'}));}
$('#telegram-jump').addEventListener('click',openTelegramPanel);
function pairLink(pair){$('#telegram-pair-link').hidden=!pair;$('#telegram-finish').hidden=!pair;$('#telegram-finish').disabled=!pair;if(pair)$('#telegram-pair-link').href='https://t.me/'+encodeURIComponent(pair.username)+'?start='+encodeURIComponent(pair.code);}
const botErrors={
 'Invalid bot token':'Токен не подходит. Скопируйте его заново из BotFather.',
 'Telegram webhook conflict':'У бота уже есть другое подключение. Используйте отдельного бота для Vevivo.',
 'Bot already connected':'Бот уже подключён. Сначала отключите его, если хотите заменить.',
 'Pairing expired':'Ссылка или код устарели. Начните подключение или перенос заново.',
 'Pairing message not found':'Нажмите Start в боте по ссылке, затем подтвердите подключение здесь.',
 'Secure storage not configured':'Защищённое хранилище недоступно.',
 'Telegram delivery failed':'Бот не смог доставить сообщение. Запустите диагностику.',
 'Telegram bot blocked':'Получатель заблокировал бота. Разблокируйте его или смените получателя уведомлений.',
 'Telegram chat unavailable':'Telegram не находит привязанный чат. Нажмите «Сменить получателя уведомлений».',
 'Telegram network unavailable':'Сервер сайта не смог соединиться с Telegram. Попробуйте позже.',
 'Telegram timeout':'Telegram не ответил вовремя. Повторите проверку.',
 'Telegram service unavailable':'Сервис Telegram временно недоступен.',
 'Telegram invalid receipt':'Telegram не вернул подтверждение отправки. Проверьте чат и повторите позже.',
 'Telegram request rejected':'Telegram отклонил запрос. Запустите диагностику или восстановите команды.',
 'Telegram rate limit':'Telegram ограничил частоту запросов. Попробуйте позже.',
 'Telegram unavailable':'Не удалось получить ответ Telegram. Запустите диагностику.',
 'Telegram busy':'Другая операция с ботом уже выполняется. Повторите позже.',
 'Invalid recipient code':'Неверный шестизначный код. Проверьте сообщение в новом Telegram-чате.',
 'Telegram commands unavailable':'Уведомления подключены, но команды пока не удалось включить. Попробуйте восстановить команды.',
 'Environment configuration':'Бот настроен серверными переменными.',
 'Not configured':'Сначала подключите бота.'
};
async function telegramRequest(body){
 const resp=await fetch('/api/admin/telegram',{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await resp.json().catch(()=>({}));if(!resp.ok)throw Error(data.error||'Telegram connection failed');return data;
}
function botStatus(message){$('#telegram-admin-status').textContent=tr(message);}
function showRecipientTransfer(data){
 const panel=$('#telegram-rebind-panel');panel.hidden=!data;
 if(data){$('#telegram-rebind-link').href='https://t.me/'+encodeURIComponent(data.username)+'?start='+encodeURIComponent(data.code);}
}
function botError(e){botStatus(botErrors[e.message]||'Не удалось подключиться к Telegram. Попробуйте ещё раз.');}
$('#telegram-bot').addEventListener('toggle',()=>{if(admin&&$('#telegram-bot').open)loadTelegram();});
async function loadTelegram(){
 try{
  const data=await telegramRequest();pairLink(data.pairing);
  $('#telegram-form').hidden=data.configured;
  $('#telegram-test').disabled=!data.configured;
  $('#telegram-disconnect').disabled=!data.configured&& !data.pairing;
  $('#telegram-disconnect').hidden=data.source==='environment';
  $('#telegram-commands').hidden=!data.configured||data.source==='environment';
  $('#telegram-diagnose').hidden=!data.configured;
  $('#telegram-rebind').hidden=!data.configured||data.source==='environment';
  showRecipientTransfer(data.rebind);
  $('#telegram-queue-panel').hidden=!data.configured;
  $('#telegram-queue-status').textContent=tr('Ожидают отправки')+': '+number(data.queue?.pending||0)+' · '+tr('Новые заявки')+': '+number(data.queue?.created||0)+' · '+tr('Новые сообщения')+': '+number(data.queue?.messages||0);
  $('#telegram-notify-settings').textContent=tr(data.notifyCreated&&data.notifyMessage?'Оба типа уведомлений включены.':'Некоторые уведомления отключены. Проверьте настройки сайта.')+' '+(data.inbound?tr('Последняя команда боту')+': '+date(data.inbound,true):tr('Пока нет подтверждённых входящих команд.'));
  $('#telegram-inbound-health').textContent=data.inbound?date(data.inbound,true):tr('Нет подтверждения');
  $('#telegram-outbound-health').textContent=data.confirmed?date(data.confirmed.created_at,true):tr('Нет подтверждения');
  $('#telegram-enable-alerts').hidden=!data.configured||(data.notifyCreated&&data.notifyMessage);
  $('#telegram-created-health').textContent=data.eventReceipts?.created?date(data.eventReceipts.created.created_at,true):tr('Нет подтверждения');
  $('#telegram-message-health').textContent=data.eventReceipts?.message?date(data.eventReceipts.message.created_at,true):tr('Нет подтверждения');
  $('#telegram-queue-detail').textContent=tr('Ошибки отправки')+': '+number(data.queue?.failed||0)+' · '+tr('Нужен ручной повтор')+': '+number(data.queue?.exhausted||0)+(data.paused?' · '+tr('Пауза по лимиту Telegram.'):'');
  $('#telegram-retry').disabled=!(data.queue?.pending>0)||data.paused;
  $('#telegram-connected-link').hidden=!(data.configured&&data.username);
  if(data.configured&&data.username)$('#telegram-connected-link').href='https://t.me/'+encodeURIComponent(data.username);
  $('#telegram-admin-status').textContent=(data.configured?tr('Telegram настроен'):data.pairing?tr('Откройте бота и нажмите Start, затем подтвердите подключение.'):tr('Telegram ещё не подключён'))+(data.username?' · @'+data.username:'')+(data.last?' · '+tr(data.last.ok?'Telegram подтвердил отправку.':botErrors[data.last.error_code]||'Ошибка доставки уведомления.')+(data.last.receipt?' (ID '+data.last.receipt+')':''):'');
  $('#telegram-command-status').textContent=data.configured?tr(data.commands?'Команды бота включены.':'Команды бота не подключены. Включите их кнопкой выше.'):'';
 }catch{botStatus('Не удалось загрузить данные.');}
}
$('#telegram-form').addEventListener('submit',async e=>{
 e.preventDefault();const field=e.currentTarget.elements.token,button=e.currentTarget.querySelector('button');button.disabled=true;
 try{const data=await telegramRequest({action:'start',token:field.value.trim()});field.value='';pairLink(data);$('#telegram-disconnect').disabled=false;botStatus('Откройте бота и нажмите Start, затем подтвердите подключение.');}catch(err){botError(err);}finally{button.disabled=false;}
});
for(const [id,action] of [['telegram-finish','finish'],['telegram-commands','commands'],['telegram-disconnect','disconnect']]){
 $('#'+id).addEventListener('click',async()=>{
  if(action==='disconnect'&&!confirm(tr('Отключить Telegram-бота?')))return;
  const btn=$('#'+id);btn.disabled=true;
  try{const data=await telegramRequest({action});await loadTelegram();if(action==='test')$('#telegram-admin-status').textContent=tr('Telegram подтвердил отправку.')+' ID: '+data.ref+' · #'+data.receipt;if(action==='finish'&&data.deliveryConfirmed===false)botStatus('Получатель подтверждён, но отправка пока не подтверждена. Запустите диагностику.');else if(action==='finish'&&!data.commands)botStatus('Уведомления подключены, но команды пока не удалось включить. Попробуйте восстановить команды.');}
  catch(err){botError(err);btn.disabled=false;}
  finally{if(action==='commands')btn.disabled=false;}
 });
}
$('#telegram-test').addEventListener('click',async()=>{
 const btn=$('#telegram-test'),box=$('#telegram-test-results');btn.disabled=true;box.hidden=false;box.textContent=tr('Проверяем…');
 try{
  const data=await telegramRequest({action:'test_events'});
  box.replaceChildren(node('h3',tr('Результат двух тестовых уведомлений')));
  for(const result of data.results||[]){
   const row=node('div',undefined,'telegram-diagnostic-row');
   row.append(node('strong',tr(result.kind==='created'?'Новая заявка':'Новое сообщение')),node('span',result.ok?tr('Telegram подтвердил отправку.')+' #'+result.receipt:tr(botErrors[result.reason]||'Ошибка доставки уведомления.')));
   box.append(row);
  }
  box.append(node('p',tr('Это тестовые уведомления. Заказы и сообщения клиентов не создаются.'),'fine'));
  await loadTelegram();
 }catch(err){box.textContent=tr(botErrors[err.message]||'Не удалось подключиться к Telegram. Попробуйте ещё раз.');}
 finally{btn.disabled=false;}
});
$('#telegram-enable-alerts').addEventListener('click',async()=>{
 const btn=$('#telegram-enable-alerts');btn.disabled=true;
 try{
  await telegramRequest({action:'enable_alerts'});
  if(siteSettings){for(const key of ['notifyCreated','notifyMessage']){siteSettings[key]=true;$('#studio-settings-form').elements[key].checked=true;}}
  await loadTelegram();botStatus('Оба типа уведомлений включены.');
 }catch(err){botError(err);}finally{btn.disabled=false;}
});
$('#telegram-retry').addEventListener('click',async()=>{
 const button=$('#telegram-retry');button.disabled=true;botStatus('Проверяем…');
 try{const data=await telegramRequest({action:'retry'});await loadTelegram();botStatus(data.ok?'Telegram подтвердил отправку.':botErrors[data.reason]||'Нет уведомлений, готовых к отправке.');}
 catch(err){botError(err);button.disabled=false;}
});
$('#telegram-rebind').addEventListener('click',async()=>{
 const btn=$('#telegram-rebind');btn.disabled=true;
 try{const data=await telegramRequest({action:'rebind_start'});showRecipientTransfer(data);$('#telegram-rebind-form').reset();botStatus('Откройте ссылку с новым аккаунтом Telegram.');}
 catch(err){botError(err);}finally{btn.disabled=false;}
});
$('#telegram-rebind-form').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget,button=form.querySelector('button[type=submit]');button.disabled=true;
 try{await telegramRequest({action:'rebind_confirm',pin:form.elements.pin.value.trim()});form.reset();await loadTelegram();botStatus('Получатель подтверждён. Откройте бота, отправьте /start и отдельно проверьте уведомления.');}
 catch(err){botError(err);}finally{button.disabled=false;}
});
$('#telegram-rebind-cancel').addEventListener('click',async()=>{
 try{await telegramRequest({action:'rebind_cancel'});$('#telegram-rebind-form').reset();showRecipientTransfer(null);botStatus('Перенос отменён.');}catch(err){botError(err);}
});
$('#telegram-diagnose').addEventListener('click',async()=>{
 const button=$('#telegram-diagnose'),box=$('#telegram-diagnostics');button.disabled=true;box.hidden=false;box.textContent=tr('Проверяем…');
 try{
  const d=await telegramRequest({action:'diagnose'}),hook={connected:'Вебхук зарегистрирован.',missing:'Вебхук не настроен. Восстановите команды.',other:'Бот подключён к другому сервису.'},issue={timeout:'Telegram сообщает о тайм-ауте вебхука.',tls:'Telegram сообщает об ошибке SSL.',forbidden:'Telegram не может получить доступ к вебхуку.',response:'Telegram сообщает об ошибке ответа вебхука.'};
  box.replaceChildren();
  const line=(label,value)=>{const row=node('div',undefined,'telegram-diagnostic-row');row.append(node('strong',tr(label)),node('span',value));box.append(row);};
  line('Исходящий доступ к Telegram',d.api==='reachable'?tr('API отвечает; токен действителен.'):tr(botErrors[d.api]||'Не удалось получить ответ Telegram.'));
  line('Вебхук',d.webhook==='unknown'?tr(botErrors[d.webhookError]||'Не удалось получить ответ Telegram.'):tr(hook[d.webhook]||hook.missing));
  line('Входящие команды',d.inbound?date(d.inbound,true):tr('Нет подтверждения'));
  line('Подтверждённая отправка',d.confirmed?date(d.confirmed.created_at,true):tr('Нет подтверждения'));
  if(d.pending!==null)line('Ожидают обработки',number(d.pending));
  if(d.last&&!d.last.ok)line('Последняя ошибка',tr(botErrors[d.last.error_code]||'Ошибка доставки уведомления.'));
  if(d.issue)box.append(node('p',tr(issue[d.issue]||issue.response),'fine'));
  box.append(node('p',tr('Если /ping отвечает, а отправка не подтверждена, команда /alerts поможет открыть ожидающие события. Автоматическая доставка и ответ на команду проверяются отдельно.'),'fine'));
 }catch(err){box.textContent=tr(botErrors[err.message]||'Не удалось подключиться к Telegram. Попробуйте ещё раз.');}
 finally{button.disabled=false;}
});
async function loadReviews(){loadSiteReviews();try{const data=await requestJson('/api/admin/reviews'),list=$('#admin-reviews');list.replaceChildren();for(const r of data.reviews){const entry=node('article',undefined,'review-admin'),text=node('p',String(r.rating)+' ★ · '+r.body),btn=node('button',tr(r.approved?'Скрыть отзыв':'Опубликовать отзыв'),'button outline');btn.type='button';btn.onclick=async()=>{try{await requestJson('/api/admin/reviews','PATCH',{id:r.request_id,approved:!r.approved});loadReviews();}catch{showStatus('Не удалось сохранить изменения.');}};entry.append(text,btn);list.append(entry);}if(!data.reviews.length)list.textContent=tr('Отзывов пока нет.');}catch{}}
$('#refresh-reviews').addEventListener('click',loadReviews);
$('#refresh-audit').addEventListener('click',async()=>{try{const data=await requestJson('/api/admin/audit'),list=$('#audit-list');list.replaceChildren();for(const entry of data.entries)list.append(node('li',date(entry.created_at,true)+' · '+entry.action));}catch{showStatus('Не удалось загрузить данные.');}});
async function loadSiteReview(){try{const data=await requestJson('/api/reviews');if(data.review){const f=$('#site-review-form');f.elements.rating.value=data.review.rating;f.elements.body.value=data.review.body;$('#site-review-status').textContent=tr(data.review.approved?'Ваш отзыв опубликован.':'Отзыв на модерации.');}}catch{}}
$('#site-review-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,button=f.querySelector('button');if(user?.restricted)return;button.disabled=true;try{await requestJson('/api/reviews','POST',{rating:Number(f.elements.rating.value),body:f.elements.body.value,website:f.elements.website.value});$('#site-review-status').textContent=tr('Отзыв отправлен на модерацию.');}catch(err){$('#site-review-status').textContent=tr('Не удалось отправить отзыв. Попробуйте позже.');}finally{button.disabled=false;}});
async function loadSiteReviews(){try{const data=await requestJson('/api/admin/site-reviews'),list=$('#admin-site-reviews');list.replaceChildren();for(const r of data.reviews){const row=node('article',undefined,'review-admin');row.append(node('p',String(r.rating)+' ★ · '+r.body));const button=node('button',tr(r.approved?'Скрыть отзыв':'Опубликовать отзыв'),'button outline');button.type='button';button.disabled=!r.approved&&r.state==='blocked';button.onclick=async()=>{try{await requestJson('/api/admin/site-reviews','PATCH',{id:r.user_id,approved:!r.approved});loadSiteReviews();}catch{showStatus('Не удалось сохранить изменения.');}};row.append(button);list.append(row);}if(!data.reviews.length)list.textContent=tr('Отзывов пока нет.');}catch{}}
let allUsers=[],selectedUser='',nextUsersOffset=null,usersLoadSeq=0,usersSearchTimer;
const userStates={active:'Активные',restricted:'Ограниченные',blocked:'Заблокированные'};
const actLabels={login:'Вход',logout:'Выход',visit:'Посещение кабинета',active:'Активность','request.create':'Новая заявка','request.cancel':'Отмена заявки','chat.message':'Сообщение в проекте','file.upload':'Загрузка файла','profile.update':'Изменение профиля','session.revoke':'Завершение сеанса','site.review':'Отзыв о сайте','project.review':'Отзыв о проекте','project.update':'Изменение проекта','design.approve':'Макет согласован','design.revise':'Запрошены правки'};
function renderUsers(){
 const list=$('#users-list');list.replaceChildren();const filtered=allUsers;
 for(const u of filtered){const btn=node('button',undefined,'user-row');btn.type='button';btn.setAttribute('aria-current',String(selectedUser===u.id));const wrap=node('div'),name=node('strong',u.name||u.email||tr('Пользователь без имени'));wrap.append(name,node('small',u.name?u.email:''));const summary=node('div',undefined,'user-summary');summary.append(node('span',tr(u.owner?'Администратор':userStates[u.state]||userStates.active),'crm-status'),node('small',tr('Заявки')+': '+number(u.requests)+' · '+tr('Действия за 7 дней')+': '+number(u.activity)));btn.append(wrap,summary);btn.onclick=()=>selectUser(u.id);list.append(btn);}
 if(!filtered.length)list.append(node('p',tr('Пользователей пока нет.')));
}
async function loadUsers(append=false){
 const seq=++usersLoadSeq,more=$('#more-users'),offset=append?nextUsersOffset:0;if(offset===null)return;more.disabled=true;
 try{const q=$('#user-search').value.trim(),state=$('#user-filter').value;
 const data=await requestJson('/api/admin/users?'+new URLSearchParams({q,state,offset}));
 if(seq!==usersLoadSeq)return;
 allUsers=append?[...allUsers,...data.users.filter(u=>!allUsers.some(x=>x.id===u.id))]:data.users;
 nextUsersOffset=data.nextOffset;more.hidden=nextUsersOffset===null;renderUsers();
 $('#users-status').textContent=tr('Пользователи')+': '+number(allUsers.length)+(nextUsersOffset!==null?'+':'');
 if(selectedUser&&allUsers.some(u=>u.id===selectedUser))selectUser(selectedUser);
 else {selectedUser='';$('#user-activity-panel').hidden=true;}
 }catch{if(seq===usersLoadSeq)$('#users-status').textContent=tr('Не удалось загрузить данные.');}
 finally{if(seq===usersLoadSeq)more.disabled=false;}
}
async function selectUser(id){if(selectedUser!==id){$('#user-activity-list').replaceChildren(node('p',tr('Загрузка…'),'fine'));$('#user-projects').replaceChildren();}selectedUser=id;const u=allUsers.find(x=>x.id===id);if(!u)return;renderUsers();$('#user-activity-panel').hidden=false;$('#activity-user-title').textContent=u.name||u.email||tr('Пользователь без имени');const actions=$('#user-actions');actions.replaceChildren();
 if(!u.owner){for(const [action,label] of [['active','Восстановить доступ'],['restricted','Ограничить отправку'],['blocked','Заблокировать аккаунт'],['revoke','Завершить все сеансы']]){
  const button=node('button',tr(label),'button outline');button.type='button';button.disabled=action===u.state;button.onclick=async()=>{if(!confirm(tr('Изменить доступ этого пользователя?')+' '+tr(label)))return;button.disabled=true;try{await requestJson('/api/admin/users','PATCH',{id,action});await loadUsers();}catch{$('#users-status').textContent=tr('Не удалось сохранить изменения.');button.disabled=false;}};actions.append(button);
 }}
 try{const data=await requestJson('/api/admin/user-activity?user='+encodeURIComponent(id));if(selectedUser!==id)return;const events=$('#user-activity-list'),projects=$('#user-projects');events.replaceChildren();projects.replaceChildren();projects.append(node('p',tr('Заявки')+': '+number(data.projects.length),'fine'));for(const r of data.projects){const a=node('a',tr(r.service)+' · '+stateName(r.status),'text-link user-project-link');a.href='/account?project='+r.id;projects.append(a);}for(const event of data.events){const row=node('div',undefined,'user-activity-row');row.append(node('span',tr(actLabels[event.action]||event.action)),node('small',date(event.created_at,true)));events.append(row);}if(!data.events.length)events.append(node('p',tr('Действий пока нет.'),'fine'));}
 catch{if(selectedUser===id)$('#users-status').textContent=tr('Не удалось загрузить данные.');}
}
$('#refresh-users').onclick=()=>loadUsers();$('#more-users').onclick=()=>loadUsers(true);$('#user-search').oninput=()=>{clearTimeout(usersSearchTimer);usersSearchTimer=setTimeout(()=>loadUsers(),300);};$('#user-filter').onchange=()=>loadUsers();
(async()=>{try{await enterAccount(await requestJson('/api/me'))}catch{showStatus('Не удалось загрузить данные.');}})();
$('#price-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const input=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,Number(v)]));const button=form.querySelector('button');button.disabled=true;try{await requestJson('/api/prices','PATCH',input);$('#price-status').textContent=tr('Цены сохранены.');}catch{$('#price-status').textContent=tr('Не удалось сохранить изменения.');}finally{button.disabled=false;}});
})();
