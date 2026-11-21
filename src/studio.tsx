import {useState,useEffect,useRef} from 'react';
import {X,Save,CloudDownload,CloudUpload,Sparkles,UserRound,Check,Copy,Plus,RefreshCw,ExternalLink} from 'lucide-react';

export type WriterProfile={display_name:string;pen_name:string;bio:string;instructions:string;revision:number};
export type Settings={profile:WriterProfile;email:string;drive:{configured:boolean;uploadConfigured?:boolean;clientId:string;apiKey:string;appId:string};ai:{claude:boolean;gemini:boolean;openai:boolean;claudeModel:string;geminiModel:string;openaiModel:string}};
export type DriveEntry={id:string;kind:string;title:string};
export type DriveAsset={id:string;name:string;mime:string;size:number};

const kindNames:Record<string,string>={chapter:'Naskah & bab',bible:'Story Bible',character:'Karakter',outline:'Outline & timeline',note:'Catatan'};
const kindOrder=['chapter','bible','character','outline','note'] as const;

export async function featureApi(path:string,data?:unknown):Promise<any>{
 const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'});
 const b=await r.json() as any;
 if(!r.ok)throw new Error(b.error||'Permintaan belum berhasil.');
 return b;
}

function Dialog({title,close,children,wide=false}:{title:string;close:()=>void;children:React.ReactNode;wide?:boolean}){
 const root=useRef<HTMLElement>(null),previous=useRef<HTMLElement|null>(null);
 useEffect(()=>{previous.current=document.activeElement as HTMLElement;root.current?.focus();return()=>previous.current?.focus()},[]);
 return <div className="modal-backdrop studio-backdrop"><section ref={root} tabIndex={-1} className={'modal studio-modal '+(wide?'studio-wide':'')} role="dialog" aria-modal="true" aria-label={title} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}if(e.key==='Tab'){const list=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),textarea,select'));const first=list[0],last=list[list.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===root.current)){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}}}><div className="dialog-top"><h2>{title}</h2><button className="close" aria-label="Tutup" onClick={close}><X size={20}/></button></div>{children}</section></div>;
}

export function ProfileDialog({settings,close,saved}:{settings:Settings;close:()=>void;saved:(p:WriterProfile)=>void}){
 const [p,setP]=useState(settings.profile),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError('');
  try{const r=await featureApi('profile',p);saved({...p,revision:r.revision});close()}
  catch(e){setError((e as Error).message)}
  finally{setBusy(false)}
 }
 return <Dialog title="Profil & ruang penulis" close={()=>{if(!busy&&(JSON.stringify(p)===JSON.stringify(settings.profile)||confirm('Tutup tanpa menyimpan perubahan profil?')))close()}}>
  <p className="muted">Identitas penulis dan pedoman yang kamu bawa ke setiap cerita.</p>
  <div className="account-card"><UserRound size={24}/><div><b>{settings.email}</b><small>Akun Google · Perpustakaan pribadi</small></div></div>
  <form onSubmit={save}>
   <label>Nama tampilan</label><input aria-label="Nama tampilan" required maxLength={80} value={p.display_name} onChange={e=>setP({...p,display_name:e.target.value})}/>
   <label>Nama pena</label><input aria-label="Nama pena" maxLength={100} value={p.pen_name} onChange={e=>setP({...p,pen_name:e.target.value})}/>
   <label>Tentang penulis</label><textarea aria-label="Tentang penulis" rows={3} maxLength={2000} value={p.bio} onChange={e=>setP({...p,bio:e.target.value})}/>
   <label>Pedoman menulis untuk AI</label><textarea aria-label="Pedoman menulis untuk AI" rows={6} maxLength={8000} placeholder="Contoh: Narasi orang ketiga, utamakan adegan dan dialog alami. Jangan mengubah canon tanpa arahan." value={p.instructions} onChange={e=>setP({...p,instructions:e.target.value})}/>
   <p className="muted">Pedoman ini ikut dikirim saat kamu menjalankan AI.</p>
   <div className="integration-status">
    <b>Koneksi layanan</b>
    <span>Google Drive <em>{settings.drive.configured?'Siap impor & kirim berkas':settings.drive.uploadConfigured?'Siap kirim & backup (Picker belum diatur)':'Perlu pengaturan'}</em></span>
    <span>Claude <em>{settings.ai.claude?'Siap digunakan':'Belum dikonfigurasi'}</em></span>
    <span>Gemini <em>{settings.ai.gemini?'Siap digunakan':'Belum dikonfigurasi'}</em></span>
    <span>ChatGPT <em>{settings.ai.openai?'Siap digunakan':'Belum dikonfigurasi'}</em></span>
   </div>
   {error&&<p role="alert" className="studio-error">{error}</p>}
   <button className="primary" disabled={busy}><Save size={16}/>{busy?'Menyimpan…':'Simpan profil'}</button>
  </form>
 </Dialog>;
}

