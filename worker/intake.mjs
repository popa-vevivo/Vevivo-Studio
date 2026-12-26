// Conversational intake extracted from the Vevivo Studio workflow.
const optionsByService={
 visit:['lang','forms','cms','hosting'],
 landing:['lang','forms','hosting'],
 multi:['lang','forms','cms','hosting'],
 edit:['lang','forms','cms']
};

export const examplePrices=Object.freeze({
 visit:300000,landing:400000,multi:650000,edit:90000,
 page:70000,forms:80000,lang:100000,cms:150000,hosting:70000
});

function newDraft(){
 return {goal:'',kind:'',pages:1,scope:'',deadline:'',budget:'',options:{},additional:[],stage:'goal',needsHuman:false,assessment:false,pending:null};
}

const trainingPhrases={
 visit:['сайт визитка портфолио','визитка для специалиста','profile portfolio brochure personal website','portfolio vizitka shaxsiy sayt'],
 landing:['лендинг одностраничник промостраница','посадочная страница одного продукта','landing page one page promotion','lending bir sahifali reklama sayti'],
 multi:['многостраничник многостраничный корпоративный каталог','корпоративный сайт с разделами интернет магазин','multipage corporate catalog website several pages multi page online store e commerce','kop sahifali korporativ katalog sayti internet dokon'],
 edit:['правки изменить исправить редизайн доработать существующий','обновить старый сайт поправить кнопку','fix update redesign repair existing site','mavjud saytni tuzatish tahrirlash yangilash']
};
const genericSiteWords=new Set(['сайт','сайта','сайты','site','sites','website','websites','sayt','sayti','saytni']);
function wordsIn(value){
 return (value.toLowerCase().normalize('NFKD').replace(/\p{M}|[’‘ʻʼ']/gu,'').match(/[\p{L}\p{N}]+/gu)||[]).filter(word=>word.length>=3&&!genericSiteWords.has(word));
}
function textFeatures(value){
 return new Set(wordsIn(value).flatMap(word=>word.length<5?[word]:[word,word.slice(0,5)]));
}
const serviceFeatures=Object.fromEntries(Object.entries(trainingPhrases).map(([kind,examples])=>[kind,textFeatures(examples.join(' '))]));
function classifyService(text,kinds){
 const words=textFeatures(text);
 const scores=kinds.map(kind=>[kind,[...words].filter(word=>
  serviceFeatures[kind].has(word)&&Object.values(serviceFeatures).filter(features=>features.has(word)).length===1
 ).length]).sort((a,b)=>b[1]-a[1]);
 return scores[0]?.[1]&&scores[0][1]!==scores[1]?.[1]?scores[0][0]:'';
}
export function classifyWebsiteRequest(text){
 return classifyService(text,Object.keys(trainingPhrases));
}

const messages={
 ru:{
  kinds:{visit:'сайт-визитка',landing:'лендинг',multi:'многостраничный сайт',edit:'правки существующего сайта'},
  none:'Все форматы сейчас недоступны. Свяжитесь со студией через раздел контактов.',
  choose:'Какой формат вам нужен? Напишите один из вариантов:',
  pages:'Сколько страниц нужно? Напишите число от 2 до 100.',
  scope:'Какие разделы и функции нужны? Например, меню, контакты и форма заявки. Если дополнительных функций нет, так и напишите.',
  deadline:'К какому сроку нужен проект? Если конкретного срока нет, напишите «без срока».',
  ready:'Бриф собран. Специалист подтвердит сумму и срок. Можно добавить детали следующим сообщением.',
  extra:'Дополнение к ТЗ сохранено.',restart:'Новый проект',goal:'Расскажите, для чего нужен сайт и какой формат вы хотите.'
 },
 en:{
  kinds:{visit:'portfolio site',landing:'landing page',multi:'multi-page website',edit:'changes to an existing site'},
  none:'Website services are currently unavailable. Please use the studio contact page.',
  choose:'Which kind of site do you need? Choose one:',
  pages:'How many pages do you need? Enter a number from 2 to 100.',
  scope:'Which sections and features do you need? For example, menu, contacts and an enquiry form. Say “no extras” if nothing else is needed.',
  deadline:'When do you need the site? You can say “no deadline”.',
  ready:'Your brief is ready. A team member will confirm the total and timing. You can send further details here.',
  extra:'Your additional details are saved.',restart:'New project',goal:'Tell us what the site is for and what type of site you need.'
 },
 uz:{
  kinds:{visit:'vizitka sayti',landing:'lending',multi:'ko‘p sahifali sayt',edit:'mavjud saytni tahrirlash'},
  none:'Xizmatlar vaqtincha mavjud emas. Aloqa bo‘limi orqali studiyaga yozing.',
  choose:'Sizga qanday sayt kerak? Variantlardan birini yozing:',
  pages:'Nechta sahifa kerak? 2 dan 100 gacha son yozing.',
  scope:'Qaysi bo‘lim va funksiyalar kerak? Masalan, menyu, aloqa va ariza shakli. Qo‘shimcha kerak bo‘lmasa, shuni yozing.',
  deadline:'Sayt qachon kerak? Aniq sana bo‘lmasa, “muddat yo‘q” deb yozing.',
  ready:'Texnik topshiriq tayyor. Yakuniy narx va muddatni mutaxassis tasdiqlaydi. Qo‘shimcha ma’lumot yuborishingiz mumkin.',
  extra:'Qo‘shimcha ma’lumot saqlandi.',restart:'Yangi loyiha',goal:'Sayt nima uchun kerakligini va kerakli formatni yozing.'
 }
};
const optionPatterns={
 lang:/многоязыч|второ[йм] язык|дополнительн\S* язык|multilingual|second language|additional language|ikki til|qo.s(h)?imcha til|(?:русск\p{L}*|узбекск\p{L}*|английск\p{L}*)\s+и\s+(?:русск\p{L}*|узбекск\p{L}*|английск\p{L}*)|(?:english|russian|uzbek)\s+and\s+(?:english|russian|uzbek)/iu,
 forms:/форм[ауые] заяв|форм[ауые] для заяв|форм[ауые] обратн|форма обратной связи|contact form|enquiry form|booking form|ariza shakli|bog.lanish shakli/i,
 cms:/админк|управлени\S* контент|\bcms\b|admin panel|boshqaruv paneli/i,
 hosting:/хостинг|\bhosting\b|\bxosting\b/i
};
const intakePatterns={
 greeting:/^(?:привет|здравствуйте|добрый (?:день|вечер)|hi|hello|hey|salom|assalomu alaykum)[!.\s]*$/iu,
 unsure:/^(?:не знаю|пока не знаю|не определил(?:ся|ась)?|не решил(?:а)?|не могу решить|пока не понимаю|пока рано|ещ[её] не знаю|не уверен(?:а)?|возможно|да|нет|ок(?:ей)?|понятно|спасибо|not sure(?: yet)?|i don.t know|maybe|ok(?:ay)?|yes|no|thanks|bilmayman|hali bilmayman|bilmadim|balki|ha|yo['‘’ʻ]q)[.!?\s]*$/iu,
 restart:/^(?:новый проект|начать (?:сначала|заново)|сбросить бриф|new project|start over|reset brief|yangi loyiha|boshidan boshlash)[.!\s]*$/iu,
 human:/(?:жив(?:ой|ым|ого)\s+(?:человек|оператор)|позов(?:и|ите)|переключ(?:и|ите)|хочу\s+(?:поговорить|связаться)|можно\s+(?:с\s+)?(?:человека?|менеджера?|специалиста?)|свяжите\s+меня|(?:talk|speak|connect)\s+(?:with|to)\s+(?:a\s+)?(?:human|person|manager)|human\s+please|(?:operator|menejer|mutaxassis)\s+bilan|odam\s+bilan)/iu,
 format:/(?:^|[^\p{L}])(?:визитк\p{L}*|портфолио|лендинг\p{L}*|одностранич\p{L}*|многостранич\p{L}*|правки|редизайн|доработ\p{L}*|landing|single[ -]page|multi[ -]?page|portfolio|redesign|vizitka|lending|ko['‘’ʻ]?p\s+sahifa\p{L}*|tahrirlash)(?!\p{L})/iu,
 goal:/\b(?:need|want|build|create|for my|kerak|qilish|yaratish)\b|нуж[еённ]|хоч[ууе]|сдела[тй]|созда[тй]|заказать/iu,
 scope:/меню|адрес|контакт|галере|фотограф|карта проезда|отзыв|каталог\p{L}*\s+(?:товар|услуг)|цены|прайс|раздел\p{L}*|запис[ьи]|бронирован|корзин|интернет.магазин|\b(?:menu|contacts?|gallery|photos?|reviews?|catalogue|sections?|booking|checkout|cart|payments?)\b|menyu|aloqa|bo['‘’ʻ]lim|narxlar|mahsulot|ariza|xarit/iu,
 noScope:/без (?:дополнительных|доп\.?\s*функций|допов)|ничего (?:больше|дополнительного)|доп\.?\s*функции не нужны|простой сайт|только (?:одна страница|текст)|no extras|nothing else|no additional features|just text|qo['‘’ʻ]shimcha (?:kerak emas|yo['‘’ʻ]q)/iu,
 budget:/\b(?:budget|byudjet)\b|бюджет|(?:сум|so['‘’ʻ]?m|uzs|usd|доллар\p{L}*|рубл\p{L}*|сотен|тысяч|миллион\p{L}*|млн|ming)\s*$/iu,
 budgetValue:/(?:\d[\d\s.,]*\s*(?:\$|сум|so['‘’ʻ]?m|uzs|usd|доллар\p{L}*|рубл\p{L}*|тыс\.?|тысяч\p{L}*|миллион\p{L}*|млн|ming)|\$\s*\d[\d\s.,]*|(?:бюджет|budget|byudjet)\s*[:=]?\s*(?:до|up to)?\s*\d[\d\s.,]*(?:сум|so['‘’ʻ]?m|uzs|usd|тыс\.?|тысяч\p{L}*|млн|ming)?)/iu,
 deadline:/без\s+(?:срока|спешки)|срок\p{L}*\s*[:=]|срочно|поскорее|как можно быстрее|(?:до|к)\s+(?:конца|середины|понедельник\p{L}*|вторник\p{L}*|сред\p{L}*|четвер\p{L}*|пятниц\p{L}*|суббот\p{L}*|воскресен\p{L}*|\d{1,2}(?:[./-]\d{1,2}|\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)))|(?:через|за)\s+\S+\s+(?:дн\p{L}*|недел\p{L}*|месяц\p{L}*)|\b(?:asap|urgent|no deadline|tomorrow|next week|deadline)\b|\b(?:by|before)\s+(?:\d|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|shoshilinch|muddat|\d{1,2}\s*(?:kun|hafta|oy)/iu,
 standaloneDate:/^\s*(?:\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?|\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)|(?:\d+|одна|две|три|четыре|пять|один|два|a|one|two|three|four)\s+(?:день|дня|дней|недел\p{L}*|месяц\p{L}*|days?|weeks?|months?)|завтра|послезавтра|tomorrow|ertaga|\d+\s*(?:kun|hafta|oy))\s*[.!]?\s*$/iu,
 revise:/^(?:теперь|вместо|лучше|передумал(?:а)?|исправь(?:те)?|замени(?:те)?|сделай(?:те)?|убери(?:те)?|добавь(?:те)?|давайте|actually|instead|change|remove|add|endi|o['‘’ʻ]rniga|olib tashla)|\b(?:instead|actually)\b/iu,
 assessment:/плат[её]ж|онлайн.оплат|корзин|личн\p{L}*\s+кабинет|интеграц|калькулятор|интернет.магазин|\b(?:crm|checkout|cart|payments?|e-commerce|login|integration)\b|to['‘’ʻ]lov|integratsiya|shaxsiy kabinet/iu
};
const optionLabels={
 ru:{forms:'Форма заявки',lang:'Дополнительный язык',cms:'Управление контентом',hosting:'Помощь с хостингом',noExtras:'Без дополнительных функций',noDeadline:'Без срока'},
 en:{forms:'Contact form',lang:'Additional language',cms:'Content management',hosting:'Hosting help',noExtras:'No additional features',noDeadline:'No deadline'},
 uz:{forms:'Ariza shakli',lang:'Qo‘shimcha til',cms:'Kontent boshqaruvi',hosting:'Xosting bo‘yicha yordam',noExtras:'Qo‘shimcha funksiyalar yo‘q',noDeadline:'Muddat yo‘q'}
};
const intakeHelp={
 ru:{
  price:'Цена зависит от формата и функций. По действующему прайсу:',from:'от',estimate:'Предварительная смета',duration:'Точный срок специалист подтвердит после брифа.',days:'Ориентир для такого формата — {count} дн.',process:'Сначала соберём требования и предварительную смету. Условия оплаты и старт согласует специалист.',examples:'Примеры работ есть на главной странице студии в разделе «Как может выглядеть сайт».',unknown:'С этим вопросом лучше поможет специалист. Я могу собрать бриф, показать цену и записать желаемый срок.',uncertain:'Можно уточнить только то, что уже известно.',ambiguous:'Напиши, для чего нужен сайт. Например, для меню кофейни, портфолио или каталога.',review:'Записал, что нужен разговор со специалистом. Можно сразу написать, что хочешь обсудить.',assessment:'Сложные функции специалист оценит отдельно.',updated:'Обновил бриф.',recordedBudget:'Бюджет записал.',projects:'Вот доступные форматы:',newBrief:'Чтобы начать заново, напиши «Новый проект».',pace:'Для приблизительной сметы укажи одно число, если страниц несколько.',compare:'Визитка подходит, чтобы разместить услуги и контакты. Лендинг обычно посвящён одному предложению, а многостраничный сайт удобен для разделов или каталога.',feature:'Эту функцию можно обсудить в брифе. Напиши, нужна ли она точно и как должна работать.'
 },
 en:{
  price:'The price depends on the scope. Current starting prices:',from:'from',estimate:'Preliminary estimate',duration:'A team member will confirm timing after reviewing the brief.',days:'This type usually takes around {count} days.',process:'I’ll put together your brief and preliminary estimate. A team member will confirm payment terms and start dates.',examples:'See the examples section on the studio homepage.',unknown:'A team member can help with that. I can gather your requirements and give you a rough estimate.',uncertain:'Share whatever you already know.',ambiguous:'What is the site for? For example, a cafe menu, a portfolio, or a catalogue.',review:'I’ve added a request for a team member to follow up. You can add the topic here.',assessment:'The studio will price complex features separately.',updated:'Brief updated.',recordedBudget:'I’ve noted your budget.',projects:'Here are the available project types:',newBrief:'Send “New project” to start over.',pace:'Enter one page count for a workable estimate.',compare:'A portfolio site presents services and contacts. A landing page focuses on one offer. A multi-page site has separate sections or a catalogue.',feature:'You can include that feature in the brief. Tell me if it is required and how it should work.'
 },
 uz:{
  price:'Narx loyiha turi va funksiyalarga bog‘liq. Boshlang‘ich narxlar:',from:'dan',estimate:'Dastlabki smeta',duration:'Aniq muddatni mutaxassis brifdan keyin tasdiqlaydi.',days:'Bu turdagi loyiha uchun taxminiy vaqt {count} kun.',process:'Avval brif va dastlabki smetani tayyorlaymiz. To‘lov va boshlash shartlarini mutaxassis tasdiqlaydi.',examples:'Namunalar studiya bosh sahifasida mavjud.',unknown:'Bu savolga mutaxassis yordam beradi. Men talablar va taxminiy smetani tayyorlay olaman.',uncertain:'Hozircha ma’lum bo‘lgan ma’lumotni yozishingiz mumkin.',ambiguous:'Sayt nima uchun kerak? Masalan, kafe menyusi, portfolio yoki katalog.',review:'Mutaxassis bilan bog‘lanish so‘rovi qayd etildi. Mavzuni shu yerda yozishingiz mumkin.',assessment:'Murakkab funksiyalarni mutaxassis alohida baholaydi.',updated:'Brif yangilandi.',recordedBudget:'Byudjet qayd etildi.',projects:'Mavjud sayt turlari:',newBrief:'Qayta boshlash uchun “Yangi loyiha” deb yozing.',pace:'Smeta uchun sahifalar sonini bitta raqam bilan yozing.',compare:'Vizitka xizmatlar va kontaktlar uchun. Lending bitta taklifga, ko‘p sahifali sayt bo‘limlar yoki katalogga mos keladi.',feature:'Bu funksiyani brifda ko‘rib chiqamiz. Kerakmi va qanday ishlashi lozimligini yozing.'
 }
};
const intakeQuestions=[
 ['price',/(?:сколько\s+(?:стоит|будет стоить|обойд)|какая\s+(?:цена|стоимость)|по цене|смет[ауе]\s*\?|\bhow much\b|\bwhat.*\b(?:cost|price)\b|qancha\s+(?:turadi|bo['‘’ʻ]ladi)|narx\s+qancha)/iu],
 ['duration',/(?:сколько\s+(?:дней|времени|по времени|занимает|займ)|как\s+(?:быстро|долго)|успеете\s+ли|\bhow long\b|\bhow many days\b|necha\s+kun|qancha\s+vaqt)/iu],
 ['process',/(?:как\s+(?:оплатить|платить|начать|работаете)|условия\s+оплаты|нужна\s+ли\s+предоплата|\bhow.*\b(?:pay|get started)\b|to['‘’ʻ]lov.*qanday)/iu],
 ['examples',/(?:где\s+(?:посмотреть|увидеть)\s+(?:примеры|работы)|покажи(?:те)?\s+(?:примеры|портфолио|работы)|\b(?:show|see)\s+(?:me\s+)?(?:examples|portfolio)\b|namunalar.*(?:qayer|ko['‘’ʻ]r))/iu],
 ['compare',/(?:чем (?:они )?отлича|что лучше|какой формат лучше|difference between|which type is better|farqi nima)/iu],
 ['formats',/(?:какие\s+(?:сайты|форматы)|что\s+делаете|what\s+(?:types|sites)|qanday\s+saytlar)/iu]
];

function intakePageCount(text,duringPages){
 const range=/\d{1,3}\s*(?:[-–—]|до|to)\s*\d{1,3}\s*(?:страниц|pages?|sahifa)/iu;
 if(range.test(text)||duringPages&&/^\s*\d{1,3}\s*[-–—]\s*\d{1,3}\s*[.!]?\s*$/.test(text))return {ambiguous:true};
 const count=text.match(/(?:^|[^\p{N}])(\d{1,3})\s*(?:страниц\p{L}*|pages?|sahifa\p{L}*)(?!\p{L})/iu);
 const standalone=duringPages?text.match(/^\s*(\d{1,3})\s*[.!]?\s*$/):null;
 const candidate=count?.[1]??standalone?.[1];
 if(candidate!==undefined)return Number(candidate)>=2&&Number(candidate)<=100?{value:Number(candidate)}:{ambiguous:true};
 const words={две:2,два:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,ikki:2,uch:3,tort:4,besh:5,olti:6,yetti:7,sakkiz:8,toqqiz:9,on:10};
 const first=text.toLowerCase().replace(/[’‘ʻʼ']/gu,'').match(/^\s*(\S+?)(?:\s+(?:страниц\p{L}*|pages?|sahifa\p{L}*)|[.!]?\s*$)/iu);
 return first&&words[first[1]]?{value:words[first[1]]}:{};
}

function optionMention(description,pattern){
 const match=pattern.exec(description);
 if(!match)return null;
 const before=description.slice(0,match.index).split(/[.,;!?]/).at(-1);
 const after=description.slice(match.index+match[0].length).split(/[.,;!?]/)[0];
 const excluded=/(?:без|не нужны?|не нужна|не нужен|убрать|убери(?:те)?|отменить|no|without|don.t need|remove|skip)(?:\s+[^\s]+){0,2}\s*$/iu.test(before)||
  /^\s*(?:не нужны?|не нужна|не нужен|isn.t needed|kerak emas|yo[‘'ʻ]?q|olib tashla)/iu.test(after);
 return !excluded;
}

function intakeQuote(details,config){
 const options=(optionsByService[details.kind]||[]).filter(option=>details.options[option]&&!config.disabledExtras?.includes(option));
 return config.calculate(details,options);
}

function intakePriceLine(value,locale){
 return new Intl.NumberFormat(locale).format(value)+' UZS';
}

function intakeNext(details,locale,kinds){
 const prompts=messages[locale];
 if(details.stage==='kind')return prompts.choose+' '+kinds.map(kind=>prompts.kinds[kind]).join(', ')+'.';
 return prompts[details.stage]||'';
}

function intakeAnswer(type,details,locale,config,kinds,estimate){
 const copy=intakeHelp[locale],prompts=messages[locale];
 switch(type){
  case 'price':{
   if(estimate)return copy.estimate+': '+intakePriceLine(estimate.total,locale)+'.';
   const list=(details.kind?[details.kind]:kinds).filter(kind=>Number.isSafeInteger(config.prices?.[kind]));
   return list.length?copy.price+' '+list.map(kind=>prompts.kinds[kind]+' — '+copy.from+' '+intakePriceLine(config.prices[kind],locale)).join('; ')+'.':copy.unknown;
  }
  case 'duration':{
   const days=details.kind?config.days?.[details.kind]:null;
   return (Number.isInteger(days)?copy.days.replace('{count}',String(days))+' ':'')+copy.duration;
  }
  case 'formats':return copy.projects+' '+kinds.map(kind=>prompts.kinds[kind]).join(', ')+'.';
  default:return copy[type]||copy.unknown;
 }
}

export function evolveIntake(previous,message,locale,config){
 const prompts=messages[locale],copy=intakeHelp[locale];
 const kinds=Object.keys(trainingPhrases).filter(kind=>!config.disabledServices?.includes(kind));
 const initial=newDraft();
 const old=previous?.details??initial;
 const details={...initial,...old,options:{...old.options},additional:[...(old.additional||[])]};
 if(!kinds.length)return {details,reply:prompts.none,estimate:null,ready:false};
 const conclude=reply=>{
  const ready=details.stage==='ready';
  return {details,reply,estimate:ready?intakeQuote(details,config):null,ready};
 };
 if(intakePatterns.restart.test(message))return {details:initial,reply:prompts.goal,estimate:null,ready:false};
 if(!old.options){
  for(const [option,pattern] of Object.entries(optionPatterns)){
   details.options[option]=optionMention(old.scope||'',pattern)??optionMention(old.goal||'',pattern)??false;
  }
 }

 const clauses=message.split(/[;\n]+|(?<=[.?!])\s+(?=[\p{L}])/u).map(part=>part.trim()).filter(Boolean);
 const content=[];
 const questions=new Map();
 let human=false,uncertain=false,greeting=false,changed=false,invalidPages=false,recordedBudget=false;
 const labels=optionLabels[locale];
 for(const clause of clauses){
  const yes=/^(?:да|yes|ha)[.! ]*$/iu.test(clause);
  const no=/^(?:нет|no|yo['‘’ʻ]?q)[.! ]*$/iu.test(clause);
  const pending=details.pending;
  if((yes||no)&&pending&&Object.hasOwn(optionPatterns,pending)){
   details.options[pending]=yes;
   if(yes&&!details.scope)details.scope=labels[pending];
   else details.additional=[...details.additional,(yes?'+ ':'− ')+labels[pending]].slice(-4);
   details.pending=null;
   changed=true;
   continue;
  }
  if(no&&['scope','deadline'].includes(old.stage)){
   if(old.stage==='scope')details.scope=labels.noExtras;
   else details.deadline=labels.noDeadline;
   changed=true;
   continue;
  }
  if(intakePatterns.human.test(clause)){human=true;continue;}
  if(intakePatterns.greeting.test(clause)){greeting=true;continue;}
  if(intakePatterns.unsure.test(clause)||/^(?:пока )?не знаю(?: точн\p{L}*)? (?:срок|бюджет|формат|количество)/iu.test(clause)){uncertain=true;continue;}
  const query=intakeQuestions.find(([,pattern])=>pattern.test(clause));
  if(query){
   questions.set(query[0],clause);
   const position=clause.search(query[1]);
   const prefix=clause.slice(0,position).replace(/(?:[,\s]+|\s+а\s*|\s+and\s*)$/iu,'').trim();
   if(prefix&&(intakePatterns.format.test(prefix)||intakePatterns.goal.test(prefix)||intakePatterns.scope.test(prefix)))content.push(prefix);
   continue;
  }
  if(clause.endsWith('?')&&!intakePatterns.goal.test(clause)&&!intakePatterns.revise.test(clause)){
   const option=Object.keys(optionPatterns).find(key=>optionPatterns[key].test(clause));
   if(option)details.pending=option;
   const concerned=intakePatterns.scope.test(clause)||!!option;
   const label=concerned?'feature':intakePatterns.format.test(clause)?'formats':'unknown';
   questions.set(label,clause);
   continue;
  }
  content.push(clause);
 }

 if(human){
  details.needsHuman=true;
  if(!details.goal&&!details.scope&&!content.length)details.handoffNote=message;
 }
 const questionOnly=!content.length;
 for(const clause of content){
  const explicitKind=intakePatterns.format.test(clause);
  const alternative=clause.match(/,\s*(?:а|но|but|instead)\s+(.+)$/iu)?.[1]??
   clause.match(/^(?:вместо|instead of)\s+.+?\s+(?:нуж(?:ен|на|но)|хочу|давайте|want|need|make)\s+(.+)$/iu)?.[1];
  const classificationText=alternative||clause;
  const detected=/^(?:не нужен|не нужна|не хочу|no|not|without)\s+/iu.test(classificationText)?'':classifyService(classificationText,kinds);
  const formatDeclaration=/^(?:(?:нет[,]?\s*)?(?:нуж(?:ен|на|но)|хочу|выбираю|передумал(?:а)?|теперь|давайте\s+сделаем)|(?:i\s+(?:need|want)|actually|endi|kerak))/iu.test(clause);
  const typeOnly=/^(?:лендинг|сайт[- ]визитка|многостраничный сайт|доработка сайта|landing page|portfolio site|multi[- ]page website|lending|vizitka sayti|ko['‘’ʻ]?p sahifali sayt)[.! ]*$/iu.test(clause);
  const foundKind=detected&&(!details.kind||!!alternative||formatDeclaration||typeOnly)&&detected!==details.kind;
  if(foundKind){
   details.kind=detected;
   details.pages=detected==='multi'?0:1;
   changed=true;
  }
  const pages=intakePageCount(clause,old.stage==='pages');
  if(details.kind==='multi'&&(pages.value||pages.ambiguous)){
   if(pages.ambiguous){details.pages=0;invalidPages=true;}
   else{details.pages=pages.value;invalidPages=false;}
   changed=true;
  }
  const budget=clause.match(intakePatterns.budgetValue);
  if(budget&&(intakePatterns.budget.test(clause)||!details.budget)){
   details.budget=budget[0].replace(/^(?:бюджет|budget|byudjet)\s*[:=]?\s*/iu,'').trim().slice(0,100);
   recordedBudget=true;
   changed=true;
  }
  const explicitDeadline=clause.match(/^(?:срок|deadline|muddat)\s*[:=]\s*(.+)$/iu)?.[1];
  const deadline=explicitDeadline||(clause.match(intakePatterns.deadline)??clause.match(intakePatterns.standaloneDate))?.[0];
  if(deadline){
   details.deadline=deadline.trim().slice(0,100);
   changed=true;
  }
  let feature=false;
  for(const [option,pattern] of Object.entries(optionPatterns)){
   const value=optionMention(clause,pattern);
   if(value===null)continue;
   details.options[option]=value;
   if(details.pending===option)details.pending=null;
   feature=true;
   changed=true;
  }
  if(intakePatterns.assessment.test(clause))details.assessment=true;
  const hasScope=intakePatterns.scope.test(clause)||intakePatterns.noScope.test(clause)||feature;
  const freeScope=old.stage==='scope'&&!foundKind&&!explicitKind&&!deadline&&!budget&&!pages.value&&!pages.ambiguous&&/\p{L}{3}/u.test(clause);
  if(!details.goal&&(explicitKind||intakePatterns.goal.test(clause)||details.kind||old.stage==='goal'&&!budget&&!deadline)){
   details.goal=clause;
   changed=true;
  }
  if(hasScope||freeScope){
   if(!details.scope)details.scope=clause;
   else if(details.scope!==clause)details.additional=[...details.additional.filter(value=>value!==clause),clause].slice(-4);
   changed=true;
  }else if(old.stage==='ready'&&!foundKind&&!deadline&&!budget&&!pages.value&&!pages.ambiguous){
   details.additional=[...details.additional.filter(value=>value!==clause),clause].slice(-4);
   changed=true;
  }
 }

 if(!questionOnly||!old.goal||changed){
  if(!details.goal)details.stage='goal';
  else if(!details.kind||!kinds.includes(details.kind))details.stage='kind';
  else if(details.kind==='multi'&&details.pages<2)details.stage='pages';
  else if(!details.scope)details.stage='scope';
  else if(!details.deadline)details.stage='deadline';
  else details.stage='ready';
 }
 const estimate=details.stage==='ready'?intakeQuote(details,config):null;
 const replies=[...questions].map(([type,query])=>{
  const mentioned=classifyService(query,kinds);
  if(mentioned&&mentioned!==details.kind)return intakeAnswer(type,{...details,kind:mentioned},locale,config,kinds,null);
  return intakeAnswer(type,details,locale,config,kinds,estimate);
 });
 if(human)replies.unshift(copy.review);
 if(recordedBudget&&!estimate)replies.push(copy.recordedBudget);
 if(details.stage==='ready'&&changed){
  replies.push(old.stage==='ready'?copy.updated:prompts.ready);
  if(estimate&&!questions.has('price'))replies.push(copy.estimate+': '+intakePriceLine(estimate.total,locale)+'.');
  if(details.assessment)replies.push(copy.assessment);
 }else if(details.stage!=='ready'&&(!human||!questionOnly)){
  if(invalidPages)replies.push(copy.pace);
  else if(uncertain)replies.push(copy.uncertain);
  if(greeting&&questionOnly)replies.push(copy.ambiguous);
  else if(!questions.has('formats'))replies.push(intakeNext(details,locale,kinds));
 }
 if(!replies.length)replies.push(prompts.extra+' '+copy.newBrief);
 return conclude(replies.join('\n\n'));
}

export function estimateProject(details,prices=examplePrices,options=[]){
 if(!Object.hasOwn(optionsByService,details.kind)||!Array.isArray(options))return null;
 const singlePage=details.kind!=='multi';
 const min=singlePage?1:2,max=singlePage?1:100;
 if(!Number.isInteger(details.pages)||details.pages<min||details.pages>max)return null;
 const extras=[...new Set(options)];
 if(extras.some(option=>!optionsByService[details.kind].includes(option)))return null;
 const count=details.pages-min;
 const items=[{key:details.kind,amount:prices[details.kind]}];
 if(count)items.push({key:'page',amount:count*prices.page});
 for(const option of extras)items.push({key:option,amount:prices[option]});
 if(items.some(item=>!Number.isSafeInteger(item.amount)||item.amount<0))return null;
 const total=items.reduce((sum,item)=>sum+item.amount,0);
 return Number.isSafeInteger(total)?{currency:'UZS',total,items}:null;
}

export function createIntake({locale='ru',prices=examplePrices,days={},disabledServices=[],disabledExtras=[]}={}){
 const language=String(locale).split('-')[0].toLowerCase();
 const activeLocale=Object.hasOwn(messages,language)?language:'ru';
 const priceList={...prices};
 const config={disabledServices:[...disabledServices],disabledExtras:[...disabledExtras],prices:priceList,days,
  calculate:(details,options)=>estimateProject(details,priceList,options)
 };

 return {
  start:()=>({details:newDraft(),reply:messages[activeLocale].goal,estimate:null}),
  send(previous,text){
   if(typeof text!=='string'||!text.trim()||text.length>1600)throw new RangeError('Enter a message of up to 1600 characters');
   return evolveIntake(previous,text.trim(),activeLocale,config);
  }
 };
}
