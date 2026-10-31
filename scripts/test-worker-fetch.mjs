import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
// Use real workerd Request/fetch, not Node mocks: redirect:"error" is invalid in workerd.
const source=await build({stdin:{contents:`import {external} from './src/features.ts';
export default {async fetch(request){const mode=new URL(request.url).pathname.slice(1);try{
if(mode==='unsupported'){new Request('https://www.googleapis.com/test',{redirect:'error'});return new Response('unexpected');}
const response=await external('https://www.googleapis.com/'+mode,{headers:{Authorization:'Bearer synthetic-test-token'}},!['blocked','plain'].includes(mode));
return new Response(await response.text(),{status:response.status});
}catch(e){return Response.json({error:e.message},{status:e.status||500})}}};`,resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,format:'esm',platform:'browser'});
const seen=[];
const mf=new Miniflare({modules:true,script:source.outputFiles[0].text,compatibilityDate:'2026-05-15',outboundService:async request=>{
 const u=new URL(request.url);seen.push({host:u.hostname,path:u.pathname,authorization:request.headers.get('Authorization')});
 if(u.pathname==='/download')return new Response(null,{status:307,headers:{Location:'https://test-apidata.googleusercontent.com/payload'}});
 if(u.pathname==='/evil')return new Response(null,{status:302,headers:{Location:'https://example.test/payload'}});
 if(u.pathname==='/blocked')return new Response(null,{status:302,headers:{Location:'https://www.googleapis.com/payload'}});
 if(u.pathname==='/loop')return new Response(null,{status:302,headers:{Location:'/loop'}});
 return new Response('synthetic Google response');
}});
try{
 let r=await mf.dispatchFetch('https://aksara.test/unsupported');assert.equal(r.status,500);assert.equal(seen.length,0,'invalid redirect mode fails before outbound fetch');
 r=await mf.dispatchFetch('https://aksara.test/plain');assert.equal(r.status,200);assert.equal(await r.text(),'synthetic Google response');
 r=await mf.dispatchFetch('https://aksara.test/download');assert.equal(r.status,200);assert.equal(seen.at(-1).host,'test-apidata.googleusercontent.com');assert.equal(seen.at(-1).authorization,null,'do not forward bearer token across origins');
 const n=seen.length;r=await mf.dispatchFetch('https://aksara.test/evil');assert.equal(r.status,502);assert.equal(seen.length,n+1,'untrusted redirect never requested');
 r=await mf.dispatchFetch('https://aksara.test/blocked');assert.equal(r.status,502);
 r=await mf.dispatchFetch('https://aksara.test/loop');assert.equal(r.status,502);
 console.log('6 real workerd fetch regressions passed: unsupported-mode reproduction, outbound success, approved download redirect, credential stripping, rejected untrusted/API redirects, bounded redirects.');
}finally{await mf.dispose()}
