// Shared estimator and budget serialization. Estimates are non-binding.
(() => {
 const rates={};
 const allowed={visit:['lang','forms','cms','hosting'],landing:['lang','forms','hosting'],multi:['lang','forms','cms','hosting'],edit:['lang','forms','cms']};
 function isMulti(kind,config={}){
   // Built-in formats cannot be overridden by a custom catalogue entry.
   return kind==='multi'||(!Object.hasOwn(allowed,kind)&&!!config.catalog?.some(x=>x.id===kind&&x.type==='main'&&x.multi===true&&x.enabled));
 }
 function syncPageControls(kind,config,field,controls,hint){
   const multi=isMulti(kind,config),wasMulti=!field.disabled;controls.hidden=!multi;hint.hidden=multi;
   field.disabled=!multi;field.required=multi;field.min=multi?2:1;field.max=multi?100:1;
   if(!multi)field.value='1';
   else if(!wasMulti)field.value='2';
   // Allow empty and partial lower values while typing, but enforce the upper limit immediately.
   else if(Number(field.value)>100)field.value='100';
   return multi;
 }
 function validMultiPages(value){
   const n=Number(value);return Number.isInteger(n)&&n>=2&&n<=100;
 }
 function finishPageInput(value){
   const n=Number(value);
   return String(Number.isNaN(n)?2:Math.max(2,Math.min(100,Math.trunc(n))));
 }
 function stepPageInput(value,delta){
   const n=Number(value);
   return finishPageInput(Number.isFinite(n)?Math.trunc(n)+delta:2);
 }
 function calculate(kind,pageCount,selected,config={}){
   if(!Object.hasOwn(allowed,kind)&&!config.catalog?.some(x=>x.id===kind&&x.type==='main'&&x.enabled))return null;
   const multi=isMulti(kind,config);const pages=Number(pageCount),min=multi?2:1,max=multi?100:1,base=rates[kind];
   if(!Number.isInteger(base)||base<1||!Number.isInteger(pages)||pages<min||pages>max||config.disabledServices?.includes(kind))return null;
   const options=[...new Set(selected)].filter(key=>((allowed[kind]||allowed.multi).includes(key)||config.catalog?.some(x=>x.id===key&&x.type==='extra'&&x.enabled))&&!config.disabledExtras?.includes(key));
   if(options.some(key=>!Number.isInteger(rates[key])))return null;
   const pageCost=(pages-min)*rates.page;if(!Number.isFinite(pageCost))return null;
   return {kind,base,pages,pageCost,options,total:base+pageCost+options.reduce((a,key)=>a+rates[key],0)};
 }
 function budgetValue(choice,custom){
   if(choice!=='custom')return String(choice||'').replace(/[\u2013\u2014]/g,'-');
   if(String(custom||'').trim()==='')return '';
   const amount=Number(custom);
   return Number.isSafeInteger(amount)&&amount>=1&&amount<=1000000000?String(amount).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' сум':'';
 }
 window.VEVIVO_PROJECT={rates,calculate,budgetValue,allowed,isMulti,syncPageControls,validMultiPages,finishPageInput,stepPageInput};
 const select=document.querySelector('#budget-select'),field=document.querySelector('#custom-budget'),label=document.querySelector('#custom-budget-label');
 if(select&&field&&label){
   function sync(){const show=select.value==='custom';label.hidden=!show;field.disabled=!show;field.required=show;}
   select.addEventListener('change',sync);
   select.form?.addEventListener('reset',()=>queueMicrotask(sync));
   window.vevivoSyncBudget=sync;
   sync();
 }
})();
