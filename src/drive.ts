import {z} from 'zod';
import {IMPORT_LIMIT} from './import';
import {body,external,FeatureError,json,readLimited} from './features';
const DOC='application/vnd.google-apps.document';
const types:Record<string,string>={'text/plain':'txt','text/markdown':'md','application/pdf':'pdf','application/epub+zip':'epub','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const schema=z.object({token:z.string().min(10).max(8192),fileId:z.string().regex(/^[a-zA-Z0-9_-]{5,200}$/),action:z.enum(['preview','archive'])});
export async function drive(request:Request,env:AppEnv,session:{user_id:string;email:string}){
 if(request.method!=='POST')return json({error:'Metode tidak diizinkan.'},405);
 if(!env.GOOGLE_PICKER_API_KEY||!env.GOOGLE_PROJECT_NUMBER)throw new FeatureError(503,'Pemilih Drive belum dikonfigurasi. Lengkapi GOOGLE_PICKER_API_KEY dan GOOGLE_PROJECT_NUMBER di Cloudflare.');
 const b=schema.parse(await body(request,12000)),headers={Authorization:'Bearer '+b.token};
 const [identityResponse,infoResponse]=await Promise.all([external('https://openidconnect.googleapis.com/v1/userinfo',{headers}),external('https://oauth2.googleapis.com/tokeninfo?access_token='+encodeURIComponent(b.token))]);
 if(!identityResponse.ok||!infoResponse.ok)throw new FeatureError(401,'Izin Drive kedaluwarsa. Pilih kembali berkas melalui Google.');
 const identity=await identityResponse.json() as {sub?:string;email?:string;email_verified?:boolean},info=await infoResponse.json() as {aud?:string;scope?:string};
 if('google:'+identity.sub!==session.user_id||identity.email?.toLowerCase()!==session.email.toLowerCase()||identity.email_verified!==true||info.aud!==env.GOOGLE_CLIENT_ID||!info.scope?.split(' ').includes('https://www.googleapis.com/auth/drive.file'))throw new FeatureError(403,'Gunakan akun Google yang sama dengan akun login Aksara dan izinkan berkas yang dipilih.');
 const root='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(b.fileId);
 const metaResponse=await external(root+'?supportsAllDrives=true&fields=id,name,mimeType,size,capabilities(canDownload)',{headers});
 if(!metaResponse.ok)throw new FeatureError(403,'Berkas tidak dapat diakses. Pilih berkas tersebut melalui pemilih Google Drive.');
 const m=await metaResponse.json() as {id:string;name:string;mimeType:string;size?:string;capabilities?:{canDownload?:boolean}};
 if(m.capabilities?.canDownload===false)throw new FeatureError(403,'Pemilik berkas tidak mengizinkan pengunduhan.');
 const text=m.mimeType===DOC||['text/plain','text/markdown'].includes(m.mimeType),limit=text?IMPORT_LIMIT:20*1024*1024;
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
