import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url),database=new DatabaseSync(':memory:');database.exec(readFileSync('migrations/0002_sessions.sql','utf8'));
const DB={prepare(sql){return {bind(...params){const stmt=database.prepare(sql);return {async first(){return stmt.get(...params)||null},async run(){return {meta:{changes:Number(stmt.run(...params).changes)}}}}}}},async batch(statements){database.exec('BEGIN');try{for(const s of statements)await s.run();database.exec('COMMIT')}catch(e){database.exec('ROLLBACK');throw e}}};
const env={DB,GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',SESSION_SECRET:'testing-only-secret-at-least-32-characters',ALLOWED_EMAILS:'writer@example.test',APP_URL:'https://aksara.test',ASSETS:{async fetch(){return new Response('APP')}}};
function load(file,overrides={}){const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const exp={};new Function('require','exports',code)((n)=>n in overrides?overrides[n]:n.startsWith('./')?load('src/'+n.slice(2)+'.ts',overrides):require(n),exp);return exp}
const auth=load('src/auth.ts');const worker=load('src/worker.ts',{'./auth':auth,'./api':{GET:async()=>new Response('OK'),POST:async()=>new Response('OK')}}).default;
let checks=0;async function status(response,expected){assert.equal(response.status,expected,await response.clone().text());checks++;return response}
await status(await worker.fetch(new Request('https://aksara.test/api/library',{headers:{'oai-authenticated-user-id':'forged'}}),env),401);
for(const path of ['profile','drive','ai','import'])await status(await worker.fetch(new Request('https://aksara.test/api/'+path,{headers:{'oai-authenticated-user-id':'forged'}}),env),401);
await status(await auth.auth(new Request('https://aksara.test/auth/google'),{...env,ALLOWED_EMAILS:''}),503);
await status(await auth.auth(new Request('https://evil.test/auth/google'),env),503);
const key=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey);jwk.kid='test-key';jwk.alg='RS256';
const enc=new TextEncoder(),b64=b=>Buffer.from(b).toString('base64url');
async function jwt(nonce,changes={}){const head=b64(enc.encode(JSON.stringify({alg:'RS256',kid:'test-key'})));const claims=b64(enc.encode(JSON.stringify({iss:'https://accounts.google.com',aud:'test-client',sub:'google-subject',email:'writer@example.test',email_verified:true,iat:Date.now()/1000,exp:Date.now()/1000+3600,nonce,...changes})));const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key.privateKey,enc.encode(head+'.'+claims));return head+'.'+claims+'.'+b64(signature)}
const originalFetch=globalThis.fetch;let issuedToken='';globalThis.fetch=async url=>String(url).includes('/certs')?Response.json({keys:[jwk]}):Response.json({id_token:issuedToken});
async function begin(){const r=await auth.auth(new Request('https://aksara.test/auth/google'),env);await status(r,302);const google=new URL(r.headers.get('Location'));assert.equal(google.searchParams.get('code_challenge_method'),'S256');assert.equal(google.searchParams.get('scope'),'openid email profile');return {cookie:r.headers.get('Set-Cookie').split(';')[0],state:google.searchParams.get('state'),nonce:google.searchParams.get('nonce')}}
async function callback(start,state=start.state){return auth.auth(new Request('https://aksara.test/auth/google/callback?code=test-code&state='+state,{headers:{Cookie:start.cookie}}),env)}
try{
 const start=await begin();issuedToken=await jwt(start.nonce);
 await status(await callback(start,'wrong-state'),400);
 await status(await callback({...start,cookie:start.cookie+'tampered'}),400);
 issuedToken=await jwt(start.nonce,{aud:'other-client'});await status(await callback(start),502);
 issuedToken=await jwt(start.nonce,{email:'outsider@example.test'});await status(await callback(start),403);
 issuedToken=await jwt('wrong-nonce');await status(await callback(start),502);
 issuedToken=await jwt(start.nonce,{exp:1});await status(await callback(start),502);
 issuedToken=await jwt(start.nonce);const [h,p,s]=issuedToken.split('.');issuedToken=h+'.'+p+'.'+(s[0]==='A'?'B':'A')+s.slice(1);await status(await callback(start),502);
 issuedToken=await jwt(start.nonce);const logged=await callback(start);await status(logged,302);const sessionCookie=logged.headers.getSetCookie().find(c=>c.startsWith('__Host-aksara_session=')).split(';')[0];assert.ok(logged.headers.getSetCookie()[0].includes('HttpOnly'));assert.ok(logged.headers.getSetCookie()[0].includes('Secure'));
 const request=new Request('https://aksara.test/api/library',{headers:{Cookie:sessionCookie}});assert.equal((await auth.getSession(request,env)).user_id,'google:google-subject');checks++;
 await status(await worker.fetch(request,env),200);
 assert.equal(await auth.getSession(request,{...env,ALLOWED_EMAILS:'someone-else@example.test'}),null);checks++;
 await status(await auth.auth(new Request('https://aksara.test/auth/logout',{method:'POST',headers:{Cookie:sessionCookie,Origin:'https://evil.test'}}),env),403);
 await status(await auth.auth(new Request('https://aksara.test/auth/logout',{method:'POST',headers:{Cookie:sessionCookie,Origin:'https://aksara.test'}}),env),204);
 assert.equal(await auth.getSession(request,env),null);checks++;
 console.log(`${checks} authentication checks passed: spoofed header rejection, configuration guard, OAuth state, PKCE, token signature/audience/nonce/expiry, email allowlist, sessions, logout.`);
}finally{globalThis.fetch=originalFetch;database.close()}
