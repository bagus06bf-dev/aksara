import {z} from 'zod';
import {IMPORT_LIMIT} from './import';
import {body,external,FeatureError,json,readLimited} from './features';

const DOC='application/vnd.google-apps.document';
const ASSET_LIMIT=20*1024*1024;
const types:Record<string,string>={'text/plain':'txt','text/markdown':'md','application/pdf':'pdf','application/epub+zip':'epub','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const kindLabels:Record<string,string>={chapter:'Naskah & bab',bible:'Story Bible',character:'Karakter',outline:'Outline & timeline',note:'Catatan'};
const kindOrder=['chapter','bible','character','outline','note'] as const;

const tokenField=z.string().min(10).max(8192);
const schema=z.discriminatedUnion('action',[
 z.object({action:z.enum(['preview','archive']),token:tokenField,fileId:z.string().regex(/^[a-zA-Z0-9_-]{5,200}$/)}),
 z.object({action:z.literal('verify'),token:tokenField}),
 z.object({action:z.literal('export'),token:tokenField,project:z.string().min(1).max(100),scope:z.enum(['entry','kind','project']),entryId:z.string().min(1).max(100).optional(),kind:z.enum(kindOrder).optional(),format:z.enum(['gdoc','md','txt']),fileName:z.string().trim().min(1).max(160).optional()}),
 z.object({action:z.literal('export-asset'),token:tokenField,project:z.string().min(1).max(100),assetId:z.string().min(1).max(100)})
]);

type ProjectRow={id:string;title:string;author:string;genre:string;synopsis:string};
type EntryRow={id:string;kind:string;title:string;content:string};
type AssetRow={id:string;name:string;mime:string;size:number;key:string};

async function verifyDriveToken(token:string,env:AppEnv,session:{user_id:string;email:string}){
 const headers={Authorization:'Bearer '+token};
 const [identityResponse,infoResponse]=await Promise.all([
  external('https://openidconnect.googleapis.com/v1/userinfo',{headers}),
  external('https://oauth2.googleapis.com/tokeninfo?access_token='+encodeURIComponent(token))
 ]);
 if(!identityResponse.ok||!infoResponse.ok)throw new FeatureError(401,'Izin Drive kedaluwarsa. Pilih atau hubungkan kembali akun Google.');
 const identity=await identityResponse.json() as {sub?:string;email?:string;email_verified?:boolean};
 const info=await infoResponse.json() as {aud?:string;scope?:string};
 if('google:'+identity.sub!==session.user_id||identity.email?.toLowerCase()!==session.email.toLowerCase()||identity.email_verified!==true||info.aud!==env.GOOGLE_CLIENT_ID||!info.scope?.split(' ').includes('https://www.googleapis.com/auth/drive.file'))throw new FeatureError(403,'Gunakan akun Google yang sama dengan akun login Aksara dan izinkan berkas atau akses Google Drive.');
 return headers;
}

function escapeHtml(text:string){
 return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function toParagraphsHtml(text:string){
 return text.split(/\r?\n\r?\n/).map(p=>`<p>${escapeHtml(p).replace(/\r?\n/g,'<br>')}</p>`).join('\n');
}

function safeDriveLink(raw:unknown){
 if(typeof raw!=='string')return '';
 try{
  const u=new URL(raw);
  if(u.protocol==='https:'&&(u.hostname==='docs.google.com'||u.hostname==='drive.google.com'))return u.toString();
 }catch{}
 return '';
}

function withExt(name:string,ext:string){
 const clean=name.trim().slice(0,150)||'aksara-ekspor';
 return clean.toLowerCase().endsWith('.'+ext)?clean:clean+'.'+ext;
}

function buildExportPayload(format:'gdoc'|'md'|'txt',title:string,sections:{heading:string;entries:EntryRow[]}[],meta?:ProjectRow){
 if(format==='gdoc'){
  const parts:string[]=['<!doctype html><html><head><meta charset="utf-8"></head><body>',`<h1>${escapeHtml(title)}</h1>`];
  if(meta){
   parts.push(`<p><strong>Penulis:</strong> ${escapeHtml(meta.author)} · <strong>Genre:</strong> ${escapeHtml(meta.genre)}</p>`);
   if(meta.synopsis.trim())parts.push(`<h2>Sinopsis</h2>\n${toParagraphsHtml(meta.synopsis)}`);
  }
  for(const section of sections){
   if(section.heading)parts.push(`<h2>${escapeHtml(section.heading)}</h2>`);
   for(const entry of section.entries){
    if(sections.length>1||section.entries.length>1||meta)parts.push(`<h3>${escapeHtml(entry.title)}</h3>`);
    parts.push(toParagraphsHtml(entry.content));
   }
  }
  parts.push('</body></html>');
  return {bytes:new TextEncoder().encode(parts.join('\n')),sourceMime:'text/html; charset=utf-8',targetMime:DOC,driveName:title.slice(0,160)};
 }
 const lines:string[]=[];
 if(format==='md'){
  lines.push(`# ${title}`);
  if(meta){
   lines.push('',`Penulis: ${meta.author} · Genre: ${meta.genre}`);
   if(meta.synopsis.trim())lines.push('',`## Sinopsis`,'',meta.synopsis);
  }
  for(const section of sections){
   if(section.heading)lines.push('',`## ${section.heading}`);
   for(const entry of section.entries){
    if(sections.length>1||section.entries.length>1||meta)lines.push('',`### ${entry.title}`);
    lines.push('',entry.content);
   }
  }
  return {bytes:new TextEncoder().encode(lines.join('\n')),sourceMime:'text/markdown; charset=utf-8',targetMime:'text/markdown',driveName:withExt(title,'md')};
 }
 lines.push(title);
 if(meta){
  lines.push(`Penulis: ${meta.author} | Genre: ${meta.genre}`);
  if(meta.synopsis.trim())lines.push('',`=== Sinopsis ===`,meta.synopsis);
 }
 for(const section of sections){
  if(section.heading)lines.push('',`=== ${section.heading} ===`);
  for(const entry of section.entries){
   if(sections.length>1||section.entries.length>1||meta)lines.push('',`--- ${entry.title} ---`);
   lines.push('',entry.content);
  }
 }
 return {bytes:new TextEncoder().encode(lines.join('\n')),sourceMime:'text/plain; charset=utf-8',targetMime:'text/plain',driveName:withExt(title,'txt')};
}

async function resumableUploadToDrive(headers:{Authorization:string},name:string,targetMime:string,sourceMime:string,payload:Uint8Array){
 const init=await external('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,webViewLink',{
  method:'POST',
  headers:{...headers,'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':sourceMime,'X-Upload-Content-Length':String(payload.byteLength)},
  body:JSON.stringify({name:name.slice(0,160),mimeType:targetMime})
 });
 if(!init.ok){
  await init.body?.cancel();
  if(init.status===401)throw new FeatureError(401,'Izin Drive kedaluwarsa. Hubungkan kembali akun Google.');
  throw new FeatureError(502,'Google Drive menolak pembuatan berkas. Periksa izin Drive lalu coba lagi.');
 }
 const location=init.headers.get('Location');
 await init.body?.cancel();
 if(!location)throw new FeatureError(502,'Google Drive tidak mengembalikan alamat unggahan.');
 let uploadUrl:URL;
 try{uploadUrl=new URL(location)}catch{throw new FeatureError(502,'Alamat unggahan Google Drive tidak valid.')}
 if(uploadUrl.protocol!=='https:'||uploadUrl.username||uploadUrl.password||(uploadUrl.port&&uploadUrl.port!=='443')||uploadUrl.hostname!=='www.googleapis.com'){
  throw new FeatureError(502,'Tujuan unggahan Google Drive tidak dikenali.');
 }
 const put=await external(uploadUrl.toString(),{method:'PUT',headers:{'Content-Type':sourceMime},body:payload as unknown as BodyInit});
 if(!put.ok){
  await put.body?.cancel();
  if(put.status===401)throw new FeatureError(401,'Izin Drive kedaluwarsa saat mengunggah. Coba lagi.');
  throw new FeatureError(502,'Gagal mengunggah berkas ke Google Drive. Coba lagi nanti.');
 }
 const created=JSON.parse(new TextDecoder().decode(await readLimited(put.body,65536))) as {id?:string;name?:string;mimeType?:string;webViewLink?:string};
 return {id:String(created.id||''),name:String(created.name||name).slice(0,160),mimeType:String(created.mimeType||targetMime),webViewLink:safeDriveLink(created.webViewLink)};
}

export async function drive(request:Request,env:AppEnv,session:{user_id:string;email:string}){
 if(request.method!=='POST')return json({error:'Metode tidak diizinkan.'},405);
 const b=schema.parse(await body(request,12000));
 if((b.action==='preview'||b.action==='archive')&&(!env.GOOGLE_PICKER_API_KEY||!env.GOOGLE_PROJECT_NUMBER)){
  throw new FeatureError(503,'Pemilih Drive belum dikonfigurasi. Lengkapi GOOGLE_PICKER_API_KEY dan GOOGLE_PROJECT_NUMBER di Cloudflare.');
 }
 const headers=await verifyDriveToken(b.token,env,session);
 if(b.action==='verify')return json({ok:true});

 if(b.action==='export'){
  const project=await env.DB.prepare('SELECT id,title,author,genre,synopsis FROM projects WHERE id=? AND owner=?').bind(b.project,session.user_id).first<ProjectRow>();
  if(!project)throw new FeatureError(404,'Proyek tidak ditemukan.');
  let docTitle=b.fileName||project.title;
  let sections:{heading:string;entries:EntryRow[]}[]=[];
  let meta:ProjectRow|undefined;
  if(b.scope==='entry'){
   if(!b.entryId)throw new FeatureError(400,'Pilih dokumen yang ingin dikirim.');
   const entry=await env.DB.prepare('SELECT id,kind,title,content FROM entries WHERE id=? AND project_id=?').bind(b.entryId,project.id).first<EntryRow>();
   if(!entry)throw new FeatureError(404,'Dokumen tidak ditemukan dalam proyek ini.');
   docTitle=b.fileName||entry.title;
   sections=[{heading:'',entries:[entry]}];
  }else if(b.scope==='kind'){
   if(!b.kind)throw new FeatureError(400,'Pilih kategori dokumen.');
   const list=await env.DB.prepare('SELECT id,kind,title,content FROM entries WHERE project_id=? AND kind=? ORDER BY position,created').bind(project.id,b.kind).all<EntryRow>();
   if(!list.results.length)throw new FeatureError(400,'Kategori ini belum memiliki dokumen untuk dikirim.');
   docTitle=b.fileName||`${project.title} - ${kindLabels[b.kind]}`;
   sections=[{heading:kindLabels[b.kind],entries:list.results}];
  }else{
   const list=await env.DB.prepare('SELECT id,kind,title,content FROM entries WHERE project_id=? ORDER BY position,created').bind(project.id).all<EntryRow>();
   meta=project;
   for(const k of kindOrder){
    const group=list.results.filter(e=>e.kind===k);
    if(group.length)sections.push({heading:kindLabels[k],entries:group});
   }
  }
  const built=buildExportPayload(b.format,docTitle,sections,meta);
  if(built.bytes.byteLength>IMPORT_LIMIT)throw new FeatureError(413,'Ukuran ekspor melebihi batas 10 MB.');
  const uploaded=await resumableUploadToDrive(headers,built.driveName,built.targetMime,built.sourceMime,built.bytes);
  return json({ok:true,...uploaded});
 }

 if(b.action==='export-asset'){
  const project=await env.DB.prepare('SELECT id FROM projects WHERE id=? AND owner=?').bind(b.project,session.user_id).first<{id:string}>();
  if(!project)throw new FeatureError(404,'Proyek tidak ditemukan.');
  const asset=await env.DB.prepare('SELECT id,name,mime,size,key FROM assets WHERE id=? AND project_id=?').bind(b.assetId,project.id).first<AssetRow>();
  if(!asset)throw new FeatureError(404,'File tidak ditemukan dalam proyek ini.');
  if(asset.size>ASSET_LIMIT)throw new FeatureError(413,'Batas ukuran file ke Google Drive adalah 20 MB.');
  if(!env.BUCKET)throw new FeatureError(503,'Penyimpanan file belum siap.');
  const object=await env.BUCKET.get(asset.key);
  if(!object)throw new FeatureError(404,'Isi file tidak ditemukan di penyimpanan.');
  const bytes=await readLimited(object.body,ASSET_LIMIT);
  const uploaded=await resumableUploadToDrive(headers,asset.name,asset.mime,asset.mime,bytes);
  return json({ok:true,...uploaded});
 }

 const root='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(b.fileId);
 const metaResponse=await external(root+'?supportsAllDrives=true&fields=id,name,mimeType,size,capabilities(canDownload)',{headers});
 if(!metaResponse.ok)throw new FeatureError(403,'Berkas tidak dapat diakses. Pilih berkas tersebut melalui pemilih Google Drive.');
 const m=await metaResponse.json() as {id:string;name:string;mimeType:string;size?:string;capabilities?:{canDownload?:boolean}};
 if(m.capabilities?.canDownload===false)throw new FeatureError(403,'Pemilik berkas tidak mengizinkan pengunduhan.');
 const text=m.mimeType===DOC||['text/plain','text/markdown'].includes(m.mimeType),limit=text?IMPORT_LIMIT:ASSET_LIMIT;
 if(m.mimeType!==DOC&&!types[m.mimeType])throw new FeatureError(400,'Format belum didukung. Pilih Google Docs, TXT, MD, PDF, EPUB, DOCX, PNG, JPG, atau WebP.');
 if(Number(m.size||0)>limit)throw new FeatureError(413,text?'Batas impor teks 10 MB.':'Batas arsip 20 MB per file.');
 if(!text&&b.action==='preview')return json({type:'archive',name:m.name.slice(0,160),size:Number(m.size||0),mime:m.mimeType});
 const r=await external(m.mimeType===DOC?root+'/export?mimeType=text%2Fplain':root+'?alt=media&supportsAllDrives=true',{headers},true);
 if(!r.ok)throw new FeatureError(502,'Google belum berhasil mengekspor berkas. Periksa izin unduh atau coba berkas yang lebih kecil.');
 const data=await readLimited(r.body,limit);
 if(text){if(b.action!=='preview')throw new FeatureError(400,'Dokumen teks diimpor melalui pratinjau.');return json({type:'text',name:m.name.slice(0,160),content:new TextDecoder().decode(data),sourceId:m.id})}
 if(b.action!=='archive')return json({type:'archive',name:m.name.slice(0,160),size:data.byteLength,mime:m.mimeType});
 const ext=types[m.mimeType],name=m.name.toLowerCase().endsWith('.'+ext)?m.name:m.name+'.'+ext;
 return new Response(data,{headers:{'Content-Type':m.mimeType,'X-Aksara-File-Name':encodeURIComponent(name.slice(0,200)),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
