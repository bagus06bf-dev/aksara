import {z} from 'zod';
import {body,FeatureError,json} from './features';
export const IMPORT_LIMIT=10*1024*1024;
const PART_LIMIT=500000;
export function splitText(text:string){const bytes=new TextEncoder().encode(text);if(bytes.byteLength>IMPORT_LIMIT)throw new FeatureError(413,'Batas impor teks adalah 10 MB.');if(!bytes.length)return [''];const parts:string[]=[];for(let start=0;start<bytes.length;){let end=Math.min(start+PART_LIMIT,bytes.length);while(end<bytes.length&&(bytes[end]&0xc0)===0x80)end--;if(end<bytes.length){for(let i=end-1;i>Math.max(start,end-32000);i--){if(bytes[i]===10){end=i+1;break}}}parts.push(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(start,end)));start=end}return parts}
const schema=z.object({requestId:z.string().uuid(),project:z.string().min(1).max(100),kind:z.enum(['chapter','bible','character','outline','note']),title:z.string().trim().min(1).max(160),content:z.string().max(IMPORT_LIMIT)});
export async function importDocument(request:Request,env:AppEnv,session:{user_id:string}){
 if(request.method!=='POST')return json({error:'Metode tidak diizinkan.'},405);
 const b=schema.parse(await body(request,24*1024*1024));
 if(!await env.DB.prepare('SELECT id FROM projects WHERE id=? AND owner=?').bind(b.project,session.user_id).first())throw new FeatureError(404,'Proyek tidak ditemukan.');
 const parts=splitText(b.content),now=new Date().toISOString();
 // Stable IDs allow a failed/uncertain import to be retried without duplicate parts.
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([session.user_id,b.requestId,b.project,b.kind,b.title,b.content])));
 const prefix=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
 const position=await env.DB.prepare('SELECT COALESCE(MAX(position),0) pos FROM entries WHERE project_id=? AND kind=?').bind(b.project,b.kind).first<{pos:number}>();
 const ids:string[]=[];
 try{for(let index=0;index<parts.length;index++){
  const id=prefix+'-'+index,title=parts.length===1?b.title:b.title.slice(0,125)+' · Bagian '+String(index+1).padStart(2,'0')+'/'+parts.length;
  ids.push(id);
  await env.DB.batch([
   env.DB.prepare('INSERT INTO entries(id,project_id,kind,title,content,position,revision,created,updated) VALUES(?,?,?,?,?,?,1,?,?) ON CONFLICT(id) DO NOTHING').bind(id,b.project,b.kind,title,parts[index],(position?.pos||0)+index+1,now,now),
   env.DB.prepare('INSERT INTO versions(id,entry_id,title,content,revision,created) VALUES(?,?,?,?,1,?) ON CONFLICT(id) DO NOTHING').bind(id+'-v1',id,title,parts[index],now)
  ]);
 }
 await env.DB.prepare('UPDATE projects SET updated=? WHERE id=? AND owner=?').bind(now,b.project,session.user_id).run();
 }catch{throw new FeatureError(503,'Impor belum selesai. Sebagian bagian mungkin sudah tersimpan. Tekan Simpan salinan lagi pada dialog ini untuk melanjutkan tanpa duplikasi.');}
 return json({id:ids[0],ids,parts:parts.length},201);
}