let gsiLoader:Promise<void>|null=null;
let pickerLoader:Promise<void>|null=null;
function loadScript(src:string){
 return new Promise<void>((resolve,reject)=>{
  const s=document.createElement('script');s.src=src;s.async=true;
  s.onload=()=>resolve();
  s.onerror=()=>{s.remove();reject(new Error('Skrip Google gagal dimuat. Periksa koneksi lalu coba lagi.'))};
  (document.head as any).appendChild(s);
 });
}
function loadGsi(){
 if((window as any).google?.accounts?.oauth2)return Promise.resolve();
 if(gsiLoader)return gsiLoader;
 gsiLoader=loadScript('https://accounts.google.com/gsi/client').catch(e=>{gsiLoader=null;throw e});
 return gsiLoader;
}
function loadGoogle(){
 if((window as any).google?.picker&&(window as any).google?.accounts?.oauth2)return Promise.resolve();
 if(pickerLoader)return pickerLoader;
 pickerLoader=Promise.all([loadGsi(),loadScript('https://apis.google.com/js/api.js')])
  .then(()=>new Promise<void>((resolve,reject)=>{(window as any).gapi.load('picker',{callback:resolve,onerror:()=>reject(new Error('Pemilih Drive gagal dimuat.')),timeout:15000,ontimeout:()=>reject(new Error('Pemilih Drive terlalu lama dimuat.'))})}))
  .catch(e=>{pickerLoader=null;throw e});
 return pickerLoader;
}

function safeDriveViewLink(raw:unknown){
 if(typeof raw!=='string')return '';
 try{const u=new URL(raw);if(u.protocol==='https:'&&(u.hostname==='docs.google.com'||u.hostname==='drive.google.com'))return u.toString()}catch{}
 return '';
}

type ImportItem={id:string;requestId:string;name:string;type:'text'|'archive';content?:string;size?:number;mime?:string};
type ExportScope='entry'|'kind'|'project'|'zip'|'asset';
type ExportFormat='gdoc'|'md'|'txt';
type ExportResult={name:string;webViewLink:string};

