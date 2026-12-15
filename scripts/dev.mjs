import {spawn,spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export function buildWranglerDevArgs(argv){
 const args=[];
 let hasPort=false;
 let hasIp=false;
 let hasCompatDate=false;
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--host'){
   const next=argv[i+1];
   if(next&&!next.startsWith('-')){
    if(!hasIp){args.push('--ip',next);hasIp=true}
    i++;
   }
   continue;
  }
  if(arg.startsWith('--host=')){
   const val=arg.slice('--host='.length);
   if(val&&!hasIp){args.push('--ip',val);hasIp=true}
   continue;
  }
  if(arg==='--ip'||arg.startsWith('--ip='))hasIp=true;
  if(arg==='--port'||arg.startsWith('--port='))hasPort=true;
  if(arg==='--compatibility-date'||arg.startsWith('--compatibility-date='))hasCompatDate=true;
  args.push(arg);
 }
 if(!hasPort)args.push('--port','3000');
 if(!hasIp)args.push('--ip','0.0.0.0');
 if(!hasCompatDate)args.push('--compatibility-date','2026-05-15');
 return ['dev',...args];
}

function runSync(scriptPath,args){
 const result=spawnSync(process.execPath,[scriptPath,...args],{stdio:'inherit'});
 if(result.status!==0)process.exit(result.status??1);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const viteCli=path.resolve('node_modules/vite/bin/vite.js');
 const wranglerCli=path.resolve('node_modules/wrangler/bin/wrangler.js');

 // Always ensure the static client bundle exists before wrangler dev validates assets.directory
 runSync(viteCli,['build']);

 // Apply local D1 migrations so the Worker has all tables initialized on cold container boots
 if(existsSync(path.resolve('migrations'))){
  runSync(wranglerCli,['d1','migrations','apply','aksara-db','--local']);
 }

 const devArgs=buildWranglerDevArgs(process.argv.slice(2));
 const child=spawn(process.execPath,[wranglerCli,...devArgs],{
  stdio:'inherit',
  env:{...process.env,WRANGLER_SEND_METRICS:'false'}
 });

 for(const signal of ['SIGINT','SIGTERM']){
  process.on(signal,()=>{child.kill(signal)});
 }
 child.on('exit',(code,signal)=>{
  if(signal)process.kill(process.pid,signal);
  process.exit(code??0);
 });
}
