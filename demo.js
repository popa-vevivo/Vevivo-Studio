(() => {
const lang=new URLSearchParams(location.search).get('lang');const key=document.body.dataset.demo;
const strings={
 cafe:{ru:['Кофе. И чуть больше.','Уютное начало дня','Смотреть меню','Меню','Эспрессо','Капучино','Фильтр-кофе','О нас','Уютное место для встреч и паузы в ритме города.','Контакты','Демонстрационный сайт - без реальных заказов.'],en:['Coffee. And a little more.','A cozy start to the day','View menu','Menu','Espresso','Cappuccino','Filter coffee','About','A welcoming place for meetings and a pause in the city.','Contact','Demo website - no real orders.'],uz:["Qahva. Va yana biroz.","Kunning yoqimli boshlanishi","Menyuni ko'rish","Menyu","Espresso","Kapuchino","Filtr qahva","Biz haqimizda","Uchrashuvlar va shahar shovqinidan tanaffus uchun qulay joy.","Aloqa","Demo sayt - haqiqiy buyurtma yo'q."]},
 studio:{ru:['Пространство с характером.','Архитектура и дизайн','Наши проекты','Проекты','Городской интерьер','Светлая студия','Уютный дом','О студии','Создаём пространства, в которых удобно жить и работать.','Контакты','Демонстрационный сайт - без реальных заказов.'],en:['Space with character.','Architecture and design','Our projects','Projects','Urban interior','Light studio','Cozy home','About the studio','Spaces designed for comfortable living and working.','Contact','Demo website - no real orders.'],uz:["O'ziga xos makon.","Arxitektura va dizayn","Loyihalarimiz","Loyihalar","Shahar interyeri","Yorug' studiya","Shinam uy","Studiya haqida","Yashash va ishlash uchun qulay joylar yaratamiz.","Aloqa","Demo sayt - haqiqiy buyurtma yo'q."]},
 product:{ru:['Больше фокуса.','Меньше шума. Больше музыки.','Узнать больше','Особенности','Удобная посадка','Чистый дизайн','Простое управление','О продукте','Концепция страницы для презентации современного продукта.','Контакты','Демонстрационный сайт - без реальных заказов.'],en:['More focus.','Less noise. More music.','Learn more','Features','Comfortable fit','Clean design','Simple controls','About the product','A concept page for presenting a contemporary product.','Contact','Demo website - no real orders.'],uz:["Ko'proq diqqat.","Kamroq shovqin. Ko'proq musiqa.","Batafsil","Xususiyatlar","Qulay joylashuv","Toza dizayn","Oddiy boshqaruv","Mahsulot haqida","Zamonaviy mahsulotni taqdim etish sahifasi konsepsiyasi.","Aloqa","Demo sayt - haqiqiy buyurtma yo'q."]}
};
const descriptions={"studio":{"ru":["Сдержанная палитра и продуманное освещение для городской квартиры.","Открытая планировка, естественный свет и рабочая зона.","Природные материалы, тёплые оттенки и функциональные решения."],"en":["A restrained palette and considered lighting for an urban apartment.","An open plan, natural light and a dedicated workspace.","Natural materials, warm tones and functional details."],"uz":["Shahar xonadoni uchun sokin ranglar va puxta yoritish.","Ochiq reja, tabiiy yorug‘lik va ish maydoni.","Tabiiy materiallar, iliq ranglar va qulay yechimlar."]},"product":{"ru":["Мягкие амбушюры и регулируемое оголовье для повседневного использования.","Матовые поверхности и спокойная цветовая палитра.","Понятные элементы управления на корпусе."],"en":["Soft ear cushions and an adjustable headband for everyday use.","Matte surfaces and a calm color palette.","Intuitive controls on the ear cups."],"uz":["Kundalik foydalanish uchun yumshoq yostiqchalar va sozlanadigan bosh tasmasi.","Mat yuzalar va sokin ranglar.","Korpusdagi tushunarli boshqaruv tugmalari."]}};for(const k of Object.keys(descriptions))for(const l of ["ru","en","uz"])strings[k][l].push(...descriptions[k][l]);
const content=strings[key][lang]||strings[key].ru;document.documentElement.lang=['ru','en','uz'].includes(lang)?lang:'ru';
document.querySelectorAll('[data-i]').forEach(el=>el.textContent=content[Number(el.dataset.i)]);
// Each drink has its own stable key, not a positional index shared with other demos.
const coffeeMenu={
 espresso:{
  ru:['Эспрессо','Небольшая порция крепкого кофе с ярким ароматом и плотной золотистой пенкой.'],
  en:['Espresso','A small, intense shot of coffee with a rich aroma and golden crema.'],
  uz:['Espresso','Xushbo‘y hidli va oltinrang kremali quyuq qahvaning kichik porsiyasi.']
 },
 cappuccino:{
  ru:['Капучино','Нежный молочный кофе с густой бархатистой пенкой и сбалансированным вкусом.'],
  en:['Cappuccino','A smooth milky coffee with thick, velvety foam and a balanced flavor.'],
  uz:['Kapuchino','Quyuq, mayin sut ko‘pigi va muvozanatli ta’mga ega sutli qahva.']
 },
 filter:{
  ru:['Фильтр-кофе','Чёрный кофе, заваренный через бумажный фильтр. Лёгкий, чистый вкус без молока.'],
  en:['Filter coffee','Black coffee brewed through a paper filter, light and clean in flavor, without milk.'],
  uz:['Filtr qahva','Qog‘oz filtr orqali damlangan qora qahva. Sutsiz, yengil va sof ta’m.']
 }
};
if(key==='cafe')document.querySelectorAll('[data-drink]').forEach(el=>{
 const item=coffeeMenu[el.dataset.drink];
 if(!item)return;
 const [name,description]=item[lang]||item.ru;
 el.querySelector('summary').textContent=name;
 el.querySelector('p').textContent=description;
});
document.querySelectorAll('details').forEach((el,i)=>el.addEventListener('toggle',()=>{if(el.open)document.querySelectorAll('details').forEach(other=>{if(other!==el)other.open=false})}));
})();