export function DriveDialog({settings,initialMode='import',project,entries,assets,activeEntry,activeTab,buildBackupZip,close,importText,importFile}:{
 settings:Settings;
 initialMode?:'import'|'export';
 project:{id:string;title:string};
 entries:DriveEntry[];
 assets:DriveAsset[];
 activeEntry?:DriveEntry|null;
 activeTab?:string;
 buildBackupZip:()=>Promise<{name:string;blob:Blob}>;
 close:()=>void;
 importText:(name:string,content:string,kind:string,requestId:string)=>Promise<void>;
 importFile:(file:File)=>Promise<void>;
}){
 const [mode,setMode]=useState<'import'|'export'>(initialMode);
 const [pickerReady,setPickerReady]=useState(false);
 const [gsiReady,setGsiReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');

 // Import state
 const [item,setItem]=useState<ImportItem|null>(null);
 const [kind,setKind]=useState('bible');

 // Export state
 const defaultScope:ExportScope=activeEntry?'entry':activeTab&&kindNames[activeTab]&&entries.some(e=>e.kind===activeTab)?'kind':'project';
 const defaultKind=activeTab&&kindNames[activeTab]?activeTab:'chapter';
 const [scope,setScope]=useState<ExportScope>(defaultScope);
 const [entryId,setEntryId]=useState(activeEntry?.id||entries[0]?.id||'');
 const [exportKind,setExportKind]=useState(defaultKind);
 const [assetId,setAssetId]=useState(assets[0]?.id||'');
 const [format,setFormat]=useState<ExportFormat>('gdoc');
 const [fileName,setFileName]=useState('');
 const [exported,setExported]=useState<ExportResult|null>(null);

 const token=useRef(''),alive=useRef(true);
 const canUpload=!!(settings.drive.uploadConfigured??settings.drive.clientId);

 useEffect(()=>{
  alive.current=true;
  if(settings.drive.configured){
   loadGoogle().then(()=>{if(alive.current){setPickerReady(true);setGsiReady(true)}}).catch(e=>{if(alive.current)setError(e.message)});
  }else if(canUpload){
   loadGsi().then(()=>{if(alive.current)setGsiReady(true)}).catch(e=>{if(alive.current)setError(e.message)});
  }
  return()=>{alive.current=false;token.current=''};
 },[settings.drive.configured,canUpload]);

 useEffect(()=>{
  if(scope==='entry'){
   const found=entries.find(e=>e.id===entryId);
   setFileName(found?.title||'');
  }else if(scope==='kind'){
   setFileName(`${project.title} - ${kindNames[exportKind]||exportKind}`);
  }else if(scope==='project'){
   setFileName(project.title);
  }else if(scope==='zip'){
   setFileName('aksara-'+project.title.replace(/[^a-zA-Z0-9_-]/g,'_')+'.zip');
  }else if(scope==='asset'){
   const found=assets.find(a=>a.id===assetId);
   setFileName(found?.name||'');
  }
 },[scope,entryId,exportKind,assetId,project.title,entries,assets]);

 function authorize(onToken:(accessToken:string)=>void,forcePrompt=false){
  if(token.current&&!forcePrompt){onToken(token.current);return}
  const w=window as any;
  const client=w.google.accounts.oauth2.initTokenClient({
   client_id:settings.drive.clientId,
   scope:'openid email profile https://www.googleapis.com/auth/drive.file',
   login_hint:settings.email,
   include_granted_scopes:false,
   error_callback:()=>{if(alive.current){setBusy(false);setError('Jendela izin Google ditutup atau diblokir. Izinkan popup lalu coba lagi.')}},
   callback:(r:any)=>{
    if(!alive.current)return;
    if(r.error||!r.access_token){setBusy(false);setError('Izin Google belum diberikan. Coba lagi.');return}
    token.current=r.access_token;
    onToken(r.access_token);
   }
  });
  client.requestAccessToken({prompt:'consent'});
 }

 async function preview(id:string){
  setBusy(true);setItem(null);setError('');
  try{const r=await featureApi('drive',{action:'preview',fileId:id,token:token.current});if(alive.current)setItem({...r,id,requestId:crypto.randomUUID()})}
  catch(e){token.current='';if(alive.current)setError((e as Error).message)}
  finally{if(alive.current)setBusy(false)}
 }

 function pick(){
  setError('');setBusy(true);
  authorize(accessToken=>{
   const w=window as any,p=w.google.picker;
   const view=new p.DocsView(p.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false);
   view.setMimeTypes('application/vnd.google-apps.document,text/plain,text/markdown,application/pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/png,image/jpeg,image/webp');
   new p.PickerBuilder().setDeveloperKey(settings.drive.apiKey).setAppId(settings.drive.appId).setOAuthToken(accessToken).setOrigin(location.origin).addView(view).setLocale('id').setCallback((data:any)=>{
    if(!alive.current)return;
    if(data.action===p.Action.PICKED)preview(data.docs[0].id);
    if(data.action===p.Action.CANCEL)setBusy(false);
   }).build().setVisible(true);
  },true);
 }

 async function saveImport(){
  if(!item)return;
  setBusy(true);setError('');
  try{
   if(item.type==='text')await importText(item.name,item.content||'',kind,item.requestId);
   else{
    const r=await fetch('/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'archive',fileId:item.id,token:token.current})});
    if(!r.ok){const b=await r.json() as any;if(r.status===401)token.current='';throw new Error(b.error||'Unduhan Drive gagal.')}
    const name=decodeURIComponent(r.headers.get('X-Aksara-File-Name')||item.name);
    await importFile(new File([await r.blob()],name,{type:item.mime}));
   }
   setItem(null);close();
  }catch(e){setError((e as Error).message)}
  finally{if(alive.current)setBusy(false)}
 }

 async function uploadZipDirect(accessToken:string){
  const {name,blob}=await buildBackupZip();
  const targetName=(fileName.trim()||name).slice(0,160);
  await featureApi('drive',{action:'verify',token:accessToken});
  const init=await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,webViewLink',{
   method:'POST',
   headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':'application/zip','X-Upload-Content-Length':String(blob.size)},
   body:JSON.stringify({name:targetName.toLowerCase().endsWith('.zip')?targetName:targetName+'.zip',mimeType:'application/zip'})
  });
  if(!init.ok){
   if(init.status===401){token.current='';throw new Error('Izin Drive kedaluwarsa. Klik kirim lagi untuk menyetujui ulang.')}
   throw new Error('Google Drive menolak unggahan cadangan ZIP.');
  }
  const locationHeader=init.headers.get('Location');
  if(!locationHeader)throw new Error('Google Drive tidak mengembalikan alamat unggahan.');
  const uploadUrl=new URL(locationHeader);
  if(uploadUrl.protocol!=='https:'||uploadUrl.hostname!=='www.googleapis.com')throw new Error('Tujuan unggahan Google Drive tidak dikenali.');
  const put=await fetch(uploadUrl.toString(),{method:'PUT',headers:{'Content-Type':'application/zip'},body:blob});
  if(!put.ok)throw new Error('Gagal mengunggah cadangan ZIP ke Google Drive.');
  const created=await put.json() as {name?:string;webViewLink?:string};
  return {name:String(created.name||targetName),webViewLink:safeDriveViewLink(created.webViewLink)};
 }

 function startExport(){
  setError('');setExported(null);setBusy(true);
  authorize(async accessToken=>{
   try{
    let result:ExportResult;
    if(scope==='zip'){
     result=await uploadZipDirect(accessToken);
    }else if(scope==='asset'){
     const r=await featureApi('drive',{action:'export-asset',token:accessToken,project:project.id,assetId});
     result={name:r.name,webViewLink:safeDriveViewLink(r.webViewLink)};
    }else{
     const r=await featureApi('drive',{action:'export',token:accessToken,project:project.id,scope,entryId:scope==='entry'?entryId:undefined,kind:scope==='kind'?exportKind:undefined,format,fileName:fileName.trim()||undefined});
     result={name:r.name,webViewLink:safeDriveViewLink(r.webViewLink)};
    }
    if(alive.current)setExported(result);
   }catch(e){
    const msg=(e as Error).message||'Pengiriman ke Google Drive gagal.';
    if(msg.toLowerCase().includes('kedaluwarsa'))token.current='';
    if(alive.current)setError(msg);
   }finally{
    if(alive.current)setBusy(false);
   }
  });
 }

 const kindEntriesCount=entries.filter(e=>e.kind===exportKind).length;
 const exportDisabled=busy||!gsiReady||(scope==='entry'&&!entryId)||(scope==='kind'&&!kindEntriesCount)||(scope==='asset'&&!assetId)||(scope!=='asset'&&!fileName.trim());

 return <Dialog title="Google Drive" close={()=>{if(!busy)close()}} wide>
  <div className="drive-tabs" role="tablist">
   <button type="button" role="tab" aria-selected={mode==='import'} className={'drive-tab '+(mode==='import'?'selected':'')} disabled={busy} onClick={()=>{setMode('import');setError('')}}><CloudDownload size={15}/>Impor dari Drive</button>
   <button type="button" role="tab" aria-selected={mode==='export'} className={'drive-tab '+(mode==='export'?'selected':'')} disabled={busy} onClick={()=>{setMode('export');setError('')}}><CloudUpload size={15}/>Kirim & backup ke Drive</button>
  </div>

  {mode==='import'?<>
   <p className="muted">Pilih satu berkas dari akun Google yang sama. Impor membuat salinan di proyek Aksara; perubahan berikutnya di Google Docs tidak tersinkron otomatis.</p>
   {!settings.drive.configured?<div className="file-tip">Pemilih Drive belum siap. Aktifkan Google Drive API dan Google Picker API, lalu isi GOOGLE_PICKER_API_KEY dan GOOGLE_PROJECT_NUMBER pada pengaturan Cloudflare.</div>:<>
    <button className="primary" disabled={!pickerReady||busy} onClick={pick}><CloudDownload size={16}/>{busy?'Mengambil berkas…':pickerReady?'Pilih berkas di Google Drive':'Menyiapkan pemilih…'}</button>
    <p className="muted">Google Docs, TXT, MD → teks (maks. 10 MB). PDF, EPUB, DOCX dan gambar → arsip asli (maks. 20 MB).</p>
   </>}
   {error&&<p className="studio-error" role="alert">{error}</p>}
   {item&&<div className="import-preview">
    <h3>{item.name}</h3>
    {item.type==='text'?<>
     <label>Simpan sebagai</label>
     <select aria-label="Tujuan impor" value={kind} onChange={e=>setKind(e.target.value)}>
      {[['chapter','Naskah / bab'],['bible','Story Bible'],['character','Karakter'],['outline','Outline & timeline'],['note','Catatan']].map(([id,name])=><option value={id} key={id}>{name}</option>)}
     </select>
     <label>Judul</label>
     <input aria-label="Judul impor" maxLength={160} required value={item.name} onChange={e=>setItem({...item,name:e.target.value})}/>
     <label>Pratinjau teks · dapat disunting</label>
     {new TextEncoder().encode(item.content||'').length>500000&&<div className="file-tip">Dokumen besar akan disimpan utuh sebagai beberapa bagian berurutan (sekitar 500 KB per bagian) di kategori yang dipilih.</div>}
     <textarea aria-label="Pratinjau teks impor" rows={12} value={item.content} maxLength={10*1024*1024} onChange={e=>setItem({...item,content:e.target.value})}/>
     <p className="muted">Pemformatan, komentar, dan gambar di dalam Google Docs tidak ikut dalam impor teks.</p>
    </>:<p>Arsip asli · {((item.size||0)/1048576).toFixed(2)} MB · akan disimpan ke File & galeri.</p>}
    <button className="primary" disabled={busy||!item.name.trim()} onClick={saveImport}><Save size={16}/>{busy?'Menyimpan…':'Simpan salinan ke proyek'}</button>
   </div>}
  </>:<>
   <p className="muted">Unggah naskah, story bible, file galeri, atau cadangan ZIP proyek lengkap ke Google Drive akun Google yang sama.</p>
   {!canUpload?<div className="file-tip">OAuth Google belum dikonfigurasi (GOOGLE_CLIENT_ID kosong).</div>:<>
    <label>Yang ingin dikirim ke Google Drive</label>
    <select aria-label="Pilihan ekspor Drive" value={scope} disabled={busy} onChange={e=>{setScope(e.target.value as ExportScope);setExported(null);setError('')}}>
     <option value="entry">Satu dokumen ({entries.length} tersedia)</option>
     <option value="kind">Semua dokumen dalam satu kategori (digabung)</option>
     <option value="project">Seluruh naskah &amp; Story Bible proyek</option>
     <option value="zip">Backup cadangan proyek lengkap (.zip)</option>
     <option value="asset">File asli dari File &amp; galeri ({assets.length} tersedia)</option>
    </select>

    {scope==='entry'&&(entries.length?<>
     <label>Pilih dokumen</label>
     <select aria-label="Pilih dokumen" value={entryId} disabled={busy} onChange={e=>{setEntryId(e.target.value);setExported(null)}}>
      {entries.map(e=><option key={e.id} value={e.id}>[{kindNames[e.kind]||e.kind}] {e.title}</option>)}
     </select>
    </>:<div className="file-tip">Proyek ini belum memiliki dokumen.</div>)}

    {scope==='kind'&&<>
     <label>Pilih kategori</label>
     <select aria-label="Pilih kategori" value={exportKind} disabled={busy} onChange={e=>{setExportKind(e.target.value);setExported(null)}}>
      {kindOrder.map(k=><option key={k} value={k}>{kindNames[k]} ({entries.filter(e=>e.kind===k).length})</option>)}
     </select>
     {!kindEntriesCount&&<div className="file-tip">Kategori ini masih kosong.</div>}
    </>}

    {scope==='asset'&&(assets.length?<>
     <label>Pilih file dari galeri</label>
     <select aria-label="Pilih file galeri" value={assetId} disabled={busy} onChange={e=>{setAssetId(e.target.value);setExported(null)}}>
      {assets.map(a=><option key={a.id} value={a.id}>{a.name} ({(a.size/1048576).toFixed(2)} MB)</option>)}
     </select>
    </>:<div className="file-tip">Belum ada file di File &amp; galeri.</div>)}

    {['entry','kind','project'].includes(scope)&&<div className="form-columns">
     <div>
      <label>Format di Google Drive</label>
      <select aria-label="Format ekspor" value={format} disabled={busy} onChange={e=>{setFormat(e.target.value as ExportFormat);setExported(null)}}>
       <option value="gdoc">Google Docs (bisa langsung diedit)</option>
       <option value="md">Markdown (.md)</option>
       <option value="txt">Teks biasa (.txt)</option>
      </select>
     </div>
     <div>
      <label>Nama berkas di Drive</label>
      <input aria-label="Nama berkas di Drive" maxLength={160} disabled={busy} value={fileName} onChange={e=>setFileName(e.target.value)}/>
     </div>
    </div>}

    {scope==='zip'&&<>
     <label>Nama file cadangan di Drive</label>
     <input aria-label="Nama cadangan ZIP" maxLength={160} disabled={busy} value={fileName} onChange={e=>setFileName(e.target.value)}/>
     <p className="muted">Berisi <code>project.json</code> (semua naskah, story bible, karakter, riwayat versi) dan semua file asli galeri (maks. 100 MB).</p>
    </>}

    {error&&<p className="studio-error" role="alert">{error}</p>}
    {exported&&<div className="drive-success" role="status">
     <Check size={17}/>
     <div>
      <b>Terkirim ke Google Drive: {exported.name}</b>
      <small>Disimpan di Google Drive akun {settings.email}.</small>
     </div>
     {exported.webViewLink&&<a className="secondary" href={exported.webViewLink} target="_blank" rel="noreferrer"><ExternalLink size={14}/>Buka di Drive</a>}
    </div>}

    <div className="studio-actions">
     <button className="primary" disabled={exportDisabled} onClick={startExport}><CloudUpload size={16}/>{busy?'Mengunggah ke Drive…':gsiReady?'Kirim ke Google Drive':'Menyiapkan Google…'}</button>
    </div>
   </>}
  </>}
 </Dialog>;
}

