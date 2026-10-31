import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
const cli=path.resolve('node_modules/wrangler/bin/wrangler.js');
function run(args,capture=false){const r=spawnSync(process.execPath,[cli,...args],{stdio:capture?['ignore','pipe','inherit']:'inherit',encoding:'utf8'});if(r.status!==0)throw new Error('Cloudflare command failed. Check the log above.');return r.stdout;}
// Provision declared D1/R2 resources and deploy the Worker first.
// Without migrations, the API fails closed and cannot expose a manuscript.
run(['deploy']);
const databases=JSON.parse(run(['d1','list','--json'],true));
const database=databases.find(d=>d.name==='aksara-db');
if(!database?.uuid)throw new Error('aksara-db was not found after provisioning.');
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
config.main=path.resolve(config.main);config.assets.directory=path.resolve(config.assets.directory);
config.d1_databases[0].database_id=database.uuid;
config.d1_databases[0].migrations_dir=path.resolve('migrations');
mkdirSync('.cloudflare',{recursive:true});
writeFileSync('.cloudflare/wrangler.json',JSON.stringify(config,null,2));
run(['d1','migrations','apply','aksara-db','--remote','--config','.cloudflare/wrangler.json']);
console.log('Aksara deployed and database migrations applied. Configure Google runtime secrets before signing in.');
