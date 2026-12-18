// Design decisions, private work notes and Excel-compatible exports.
// Every action uses the existing Google account and project-ownership boundary.
const csvCell=value=>{
 const text=String(value??'');
 return '"'+(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)?"'"+text:text).replace(/"/g,'""')+'"';
};
async function projectWorkflowApi(request,env,url,user,ctx){
 const path=url.pathname,method=request.method;
 if(path==='/api/admin/orders.csv'){
  if(!user.admin)return error('Forbidden',403);
  if(method!=='GET')return error('Method not allowed',405);
  if(!await rateLimit(env,request,'orders-export',8,3600))return error('Too many requests',429);
  const {results}=await env.DB.prepare('SELECT id,service,status,progress,created_at,updated_at,agreed_price,agreed_deadline FROM requests ORDER BY created_at DESC LIMIT 5000').all();
  const names={new:'Новая',review:'Обсуждение',design:'Дизайн',development:'Разработка',done:'Готово',cancelled:'Отменена'};
  const header=['Номер заявки','Услуга','Статус','Готовность, %','Создана','Обновлена','Согласованная стоимость, UZS','Согласованный срок'];
  const rows=[header,...results.map(r=>[r.id,r.service,names[r.status]||r.status,projectProgress(r),r.created_at,r.updated_at,r.agreed_price,r.agreed_deadline])];
  return new Response('\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="vevivo-orders.csv"','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
 }
 const match=path.match(/^\/api\/requests\/([^/]+)\/(design|note)$/);
 if(!match)return null;
 const [,id,action]=match;
 if(action==='note'&&!user.admin)return error('Forbidden',403);
 const project=await availableProject(env,user,id);
 if(!project)return error('Not found',404);
 if(action==='note'){
  if(method==='GET'){const note=await env.DB.prepare('SELECT body,updated_at FROM studio_project_notes WHERE request_id=?').bind(id).first();return j({note:note||{body:'',updated_at:null}});}
  if(method!=='PATCH')return error('Method not allowed',405);
  if(!await rateLimit(env,request,'project-note',60,600))return error('Too many requests',429);
  const d=await readJson(request,12000);
  if(typeof d.body!=='string'||d.body.length>3000)return error('Invalid note',400);
  const now=new Date().toISOString();
  await env.DB.batch([env.DB.prepare('INSERT INTO studio_project_notes(request_id,body,updated_at) VALUES (?,?,?) ON CONFLICT(request_id) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at').bind(id,d.body.trim(),now),audit(env,'project.note',id)]);
  return j({ok:true,updated_at:now});
 }
 if(method==='GET'){
  const {results}=await env.DB.prepare('SELECT v.id,v.version,v.title,v.description,v.state,v.feedback,v.created_at,v.decided_at,v.file_id,f.name AS filename,f.mime FROM studio_design_versions v JOIN studio_files f ON f.id=v.file_id AND f.request_id=v.request_id WHERE v.request_id=? ORDER BY v.version DESC LIMIT 50').bind(id).all();
  return j({versions:results});
 }
 if(method!=='POST')return error('Method not allowed',405);
 if(user.guest||['done','cancelled'].includes(project.status))return error('Project is closed',403);
 if(!await actorRate(env,user,'design-workflow',20,3600))return error('Too many requests',429);
 const d=await readJson(request,12000);
 if(user.admin?d.action!=='publish':!['approve','revise'].includes(d.action))return error('Forbidden',403);
 const leaseKey='design_lock:'+id,lease=await acquireSettingLease(env,leaseKey);
 if(!lease)return error('Project is being updated',409);
 try{
  const current=await availableProject(env,user,id);
  if(!current||['done','cancelled'].includes(current.status))return error('Project is closed',403);
  const now=new Date().toISOString(),eventId=crypto.randomUUID();
  if(user.admin){
   const title=clean(d.title,100),description=clean(d.description,1500);
   if(!title||!projectUuid(d.file_id))return error('Invalid design version',400);
   const file=await env.DB.prepare("SELECT id FROM studio_files WHERE request_id=? AND id=? AND role='admin' AND mime IN ('image/png','image/jpeg','image/webp','application/pdf')").bind(id,d.file_id).first();
   if(!file)return error('Design file unavailable',400);
   if(await env.DB.prepare("SELECT id FROM studio_design_versions WHERE request_id=? AND state='pending'").bind(id).first())return error('A design is already awaiting approval',409);
   const last=await env.DB.prepare('SELECT COALESCE(MAX(version),0) AS n FROM studio_design_versions WHERE request_id=?').bind(id).first(),version=Number(last?.n||0)+1;
   if(version>50)return error('Version limit reached',429);
   const vid=crypto.randomUUID();
   await env.DB.batch([
    env.DB.prepare('INSERT INTO studio_design_versions(id,request_id,file_id,version,title,description,created_at) VALUES (?,?,?,?,?,?,?)').bind(vid,id,file.id,version,title,description,now),
    eventInsert(env.DB,id,'message','admin','Макет для согласования: '+title+' (v'+version+').',null,null,now,eventId),
    env.DB.prepare('UPDATE requests SET updated_at=? WHERE id=?').bind(now,id),
    audit(env,'design.publish',id)
   ]);
   return j({id:vid,version},201);
  }
  if(!projectUuid(d.version_id))return error('Invalid design version',400);
  const version=await env.DB.prepare('SELECT id,title,version,state FROM studio_design_versions WHERE id=? AND request_id=?').bind(d.version_id,id).first();
  if(!version)return error('Not found',404);
  if(version.state!=='pending')return error('Version already decided',409);
  const feedback=clean(d.feedback,1500);
  if(d.action==='revise'&&!feedback)return error('Revision details required',400);
  const decision=d.action==='approve'?'approved':'revision';
  const message=(decision==='approved'?'Макет согласован: ':'Запрошены правки макета: ')+version.title+' (v'+version.version+').'+(feedback?'\n'+feedback:'');
  // The review decision, history entry and Telegram queue are atomic.
  const result=await env.DB.batch([
   env.DB.prepare('UPDATE studio_design_versions SET state=?,feedback=?,decided_at=? WHERE id=? AND request_id=?').bind(decision,feedback,now,version.id,id),
   eventInsert(env.DB,id,'message','client',message,null,null,now,eventId),
   env.DB.prepare('UPDATE requests SET updated_at=? WHERE id=?').bind(now,id),
   telegramEventInsert(env,'message',id,eventId,now)
  ]);
  await activity(env,user,decision==='approved'?'design.approve':'design.revise',id).catch(()=>{});
  if(result.at(-1)?.meta?.changes)await notifyStudio(env,ctx,eventId);
  return j({ok:true,state:decision});
 }finally{await releaseSettingLease(env,leaseKey,lease);}
}
