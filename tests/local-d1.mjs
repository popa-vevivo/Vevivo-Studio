import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
export function localD1({beforeCRM}={}){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('PRAGMA foreign_keys=ON');
 for(const file of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()){
  if(file.startsWith('0003_'))beforeCRM?.(sqlite);
  sqlite.exec(readFileSync('drizzle/'+file,'utf8'));
 }
 const DB={
  prepare(sql){
   let args=[];const stmt=sqlite.prepare(sql);
   return {bind(...values){args=values;return this},async first(){return stmt.get(...args)||null},async all(){return {results:stmt.all(...args),success:true}},async run(){const result=stmt.run(...args);return {success:true,meta:{changes:result.changes}}}};
  },async batch(items){sqlite.exec('BEGIN');try{const results=[];for(const q of items)results.push(await q.run());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e;}}
 };
 return {sqlite,DB};
}
export function testSession(sqlite,token,sub,email){
 const hash=createHash('sha256').update(token).digest('hex');
 sqlite.prepare('INSERT INTO google_sessions (session_hash,nonce_hash,google_sub,email,expires_at,revoked) VALUES (?,?,?,?,?,0)').run(hash,'test-nonce-'+sub+'-'+hash,sub,email,Math.floor(Date.now()/1000)+7200);
 return '__Host-vevivo_session='+token;
}
export async function loadWorker(){
 const source=readFileSync('dist/server/index.js','utf8');
 return (await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
}
