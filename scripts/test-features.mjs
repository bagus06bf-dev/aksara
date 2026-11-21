import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url),database=new DatabaseSync(':memory:');for(const file of ['0001_library','0002_sessions','0003_profile_ai'])database.exec(readFileSync('migrations/'+file+'.sql','utf8'));
const DB={prepare(sql){let params=[];return {bind(...values){params=values;return this},async first(){return database.prepare(sql).get(...params)||null},async all(){return {results:database.prepare(sql).all(...params)}},async run(){return {meta:{changes:Number(database.prepare(sql).run(...params).changes)}}}}}};
const cache={};function load(name){if(cache[name])return cache[name];const code=ts.transpileModule(readFileSync('src/'+name+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const exp={};new Function('require','exports',code)(n=>n.startsWith('./')?load(n.slice(2)):require(n),exp);cache[name]=exp;return exp}
const {features,profile}=load('features'),{drive}=load('drive'),{ai}=load('ai');
const env={DB,GOOGLE_CLIENT_ID:'test-client',GOOGLE_PICKER_API_KEY:'public-picker-key',GOOGLE_PROJECT_NUMBER:'123',ANTHROPIC_API_KEY:'test-only-anthropic-key',CLAUDE_MODEL:'test-claude',GEMINI_API_KEY:'test-only-gemini-key',GEMINI_MODEL:'test-gemini',OPENAI_API_KEY:'test-openai-key',OPENAI_MODEL:'test-openai'};
const session={user_id:'google:writer',email:'writer@example.test'};const other={user_id:'google:other',email:'other@example.test'};
let checks=0;async function call(handler,data,status=200,who=session,origin='https://aksara.test'){const request=new Request('https://aksara.test/api/feature',{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const r=await features(request,env,who,handler);assert.equal(r.status,status,await r.clone().text());checks++;return r}
const p={display_name:'Bagus',pen_name:'Nama Pena',bio:'Penulis',instructions:'Gunakan orang ketiga.',revision:0};
assert.equal((await (await call(profile)).json()).profile.revision,0);
await call(profile,p);await call(profile,p,409);await call(profile,{...p,revision:1,display_name:'Nama baru'});
assert.equal((await (await call(profile)).json()).profile.display_name,'Nama baru');assert.equal((await (await call(profile,undefined,200,other)).json()).profile.revision,0);
await call(profile,{...p,revision:2},403,session,'https://evil.test');await call(profile,{...p,display_name:''},400);
const now=new Date().toISOString();database.prepare('INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?)').run('p',session.user_id,'Novel A','Nama','Fantasi','Premis', 'c1',now,now,1);database.prepare('INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?)').run('q',other.user_id,'Rahasia','Other','Fantasi','Secret', 'c1',now,now,1);
database.prepare('INSERT INTO entries VALUES(?,?,?,?,?,?,?,?,?)').run('doc','p','bible','Canon','Fakta canon',1,1,now,now);database.prepare('INSERT INTO entries VALUES(?,?,?,?,?,?,?,?,?)').run('foreign','q','bible','Rahasia','Jangan dikirim',1,1,now,now);
const realFetch=globalThis.fetch;let mode='ok',lastAI=null,externalCalls=0;
globalThis.fetch=async(url,options={})=>{externalCalls++;url=String(url);if(url.includes('/userinfo'))return Response.json({sub:mode==='wrong-user'?'other':'writer',email:'writer@example.test',email_verified:true});if(url.includes('/tokeninfo'))return Response.json({aud:mode==='wrong-client'?'other-client':'test-client',scope:mode==='wrong-scope'?'openid':'openid email profile https://www.googleapis.com/auth/drive.file'});if(url.includes('/drive/v3/')){if(url.includes('fields='))return Response.json({id:'file123',name:'Bible The World',mimeType:mode==='binary'?'image/png':'application/vnd.google-apps.document',size:'4',capabilities:{canDownload:mode!=='blocked'}});return new Response(mode==='oversize'?'a'.repeat(10*1024*1024+1):'Isi dokumen Google.')}lastAI=JSON.parse(options.body);if(mode==='provider-error')return Response.json({error:{message:'private provider details'}},{status:429});if(url.includes('api.openai.com')){assert.equal(options.headers.Authorization,'Bearer test-openai-key');return Response.json({choices:[{message:{role:'assistant',content:'Hasil ChatGPT'},finish_reason:mode==='truncated'?'length':'stop'}],usage:{total_tokens:130}})}if(url.includes('anthropic'))return Response.json({content:[{type:'text',text:'Hasil Claude'}],stop_reason:mode==='truncated'?'max_tokens':'end_turn',usage:{input_tokens:100,output_tokens:20}});return Response.json({candidates:[{content:{parts:[{thought:true,text:'hidden reasoning'},{text:'Hasil Gemini'}]},finishReason:'STOP'}],usageMetadata:{totalTokenCount:120}})};
try{
 const request={token:'fake-token-long-enough',fileId:'file123',action:'preview'};
 assert.equal((await (await call(drive,request)).json()).content,'Isi dokumen Google.');
 for(const fail of ['wrong-user','wrong-client','wrong-scope','blocked']){mode=fail;await call(drive,request,403)}
 mode='oversize';await call(drive,request,413);mode='binary';const before=externalCalls;assert.equal((await (await call(drive,request)).json()).type,'archive');assert.equal(externalCalls-before,3,'binary preview only fetches metadata, not payload');
 const archive=await call(drive,{...request,action:'archive'});assert.equal(archive.headers.get('content-type'),'image/png');assert.ok(archive.headers.get('x-aksara-file-name').endsWith('.png'));
 await call(drive,{...request,fileId:'../../secrets'},400);
 const input={provider:'claude',project:'p',instruction:'Tulis adegan',draft:'Draf saat ini',contextIds:['doc'],maxTokens:1024};
 mode='ok';assert.equal((await (await call(ai,input)).json()).text,'Hasil Claude');assert.ok(lastAI.system.includes(p.instructions));assert.ok(lastAI.messages[0].content.includes('Fakta canon'));assert.ok(!lastAI.messages[0].content.includes('Jangan dikirim'));
 await call(ai,{...input,contextIds:['foreign']},404);await call(ai,{...input,project:'q'},404);await call(ai,{...input,maxTokens:100000},400);
 assert.equal((await (await call(ai,{...input,provider:'gemini'})).json()).text,'Hasil Gemini');assert.equal(lastAI.generationConfig.maxOutputTokens,1024);
 assert.equal((await (await call(ai,{...input,provider:'openai'})).json()).text,'Hasil ChatGPT');assert.equal(lastAI.max_completion_tokens,1024);assert.equal(lastAI.messages[0].role,'system');assert.ok(lastAI.messages[0].content.includes(p.instructions));assert.ok(lastAI.messages[1].content.includes('Fakta canon'));assert.ok(!lastAI.messages[1].content.includes('Jangan dikirim'));
 mode='truncated';assert.equal((await (await call(ai,input)).json()).truncated,true);
 mode='provider-error';const error=await (await call(ai,input,502)).json();assert.ok(!JSON.stringify(error).includes('private provider details'));
 mode='ok';await Promise.all(Array.from({length:5},()=>call(ai,input)));await call(ai,input,429);
 assert.equal(database.prepare('SELECT count(*) n FROM entries').get().n,2,'AI and Drive preview must never mutate manuscripts');
 console.log(`${checks} feature integration checks passed: profile conflicts/isolation, CSRF, Drive identity/audience/scopes/download restrictions/size limits, archive metadata, AI context isolation, provider formats, output truncation, quotas, no automatic manuscript writes.`);
}finally{globalThis.fetch=realFetch;database.close()}
