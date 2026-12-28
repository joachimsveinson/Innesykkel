/* Bluetooth-sensorer og styring av smarttreneren. */
const CORE_SVC='00002100-5b1e-4347-b07c-97b514dae121',CORE_CHR='00002101-5b1e-4347-b07c-97b514dae121';
/* parse() returnerer bare feltene pakken inneholdt. */
const D={
 trainer:{label:'Trener',svc:0x1826,chr:0x2AD2,parse(v){const u={},f=v.getUint16(0,true);let o=2;
  if(!(f&1)){u.speed=v.getUint16(o,true)/100;o+=2}
  if(f&2)o+=2; if(f&4){u.cad=v.getUint16(o,true)/2;o+=2}
  if(f&8)o+=2; if(f&16)o+=3; if(f&32)o+=2; if(f&64)u.w=v.getInt16(o,true);
  return u}},
 power:{label:'Wattpedaler',svc:0x1818,chr:0x2A63,parse(v){const f=v.getUint16(0,true),u={w:v.getInt16(2,true),lrLeft:null};let o=4;
  if(f&1){const balance=v.getUint8(o);o++;if((f&2)&&balance!==255)u.lrLeft=balance/2}
  if(f&4)o+=2; if(f&16)o+=6;
  if(f&32){const r=v.getUint16(o,true),t=v.getUint16(o+2,true);
   if(this.pr!=null){const dt=((t-this.pt+65536)%65536)/1024,dr=(r-this.pr+65536)%65536;
    if(dt>0){u.cad=dr/dt*60;u.pc=Date.now()}else if(Date.now()-(this.pc||0)>2500)u.cad=0}
   u.pr=r;u.pt=t}
  return u}},
 /* Under 30 bpm betyr at beltet ikke har kontakt. */
 hr:{label:'Pulsbelte',svc:0x180D,chr:0x2A37,parse(v){const hr=(v.getUint8(0)&1)?v.getUint16(1,true):v.getUint8(1);return{hr:hr>=30?hr:null}}},
 core:{label:'CORE',svc:CORE_SVC,chr:CORE_CHR,parse(v){const f=v.getUint8(0);return{core:v.getInt16(1,true)/100,skin:(f&1)&&v.byteLength>=5?v.getInt16(3,true)/100:null,quality:v.byteLength>5?v.getUint8(5):null,hsi:v.byteLength>=10?v.getUint8(9)/10:null}}}
};
const measuredFields=new Set(['w','cad','lrLeft','speed','hr','core','skin','hsi','quality']);
const fresh=(k,f)=>{const c=D[k],t=c.fieldTimes?.[f];return c.ok&&t!=null&&Date.now()-t<5000&&c[f]!=null?c[f]:null};
function receive(c,value){
 const u=c.parse(value),now=Date.now();c.fieldTimes||={};
 for(const [field,v] of Object.entries(u)){
  if(!measuredFields.has(field))continue;
  if(v!=null&&Number.isFinite(v))c.fieldTimes[field]=now;
  else delete c.fieldTimes[field];
 }
 Object.assign(c,u);c.t=now;c.staleWarned=false;
}

const U=n=>typeof n==='number'?`0000${n.toString(16).padStart(4,'0')}-0000-1000-8000-00805f9b34fb`:n;
const cName=k=>({trainer:'Treneren',power:'Wattpedalene',hr:'Pulsbeltet',core:'CORE-sensoren'}[k]);
const sensorButton=k=>document.querySelector(`[data-k=${k}]`);
function status(k,txt,cls){const b=sensorButton(k);b.querySelector('small').textContent=txt;b.className='conn '+(cls||'')}
function connected(k){
 const c=D[k];
 sensorButton(k).querySelector('b').textContent=k==='trainer'&&c.dev.name?c.dev.name.replace(/\s+[0-9A-F]{4}$/i,''):D[k].label;
 status(k,'Tilkoblet','on');
}
const sensorSnapshot=()=>Object.keys(D).filter(k=>D[k].dev).map(k=>({key:k,name:D[k].dev.name||'',bat:D[k].bat??null,bat0:D[k].bat0??D[k].bat??null}));

/* ---------- tilkobling ---------- */
let btJob=null;  /* pågående søk: {silent, done} */
/* Brukes av hovedprosessen før en stille tilkobling. */
const canAutoConnect=k=>{const c=D[k];return !(btJob||c.ok||c.dev||c.manual||c.retrying)};
let btShowAll=false;

