const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('index.html', 'utf8');
for (const id of ['main','services','process','contact','brief-form','output','service']) assert(html.includes(`id="${id}"`), id);
for (const file of ['styles.css','app.js','config.js','favicon.svg','robots.txt']) assert(fs.existsSync(file), file);
function element() {
  return { handlers: {}, attrs: {}, hidden: true, value: '', dataset: {}, classList: { add(){}, remove(){}, toggle(){} },
    addEventListener(type, fn){ this.handlers[type] = fn; }, setAttribute(k,v){ this.attrs[k] = v; }, getAttribute(k){ return this.attrs[k]; },
    removeAttribute(k){ delete this.attrs[k]; if(k==='href')delete this.href; }, contains(){ return false; }, scrollIntoView(){ this.scrolled = true; } };
}
const elements = Object.fromEntries(['.menu-toggle','#nav','#service','#contact','#brief-form','#output','#status','#send','#telegram','#result','#copy'].map(k => [k,element()]));
const choice = element(); choice.dataset.service = 'Лендинг';
const document = { querySelector: k => elements[k], querySelectorAll: k => k === '.choose' ? [choice] : [], addEventListener(){} };
elements['#brief-form'].elements={service:{selectedOptions:[{textContent:'Лендинг'}]},budget:{selectedOptions:[{textContent:'300 000 сум'}]}};
const context = { document, window: { VEVIVO_CONFIG: { email: 'test@example.org', telegram: 'example_user' } }, matchMedia: () => ({ matches: false }),
  FormData: class { get(k){ return ({name:'Тест',service:'Лендинг',details:'Описание',budget:'300 000 сум',deadline:'К концу месяца'})[k]; } } };
vm.runInNewContext(fs.readFileSync('app.js','utf8'), context);
elements['.menu-toggle'].handlers.click();
assert.equal(elements['.menu-toggle'].attrs['aria-expanded'], 'true');
choice.handlers.click();
assert.equal(elements['#service'].value, 'Лендинг');
assert(elements['#contact'].scrolled);
elements['#brief-form'].handlers.submit({preventDefault(){}});
assert(elements['#output'].value.includes('Лендинг'));
assert(!elements['#send'].href);
assert.equal(elements['#result'].hidden, false);
assert(elements['#output'].value.includes('300 000 сум'));
assert(elements['#output'].value.includes('К концу месяца'));
assert(elements['#telegram'].href.startsWith('https://t.me/example_user?text='));
choice.handlers.click();
assert.equal(elements['#result'].hidden, true);
console.log('Структура, меню, выбор услуги и подготовка заявки проверены.');