export function AIPanel({settings,projectId,entries,draft,onApply,onPending}:{settings:Settings;projectId:string;entries:{id:string;title:string;kind:string}[];draft:string;onApply:(text:string,append:boolean)=>void;onPending:(pending:boolean)=>void}){
 const [open,setOpen]=useState(false),[provider,setProvider]=useState<'claude'|'gemini'|'openai'>(settings.ai.claude?'claude':settings.ai.gemini?'gemini':settings.ai.openai?'openai':'claude'),[instruction,setInstruction]=useState(''),[ids,setIds]=useState<string[]>([]),[tokens,setTokens]=useState(4096),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(''),[info,setInfo]=useState('');
 useEffect(()=>{onPending(busy||!!result);return()=>onPending(false)},[busy,result,onPending]);
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 const enabled=settings.ai[provider];
 async function generate(){
  setBusy(true);setError('');setResult('');setInfo('');controller.current=new AbortController();
  try{
   const r=await fetch('/api/ai',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.current.signal,body:JSON.stringify({provider,project:projectId,instruction,draft,contextIds:ids,maxTokens:tokens})});
   const b=await r.json() as any;if(!r.ok)throw new Error(b.error||'Permintaan AI gagal.');
   setResult(b.text);setInfo(b.model+(b.truncated?' · Batas keluaran tercapai; hasil mungkin belum selesai.':''));
  }catch(e){setError((e as Error).name==='AbortError'?'Menunggu hasil dibatalkan. Permintaan pada penyedia mungkin tetap diproses dan ditagihkan.':(e as Error).message)}
  finally{setBusy(false)}
 }
 return <section className="ai-panel">
  <button className="ai-toggle" onClick={()=>setOpen(!open)} aria-expanded={open}><Sparkles size={17}/><b>Rekan menulis AI</b><span>{open?'Tutup':'Buka ruang ide'}</span></button>
  {open&&<div className="ai-body">
   <p className="muted">AI menggunakan instruksi, draf saat ini, premis proyek, pedoman profil, dan referensi yang kamu centang. Hasil ditinjau sebelum masuk ke draf.</p>
   <div className="form-columns">
    <div><label>Penyedia</label><select aria-label="Penyedia AI" value={provider} disabled={busy} onChange={e=>setProvider(e.target.value as 'claude'|'gemini'|'openai')}><option value="claude">Claude</option><option value="gemini">Gemini</option><option value="openai">ChatGPT (OpenAI)</option></select></div>
    <div><label>Batas token keluaran</label><select aria-label="Batas token keluaran" value={tokens} disabled={busy} onChange={e=>setTokens(Number(e.target.value))}>{[1024,2048,4096,8192].map(n=><option key={n}>{n}</option>)}</select></div>
   </div>
   {!enabled&&<div className="file-tip">{provider==='claude'?'Claude memerlukan ANTHROPIC_API_KEY dan CLAUDE_MODEL':provider==='openai'?'ChatGPT memerlukan OPENAI_API_KEY dan OPENAI_MODEL':'Gemini memerlukan GEMINI_API_KEY dan GEMINI_MODEL'} di Cloudflare.</div>}
   <label>Referensi proyek · pilih maksimal 8 dokumen</label>
   <div className="context-list">{entries.length?entries.map(e=><label key={e.id}><input type="checkbox" checked={ids.includes(e.id)} disabled={busy||!ids.includes(e.id)&&ids.length>=8} onChange={()=>setIds(ids.includes(e.id)?ids.filter(x=>x!==e.id):[...ids,e.id])}/><span>{e.title}<small>{kindNames[e.kind]}</small></span></label>):<p className="muted">Belum ada dokumen referensi tersimpan.</p>}</div>
   <label htmlFor="ai-instruction">Arahan untuk AI</label>
   <textarea id="ai-instruction" rows={4} maxLength={12000} disabled={busy} placeholder="Misalnya: Lanjutkan adegan ini dengan POV orang ketiga. Pertahankan fakta dari Story Bible yang dipilih." value={instruction} onChange={e=>setInstruction(e.target.value)}/>
   <p className="ai-disclosure">Saat menekan Buat draf, teks terpilih dikirim ke {provider==='claude'?'Anthropic':provider==='openai'?'OpenAI':'Google'}. Biaya dan kebijakan data mengikuti akun API penyedia. Batas Aksara: 10 permintaan/jam, 50/hari.</p>
   <div className="studio-actions"><button className="primary" disabled={busy||!enabled||!instruction.trim()} onClick={generate}>{busy?<RefreshCw size={15}/>:<Sparkles size={15}/>} {busy?'AI sedang menulis…':'Buat draf dengan AI'}</button>{busy&&<button className="secondary" onClick={()=>controller.current?.abort()}>Berhenti menunggu</button>}</div>
   {error&&<p className="studio-error" role="alert">{error}</p>}
   {result&&<div className="ai-result"><div className="eyebrow">HASIL AI · BELUM DISIMPAN</div><p className="muted">{info}</p><textarea aria-label="Hasil AI" rows={14} value={result} onChange={e=>setResult(e.target.value)}/><div className="studio-actions"><button className="primary" onClick={()=>{onApply(result,true);setResult('')}}><Plus size={15}/>Tambahkan ke draf</button><button className="secondary" onClick={()=>{if(confirm('Ganti seluruh isi draf dengan hasil AI?')){onApply(result,false);setResult('')}}}><Check size={15}/>Ganti isi draf</button><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(result);setInfo('Hasil disalin.')}catch{setError('Pilih dan salin teks hasil secara manual.')}}}><Copy size={15}/>Salin</button></div><p className="muted">Klik Simpan pada editor untuk menyimpan perubahan dan membuat versi baru.</p></div>}
  </div>}
 </section>;
}