async function pair(k,{silent=false}={}){
 const c=D[k];
 if(btJob){
  if(silent||!btJob.silent)return false;
  await api.bluetoothManual(k);
  await Promise.race([btJob.done,sleep(1000)]);
 }
 let release;
 const job={silent,done:new Promise(r=>release=r)};
 btJob=job;
 const buttons=document.querySelectorAll('.conn[data-k]');
 if(!silent)buttons.forEach(b=>b.disabled=true);
 let stage='velge enhet';
 try{
  if(!silent){await api.bluetoothManual(k);notifyClear('bt-'+k)}
  const optionalServices=[U(c.svc),U(0x180F)];
  const dev=await navigator.bluetooth.requestDevice(btShowAll&&!silent?{acceptAllDevices:true,optionalServices}:{filters:[{services:[U(c.svc)]}],optionalServices});
  if(!silent)btShowAll=false;
  const dup=Object.keys(D).find(o=>o!==k&&D[o].dev&&D[o].dev.id===dev.id);
  if(dup){if(!silent)notify(`Dette er samme enhet som ${cName(dup).toLowerCase()} bruker. Velg en annen.`,{err:true,key:'bt-'+k});return false}
  if(k==='power'&&/assioma.*r$/i.test(dev.name||'')){notify('Dette er høyre pedal. Velg pedalen som slutter på L (venstre).',{err:true,key:'bt-'+k});return false}
  if(k==='power'&&!silent&&/assioma.*l$/i.test(dev.name||''))notify('Assioma venstre pedal valgt. Den sender samlet watt når pedalene er paret i Favero-appen.');
  c.dev=dev;c.manual=false;
  dev.addEventListener('gattserverdisconnected',()=>{if(c.dev===dev)lost(k)});
  stage='koble til';
  await link(k);
  return true;
 }catch(e){
  console.warn('Bluetooth',k,stage,e);
  try{c.dev?.gatt.disconnect()}catch(_){}
  c.dev=null;c.ok=false;status(k,'Ikke tilkoblet');
  /* Stille søk skal ikke mase, og avbrutt valg er ikke en feil. */
  if(!silent&&e?.name!=='NotFoundError'){
   let extra='';
   if(stage==='velge enhet'&&!btShowAll){btShowAll=true;extra=' Trykk igjen for å se alle enheter i nærheten.'}
   notify(`${cName(k)}: kunne ikke ${stage} (${e?.message||e}).${extra}`,{err:true,key:'bt-'+k});
  }
  return false;
 }finally{
  if(btJob===job)btJob=null;
  if(!silent)buttons.forEach(b=>b.disabled=false);
  release();
 }
}
async function readBattery(c,srv){
 try{
  const bs=await srv.getPrimaryService(U(0x180F)),bc=await bs.getCharacteristic(U(0x2A19));
  c.bat=(await bc.readValue()).getUint8(0);c.bat0??=c.bat;
  try{bc.addEventListener('characteristicvaluechanged',e=>{c.bat=e.target.value.getUint8(0)});await bc.startNotifications()}catch(_){}
 }catch(e){}
}
async function link(k){
 const c=D[k];status(k,'Kobler til …','try');
 const srv=await c.dev.gatt.connect(),svc=await srv.getPrimaryService(U(c.svc)),ch=await svc.getCharacteristic(U(c.chr));
 c.ch=ch;c.n=0;c.fieldTimes={};
 ch.addEventListener('characteristicvaluechanged',e=>{
  if(c.ch!==ch)return;
  c.n++;
  const v=e.target.value;
  if(k==='core')c.rawHex=Array.from(new Uint8Array(v.buffer,v.byteOffset,v.byteLength)).map(x=>x.toString(16).padStart(2,'0')).join(' ');
  try{receive(c,v)}catch(err){console.warn('Ugyldig pakke fra',k,err)}
 });
 await ch.startNotifications();
 await readBattery(c,srv);
 if(k==='trainer'){
  const cp=c.cp=await svc.getCharacteristic(U(0x2AD9));
  cp.addEventListener('characteristicvaluechanged',e=>{
   const v=e.target.value;
   if(c.cp===cp&&v.byteLength>=3&&v.getUint8(0)===0x80)c.cpReply?.(v.getUint8(1),v.getUint8(2));
  });
  c.cpNotify=false;
  try{await cp.startNotifications();c.cpNotify=true}catch(e){}
  S.lastErg=null;S.pendingErg=null;S.ergRetryAt=0;S.mode=null;await startTrainer();
 }
 c.ok=true;c.t=Date.now();
 api.bluetoothRemember(k,{id:c.dev.id,name:c.dev.name||D[k].label}).catch(e=>console.warn('Kunne ikke lagre Bluetooth-sensor',e));
 connected(k);
}
async function lost(k){
 const c=D[k];c.ok=false;
 if(c.manual||!c.dev||c.retrying)return;
 c.retrying=true;
 notify(`${cName(k)} mistet tilkoblingen – prøver på nytt`,{err:true,key:'bt-'+k});
 for(let i=0;c.dev&&!c.manual&&!c.ok;i++){
  status(k,'Mistet – prøver igjen …','try');
  await sleep(Math.min(2000+i*1000,8000));
  if(!c.dev||c.manual||c.ok)break;
  try{await link(k);notify(`${cName(k)} er tilkoblet igjen`,{key:'bt-'+k})}catch(e){}
 }
 c.retrying=false;
}
function disconnectSensor(k){
 const c=D[k];c.manual=true;c.ok=false;
 try{c.dev?.gatt.disconnect()}catch(e){}
 c.dev=null;status(k,'Frakoblet');notifyClear('bt-'+k);
}
async function sensorClick(k){
 const c=D[k];
 if(c.dev&&c.ok){openSensorDlg(k);return}
 if(c.dev){
  c.manual=false;
  try{await link(k);notifyClear('bt-'+k);return}
  catch(e){console.warn('Kunne ikke koble til lagret Bluetooth-enhet',e);disconnectSensor(k)}
 }
 c.manual=false;
 pair(k);
}

