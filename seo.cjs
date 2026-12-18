const fs = require('node:fs');
const vm = require('node:vm');

const siteURL = new URL(process.env.SITE_ORIGIN || 'https://vevivo.cc.cd');
if(siteURL.protocol!=='https:'||siteURL.username||siteURL.password||siteURL.pathname!=='/'||siteURL.search||siteURL.hash)throw Error('SITE_ORIGIN must be a bare HTTPS origin');
const ORIGIN = siteURL.origin;
const LANGS = ['ru', 'uz', 'en'];
const context = { window: {} };
vm.runInNewContext(fs.readFileSync('translations.js', 'utf8'), context);
const dictionary = context.window.VEVIVO_TRANSLATIONS;
const encode = v => String(v).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const translate = (v, lang) => lang !== 'ru' ? dictionary[v]?.[lang] ?? v : v;
const localizedUrl = (path, lang) => ORIGIN + path + (lang === 'ru' ? '' : '?lang=' + lang);
const descriptions = {
  '/': {
    ru: 'Vevivo Studio: создание адаптивных сайтов, лендингов и доработка сайтов в Ташкенте и онлайн. Услуги, цены, примеры работ и калькулятор стоимости.',
    uz: "Vevivo Studio: Toshkentda va onlayn moslashuvchan veb-saytlar, lendinglar yaratish va saytlarni yangilash. Xizmatlar, narxlar, namunalar va narx kalkulyatori.",
    en: 'Vevivo Studio builds responsive websites and landing pages and updates existing sites in Tashkent and online. Explore services, prices, examples and the project calculator.'
  },
  '/privacy': {
    ru: 'Как Vevivo Studio обрабатывает данные Google-аккаунта и заявок, использует cookies и защищает доступ к личному кабинету.',
    uz: "Vevivo Studio Google hisobi va arizalar ma'lumotlarini qanday qayta ishlashi, cookie fayllardan foydalanishi va shaxsiy kabinetni himoyalashi.",
    en: 'How Vevivo Studio handles Google account information and enquiries, uses cookies and protects account access.'
  }
};
const titles = {
  '/': {
    ru: 'Vevivo Studio: создание сайтов и лендингов в Ташкенте',
    uz: 'Vevivo Studio: Toshkentda veb-sayt va lending yaratish',
    en: 'Vevivo Studio: Website Design in Tashkent'
  },
  '/privacy': {
    ru: 'Vevivo Studio: Данные и конфиденциальность',
    uz: 'Vevivo Studio: Ma\'lumotlar va maxfiylik',
    en: 'Vevivo Studio: Data and Privacy'
  }
};
const locales = {ru:'ru_RU',uz:'uz_UZ',en:'en_US'};
function attrValues(values) {
  return LANGS.map(lang => ' data-seo-'+lang+'="'+encode(values[lang])+'"').join('');
}
// Preserve the Russian source key in an invisible comment for language changes
// without reloading and discarding enquiry/calculator state.
function localizedBody(body, lang) {
  if(lang === 'ru') return body;
  const parts = body.match(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+/gi) || [];
  return parts.map(part => {
    if(/^<!--|^<script\b|^<style\b/i.test(part)) return part;
    if(part.startsWith('<')) return part.replace(/\b(placeholder|aria-label|title)="([^"]*)"/g,(match,attr,value)=>{
      if(!dictionary[value]?.[lang]) return match;
      return attr+'="'+encode(translate(value,lang))+'" data-vevivo-original-'+attr+'="'+encode(value)+'"';
    });
    const key=part.trim();
    if(dictionary[key]?.[lang]!==undefined){
      const marker=Buffer.from(key,'utf8').toString('base64');
      return '<!--vevivo-i18n:'+marker+'-->'+part.replace(key,encode(translate(key,lang)));
    }
    // Keep the rendered starting prices localized even before fetch(/api/prices).
    if(/^\d[\d ]* сум$/.test(key)) {
      return part.replace(' сум',lang==='en'?' UZS':" so'm");
    }
    return part;
  }).join('');
}
function makePage(source, path, lang) {
  source=source.replace(/<html lang="ru">/,'<html lang="'+lang+'" data-public-page="'+path+'">');
  source=source.replace(/<title>[^<]*<\/title>/,'');
  source=source.replace(/<meta (?:name="description"|property="og:(?:title|description|type|locale|url)") [^>]*>/g,'');
  source=source.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,'');
  const bodyIndex=source.indexOf('<body>');
  source=source.slice(0,bodyIndex)+localizedBody(source.slice(bodyIndex),lang);
  // Ensure the server-delivered select shows the language currently being served.
  source=source.replace(new RegExp('<option value="'+lang+'">'+lang.toUpperCase()+'</option>'),'<option value="'+lang+'" selected>'+lang.toUpperCase()+'</option>');
  const canonical=localizedUrl(path,lang);
  const urls=Object.fromEntries(LANGS.map(l=>[l,localizedUrl(path,l)]));
  const head=[
    '<title'+attrValues(titles[path])+'>'+encode(titles[path][lang])+'</title>',
    '<meta name="description" content="'+encode(descriptions[path][lang])+'"'+attrValues(descriptions[path])+'>',
    '<link rel="canonical" href="'+canonical+'"'+attrValues(urls)+'>',
    ...LANGS.map(l=>'<link rel="alternate" hreflang="'+l+'" href="'+urls[l]+'">'),
    '<link rel="alternate" hreflang="x-default" href="'+urls.ru+'">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Vevivo Studio">',
    '<meta property="og:image" content="'+ORIGIN+'/og-image.jpg">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta property="og:title" content="'+encode(titles[path][lang])+'"'+attrValues(titles[path])+'>',
    '<meta property="og:description" content="'+encode(descriptions[path][lang])+'"'+attrValues(descriptions[path])+'>',
    '<meta property="og:url" content="'+canonical+'"'+attrValues(urls)+'>',
    '<meta property="og:locale" content="'+locales[lang]+'"'+attrValues(locales)+'>',
    ...LANGS.filter(l=>l!==lang).map(l=>'<meta property="og:locale:alternate" content="'+locales[l]+'">')
  ];
  if(path==='/') {
    const label={
      ru:['Разработка сайтов','Создание лендингов','Многостраничные сайты','Доработка сайтов'],
      uz:['Veb-sayt yaratish','Lending yaratish','Ko‘p sahifali sayt','Saytni yangilash'],
      en:['Website development','Landing page design','Multi-page websites','Website updates']
    }[lang];
    const schema={'@context':'https://schema.org','@type':'ProfessionalService','@id':ORIGIN+'/#studio',name:'Vevivo Studio',url:ORIGIN+'/',description:descriptions[path][lang],areaServed:[{'@type':'City',name:'Tashkent'},{'@type':'Country',name:'Uzbekistan'}],serviceType:label,hasOfferCatalog:{'@type':'OfferCatalog',name:'Vevivo Studio',itemListElement:label.map(name=>({'@type':'Offer',itemOffered:{'@type':'Service',name}}))},sameAs:['https://t.me/vevivo_studio'],availableLanguage:['ru','uz','en']};
    head.push('<script type="application/ld+json">'+JSON.stringify(schema)+'</script>');
  }
  // Locale links are present in the actual public HTML, including for clients without JS.
  source=source.replace('</footer>','<div class="wrap seo-locales" role="navigation" aria-label="'+({ru:'Язык сайта',uz:'Sayt tili',en:'Website language'}[lang])+'">'+LANGS.map(l=>'<a href="'+(path+(l==='ru'?'':'?lang='+l))+'" hreflang="'+l+'" lang="'+l+'">'+({ru:'Русский',uz:"O‘zbekcha",en:'English'}[l])+'</a>').join(' · ')+'</div></footer>');
  return source.replace('</head>',head.join('\n')+'\n</head>');
}
function sitemap(){
  const pages=['/','/privacy'];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'+
    pages.flatMap(path=>LANGS.map(lang=>'<url><loc>'+localizedUrl(path,lang)+'</loc>'+
      [...LANGS,'x-default'].map(l=>'<xhtml:link rel="alternate" hreflang="'+l+'" href="'+localizedUrl(path,l==='x-default'?'ru':l)+'"/>').join('')+'</url>')).join('\n')+
    '\n</urlset>';
}
module.exports={ORIGIN,LANGS,makePage,sitemap};
