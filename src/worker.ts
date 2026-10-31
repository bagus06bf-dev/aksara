import {GET,POST} from './api';
import {auth,getSession} from './auth';
export default {
 async fetch(request:Request,env:AppEnv):Promise<Response>{
  const url=new URL(request.url);
  try{
   if(url.pathname.startsWith('/auth/'))return await auth(request,env);
   if(url.pathname.startsWith('/api/')){
    if(url.pathname!=='/api/library')return Response.json({error:'Tidak ditemukan.'},{status:404});
    const session=await getSession(request,env);
    if(!session)return Response.json({error:'Silakan masuk dengan akun Google yang diizinkan untuk membuka perpustakaan.'},{status:401,headers:{'Cache-Control':'no-store'}});
    if(request.method==='GET')return await GET(request,session.user_id);
    if(request.method==='POST')return await POST(request,session.user_id);
    return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
   }
   const response=await env.ASSETS.fetch(request);const secured=new Response(response.body,response);secured.headers.set('X-Content-Type-Options','nosniff');secured.headers.set('Referrer-Policy','strict-origin-when-cross-origin');secured.headers.set('X-Frame-Options','DENY');secured.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");return secured;
  }catch{return Response.json({error:'Layanan belum siap. Periksa konfigurasi penyimpanan dan migrasi database.'},{status:503,headers:{'Cache-Control':'no-store'}})}
 }
};
