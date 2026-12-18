(() => {
'use strict';
const $=s=>document.querySelector(s),tr=t=>window.tr?window.tr(t):t;
const recommend=(goal,structure)=>{
 if(goal==='edit')return 'Правки сайта';
 if(goal==='multi'||structure==='many')return 'Многостраничный сайт';
 if(goal==='landing')return 'Лендинг';
 if(goal==='visit')return 'Сайт-визитка';
 return 'Не определён';
};
window.VEVIVO_BRIEF={recommend};
const root=$('#brief-assistant');if(!root)return;
let step=1,applied='';
const selectedLabel=e=>e?.selectedOptions?.[0]?.textContent?.trim()||'';
const goal=$('#brief-goal'),structure=$('#brief-structure'),content=$('#brief-content'),business=$('#brief-business'),details=$('#brief-form textarea[name="details"]'),service=$('#service'),status=$('#brief-status');
const features=()=>Array.from(root.querySelectorAll('.brief-functions input:checked')).map(x=>x.closest('label').querySelector('span').textContent.trim());
function update(){
 for(const panel of root.querySelectorAll('[data-brief-step]'))panel.hidden=Number(panel.dataset.briefStep)!==step;
 $('#brief-step-label').textContent=tr('Шаг')+' '+step+' / 3';$('#brief-progress').value=step;
 $('#brief-prev').hidden=step===1;$('#brief-next').hidden=step===3;$('#brief-apply').hidden=step!==3;
 const recommended=recommend(goal.value,structure.value);
 $('#brief-recommendation').textContent=tr(recommended==='Не определён'?'Обсудить формат со студией':recommended);
 $('#brief-summary').textContent=[business.value.trim(),selectedLabel(goal),selectedLabel(structure),selectedLabel(content),...features()].filter(Boolean).join(' · ');
}
$('#open-brief-assistant')?.addEventListener('click',()=>{root.open=true;});
$('#brief-next').addEventListener('click',()=>{
 if(step===1&&!goal.value){status.textContent=tr('Выберите цель.');goal.focus();return;}
 step=Math.min(3,step+1);status.textContent='';update();root.querySelector('[data-brief-step="'+step+'"] h4')?.scrollIntoView({block:'nearest'});
});
$('#brief-prev').addEventListener('click',()=>{step=Math.max(1,step-1);status.textContent='';update();});
$('#brief-apply').addEventListener('click',()=>{
 const recommendation=recommend(goal.value,structure.value);
 const lines=[tr('Бриф проекта:'),business.value.trim()?tr('Сфера бизнеса')+': '+business.value.trim():'',tr('Основная задача')+': '+selectedLabel(goal),tr('Структура')+': '+selectedLabel(structure),tr('Материалы для сайта')+': '+selectedLabel(content),features().length?tr('Выбранные функции:')+' '+features().join(', '):''].filter(Boolean);
 const summary=lines.join('\n');
 let prior=details.value.trim();
 if(applied&&prior.endsWith(applied))prior=prior.slice(0,-applied.length).trim();
 if(prior.endsWith(summary))prior=prior.slice(0,-summary.length).trim();
 const merged=[prior,summary].filter(Boolean).join('\n\n');
 if(merged.length>3000){status.textContent=tr('Описание слишком длинное. Сократите его перед переносом.');return;}
 const available=[...service.options].find(o=>o.value===recommendation&&!o.disabled&&!o.hidden);
 if(available&&recommendation!=='Не определён'&&service.value!==recommendation){service.value=recommendation;service.dispatchEvent(new Event('change',{bubbles:true}));}
 details.value=merged;delete details.dataset.calc;applied=summary;details.dispatchEvent(new Event('input',{bubbles:true}));
 status.textContent=tr('Бриф добавлен. Проверьте заявку перед отправкой.');root.open=false;
 details.focus({preventScroll:true});details.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
});
document.addEventListener('vevivo-language',update);root.addEventListener('change',update);root.addEventListener('input',update);update();
})();
