import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ts from 'typescript';
const require=createRequire(import.meta.url),sql=new DatabaseSync(':memory:');
for(const f of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('migrations/'+f,'utf8'));
const DB={
 prepare(text){
  return {bind(...args){
   const statement=sql.prepare(text);
   return {
    async first(){return statement.get(...args)||null},
    async all(){return {results:statement.all(...args)}},
    async run(){const r=statement.run(...args);return {meta:{changes:Number(r.changes)}}}
   };
  }};
 },
 async batch(statements){
  sql.exec('BEGIN');
  try{const result=[];for(const s of statements)result.push(await s.run());sql.exec('COMMIT');return result}
  catch(e){sql.exec('ROLLBACK');throw e}
 }
};
const objects=new Map(),BUCKET={async put(key,body){const value=new Uint8Array(await new Response(body).arrayBuffer());objects.set(key,value)},async get(key){const body=objects.get(key);return body?{body,size:body.length}:null},async delete(key){objects.delete(key)}};
const source=ts.transpileModule(readFileSync('src/api.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const apiModule={};new Function('require','exports',source)((name)=>name==='cloudflare:workers'?{env:{DB,BUCKET}}:require(name),apiModule);
const req=(owner='owner-a',body=null,path='',origin)=>new Request('https://test.local/api/library'+path,{method:body?'POST':'GET',headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),...(body?{'Content-Type':'application/json'}:{}),...(origin?{Origin:origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
const exports={GET:r=>apiModule.GET(r,r.headers.get('oai-authenticated-user-id')),POST:r=>apiModule.POST(r,r.headers.get('oai-authenticated-user-id'))};
let count=0;async function result(request,status){const r=await exports[request.method](request);assert.equal(r.status,status,await r.clone().text());count++;return r.json()}
await result(req(null),401);
const project=await result(req('owner-a',{action:'create-project',title:'Novel pengujian',author:'Penulis',genre:'Fantasi',synopsis:'Dunia baru',color:'c1'}),201);
assert.equal((await result(req(),200)).projects.length,1);
assert.equal((await result(req('owner-b'),200)).projects.length,0);
await result(req('owner-b',null,'?project='+project.id),404);
await result(req('owner-a',{action:'create-entry',project:project.id,kind:'invalid',title:'Bad',content:'',position:1}),400);
const document=await result(req('owner-a',{action:'create-entry',project:project.id,kind:'chapter',title:'Bab 1',content:'Teks awal',position:1}),201);
await result(req('owner-b',{action:'save-entry',id:document.id,revision:1,title:'Bajak',content:'Tidak boleh'}),404);
await result(req('owner-a',{action:'save-entry',id:document.id,revision:1,title:'Bab 1 revisi',content:'Teks diperbaiki'}),200);
await result(req('owner-a',{action:'save-entry',id:document.id,revision:1,title:'Tab lama',content:'Tidak boleh menimpa'}),409);
const history=await result(req('owner-a',null,'?history='+document.id),200);assert.equal(history.versions.length,2);assert.equal(history.versions[1].content,'Teks awal');
const current=await result(req('owner-a',null,'?project='+project.id),200);assert.equal(current.entries[0].revision,2);assert.equal(current.entries[0].content,'Teks diperbaiki');
await result(req('owner-a',{action:'save-entry',id:document.id,revision:2,title:'Dilarang',content:'x'},'','https://evil.local'),403);
await result(req('owner-a',{action:'create-project',title:'',author:'A',genre:'Fantasi',synopsis:'',color:'c1'}),400);
const form=new FormData();form.set('project',project.id);form.set('file',new File(['isi dokumen asli'],'catatan.txt',{type:'text/plain'}));const uploaded=await result(new Request('https://test.local/api/library',{method:'POST',headers:{'oai-authenticated-user-id':'owner-a'},body:form}),201);
await result(req('owner-b',null,'?file='+uploaded.id),404);
const original=await exports.GET(req('owner-a',null,'?file='+uploaded.id));assert.equal(original.status,200);assert.equal(await original.text(),'isi dokumen asli');count++;
const localView=(await result(req('owner-a',null,'?project='+project.id),200));assert.equal(localView.assets.length,1);
const badForm=new FormData();badForm.set('project',project.id);badForm.set('file',new File(['<script>bad</script>'],'bad.html'));await result(new Request('https://test.local/api/library',{method:'POST',headers:{'oai-authenticated-user-id':'owner-a'},body:badForm}),400);
// Exercise the actual client ZIP export function, then verify it with Python's independent ZIP reader.
const client=readFileSync('src/library.tsx','utf8');const fn=ts.transpileModule(client.slice(client.indexOf('function zip(')),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const zip=new Function(fn+';return zip')();const archive=zip([{name:'project.json',data:new TextEncoder().encode(JSON.stringify({entries:current.entries,versions:history.versions}))},{name:'files/catatan.txt',data:new TextEncoder().encode('isi dokumen asli')}]);writeFileSync(join(tmpdir(),'aksara-test-export.zip'),new Uint8Array(await archive.arrayBuffer()));
console.log(`${count} API integration checks passed: auth, isolation, document persistence, revision history, conflict protection, upload and download. ZIP fixture written for independent validation.`);
