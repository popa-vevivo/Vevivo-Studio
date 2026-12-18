import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync('demo.js','utf8'),html=readFileSync('demo-cafe.html','utf8');
const expected={
 ru:{espresso:['Эспрессо','крепкого кофе'],cappuccino:['Капучино','молочный кофе'],filter:['Фильтр-кофе','бумажный фильтр']},
 en:{espresso:['Espresso','intense shot'],cappuccino:['Cappuccino','milky coffee'],filter:['Filter coffee','paper filter']},
 uz:{espresso:['Espresso','quyuq qahva'],cappuccino:['Kapuchino','sutli qahva'],filter:['Filtr qahva','Qog‘oz filtr']}
};
for(const [lang,drinks] of Object.entries(expected)){
 const elements=Object.keys(drinks).map(drink=>{
  assert(html.includes('data-drink="'+drink+'"'));
  const title={textContent:''},body={textContent:''};
  return {dataset:{drink},title,body,querySelector:s=>s==='summary'?title:body,addEventListener(){}};
 });
 const document={body:{dataset:{demo:'cafe'}},documentElement:{},querySelectorAll:s=>s==='[data-drink]'||s==='details'?elements:[]};
 vm.runInNewContext(source,{document,location:{search:'?lang='+lang},URLSearchParams});
 for(const row of elements){
  const [title,phrase]=drinks[row.dataset.drink];
  assert.equal(row.title.textContent,title);assert(row.body.textContent.includes(phrase));
 }
 assert.equal(new Set(elements.map(e=>e.body.textContent)).size,3);
}
console.log('MOKA: espresso, cappuccino and filter-coffee cards matched their own descriptions in RU/EN/UZ.');
