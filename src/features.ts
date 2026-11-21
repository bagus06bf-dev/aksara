import {z} from 'zod';
type Session={user_id:string;email:string};
export const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export class FeatureError extends Error {constructor(public status:number,message:string){super(message)}}
export async function body(request:Request,limit=150000){return JSON.parse(new TextDecoder().decode(await readLimited(request.body,limit)))}
export async function readLimited(stream:ReadableStream<Uint8Array>|null,limit:number){if(!stream)return new Uint8Array();const reader=stream.getReader(),chunks:Uint8Array[]=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw new FeatureError(413,'Ukuran data melebihi batas.')}chunks.push(value)}}finally{reader.releaseLock()}const out=new Uint8Array(size);let pos=0;for(const part of chunks){out.set(part,pos);pos+=part.length}return out}
// workerd supports follow/manual only. Handle redirects explicitly before forwarding credentials.
export async function external(url:string,init:RequestInit={},googleDownload=false){
 const signal=AbortSignal.timeout(90000);let current=new URL(url),options={...init,signal,redirect:'manual' as const};
 try{for(let hop=0;hop<=3;hop++){
  const response=await fetch(current.toString(),options);
  if(![301,302,303,307,308].includes(response.status))return response;
  const location=response.headers.get('Location');await response.body?.cancel();
  if(!googleDownload||!location||hop===3||(options.method||'GET')!=='GET')throw new FeatureError(502,'Penyedia mengalihkan permintaan secara tidak terduga. Coba lagi nanti.');
  const next=new URL(location,current),host=next.hostname;
  if(next.protocol!=='https:'||next.username||next.password||next.port&&next.port!=='443'||!(host==='www.googleapis.com'||host==='docs.google.com'||host.endsWith('.googleusercontent.com')))throw new FeatureError(502,'Tujuan unduhan Google tidak dikenali. Pilih berkas kembali.');
  if(next.origin!==current.origin){const headers=new Headers(options.headers);headers.delete('Authorization');headers.delete('Cookie');options={...options,headers}}
  current=next;
 }}catch(e){if(e instanceof FeatureError)throw e;throw new FeatureError(502,'Koneksi server ke penyedia gagal atau melewati batas waktu. Coba lagi nanti.')}
 throw new FeatureError(502,'Terlalu banyak pengalihan unduhan Google.');
}
const profileSchema=z.object({display_name:z.string().trim().min(1).max(80),pen_name:z.string().trim().max(100),bio:z.string().max(2000),instructions:z.string().max(8000),revision:z.number().int().min(0)});
export async function profile(request:Request,env:AppEnv,session:Session){
 if(request.method==='GET'){const p=await env.DB.prepare('SELECT display_name,pen_name,bio,instructions,revision,updated FROM writer_profiles WHERE owner=?').bind(session.user_id).first();return json({profile:p||{display_name:'Ruang Bagus',pen_name:'Bagus Asmi Setiawan',bio:'',instructions:'',revision:0},email:session.email,drive:{configured:!!(env.GOOGLE_PICKER_API_KEY&&env.GOOGLE_PROJECT_NUMBER),uploadConfigured:!!env.GOOGLE_CLIENT_ID,clientId:env.GOOGLE_CLIENT_ID||'',apiKey:env.GOOGLE_PICKER_API_KEY||'',appId:env.GOOGLE_PROJECT_NUMBER||''},ai:{claude:!!(env.ANTHROPIC_API_KEY&&env.CLAUDE_MODEL),gemini:!!(env.GEMINI_API_KEY&&env.GEMINI_MODEL),openai:!!(env.OPENAI_API_KEY&&env.OPENAI_MODEL),claudeModel:env.CLAUDE_MODEL||'',geminiModel:env.GEMINI_MODEL||'',openaiModel:env.OPENAI_MODEL||''}})}
 if(request.method!=='POST')return json({error:'Metode tidak diizinkan.'},405);
 const b=profileSchema.parse(await body(request,20000)),now=new Date().toISOString();
 const result=b.revision===0?await env.DB.prepare('INSERT INTO writer_profiles(owner,display_name,pen_name,bio,instructions,revision,updated) VALUES(?,?,?,?,?,1,?) ON CONFLICT(owner) DO NOTHING').bind(session.user_id,b.display_name,b.pen_name,b.bio,b.instructions,now).run():await env.DB.prepare('UPDATE writer_profiles SET display_name=?,pen_name=?,bio=?,instructions=?,revision=revision+1,updated=? WHERE owner=? AND revision=?').bind(b.display_name,b.pen_name,b.bio,b.instructions,now,session.user_id,b.revision).run();
 if(!result.meta.changes)throw new FeatureError(409,'Profil berubah di tab lain. Tutup dan buka kembali profil sebelum menyimpan.');return json({ok:true,revision:b.revision+1});
}
export async function features(request:Request,env:AppEnv,session:Session,handler:(r:Request,e:AppEnv,s:Session)=>Promise<Response>){try{if(request.method!=='GET'&&request.headers.get('Origin')!==new URL(request.url).origin)return json({error:'Asal permintaan tidak diizinkan.'},403);return await handler(request,env,session)}catch(e){if(e instanceof FeatureError)return json({error:e.message},e.status);if(e instanceof z.ZodError||e instanceof SyntaxError)return json({error:'Isian tidak valid atau terlalu panjang.'},400);return json({error:'Fitur belum tersedia. Periksa migrasi database dan konfigurasi Worker.'},503)}}
