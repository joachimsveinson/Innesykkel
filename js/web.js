/* Nettleserversjonens plattformlag: lagring, øktbibliotek, huskede sensorer og skjermvåkning.
   Lastes først. Funksjonene bruker globale verdier fra de andre skriptene når de kalles. */
(()=>{
 const BT_KEY='innesykkel.bluetooth.devices';
 const remembered=()=>{try{return JSON.parse(localStorage.getItem(BT_KEY))||{}}catch(e){return{}}};

 /* ---------- IndexedDB: pågående økt og historikk ---------- */
 let db=null,opening=null;
 const open=()=>opening||=new Promise((resolve,reject)=>{
  const r=indexedDB.open('innesykkel',1);
  r.onupgradeneeded=()=>{for(const name of ['log','state','sessions','summaries'])r.result.createObjectStore(name)};
  r.onsuccess=()=>{db=r.result;db.onclose=()=>{db=null;opening=null};resolve(db)};
  r.onerror=()=>{opening=null;reject(r.error)};
 });
 function transaction(stores,mode,work){
  const run=()=>new Promise((resolve,reject)=>{
   const t=db.transaction(stores,mode),result=work(name=>t.objectStore(name));
   t.oncomplete=()=>resolve(result?.());
   t.onerror=t.onabort=()=>reject(t.error||new Error('Lagringen ble avbrutt'));
  });
  /* Er databasen allerede åpen, startes transaksjonen straks, også når siden er på vei bort. */
  return db?run():open().then(run);
 }
 const read=request=>()=>request.result;

 /* Bare nye målinger sendes. from=0 betyr at loggen skrives på nytt. */
 const sessionSave=({from,records,state})=>transaction(['log','state'],'readwrite',store=>{
  const log=store('log');
  if(from===0)log.clear();
  records.forEach((record,i)=>log.put(record,from+i));
  store('state').put(state,'active');
 });
 const sessionLoad=async()=>{
  const found=await transaction(['log','state'],'readonly',store=>{
   const state=store('state').get('active'),log=store('log').getAll();
   return()=>({state:state.result,log:log.result});
  });
  return found.state?{state:found.state,log:found.log.slice(0,found.state.count)}:null;
 };
 const sessionClear=()=>transaction(['log','state'],'readwrite',store=>{store('log').clear();store('state').clear()});
 /* FIT-filen lagres ikke; den bygges på nytt når den lastes ned fra sammendraget. */
 const sessionArchive=async({session,summary})=>{
  await transaction(['sessions','summaries'],'readwrite',store=>{
   store('sessions').put(session,session.id);
   store('summaries').put({...summary,id:session.id},session.id);
  });
  navigator.storage?.persist?.().catch(()=>{});
  return{saved:true};
 };
 const sessionList=async()=>(await transaction(['summaries'],'readonly',store=>read(store('summaries').getAll()))).sort((a,b)=>b.id-a.id);
 const sessionGet=async id=>{
  const session=await transaction(['sessions'],'readonly',store=>read(store('sessions').get(id)));
  return session?{session,saved:true}:null;
 };

 /* ---------- skjermen holdes våken mens en økt pågår ---------- */
 let wanted=false,lock=null;
 async function acquire(){
  if(!wanted||lock||document.visibilityState!=='visible')return;
  try{
   const next=await navigator.wakeLock.request('screen');
   if(!wanted||lock)return next.release();
   lock=next;next.addEventListener('release',()=>{if(lock===next)lock=null});
  }catch(e){}
 }
 const keepAwake=async on=>{
  wanted=on;
  if(on)return acquire();
  const old=lock;lock=null;await old?.release().catch(()=>{});
 };

 window.webApp={
  loadWorkouts:async()=>{
   const response=await fetch('workouts.json',{cache:'no-cache'});
   if(!response.ok)throw new Error('HTTP '+response.status);
   return response.json();
  },
  bluetoothRemember:async(k,device)=>localStorage.setItem(BT_KEY,JSON.stringify({...remembered(),[k]:device})),
  bluetoothForget:async k=>{const saved=remembered();delete saved[k];localStorage.setItem(BT_KEY,JSON.stringify(saved))},
  bluetoothManual:async()=>{},
  sessionSave,sessionSaveSync:sessionSave,sessionLoad,sessionClear,sessionArchive,sessionList,sessionGet,keepAwake
 };

 /* Kobler til sensorer nettleseren allerede har gitt tilgang til. */
 async function reconnect(){
  if(!navigator.bluetooth?.getDevices)return;
  const devices=await navigator.bluetooth.getDevices(),saved=remembered();
  for(const k of Object.keys(D)){
   const dev=devices.find(x=>x.id===saved[k]?.id);
   if(!dev||!canAutoConnect(k)||Object.values(D).some(c=>c.dev?.id===dev.id))continue;
   const c=D[k];c.dev=dev;
   dev.addEventListener('gattserverdisconnected',()=>{if(c.dev===dev)lost(k)});
   try{await link(k)}
   catch(e){
    console.warn('Automatisk tilkobling mislyktes',k,e);
    if(c.dev===dev&&!c.ok){c.dev=null;status(k,'Ikke tilkoblet')}
   }
  }
 }

 window.addEventListener('load',()=>{
  open().catch(e=>notify('Lokal lagring er ikke tilgjengelig: '+e.message,{err:true,key:'save'}));
  if(!navigator.bluetooth)notify('Web Bluetooth mangler her. Åpne siden i Bluefy (iPad) eller Chrome (PC/Mac).',{err:true,key:'bt'});
  else reconnect().catch(e=>console.warn('Kunne ikke hente huskede sensorer',e));
 });
 /* iPad kan avslutte en side i bakgrunnen uten varsel, så økten lagres når den skjules. */
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible')acquire();
  else if(isActive())save();
 });
})();
