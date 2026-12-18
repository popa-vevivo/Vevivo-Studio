(() => {
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const store=(key,value)=>{try{localStorage.setItem(key,value)}catch{}};
const read=key=>{try{return localStorage.getItem(key)}catch{return null}};
const publicPage=document.documentElement.dataset.publicPage;
let lang=publicPage?(new URLSearchParams(location.search).has('lang')?document.documentElement.lang:(['ru','uz','en'].includes(read('vevivo-lang'))?read('vevivo-lang'):document.documentElement.lang)):(['ru','uz','en'].includes(read('vevivo-lang'))?read('vevivo-lang'):'ru');
const translations=window.VEVIVO_TRANSLATIONS||{};
const tr=t=>lang==='ru'?t:(translations[t]?.[lang]??t);
window.tr=tr;
const language=$('#lang'); const textNodes=[]; const attributes=[];
const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
while(walker.nextNode()){
 const n=walker.currentNode,visible=n.textContent.trim();let k=visible,original=n.textContent;
 const marker=n.previousSibling;
 if(marker?.nodeType===8&&marker.data.startsWith('vevivo-i18n:')){
   try{k=new TextDecoder().decode(Uint8Array.from(atob(marker.data.slice(12)),c=>c.charCodeAt(0)));original=n.textContent.replace(visible,k)}catch{}
 }
 if(n.parentElement&&!['SCRIPT','STYLE'].includes(n.parentElement.tagName)&&Object.hasOwn(translations,k))textNodes.push([n,original,k]);
}
$$('[placeholder],[aria-label],[title],[alt]').forEach(el=>['placeholder','aria-label','title','alt'].forEach(a=>{const v=el.getAttribute('data-vevivo-original-'+a)||el.getAttribute(a);if(v&&translations[v])attributes.push([el,a,v]);}));
const prices={},studio={disabledServices:[],disabledExtras:[],disabledDemos:[],days:{},telegram:'vevivo_studio',catalog:[],portfolio:[],faqs:[],demoCopy:{},serviceCopy:{}};
let currentQuote=null,pricesReady=false,settingsReady=false,restoredService='',catalogueLoading=false,catalogueFailed=false,submissionBusy=false;
const serviceNames={visit:'Сайт-визитка',landing:'Лендинг',multi:'Многостраничный сайт',edit:'Правки сайта'};
const money=n=>new Intl.NumberFormat(lang==='en'?'en-US':'ru-RU').format(n)+(lang==='en'?' UZS':lang==='uz'?" so'm":' сум');
const calc=$('#calculator-form'), kind=$('#calc-kind'), pages=$('#calc-pages');
function renderPrices(){ $$('[data-price]').forEach(el=>el.textContent=Number.isInteger(prices[el.dataset.price])?money(prices[el.dataset.price]):'…'); if($('#hero-start')){const available=Object.keys(serviceNames).filter(k=>k!=='edit'&&!studio.disabledServices.includes(k)).map(k=>prices[k]).filter(Number.isInteger);$('#hero-start').textContent=available.length?tr('Сайты от')+' '+money(Math.min(...available)):'';} $$('.example-cost').forEach(el=>{const p=prices[el.dataset.kind];el.textContent=p?tr('Стоимость от')+' '+money(p):'';});renderStudio();}
const calcOptions={lang:'Дополнительный язык',forms:'Формы и интеграции',cms:'Управление контентом',hosting:'Помощь с размещением'};
const estimate=()=>window.VEVIVO_PROJECT?.calculate(kind.value,window.VEVIVO_PROJECT.isMulti(kind.value,studio)?pages.value:1,[...calc.querySelectorAll('input[type="checkbox"]:checked')].map(e=>e.value),studio);
function updateCalc(){
 if(!calc)return;
 const multi=window.VEVIVO_PROJECT.syncPageControls(kind.value,studio,pages,$('#calc-page-controls'),$('#pages-hint'));
 const pagesValid=!multi||window.VEVIVO_PROJECT.validMultiPages(pages.value);
 pages.setAttribute('aria-invalid',String(!pagesValid));
 $('#pages-minus').disabled=!multi||Number(pages.value)<=2;
 $('#pages-plus').disabled=!multi||Number(pages.value)>=100;
 $$('.calc-options input[type="checkbox"]').forEach(el=>{el.disabled=!((window.VEVIVO_PROJECT.allowed[kind.value]||window.VEVIVO_PROJECT.allowed.multi).includes(el.value)||studio.catalog?.some(x=>x.id===el.value&&x.type==='extra'&&x.enabled))||studio.disabledExtras.includes(el.value);if(el.disabled)el.checked=false;el.closest('label').hidden=el.disabled;});
 const result=pricesReady&&settingsReady?estimate():null,box=$('#calc-breakdown'),btn=$('#calc-submit');
 $$('[data-option-price]').forEach(el=>el.textContent=prices[el.dataset.optionPrice]?'+ '+money(prices[el.dataset.optionPrice]):'…');
 box.replaceChildren();btn.disabled=!result||studio.maintenance;$('#calc-retry').hidden=!catalogueFailed;
 $('#calc-price').textContent=result?money(result.total):'-';
 $('#calc-extra').textContent=result?'':tr(catalogueFailed?'Не удалось загрузить цены.':!pricesReady||!settingsReady?'Цены загружаются.':!pagesValid?'Введите целое число от 2 до 100.':'Нет доступных услуг.');$('#calc-days').textContent=result&&(studio.days[kind.value]||studio.catalog?.find(x=>x.id===kind.value)?.days)?tr('Ориентировочный срок')+': '+(studio.days[kind.value]||studio.catalog.find(x=>x.id===kind.value)?.days)+' '+tr('дн.') :'';
 if(!result)return;
 const row=(label,amount)=>{const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=money(amount);div.append(dt,dd);box.append(div)};
 row(tr('Базовая стоимость'),result.base);
 if(result.pageCost)row(tr('Дополнительные страницы')+' × '+(result.pages-2),result.pageCost);
 for(const key of result.options)row(calcOptions[key]?tr(calcOptions[key]):localText(studio.catalog?.find(x=>x.id===key)?.name),window.VEVIVO_PROJECT.rates[key]);
}
const labels={cafe:'MOKA - кофейня',studio:'MONO - портфолио',product:'FORME - продукт'};
let selected='';
function selectConcept(key){
 selected=labels[key]?key:'';
 if($('#concept-value')) $('#concept-value').value=selected;
 if($('#chosen-concept')) {$('#chosen-concept').hidden=!selected;$('#concept-title').textContent=selected?tr(labels[selected]):'';}
 if($('#result')) $('#result').hidden=true;if(typeof saveDraft==='function')saveDraft();
}
window.selectConcept=selectConcept;
if($('#concept-clear')) $('#concept-clear').addEventListener('click',()=>selectConcept(''));
if($('#service')) $('#service').addEventListener('change',()=>{restoredService='';selectConcept('');clearQuote();});
function publicHref(path){
 const target=new URL(path,location.origin);
 if(lang==='ru')target.searchParams.delete('lang');else target.searchParams.set('lang',lang);
 return target.pathname+target.search+target.hash;
}
window.vevivoPublicHref=publicHref;
function syncPublicLocale(){
 if(publicPage){
   const target=publicHref(location.pathname+location.search+location.hash);
   if(target!==location.pathname+location.search+location.hash)history.replaceState(history.state,'',target);
   $$('[data-seo-ru]').forEach(el=>{
     const v=el.getAttribute('data-seo-'+lang);if(v===null)return;
     if(el.tagName==='TITLE')el.textContent=v;else if(el.tagName==='LINK')el.setAttribute('href',v);else el.setAttribute('content',v);
   });
   $$('.seo-locales a').forEach(el=>{if(el.getAttribute('hreflang')===lang)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
 }
 $$('a[href^="/"]:not(.seo-locales a)').forEach(el=>{
   const url=new URL(el.getAttribute('href'),location.origin);
   if(url.origin===location.origin&&['/','/privacy'].includes(url.pathname))el.setAttribute('href',publicHref(url.pathname+url.search+url.hash));
 });
}
function setLang(next){
 lang=['ru','uz','en'].includes(next)?next:'ru';store('vevivo-lang',lang);document.documentElement.lang=lang;
 if(language) language.value=lang;
 for (const [n,original,k] of textNodes) n.textContent=original.replace(k,tr(k));
 for(const [el,a,k] of attributes)el.setAttribute(a,tr(k));
 renderPrices();showQuote();
 if(selected) $('#concept-title').textContent=tr(labels[selected]);
 syncPublicLocale();
 if($('#result')&&!$('#result').hidden) $('#result').hidden=true;
 document.documentElement.classList.remove('language-change');void document.documentElement.offsetWidth;document.documentElement.classList.add('language-change');document.dispatchEvent(new Event('vevivo-language'));
}
if(language) language.addEventListener('change',()=>setLang(language.value));
$$('.seo-locales a').forEach(a=>a.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();setLang(a.getAttribute('hreflang'));}));
const theme=$('#theme');
function setTheme(t){document.documentElement.dataset.theme=t;store('vevivo-theme',t);const meta=$('meta[name=theme-color]');if(meta)meta.content=t==='dark'?'#191c1b':'#f5f2eb';if(theme){theme.textContent=t==='dark'?'☀':'☾';theme.setAttribute('aria-pressed',String(t==='dark'));}}
setTheme(read('vevivo-theme')==='dark'?'dark':'light');if(theme) theme.addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
setLang(lang);
// Anonymous, aggregate page views only; avoids recording IPs, user IDs or browsing histories.

async function loadCatalogue(){
 if(!calc||catalogueLoading)return;
 catalogueLoading=true;catalogueFailed=false;pricesReady=settingsReady=false;renderPrices();
 try{
  const get=async path=>{const r=await fetch(path,{cache:'no-store'});if(!r.ok)throw Error();return r.json();};
  const [rates,settings]=await Promise.all([get('/api/prices'),get('/api/studio')]);
  if(!rates.prices||!Array.isArray(settings.catalog)||!Array.isArray(settings.disabledServices))throw Error();
  Object.assign(prices,rates.prices);Object.assign(window.VEVIVO_PROJECT.rates,prices);Object.assign(studio,settings);
  pricesReady=settingsReady=true;
 }catch{catalogueFailed=true;}
 finally{catalogueLoading=false;renderPrices();}
}
function syncSubmission(){
 const btn=$('#save-request');if(!btn)return;
 btn.disabled=submissionBusy||studio.maintenance||!pricesReady||!settingsReady;
 $('#catalog-retry').hidden=!catalogueFailed;
 $('#catalog-status').textContent=tr(catalogueFailed?'Не удалось загрузить настройки заказа.':!pricesReady||!settingsReady?'Цены загружаются.':studio.maintenance?'Сайт на обслуживании. Попробуйте позже.':'');
}
function localText(o){return o?.[lang]||o?.ru||'';}
function create(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
function dynamicCatalogue(){
 if(!calc)return;
 const oldKind=kind.value,oldService=$('#service').value,checks=[...calc.querySelectorAll('input[type=checkbox]:checked')].map(x=>x.value);
 for(const el of document.querySelectorAll('[data-custom-catalog]'))el.remove();
 for(const item of studio.catalog||[]){
  if(!item.enabled)continue;
  if(item.type==='main'){
   const opt=create('option',localText(item.name));opt.value=item.id;opt.dataset.customCatalog='1';kind.append(opt);
   const service=create('option',localText(item.name));service.value=item.name.ru;service.dataset.customCatalog='1';$('#service').append(service);
   const card=create('article',undefined,'service');card.dataset.customCatalog='1';
   const heading=create('h3',localText(item.name)),description=create('p',localText(item.description)),bottom=create('div',undefined,'service-bottom'),cost=create('div'),amount=create('strong',money(prices[item.id]||item.price)),btn=create('button',tr('Выбрать'),'choose');btn.type='button';cost.append(create('small',tr('Стоимость от')),amount);bottom.append(cost,btn);card.append(heading,description,bottom);$('#public-services').append(card);
   btn.onclick=()=>{$('#service').value=item.name.ru;selectConcept('');clearQuote();saveDraft();$('#contact').scrollIntoView({behavior:'smooth'});};
  }else{
   const label=create('label');label.dataset.customCatalog='1';const input=create('input');input.type='checkbox';input.value=item.id;input.checked=checks.includes(item.id);const title=create('span',localText(item.name));title.append(create('small',localText(item.description),'option-explanation'));
   const price=create('span','+ '+money(prices[item.id]||item.price),'calc-option-price');price.dataset.optionPrice=item.id;label.append(input,title,price);$('#calc-options').append(label);
  }
 }
 if([...kind.options].some(o=>o.value===oldKind))kind.value=oldKind;
 if(restoredService&&[...$('#service').options].some(o=>o.value===restoredService)){$('#service').value=restoredService;restoredService='';}else if([...$('#service').options].some(o=>o.value===oldService))$('#service').value=oldService;else if(currentQuote){const name=studio.catalog.find(x=>x.id===currentQuote.kind)?.name.ru;if(name&&[...$('#service').options].some(o=>o.value===name))$('#service').value=name;}
 for(const [key,copy] of Object.entries(studio.serviceCopy||{})){const el=document.querySelector('.service:has([data-price="'+key+'"])');if(el){if(localText(copy.name)){el.querySelector('h3').textContent=localText(copy.name);for(const o of kind.options)if(o.value===key)o.textContent=localText(copy.name);for(const o of $('#service').options)if(o.value===serviceNames[key])o.textContent=localText(copy.name);}if(localText(copy.description))el.querySelector('p').textContent=localText(copy.description);}}
 for(const [key,copy] of Object.entries(studio.demoCopy||{})){const el=document.querySelector('.example:has([data-demo="'+key+'"]) .example-info');if(el){if(localText(copy.name))el.querySelector('h3').textContent=localText(copy.name);if(localText(copy.description))el.querySelector('p').textContent=localText(copy.description);}}
 const faq=$('#public-faqs');faq.replaceChildren();for(const item of studio.faqs||[]){const detail=create('details');detail.append(create('summary',localText(item.q)),create('p',localText(item.a)));faq.append(detail);}
 const portfolio=$('#public-portfolio');portfolio.querySelectorAll('[data-added-project]').forEach(el=>el.remove());for(const item of studio.portfolio||[]){const card=create('article',undefined,'project custom-project');card.dataset.addedProject='1';const content=create('div');content.append(create('small',tr(item.type==='client'?'Клиентский проект':'Собственный проект')),create('h3',localText(item.name)),create('p',localText(item.description)));if(item.url){const link=create('a',tr('Открыть сайт'),'demo-open');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';content.append(link);}card.append(content);portfolio.append(card);}
}
function renderStudio(){
 if(!publicPage||publicPage!=='/')return;dynamicCatalogue();
 $$('.service[data-disabled], .service:has([data-price])').forEach(el=>{const k=el.querySelector('[data-price]')?.dataset.price;if(k){el.hidden=studio.disabledServices.includes(k);el.dataset.disabled=String(el.hidden);}});
 if(kind)for(const o of kind.options)o.disabled=o.hidden=studio.disabledServices.includes(o.value);
 if(kind&&studio.disabledServices.includes(kind.value)){kind.value=[...kind.options].find(o=>!o.disabled)?.value||'';}
 const service=$('#service');if(service)for(const o of service.options){const k=Object.keys(serviceNames).find(k=>serviceNames[k]===o.value);o.disabled=o.hidden=studio.disabledServices.includes(k);}
 if(settingsReady&&service){
  if(restoredService||service.selectedOptions[0]?.disabled||!service.value){service.value='Не определён';restoredService='';selectConcept('');clearQuote();}
  if(selected&&(studio.disabledDemos.includes(selected)||studio.disabledServices.includes(selected==='product'?'landing':'visit')))selectConcept('');
  if(currentQuote){const q=window.VEVIVO_PROJECT.calculate(currentQuote.kind,currentQuote.pages,currentQuote.options,studio);if(!q||q.options.length!==currentQuote.options.length||(!Object.hasOwn(serviceNames,currentQuote.kind)&&!studio.catalog.some(x=>x.id===currentQuote.kind&&x.type==='main'&&x.enabled))){clearQuote();$('#status').textContent=tr('Условия заказа изменились. Рассчитайте стоимость заново.');}}
 }
 $$('.example').forEach(el=>{const key=el.querySelector('[data-demo]')?.dataset.demo;if(key)el.hidden=studio.disabledDemos.includes(key)||studio.disabledServices.includes(key==='product'?'landing':'visit');});
 const tg=studio.telegram;$$('a.channel[href*="t.me"], a.channel[data-studio-telegram]').forEach(el=>{el.dataset.studioTelegram='1';el.hidden=!tg;if(tg){el.href='https://t.me/'+tg;el.querySelector('small').textContent='@'+tg;}});
 if(window.VEVIVO_CONFIG)window.VEVIVO_CONFIG.telegram=tg;
 for(const key of ['faq','terms']){const el=$('#studio-'+key),value=studio[key]?.[lang];if(el){el.hidden=!value;el.textContent=value||'';}}
 const headline=$('.hero h1');if(headline&&localText(studio.headline))headline.textContent=localText(studio.headline);
 if($('#studio-reviews')){const reviews=studio.reviews||[];$('#studio-reviews').hidden=false;$('#reviews-empty').hidden=!!reviews.length;const list=$('#review-list');list.replaceChildren();for(const r of reviews){const a=document.createElement('article');a.className='service';const score=document.createElement('strong');score.textContent='★ '+r.rating+'/5';const p=document.createElement('p');p.textContent=r.body;a.append(score,create('small',tr(r.kind==='project'?'Отзыв о проекте':'Отзыв о сайте'),'fine'),p);list.append(a);}}
 if(calc)updateCalc();
 syncSubmission();
}
function clearQuote(){currentQuote=null;const box=$('#quote-summary');if(box)box.hidden=true;saveDraft();}
function showQuote(){const box=$('#quote-summary');if(box){box.hidden=!currentQuote;if(currentQuote)$('#quote-value').textContent=money(currentQuote.total);}}

if(calc){
 $('#calc-reset').addEventListener('click',()=>{calc.reset();updateCalc();clearQuote();});
 const finishPages=()=>{if(!pages.disabled){pages.value=window.VEVIVO_PROJECT.finishPageInput(pages.value);updateCalc();}};
 const stepPages=delta=>{pages.value=window.VEVIVO_PROJECT.stepPageInput(pages.value,delta);updateCalc();};
 $('#pages-minus').addEventListener('click',()=>stepPages(-1));
 $('#pages-plus').addEventListener('click',()=>stepPages(1));
 pages.addEventListener('blur',finishPages);
 pages.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();finishPages();}});
 calc.addEventListener('submit',event=>{event.preventDefault();finishPages();});
 calc.addEventListener('input',updateCalc);
 calc.addEventListener('change',updateCalc);
 $('#calc-submit').addEventListener('click',()=>{
  const result=pricesReady&&settingsReady&&!studio.maintenance?estimate():null;if(!result)return;
  const vals={...serviceNames,...Object.fromEntries(studio.catalog.filter(x=>x.type==='main').map(x=>[x.id,x.name.ru]))};
  $('#service').value=vals[kind.value]; selectConcept('');
  currentQuote={kind:result.kind,pages:result.pages,options:result.options,total:result.total};showQuote();
  const budgetSelect=$('#budget-select'),budgetInput=$('#custom-budget');if(!budgetSelect.value&&result.total<=1000000000){budgetSelect.value='custom';budgetInput.value=String(result.total);window.vevivoSyncBudget?.();}
  saveDraft();
  $('#contact').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  $('#status').textContent=tr('Выберите формат и заполните детали заявки.');
 });
 $('#brief-form textarea[name="details"]').addEventListener('input',e=>{if(e.isTrusted)delete e.target.dataset.calc});
}
const dialog=$('#demo-dialog');let demoKey='';
if(dialog){
 const frame=$('#demo-frame');
 const setPreview=mobile=>{frame.classList.toggle('mobile-preview',mobile);$('#demo-mobile').setAttribute('aria-pressed',String(mobile));$('#demo-desktop').setAttribute('aria-pressed',String(!mobile));};
 setPreview(false);
 $$('.demo-open[data-demo]').forEach(b=>b.addEventListener('click',()=>{demoKey=b.dataset.demo;if(!labels[demoKey])return;$('#demo-title').textContent=tr(labels[demoKey]);frame.src='/demo/'+demoKey+'?lang='+lang;$('#demo-full').href=frame.src;$('#demo-cost').textContent=prices[demoKey==='product'?'landing':'visit']?tr('Стоимость от')+' '+money(prices[demoKey==='product'?'landing':'visit']):'';setPreview(false);dialog.showModal();document.body.classList.add('modal-open');}));
 $('#demo-mobile').addEventListener('click',()=>setPreview(true));$('#demo-desktop').addEventListener('click',()=>setPreview(false));
 $('#demo-close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{document.body.classList.remove('modal-open');frame.removeAttribute('src');});
 $('#demo-order').addEventListener('click',()=>{dialog.close();clearQuote();$('#service').value=demoKey==='product'?'Лендинг':'Сайт-визитка';selectConcept(demoKey);$('#contact').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});
}
const form=$('#brief-form'),save=$('#save-request'),status=$('#status');
function saveDraft(){const f=$('#brief-form');if(!f)return;try{const data=Object.fromEntries([...new FormData(f)].filter(([,v])=>typeof v==='string'));delete data.website;delete data.consent;if(restoredService&&!settingsReady)data.service=restoredService;localStorage.setItem('vevivo-draft-v2',JSON.stringify({data,quote:currentQuote}));}catch{}}
if(form&&save){
 const syncContact=()=>{const field=form.elements.contact_value,show=form.elements.contact_method.value!=='chat';$('#contact-value-label').hidden=!show;field.disabled=!show;field.required=show;};
 const newId=()=>crypto.randomUUID();
 try{const stored=JSON.parse(read('vevivo-draft-v2')||'null');const draft=stored?.data||JSON.parse(sessionStorage.getItem('vevivo-draft')||'null');if(draft){for(const key of ['name','service','budget','custom_budget','deadline','details','contact_method','contact_value','submission_id'])if(form.elements[key]&&typeof draft[key]==='string')form.elements[key].value=draft[key];currentQuote=stored?.quote||null;if(!form.elements.service.value&&draft.service)restoredService=draft.service;selectConcept(draft.concept);showQuote();window.vevivoSyncBudget?.();sessionStorage.removeItem('vevivo-draft');}}catch{}
 if(!form.elements.submission_id.value)form.elements.submission_id.value=newId();syncContact();
 form.addEventListener('input',()=>{syncContact();saveDraft();});
 $('#quote-clear')?.addEventListener('click',clearQuote);
 $$('.choose').forEach(el=>el.addEventListener('click',()=>{clearQuote();saveDraft();}));
 save.addEventListener('click',async()=>{
   if(submissionBusy||!pricesReady||!settingsReady||studio.maintenance||!form.reportValidity())return;
   const files=[...$('#brief-files').files];if(files.length>5||files.some(f=>f.size>8*1024*1024||f.size===0)){status.textContent=tr('Проверьте размер и количество файлов.');return;}
   if(files.some(f=>!/\.(pdf|png|jpe?g|webp)$/i.test(f.name))){status.textContent=tr('Допустимые файлы: PDF, PNG, JPG и WebP.');return;}
   const contact=form.elements.contact_value,method=form.elements.contact_method.value;
   if(method==='telegram'&&!/^@?[a-zA-Z0-9_]{5,32}$/.test(contact.value.trim())||method==='email'&&!/^\S+@\S+\.\S+$/.test(contact.value.trim())){status.textContent=tr('Проверьте контакт для связи.');contact.focus();return;}
   const draft=Object.fromEntries(new FormData(form));const data={...draft,budget:window.VEVIVO_PROJECT.budgetValue(draft.budget,draft.custom_budget),estimate:currentQuote};delete data.custom_budget;delete data.consent;
   submissionBusy=true;syncSubmission();status.textContent=tr('Отправляем…');
   try{
    const me=await fetch('/api/me',{cache:'no-store'}).then(r=>r.json());
    if(!me.signedIn||me.guest){if(files.length&&!confirm(tr('Текст заявки сохранится. После входа прикрепите файлы повторно. Перейти ко входу?'))){status.textContent='';return;}saveDraft();status.textContent=tr('Войдите через Google, чтобы отправить заявку.');location.href='/account?next=contact'+(me.guest?'&upgrade=1':'');return;}
    if(me.restricted){status.textContent=tr('Отправка ограничена администратором.');return;}
    const resp=await fetch('/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    if(resp.status===409){const changed=await resp.json();if(changed.estimate){const proposed=currentQuote?.total;if(form.elements.budget.value==='custom'&&Number(form.elements.custom_budget.value)===proposed){if(changed.estimate.total<=1000000000)form.elements.custom_budget.value=String(changed.estimate.total);else{form.elements.budget.value='';window.vevivoSyncBudget?.();}}currentQuote={kind:changed.estimate.kind,pages:changed.estimate.pages,options:changed.estimate.options,total:changed.estimate.total};showQuote();saveDraft();status.textContent=tr('Цена изменилась. Проверьте новый расчёт и отправьте заявку ещё раз.');return;}}
    if(resp.status===401){saveDraft();status.textContent=tr('Войдите через Google, чтобы отправить заявку.');return;}
    if(resp.status===403){status.textContent=tr('Отправка ограничена администратором.');return;}
    if(resp.status===503){status.textContent=tr('Сайт на обслуживании. Попробуйте позже.');return;}
    if(resp.status===400){status.textContent=tr('Проверьте поля заявки и обновите расчёт, если он есть.');return;}
    if(resp.status===429){status.textContent=tr('Слишком много запросов. Попробуйте позже.');return;}if(!resp.ok)throw Error();
    const created=await resp.json();let fileError=false;
    for(const file of files){try{const res=await fetch('/api/requests/'+created.id+'/files',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)},body:file});if(!res.ok)fileError=true;}catch{fileError=true;}}
    form.reset();currentQuote=null;showQuote();window.vevivoSyncBudget?.();selectConcept('');syncContact();form.elements.submission_id.value=newId();try{localStorage.removeItem('vevivo-draft-v2')}catch{}
    status.textContent=tr(fileError?'Заявка отправлена. Некоторые файлы не загрузились. Добавьте их в кабинете.':'Заявка отправлена. Открыть кабинет.');const link=document.createElement('a');link.href='/account?project='+created.id;link.textContent=tr('Кабинет');link.className='text-link';status.append(' ',link);
   }catch{status.textContent=tr('Не удалось отправить заявку. Попробуйте ещё раз.');}finally{submissionBusy=false;syncSubmission();}
 });
}
if(calc){$('#calc-retry').onclick=loadCatalogue;$('#catalog-retry').onclick=loadCatalogue;loadCatalogue();}
if(publicPage==='/'){
 const source=(()=>{try{const host=new URL(document.referrer).hostname;if(/google\.|bing\.|yandex\./i.test(host))return 'search';if(/t\.me|telegram|instagram|facebook|vk\.com/i.test(host))return 'social';return host===location.hostname?'direct':'referral';}catch{return 'direct'}})();
 fetch('/api/visits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:source}),keepalive:true}).catch(()=>{});
 let calcTracked=false;if(calc&&'IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{if(!calcTracked&&entries.some(e=>e.isIntersecting)){calcTracked=true;fetch('/api/visits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'calculator'})}).catch(()=>{});observer.disconnect();}});observer.observe(calc);}
}
if(publicPage==='/'){
 const welcome=$('#welcome-dialog');
 if(welcome){
  const remember=()=>{store('vevivo-welcome-v1','1');if(welcome.open)welcome.close();};
  $('#welcome-guest').addEventListener('click',remember);$('#welcome-close').addEventListener('click',remember);
  $('#welcome-login').addEventListener('click',()=>store('vevivo-welcome-v1','1'));
  welcome.addEventListener('close',()=>{store('vevivo-welcome-v1','1');document.body.classList.remove('modal-open');});
  fetch('/api/me',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(me=>{
   if(me?.signedIn&&!me.guest){store('vevivo-welcome-v1','1');return;}
   if(!read('vevivo-welcome-v1')&&!location.hash&&!$('#demo-dialog')?.open&&!document.querySelector('dialog[open]')){welcome.showModal();document.body.classList.add('modal-open');}
  }).catch(()=>{});
 }
}
const header=$('.header');if(header){header.addEventListener('focusin',()=>header.classList.remove('header-hidden'));let prev=scrollY;const top=document.createElement('button');top.type='button';top.className='back-top';top.textContent='↑';top.setAttribute('aria-label',tr('Наверх'));document.addEventListener('vevivo-language',()=>top.setAttribute('aria-label',tr('Наверх')));top.hidden=true;document.body.append(top);top.addEventListener('click',()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}));let scheduled=false;addEventListener('scroll',()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{const y=Math.max(0,scrollY);if(y<85||y<prev-4)header.classList.remove('header-hidden');else if(y>prev+4&&!$('#nav')?.classList.contains('open'))header.classList.add('header-hidden');if(Math.abs(y-prev)>4)prev=y;top.hidden=y<450;
if(!top.hidden&&matchMedia('(max-width:800px)').matches){
 const r=top.getBoundingClientRect();
 const overlap=[...document.querySelectorAll('.example-actions,.calc-actions,.contact-form button[type="submit"]')].some(el=>{const b=el.getBoundingClientRect();return b.width>0&&b.height>0&&r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top});
 top.classList.toggle('back-top-clear',overlap&&document.activeElement!==top);
}else top.classList.remove('back-top-clear');
scheduled=false;});},{passive:true});}
if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&'IntersectionObserver' in window){
 const observe=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){e.target.classList.add('enter-view');observe.unobserve(e.target)}},{threshold:.12});
 $$('.section-head,.service,.example,.benefit-grid article,.steps article,.blog-grid article,.studio-grid article,.calc-layout').forEach(el=>observe.observe(el));
}
})();
