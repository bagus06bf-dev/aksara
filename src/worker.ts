import {GET,POST} from './api';
import {auth,getSession} from './auth';
import {features,profile} from './features';
import {drive} from './drive';
import {ai} from './ai';
import {importDocument} from './import';
export default {
 async fetch(request:Request,env:AppEnv):Promise<Response>{
  const url=new URL(request.url);
  try{
   if(url.pathname.startsWith('/auth/'))return await auth(request,env);
   if(url.pathname.startsWith('/api/')){
    const session=await getSession(request,env);
    if(!session)return Response.json({error:'Silakan masuk dengan akun Google yang diizinkan untuk membuka perpustakaan.'},{status:401,headers:{'Cache-Control':'no-store'}});
    if(url.pathname==='/api/profile')return features(request,env,session,profile);
    if(url.pathname==='/api/drive')return features(request,env,session,drive);
    if(url.pathname==='/api/import')return features(request,env,session,importDocument);
    if(url.pathname==='/api/ai')return features(request,env,session,ai);
    if(url.pathname!=='/api/library')return Response.json({error:'Tidak ditemukan.'},{status:404});
    if(request.method==='GET')return await GET(request,session.user_id);
    if(request.method==='POST')return await POST(request,session.user_id);
    return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
   }
   const response=await env.ASSETS.fetch(request);const secured=new Response(response.body,response);secured.headers.set('X-Content-Type-Options','nosniff');secured.headers.set('Referrer-Policy','strict-origin-when-cross-origin');const isPreview=!env.APP_URL&&(url.hostname==='localhost'||url.hostname==='127.0.0.1'||url.hostname.endsWith('.run.app'));if(!isPreview)secured.headers.set('X-Frame-Options','DENY');secured.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://apis.google.com; frame-src https://docs.google.com https://drive.google.com https://accounts.google.com; font-src 'self'; object-src 'none'; base-uri 'self';"+(isPreview?'':" frame-ancestors 'none';")+" form-action 'self'");return secured;
  }catch{return Response.json({error:'Layanan belum siap. Periksa konfigurasi penyimpanan dan migrasi database.'},{status:503,headers:{'Cache-Control':'no-store'}})}
 }
};
