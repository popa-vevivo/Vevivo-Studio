const fs=require('node:fs');const crypto=require('node:crypto');const assets={};
const {ORIGIN,LANGS,makePage,sitemap}=require('./seo.cjs');
const files={
 '/':['index.html','text/html; charset=utf-8'],'/account':['account.html','text/html; charset=utf-8'],'/privacy':['privacy.html','text/html; charset=utf-8'],
 '/styles.css':['styles.css','text/css; charset=utf-8'],'/dashboard.css':['dashboard.css','text/css; charset=utf-8'],'/contact.css':['contact.css','text/css; charset=utf-8'],'/brief.js':['brief.js','application/javascript; charset=utf-8'],'/project-form.js':['project-form.js','application/javascript; charset=utf-8'],'/app.js':['app.js','application/javascript; charset=utf-8'],'/enhance.js':['enhance.js','application/javascript; charset=utf-8'],'/translations.js':['translations.js','application/javascript; charset=utf-8'],'/account.js':['account.js','application/javascript; charset=utf-8'],'/studio-agents.js':['studio-agents.js','application/javascript; charset=utf-8'],'/config.js':['config.js','application/javascript; charset=utf-8'],'/favicon.svg':['favicon.svg','image/svg+xml'],'/demo.css':['demo.css','text/css; charset=utf-8'],'/demo.js':['demo.js','application/javascript; charset=utf-8'],'/robots.txt':['robots.txt','text/plain; charset=utf-8']};
for(const k of ['cafe','studio','product'])files['/demo/'+k]=['demo-'+k+'.html','text/html; charset=utf-8'];
for(const [route,[file,type]] of Object.entries(files)){
 const content=fs.readFileSync(file,'utf8');
 if(route==='/'||route==='/privacy'){
   for(const lang of LANGS)assets[route+(lang==='ru'?'':'?lang='+lang)]=[type,makePage(content,route,lang)];
 }else if(route==='/robots.txt')assets[route]=[type,content.trim()+'\nSitemap: '+ORIGIN+'/sitemap.xml\n'];
 else assets[route]=[type,content];
}
for(const f of ['cafe','studio','product'])if(fs.existsSync('photo-'+f+'.webp'))assets['/photo-'+f+'.webp']=['image/webp',fs.readFileSync('photo-'+f+'.webp').toString('base64'),'base64'];
assets['/og-image.jpg']=['image/jpeg',fs.readFileSync('og-image.jpg').toString('base64'),'base64'];
assets['/404']=['text/html; charset=utf-8',fs.readFileSync('404.html','utf8')];
assets['/maintenance']=['text/html; charset=utf-8',fs.readFileSync('maintenance.html','utf8')];
assets['/sitemap.xml']=['application/xml; charset=utf-8',sitemap()];
const version=crypto.createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0,12);
for(const [route,item] of Object.entries(assets))if(item[0].startsWith('text/html')){
 item[1]=item[1].replace(/\b(src|href)="(\/?[a-zA-Z0-9.-]+\.(?:js|css))"/g,(_,attr,path)=>attr+'="'+(path.startsWith('/')?path:'/'+path)+'?v='+version+'"');
}

const agentModules=['intake.mjs','leads.mjs'].map(file=>fs.readFileSync('worker/'+file,'utf8').replace(/^import [^\n]+\n/gm,'').replace(/^export /gm,'')).join('\n');
fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist/server',{recursive:true});
fs.writeFileSync('dist/server/index.js','const SITE_ORIGIN='+JSON.stringify(ORIGIN)+';\nconst ASSETS='+JSON.stringify(assets)+';\n'+fs.readFileSync('worker/google-auth.js','utf8')+'\n'+fs.readFileSync('worker/crm.js','utf8')+'\n'+fs.readFileSync('worker/project-workflow.js','utf8')+'\n'+fs.readFileSync('worker/studio.js','utf8')+'\n'+fs.readFileSync('worker/moderation.js','utf8')+'\n'+agentModules+'\n'+fs.readFileSync('worker/agents.js','utf8')+'\n'+fs.readFileSync('worker/server.js','utf8'));

console.log('Worker and '+Object.keys(assets).length+' routes built.');
