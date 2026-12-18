import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('dist/server/index.js','utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const origin='https://vevivo.cc.cd';
// The responsive dropdown belongs only to the header's #nav, never the footer links.
const css=readFileSync('styles.css','utf8');
assert(!/(?<![\w.#-])nav\s*\{/.test(css),'Generic nav selectors can overlay footer navigation on mobile');
assert(css.includes('#nav{display:none;position:absolute;'));
assert(css.includes('.footer .seo-locales { display: flex; position: static;'));
const languages=['ru','en','uz'];
const url=(path,l)=>origin+path+(l==='ru'?'':'?lang='+l);
const req=(path,opts={})=>worker.fetch(new Request(origin+path,opts),{});
const titles={
 ru:'Vevivo Studio: создание сайтов и лендингов в Ташкенте',
 en:'Vevivo Studio: Website Design in Tashkent',
 uz:'Vevivo Studio: Toshkentda veb-sayt va lending yaratish'
};
for(const path of ['/','/privacy'])for(const lang of languages){
 const route=path+(lang==='ru'?'':'?lang='+lang);
 const response=await req(route);
 assert.equal(response.status,200,route);
 assert.equal(response.headers.get('content-language'),lang);
 assert(!response.headers.has('x-robots-tag'),route);
 const html=await response.text();
 assert(!/[\u2013\u2014]/.test(html),route);
 const textHtml=html.replace(/<!--[\s\S]*?-->/g,'');
 assert(html.includes('<html lang="'+lang+'"'),route);
 assert(html.includes('<link rel="canonical" href="'+url(path,lang)+'"'),route);
 assert(!html.includes('calmcivet257.chatgpt.site'),route);
 for(const l of languages)assert(html.includes('hreflang="'+l+'" href="'+url(path,l)+'"'),route);
 assert(html.includes('hreflang="x-default" href="'+url(path,'ru')+'"'),route);
 assert.equal((html.match(/<title\b/g)||[]).length,1,route);
 assert.equal((html.match(/<meta name="description"/g)||[]).length,1,route);
 if(path==='/'){
   assert(html.includes('>'+titles[lang]+'</title>'),route);
   assert(html.includes('id="brief-form"'),route);assert(html.includes('id="custom-budget"'),route);assert(html.includes('id="calc-breakdown"'),route);assert(/project-form\.js\?v=[0-9a-f]{12}/.test(html),route);
   assert(html.includes('value="Лендинг"'),route);
   if(lang!=='ru')assert(html.includes('<!--vevivo-i18n:'),route);
   if(lang==='en')assert(textHtml.includes('>Services<')&&textHtml.includes('>Menu ' ),route);
   if(lang==='uz')assert(textHtml.includes('>Xizmatlar<')&&textHtml.includes('>Menyu ' ),route);
 }else if(lang==='en')assert(textHtml.includes('>Data and privacy<'),route);
 assert(html.includes('<div class="wrap seo-locales"'),route);
}
const sitemap=await (await req('/sitemap.xml')).text();
assert.equal((sitemap.match(/<loc>/g)||[]).length,6);
for(const path of ['/','/privacy'])for(const l of languages)assert(sitemap.includes('<loc>'+url(path,l)+'</loc>'));
assert(!sitemap.includes('/account'));
assert(!sitemap.includes('/demo/'));
const robots=await (await req('/robots.txt')).text();
assert(robots.includes('Sitemap: '+origin+'/sitemap.xml'));
assert(!robots.includes('Disallow: /account')); // Google needs access to read noindex on the sign-in shell.
assert(!robots.includes('Disallow: /demo/'));
for(const path of ['/account','/account/','/demo/cafe','/demo/studio','/demo/product','/api/requests']){
 const r=await req(path);
 assert(r.headers.get('x-robots-tag')?.includes('noindex'),path);
 assert(!sitemap.includes(path),path);
 if(path.startsWith('/api/'))assert.equal(r.status,401);
 else assert.equal(r.status,200);
}
assert.equal((await req('/missing')).status,404);
assert.equal((await req('/?lang=uz',{method:'HEAD'})).status,200);
console.log('SEO: all six canonical/translated public pages, hreflang, sitemap, robots, protected account/demo/API and 404 responses passed.');
