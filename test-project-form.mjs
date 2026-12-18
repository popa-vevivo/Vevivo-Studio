import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const listeners={};
const select={value:'',addEventListener:(type,callback)=>listeners[type]=callback,form:{addEventListener:(type,callback)=>listeners[type]=callback}};
const field={disabled:true,required:false,value:''},label={hidden:true};
const elements={'#budget-select':select,'#custom-budget':field,'#custom-budget-label':label};
const context={window:{},document:{querySelector:key=>elements[key]},queueMicrotask};
vm.runInNewContext(readFileSync('project-form.js','utf8'),context);
const project=context.window.VEVIVO_PROJECT;
assert.equal(project.calculate('visit',1,[]),null);
Object.assign(project.rates,{visit:300000,landing:450000,edit:70000,multi:650000,page:70000,lang:100000,forms:80000,cms:150000,hosting:70000});
assert.equal(project.calculate('visit',1,[]).total,300000);
assert.equal(project.calculate('multi',4,['lang','forms']).total,970000);
assert.equal(project.calculate('landing',1,['lang','lang','unknown','cms']).total,550000);
assert.equal(project.calculate('landing',2,[]),null);
assert.equal(project.calculate('landing',100,[]),null);
const controls={hidden:false},hint={hidden:true},pageInput={value:'100'};
project.syncPageControls('landing',{},pageInput,controls,hint);
assert.equal(pageInput.value,'1');assert.equal(pageInput.max,1);assert(pageInput.disabled&&controls.hidden&&!hint.hidden);
project.syncPageControls('multi',{},pageInput,controls,hint);
assert.equal(pageInput.value,'2');assert.equal(pageInput.max,100);assert(!pageInput.disabled&&!controls.hidden&&hint.hidden);
// Simulate clearing the default and typing a three-digit value one digit at a time.
for(const raw of ['', '1', '10', '100', '']) {
 pageInput.value=raw;
 project.syncPageControls('multi',{},pageInput,controls,hint);
 assert.equal(pageInput.value,raw);
 assert.equal(project.validMultiPages(pageInput.value),raw==='10'||raw==='100');
}
for(const amount of ['30','50','99','100']){
 pageInput.value=amount;project.syncPageControls('multi',{},pageInput,controls,hint);
 assert.equal(pageInput.value,amount);
 assert.equal(project.calculate('multi',pageInput.value,[]).total,650000+(Number(amount)-2)*70000);
}
for(const amount of ['101','999','10000']){
 pageInput.value=amount;project.syncPageControls('multi',{},pageInput,controls,hint);
 assert.equal(pageInput.value,'100');
}
for(const amount of ['', '1', '-3', 'abc'])assert.equal(project.finishPageInput(amount),'2');
assert.equal(project.finishPageInput('2.8'),'2');
assert.equal(project.finishPageInput('1000'),'100');
assert.equal(project.finishPageInput('30'),'30');
assert.equal(project.stepPageInput('2',-1),'2');
assert.equal(project.stepPageInput('99',1),'100');
assert.equal(project.stepPageInput('100',1),'100');
pageInput.value='100';project.syncPageControls('landing',{},pageInput,controls,hint);
assert.equal(pageInput.value,'1');assert.equal(project.calculate('landing',Number(pageInput.value),[]).total,450000);
assert(project.isMulti('multi',{}));assert(!project.isMulti('landing',{catalog:[{id:'landing',type:'main',multi:true,enabled:true}]}));
assert(project.isMulti('custom_abc',{catalog:[{id:'custom_abc',type:'main',multi:true,enabled:true}]}));
for(const pages of [0,101,1.4,'',NaN])assert.equal(project.calculate('multi',pages,[]),null);
assert.equal(project.budgetValue('custom','675000'),'675 000 сум');
assert.equal(project.budgetValue('custom','1000000000'),'1 000 000 000 сум');
for(const amount of ['','0','-1','abc','1.5','1000000001'])assert.equal(project.budgetValue('custom',amount),'');
assert.equal(project.budgetValue('300 000 \u2013 500 000 сум',''),'300 000 - 500 000 сум');
assert(label.hidden&&field.disabled&&!field.required);
select.value='custom';listeners.change();assert(!label.hidden&&!field.disabled&&field.required);
select.value='';listeners.change();assert(label.hidden&&field.disabled&&!field.required);
Object.assign(project.rates,{custom_removed:250000,custom_live:450000});
assert.equal(project.calculate('custom_removed',1,[],{catalog:[]}),null);
assert.equal(project.calculate('custom_live',1,[],{catalog:[{id:'custom_live',type:'main',enabled:false}]}),null);
assert.equal(project.calculate('custom_live',1,[],{catalog:[{id:'custom_live',type:'main',enabled:true}]}).total,450000);
console.log('Estimator totals, multiple page and extra calculations, budget validation and custom field visibility passed.');
