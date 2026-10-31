import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url),cache={};function load(name){if(cache[name])return cache[name];const code=ts.transpileModule(readFileSync('src/'+name+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const exp={};new Function('require','exports',code)(n=>n.startsWith('./')?load(n.slice(2)):require(n),exp);cache[name]=exp;return exp}
const {splitText,importDocument,IMPORT_LIMIT}=load('import'),{features}=load('features');
const database=new DatabaseSync(':memory:');database.exec(readFileSync('migrations/0001_library.sql','utf8'));let failAfter=-1;
const DB={prepare(sql){let p=[];return {bind(...args){p=args;return this},async first(){return database.prepare(sql).get(...p)||null},async run(){return {meta:{changes:Number(database.prepare(sql).run(...p).changes)}}}}},async batch(list){if(failAfter===0)throw new Error('synthetic storage failure');if(failAfter>0)failAfter--;database.exec('BEGIN');try{const out=[];for(const s of list)out.push(await s.run());database.exec('COMMIT');return out}catch(e){database.exec('ROLLBACK');throw e}}};
const now=new Date().toISOString(),session={user_id:'writer'};database.prepare('INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?)').run('p','writer','Novel','Penulis','Fantasi','','c1',now,now,1);
const text=('Cerita 🌏 漢字 é\n').repeat(400000);assert.ok(new TextEncoder().encode(text).length>=8*1024*1024);assert.ok(new TextEncoder().encode(text).length<=IMPORT_LIMIT);
const parts=splitText(text);assert.equal(parts.join(''),text);assert.ok(parts.every(p=>new TextEncoder().encode(p).length<=500000));assert.ok(!parts.some(p=>p.includes('\uFFFD')));assert.equal(splitText('a'.repeat(IMPORT_LIMIT)).join(''),'a'.repeat(IMPORT_LIMIT));assert.throws(()=>splitText('a'.repeat(IMPORT_LIMIT+1)));
const input={requestId:crypto.randomUUID(),project:'p',kind:'bible',title:'The World Bible',content:text};
async function call(data,status=201,who=session){const r=await features(new Request('https://aksara.test/api/import',{method:'POST',headers:{Origin:'https://aksara.test','Content-Type':'application/json'},body:JSON.stringify(data)}),{DB},who,importDocument);assert.equal(r.status,status,await r.clone().text());return r.json()}
try{
 const result=await call(input);assert.equal(result.parts,parts.length);const rows=database.prepare('SELECT * FROM entries ORDER BY position').all();assert.equal(rows.map(r=>r.content).join(''),text);assert.equal(database.prepare('SELECT count(*) n FROM versions').get().n,parts.length);
 await call(input);assert.equal(database.prepare('SELECT count(*) n FROM entries').get().n,parts.length);
 database.prepare('UPDATE entries SET content=?,revision=2 WHERE id=?').run('Edited by writer',result.id);await call(input);assert.equal(database.prepare('SELECT content FROM entries WHERE id=?').get(result.id).content,'Edited by writer','retry never overwrites edits');
 await call({...input,requestId:crypto.randomUUID() },404,{user_id:'other'});await call({...input,content:'a'.repeat(IMPORT_LIMIT+1)},400);
 const partial={...input,requestId:crypto.randomUUID(),content:'x'.repeat(1200000)};const count=database.prepare('SELECT count(*) n FROM entries').get().n;failAfter=1;await call(partial,503);assert.equal(database.prepare('SELECT count(*) n FROM entries').get().n,count+1);failAfter=-1;await call(partial);assert.equal(database.prepare('SELECT count(*) n FROM entries').get().n,count+3);
 console.log('Large-import checks passed: 8+ MB Unicode text, 10 MB boundary, lossless ordered parts, D1 row bounds, history, retry deduplication, edit preservation, partial-failure recovery, ownership.');
}finally{database.close()}