/* ---------- overvåking og sensorpanel ---------- */
/* Starter varslene på nytt, og kobler til på nytt, hvis en sensor slutter å sende. */
function watchdog(){
 for(const [k,c] of Object.entries(D)){
  if(!c.ok||!c.ch||c.fixing)continue;
  const idle=Date.now()-(c.t||0);
  if(idle<3000){c.fixN=0;continue}
  if(isActive()&&idle>6000&&!c.staleWarned){c.staleWarned=true;notify(`${cName(k)} har ikke sendt data på ${Math.round(idle/1000)} s`,{err:true,key:'stale-'+k})}
  if(idle>12000&&Date.now()-(c.fixT||0)>20000){
   c.fixT=Date.now();c.fixing=true;
   (async()=>{try{
    if(c.fixN>=1){c.fixN=0;c.dev.gatt.disconnect()}
    else{c.fixN=1;await c.ch.stopNotifications();await c.ch.startNotifications()}
   }catch(e){console.error('watchdog',k,e)}finally{c.fixing=false}})();
  }
 }
}
let sdK=null;
function sensorInfo(){
 for(const [k,c] of Object.entries(D)){
  if(!c.ok)continue;
  const stale=Date.now()-(c.t||0)>5000;
  sensorButton(k).querySelector('small').textContent=stale?'Ingen data!':c.bat!=null?'Tilkoblet · '+c.bat+' %':'Tilkoblet';
  if(!stale)notifyClear('stale-'+k);
 }
 if(!sdK)return;
 const c=D[sdK];
 if(!c.dev){$('sensordlg').hidePopover();return}
 $('sdName').textContent=c.dev.name||'Sensor';$('sdBat').textContent=c.bat!=null?c.bat+' %':'Ukjent';$('sdPk').textContent=c.n||0;
 $('sdLast').textContent=c.t?Math.round((Date.now()-c.t)/1000)+' s siden':'–';
 $('sdRaw').textContent=sdK==='core'?(c.rawHex||'Venter på data'):'–';
}
function openSensorDlg(k){
 sdK=k;const r=sensorButton(k).getBoundingClientRect(),d=$('sensordlg');
 d.style.left=Math.max(8,Math.min(r.left,innerWidth-296))+'px';d.style.top=(r.bottom+6)+'px';
 d.showPopover();sensorInfo();
}

/* ---------- treneren (FTMS) ---------- */
let cpQueue=Promise.resolve(),lastCommandWarning=0;
function cpWrite(a){
 const c=D.trainer,cp=c.cp;
 if(!cp)return Promise.resolve(false);
 const send=async()=>{
  if(c.cp!==cp)return false;
  let timer,resolveReply;
  const reply=c.cpNotify?new Promise(resolve=>{
   resolveReply=resolve;
   c.cpReply=(op,result)=>{if(op===a[0])resolve(result===1)};
   timer=setTimeout(()=>resolve(false),2000);
  }):null;
  try{
   await cp.writeValueWithResponse(new Uint8Array(a));
   if(reply&&!await reply)throw new Error('Treneren bekreftet ikke kommandoen');
   return true;
  }catch(e){
   if(Date.now()-lastCommandWarning>10000){lastCommandWarning=Date.now();notify('Trenerkommando mislyktes. Kontroller tilkoblingen.',{err:true,key:'trainer'})}
   return false;
  }finally{clearTimeout(timer);if(resolveReply)c.cpReply=null}
 };
 cpQueue=cpQueue.then(send,send);
 return cpQueue;
}
/* Ta kontroll og start/fortsett. Sendes ved tilkobling og ved hver ny økt. */
const startTrainer=()=>{cpWrite([0x00]);return cpWrite([0x07])};
const stopTrainer=()=>cpWrite([0x08,0x01]);
function setErg(w){
 w=Math.round(clamp(w,0,2000));
 if(w===S.lastErg||S.pendingErg||!D.trainer.ok||!D.trainer.cp||Date.now()<(S.ergRetryAt||0))return;
 const pending={w};S.pendingErg=pending;
 cpWrite([0x05,w&255,(w>>8)&255]).then(ok=>{
  if(S.pendingErg!==pending)return;
  S.pendingErg=null;
  if(ok)S.lastErg=w;
  else{S.lastErg=null;S.ergRetryAt=Date.now()+2000}
  if(S.state==='paused'&&w!==50&&ok)setErg(50);
 });
}
function setGrade(gPct){const v=Math.round(gPct*100);cpWrite([0x11,0,0,v&255,(v>>8)&255,40,51])}
