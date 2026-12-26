import {classifyWebsiteRequest} from './intake.mjs';

// Normalize verified source links before handing a lead digest to the studio.
export function normalizeSource(value){
 if(typeof value!=='string')return null;
 try{
  const url=new URL(value);
  const publicDomain=/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]{2,})$/i.test(url.hostname)&&!/\.(?:local|internal)$/i.test(url.hostname);
  if(url.protocol!=='https:'||!publicDomain||url.username||url.password||url.port||url.pathname==='/'||url.href.length>650)return null;
  if(url.hostname==='t.me'&&/^\/(?:s\/)?[a-z0-9_]+\/\d+\/?$/i.test(url.pathname)){
   url.pathname=url.pathname.replace(/^\/s\//i,'/').replace(/\/$/,'').toLowerCase();
  }
  url.hash='';
  for(const key of [...url.searchParams.keys()]){
   if(/^utm_|^(?:gclid|fbclid|ref)$/i.test(key))url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
 }catch{return null;}
}

function boundedText(value,limit){
 return typeof value==='string'?value.trim().slice(0,limit):'';
}

const leadTypes={visit:'Сайт-визитка',landing:'Лендинг',multi:'Многостраничный сайт',edit:'Доработка сайта',shop:'Интернет-магазин',integrations:'Интеграция'};
const notAProject=/^(?:предлагаю\s+(?:свои\s+)?услуги|сделаю\s+(?:сайт|лендинг)|разрабатываю\s+сайты|i (?:build|make) websites)|(?:в штат|на полный рабочий день|full[ -]time (?:job|role|position)|штатн\p{L}*\s+(?:сотрудник|разработчик))/iu;
const explicitBudget=/(?:\d[\d\s.,]*\s*(?:сум|uzs|so['‘’ʻ]?m|usd|eur|рубл\p{L}*|₽|\$|€)|(?:\$|€)\s*\d[\d\s.,]*)/iu;
const leadUrgency=/\b(?:asap|urgent)\b|\bshoshilinch\b|срочно|горящий\s+заказ|нужен\s+сегодня|нужно\s+сегодня/iu;
const sharedShop=/интернет.магазин|корзин\p{L}*\s+(?:и|с|товар)|\b(?:online shop|e-commerce|online store|shopping cart)\b|internet[- ]do['‘’ʻ]kon/iu;
const integration=/перенос\s+(?:сайта|домен)|интеграц\p{L}*\s+(?:с|оплат)|подключ\p{L}*\s+(?:оплат|телеграм|telegram|crm)|\b(?:payment integration|website migration|connect crm)\b/iu;
const editSignal=/почини|правк|исправ|доработ|починить|сломан|\b(?:fix|broken|repair|bugfix|redesign)\b|tuzatish/iu;

export function describeLead({title='',summary='',reply=''}={}){
 const request=title+' '+summary;
 const recognized=classifyWebsiteRequest(request);
 const kind=editSignal.test(title)&&!integration.test(title)?'edit':
  sharedShop.test(request)?'shop':integration.test(request)?'integrations':recognized||'';
 const budget=request.match(explicitBudget)?.[0].trim().slice(0,80)||'';
 const urgent=leadUrgency.test(request);
 return {
  kind,label:leadTypes[kind]||'',budget,urgent,
  fit:!notAProject.test(title+' '+summary)&&!!reply
 };
}

export function rankLeads(items){
 return items.map(item=>({...item,profile:describeLead(item)})).sort((a,b)=>
  Number(b.profile.urgent)-Number(a.profile.urgent)||
  b.published.localeCompare(a.published)||
  Number(!!b.profile.kind)-Number(!!a.profile.kind)||
  Number(!!b.profile.budget)-Number(!!a.profile.budget)||
  a.title.localeCompare(b.title,'ru')
 );
}

export function prepareLeads(candidates,{seenUrls=[],now=new Date()}={}){
 if(!Array.isArray(candidates)||candidates.length>8)throw new RangeError('Send at most eight candidates per batch');
 const latest=now.toISOString().slice(0,10);
 const earliest=new Date(now.getTime()-7*86400000).toISOString().slice(0,10);
 const seen=new Set([...seenUrls].map(normalizeSource).filter(Boolean));
 const leads=[];

 for(const candidate of candidates){
  const url=normalizeSource(candidate?.url);
  const published=boundedText(candidate?.published,20);
  const title=boundedText(candidate?.title,160);
  const summary=boundedText(candidate?.summary,470);
  const reply=boundedText(candidate?.reply,750);
  if(!url||seen.has(url)||!title||!summary||!describeLead({title,summary,reply}).fit)continue;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(published)||published<earliest||published>latest)continue;
  const date=new Date(published);
  if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==published)continue;
  leads.push({url,published,title,summary,reply});
  seen.add(url);
 }

 return leads;
}

export function makeLeadDigest(leads){
 if(!leads.length)return '';
 return 'Новые заказы\n\n'+rankLeads(leads).slice(0,3).map(({title,url,reply,profile})=>title+(profile.label?' · '+profile.label:'')+'\n'+url+'\nОтклик: '+reply.slice(0,420)).join('\n\n');
}
