/* Øktmotoren: klokke, runder, ERG-styring, lagring og gjenoppretting. */
const stepAt=t=>S.iv.findIndex(x=>t>=x.s&&t<x.s+x.d);
const pctAt=(o,t)=>o.p0!=null?o.p0+(o.p1-o.p0)*clamp(t-o.s,0,o.d)/o.d:o.p;
const stepWatt=pct=>Math.round(S.ftp*pct/100*S.scale/100);
const ergWatt=(o,t)=>S.ftp*pctAt(o,t)/100*S.scale/100;
const flatStep=o=>!!o&&!o.free&&o.p0===o.p1;
const pmEntry=w=>S.pmOffsets.find(v=>Math.abs(v.target-w)<=PM_CACHE_TOLERANCE_W);
const storedOffset=o=>flatStep(o)?pmEntry(ergWatt(o,o.s))?.offset??0:0;
function setOffset(w,offset){
 const entry=pmEntry(w);
 if(entry)entry.offset=offset;
 else S.pmOffsets.push({target:w,offset});
}
/* Steget treneren skal begynne på nå, hvis det kommer innen forspranget. Programmet og rundene
   følger fortsatt klokka. Det gis ikke forsprang inn i eller forbi fri giring, eller etter slutt. */
function leadStep(o){
 if(S.kind!=='workout'||S.post||!o||o.free)return null;
 const at=S.clockMs/1000+ERG_LEAD_S,i=S.iv.indexOf(o),j=stepAt(at);
 if(j<=i||S.iv.slice(i+1,j+1).some(x=>x.free))return null;
 return{o:S.iv[j],at};
}
const liveCad=()=>fresh('power','cad')??fresh('trainer','cad');
const liveWatt=()=>fresh('power','w')??fresh('trainer','w');
const pedaling=()=>liveCad()>0||liveWatt()>=PEDAL_START_W;

/* ---------- lyd ---------- */
let ac;
function wakeAudio(){try{ac=ac||new AudioContext();ac.resume()}catch(e){}}
function beep(f,d){if(!ac)return;const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;g.gain.value=S.volume/100;o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+d)}

/* ---------- økt og runder ---------- */
function setWorkout(out,name=''){
 let s=0;S.blocks={};if(out.length)setErgBtn(true);
 out.forEach(o=>{o.s=s;s+=o.d;const b=S.blocks[o.b]||(S.blocks[o.b]={s:o.s});b.e=o.s+o.d});
 S.iv=out;S.total=s;S.name=out.length?name:'';S.maxp=Math.max(100,...out.map(o=>o.rg?o.rg[1]:o.p));
 S.steps=[];{const seen={};out.forEach(o=>{let st=seen[o.b];if(!st){st=seen[o.b]={n:S.steps.length+1,s:o.s,d:0,p0:o.p0??o.p,free:o.free,rg:o.rg,rp:o.rp};S.steps.push(st)}st.d+=o.d;st.p1=o.p1??o.p})}
 S.stepKey=null;
 ui();render();
}
/* Å velge en økt bytter alltid til Treningsøkt, og spør før den byttes underveis. */
async function loadWorkout(name,steps){
 validateWorkout(steps);
 if(isActive()){
  if(S.kind!=='workout'){notify('Stopp økten før du velger en treningsøkt.',{err:true,key:'load'});return false}
  if(!await confirmUi(`Bytte til «${name}» midt i økten?`))return false;
 }else{
  if(S.state==='done')await newSession();
  setKind('workout');
 }
 setWorkout(steps,name);
 notify(`${name} · ${S.steps.length} steg · ${fmt(S.total)}`);
 return true;
}
function lapStart(b){S.lap={b,startEl:S.el,startReal:S.realEl,logStart:S.log.length,s:{w:[0,0],h:[0,0],c:[0,0]},mx:0}}
const lapAvg=(L,k)=>L.s[k][1]?L.s[k][0]/L.s[k][1]:null;
function closeLap(){
 const L=S.lap;S.lap=null;
 if(!L)return;
 const sec=S.realEl-L.startReal;
 if(sec<1)return;
 const extra=lapMetrics(S.log,L.startReal,S.realEl);
 S.laps.push({sec,w:lapAvg(L,'w'),h:lapAvg(L,'h'),c:lapAvg(L,'c'),mx:L.mx,hr20:extra.hr20,ef:extra.ef});
}
function newLap(b){closeLap();S.lapSeq++;lapStart(b)}
function addToLap(x){
 for(const [k,v] of [['w',x.w],['h',x.hr],['c',x.cad]])if(v!=null){S.lap.s[k][0]+=v;S.lap.s[k][1]++}
 if(x.hr>S.lap.mx)S.lap.mx=x.hr;
}
function manualLap(){
 if(S.state!=='running')return;
 if(!S.iv.length)S.freeLap--;
 const i=stepAt(S.el);
 newLap(i>=0?S.iv[i].b:S.freeLap);
 render();
}
async function skipStep(){
 const i=stepAt(S.el);
 if(i<0)return;
 const b=S.blocks[S.iv[i].b],sec=Math.round(b.e-S.el);
 if(sec<=0)return;
 if(!await confirmUi(`Hopp over resten av dette intervallet (${fmt(sec)} igjen)? Trykk N igjen for ja, Esc for nei.`,{skipKey:true}))return;
 S.el=b.e;S.clockMs=S.el*1000;S.clockLast=S.state==='running'?performance.now():null;
 const nx=stepAt(S.el);
 newLap(nx>=0?S.iv[nx].b:S.freeLap);
 render();
}

/* ---------- ERG, stigning og skala ---------- */
function setErgBtn(v){S.erg=v;$('bErg').textContent=v?'ERG på':'ERG av';S.pb=[];fxLabel()}
function fxLabel(){
 const show=(label,value,step)=>{$('fxlbl').textContent=label;$('fixw').textContent=value;$('fUp').textContent='+'+step;$('fDn').textContent='−'+step};
 if(S.kind==='hr'){
  const {lo,hi,w0}=hrLimits();
  if(S.hrPhase==='done')show('Målwatt',Math.round(S.hrW)+' W','5 W');
  else if(hrIsWarm())show('Oppv.watt',Math.round(warmWatt())+' W','5 W');
  else if(HC.mode==='auto')show('Pulstak',HC.cap+' bpm','1');
  else show('Målwatt',Math.round(S.hrW??clamp(w0,lo,hi))+' W','5 W');
 }else if(S.erg)show('Målwatt',Math.round(S.fixW)+' W','5 W');
 else show('Stigning',(S.grade>0?'+':'')+S.grade.toFixed(1)+'%','0,5 %');
}
function fx(d){
 if(S.kind==='hr'){
  const {lo,hi,w0}=hrLimits();
  if(S.hrPhase==='done')S.hrW=clamp(S.hrW+d,30,2000);
  else if(hrIsWarm()){
   /* ±5 W forskyver hele oppvarmingen, også en ramp. */
   const base=warmBase();S.warmAdj=clamp(warmWatt()+d,S.ftp*.25,Math.max(hi,base))-base;
  }
  else if(HC.mode==='auto'){HC.cap=clamp(HC.cap+(d>0?1:-1),80,210);$('hrCap').value=HC.cap;hcSave()}
  else S.hrW=clamp((S.hrW??clamp(w0,lo,hi))+d,lo,hi);
 }else if(S.erg){
  S.fixW=clamp(S.fixW+d,30,2000);localStorage.setItem('fixw',S.fixW);
 }else{
  S.grade=clamp(S.grade+(d>0?.5:-.5),-10,20);setGrade(S.grade);
 }
 fxLabel();render();
}
function setScale(d){
 if(S.kind!=='workout'||S.post)return;
 S.scale=clamp(S.scale+d,40,200);$('scl').textContent=S.scale+'%';
}

/* ---------- hovedtick ---------- */
function tick(){
 if(S.state==='paused'&&S.autoPaused&&pedaling())start();
 else if(S.state==='running'){
  if(S.armed){
   if(pedaling()){S.armed=false;S.clockLast=performance.now();S.clockWall=Date.now();S.lastT=-1;ui();notify('Økten startet')}
   else{paintTick();return}
  }
  const now=Date.now(),mono=performance.now();
  const dt=S.clockLast==null?0:Math.max(0,mono-S.clockLast);
  if(dt>2500||(S.clockWall!=null&&now-S.clockWall>2500)){
   pause();notify('Økten ble satt på pause etter et tidsavbrudd.',{err:true,key:'timeout'});render();return;
  }
  S.clockLast=mono;S.clockWall=now;
  const cd=liveCad(),pw=liveWatt(),still=cd!=null?cd===0&&!(pw>=PEDAL_START_W):pw===0;
  if(!S.autoPause||!still)S.idleSince=null;
  else if((S.idleSince??=mono)<=mono-AUTOPAUSE_MS){pause(true);notify('Autopause – tråkk for å fortsette',{key:'auto'});render();return}
  S.clockMs+=dt;S.el=Math.floor(S.clockMs/1000);S.realEl+=dt/1000;
  runStep();
 }
 paintTick();
}
function runStep(){
 const t=S.el,i=stepAt(t),o=i>=0?S.iv[i]:null;
 if(S.kind!=='hr'&&S.iv.length&&t>=S.total&&!S.post){
  S.post=true;const last=[...S.iv].reverse().find(x=>!x.free&&(x.p1??x.p)>0);
  /* En nedtrapping kan ende nær 0 W; da holdes minst POST_MIN_PCT av FTP. */
  if(last){const pct=last.p1??last.p;S.fixW=stepWatt(last.rp&&last.p1<last.p0?Math.max(pct,POST_MIN_PCT):pct)}
  setErgBtn(true);S.wasFree=true;newLap(S.freeLap);ui();
  notify(`Programmet er ferdig – fortsetter ERG på ${S.fixW} W. Trykk Stopp når du er ferdig.`);
 }
 const free=!o||!!o.free;
 if(S.kind==='workout'&&!S.post&&free!==S.wasFree){
  if(free){S.ergSaved=S.erg;setErgBtn(false)}
  else if(S.ergSaved!=null)setErgBtn(S.ergSaved);
  S.wasFree=free;
 }
 S.i=i;
 const blockId=o?o.b:null;
 if(S.lastBlock!==blockId&&!S.post){
  S.off=storedOffset(o);
  S.pb=[];S.lastBlock=blockId;S.settleUntil=t+PM_BLOCK_SETTLE_S;
 }
 S.tgt=S.kind==='hr'?S.hrT:o&&!o.free?ergWatt(o,t):(S.erg?S.fixW:null);
 if(S.tgt!=null&&S.prev!=null&&Math.abs(S.tgt-S.prev)>5)S.pb=[];
 if(S.tgt!=null&&S.prev!=null&&Math.abs(S.tgt-S.prev)>S.ftp*PM_JUMP_PCT/100)S.settleUntil=t+PM_SETTLE_S;
 S.prev=S.tgt;

 const pp=fresh('power','w'),w=hold('pw',pp)??hold('tw',fresh('trainer','w'));
 const newSec=t!==S.lastT;
 if(newSec)S.lastT=t;
 const source=pp!=null?'power':w!=null?'trainer':null;
 if(source!==S.wSource){S.wb=[];S.wSource=source}
 if(pp==null)S.pmGapAt=t;
 S.wb=[...S.wb,w].slice(-25);
 const hr=hold('h',fresh('hr','hr')),cad=hold('c',liveCad());

 const block=o?o.b:S.freeLap;
 if(!S.lap)lapStart(S.freeLap);
 if(o&&S.lap.b!==block)newLap(block);
 if(newSec){
  record(t,i,o,{w,hr,cad,pp});
  if(S.kind==='workout'&&!S.post&&i>0&&t===o.s&&S.iv[i-1].b!==o.b)learnFromRep(S.iv[i-1]);
 }

 if(S.kind==='hr')hrTick(newSec,hr);
 const x=newSec?S.log.at(-1):null;
 if(x&&S.kind==='hr')Object.assign(x,{hrLow:HC.cap-HC.band,hrAim:HC.cap-HC.band/2,hrAction:S.hrAction,
  hrPred:S.hrProj,hrShadow:S.hrShadow,hrBaseline30:S.hrBaseline30,hrReason:S.hrReason,hrDelta:S.hrDelta,
  hrMinW:S.ftp*HC.lo/100,hrMaxW:S.ftp*HC.hi/100});

 /* Myk start: fra 50 % til fullt wattmål etter pause. */
 const soft=S.rampAt==null?1:clamp(.5+.5*(S.clockMs-S.rampAt)/SOFT_START_MS,.5,1);
 let set=null;
 if(S.erg&&S.tgt!=null){
  const lead=leadStep(o),next=lead&&lead.o.b!==o.b?lead.o:null;
  const cmd=lead?ergWatt(lead.o,lead.at):S.tgt;
  /* Når neste mål er sendt, viser måleren overgangen. Da korrigeres det ikke. */
  if(!(next&&Math.abs(cmd-S.tgt)>PM_DEADBAND_W))correctPower(t,o,newSec,hr);
  set=(cmd+(next?storedOffset(next):S.off))*soft;
  setErg(set);
  S.mode='erg';
 }else if(S.mode!=='free'){S.mode='free';S.lastErg=null;setGrade(S.grade)}
 if(x){x.tgt=S.tgt;x.set=set}
 if(newSec&&t%SAVE_EVERY_S===0)save();
}
function record(t,i,o,{w,hr,cad,pp}){
 const cadence=liveCad();
 if(!(pp!=null&&pp>20&&(cadence==null||cadence>0)))S.pb=[];
 else S.pb=[...S.pb,t>=S.settleUntil?pp:null].slice(-PM_WINDOW_S);
 const tw=fresh('trainer','w');
 if(pp!=null&&tw!=null&&tw>100&&pp/tw>.42&&pp/tw<.58){if(++S.halfN===30)notify('Pedalene viser omtrent halv watt mot treneren. Sjekk i Favero-appen at venstre pedal sender samlet watt.',{err:true,key:'halfpower'})}
 else S.halfN=0;
 const x={e:t,realEl:S.realEl,ts:Date.now(),w,hr,cad,lrLeft:fresh('power','lrLeft'),core:hold('k',fresh('core','core')),
  skin:hold('s',fresh('core','skin')),hsi:hold('i',fresh('core','hsi')),quality:hold('q',fresh('core','quality')),
  spd:hold('v',fresh('trainer','speed')),tgt:S.tgt,set:null,cap:S.kind==='hr'?HC.cap:null,lap:S.lapSeq+1};
 S.log.push(x);
 accAdd(S.acc,x);
 if(hr>S.hrmax)S.hrmax=hr;
 addToLap(x);
 if(o){
  const nx=S.iv[i+1],rem=o.s+o.d-t;
  if(nx&&nx.b!==o.b&&rem<=3)beep(660,.15);
  if(t===o.s&&i>0&&S.iv[i-1].b!==o.b)beep(988,.5);
 }
}
/* Korrigerer ERG-settpunktet mot det wattmåleren faktisk viser. */
function correctPower(t,o,newSec,hr){
 const stepLen=o?S.blocks[o.b].e-S.blocks[o.b].s:Infinity;
 if(newSec&&(S.kind!=='hr'||S.hrPhase!=='reg'||hr!=null)&&t>0&&t%PM_EVERY_S===0&&stepLen>=PM_MIN_STEP_S&&S.pb.length===PM_WINDOW_S&&S.pb.filter(x=>x!=null).length>=PM_WINDOW_S*.75){
  const a=avg(S.pb),e=S.tgt-a,mx=PM_MAX_PCT/100*S.tgt;
  if(a>20&&Math.abs(e)>PM_DEADBAND_W){
   S.off=clamp(S.off+clamp(e*.5,-PM_STEP_W,PM_STEP_W),-mx,mx);
   if(flatStep(o))setOffset(S.tgt,S.off);
  }
 }
 if(S.kind==='hr'&&S.hrPhase==='reg'){
  const {lo,hi}=hrLimits(),requested=S.tgt+S.off;
  S.off=clamp(requested,lo,hi)-S.tgt;
  S.hrClip=requested<lo?'low':requested>hi?'high':null;
  S.hrClipW=Math.round(S.tgt+S.off);
 }
}
/* Korte drag er for korte til å korrigeres underveis. Snittet av et helt drag flytter i stedet
   settpunktet litt for neste drag med samme mål. Drag med pause, utfall, lav kadens eller stort
   avvik teller ikke, så en sliten syklist ikke får mer motstand. */
function learnFromRep(o){
 const b=S.blocks[o.b],len=b.e-b.s,target=ergWatt(o,o.s);
 if(!flatStep(o)||len<REP_MIN_S||len>=PM_MIN_STEP_S||o.p0<REP_MIN_PCT)return;
 if(S.pmGapAt!=null&&S.pmGapAt>=b.s)return;
 if(S.rampAt!=null&&(S.rampAt+SOFT_START_MS)/1000>b.s)return;
 /* Samme vindu som rundesnittet. */
 const pts=S.log.filter(x=>x.e>=b.s&&x.e<b.e);
 if(pts.length<len-1||!pts.every(x=>x.w>0&&(x.cad==null||x.cad>=REP_MIN_CAD)))return;
 if(pts.some(x=>x.set==null||Math.abs(x.tgt-target)>.5))return;
 const err=target-avg(pts.map(x=>x.w));
 if(Math.abs(err)<=REP_DEADBAND_W||Math.abs(err)>target*REP_REJECT_PCT/100)return;
 const mx=target*REP_MAX_PCT/100;
 setOffset(target,clamp((pmEntry(target)?.offset??0)+clamp(err*REP_GAIN,-REP_STEP_W,REP_STEP_W),-mx,mx));
}
function hold(k,v){if(v!=null)S.hd[k]={v,t:Date.now()};return v??null}
function paintTick(){
 const t=performance.now();
 if(S.lastPaint==null||t-S.lastPaint>=500){S.lastPaint=t;render()}
}

/* ---------- øktkontroll ---------- */
let starting=false;
async function start(){
 if(starting||S.state==='running')return;
 starting=true;
 try{
  if(S.state==='done'){
   if(!S.archived&&S.log.length&&!await confirmUi('Forrige økt er ikke lagret. Starte en ny og forkaste den?'))return;
   await newSession();
  }
  if(S.state==='idle'){
   if(S.kind==='workout'&&!S.iv.length)return;
   if(!await keepPending())return;
   S.sessFtp=S.ftp;S.armed=!!(D.trainer.ok||D.power.ok);
   for(const c of Object.values(D))c.bat0=c.bat;
   if(D.trainer.ok)startTrainer();
  }else{
   S.rampAt=S.clockMs;S.pb=[];S.settleUntil=S.el+SOFT_START_MS/1000+PM_SETTLE_S;
  }
  wakeAudio();
  if(S.kind==='hr'){S.hrb=[];S.hrStamp=null;S.hrFall=null;S.hrProj=null;S.hrFast=null;S.hrShadowQueue=[];S.hrShadowSampleAt=null}
  S.state='running';S.clockLast=performance.now();S.clockWall=Date.now();
  S.wb=[];S.wSource=null;S.autoPaused=false;S.idleSince=null;notifyClear('auto');notifyClear('timeout');
  if(!S.lap)lapStart(S.freeLap);
  ui();render();
  if(S.armed)notify('Venter på første tråkk …');
 }finally{starting=false}
}
function pause(auto=false){
 S.state='paused';S.clockLast=null;S.mode=null;S.wb=[];S.autoPaused=auto;S.idleSince=null;
 setErg(50);save();ui();
}
async function newSession(){
 Object.assign(S,freshSession(),{state:'idle'});
 $('scl').textContent=S.scale+'%';
 stopTrainer();
 $('sumdlg').close();ui();render();
 await api.sessionClear();
}
const currentSession=()=>({id:S.log[0].ts,kind:S.kind,name:S.kind==='workout'?S.name:'',realEl:S.realEl,ftp:S.sessFtp||S.ftp,sensors:sensorSnapshot(),log:S.log});
/* Legger økten i historikken og skriver FIT-filen. Returnerer filstien, eller null ved feil. */
async function archiveSession(session){
 try{
  const summary={...summaryOf(session),kind:session.kind,name:session.name,startedAt:session.log[0].ts};
  const {fitPath}=await api.sessionArchive({session,summary,stem:fileStem(session),fit:buildFit(session,exportOptions())});
  notifyClear('archive');
  return fitPath;
 }catch(e){
  notify('Kunne ikke lagre FIT-filen automatisk: '+e.message+'. Eksporter manuelt.',{err:true,key:'archive'});
  return null;
 }
}
async function finish(){
 if(!isActive())return;
 S.state='done';S.armed=false;S.autoPaused=false;closeLap();stopTrainer();S.lastErg=null;S.mode=null;
 ui();render();
 if(!S.log.length)return api.sessionClear();
 save();beep(880,.6);
 const session=currentSession();
 openSummary(session,null,true);
 const fitPath=await archiveSession(session);
 S.archived=!!fitPath;
 showSavedPath(fitPath);
 if(fitPath)await api.sessionClear();
}

/* ---------- lagring av pågående økt ---------- */
const SAVED_FIELDS=['name','erg','fixW','grade','post','scale','iv','el','clockMs','realEl','laps','lapSeq','freeLap','hrmax','off',
 'wasFree','ergSaved','sessFtp','hrW','hrPhase','hrLastAdj','hrLastChange','hrCut','warmAdj','coolT0'];
/* Bare nye målinger sendes; alle sendes på nytt når S.saved er 0. */
function save(sync=false){
 if(!S.log.length||(S.state==='done'&&S.archived))return;
 const state={kind:S.kind,count:S.log.length,lap:S.lap&&{...S.lap,metrics:undefined}};
 for(const k of SAVED_FIELDS)state[k]=S[k];
 const payload={from:S.saved,records:S.log.slice(S.saved),state};
 S.saved=S.log.length;
 const failed=e=>{S.saved=0;notify('Kunne ikke lagre økten lokalt: '+e.message,{err:true,key:'save'})};
 if(sync){try{api.sessionSaveSync(payload)}catch(e){failed(e)}}
 else api.sessionSave(payload).then(()=>notifyClear('save'),failed);
}
function restore({state:r,log}){
 Object.assign(S,freshSession(),{state:'paused'});
 setKind(r.kind||(r.iv?.length?'workout':'free'));
 if(r.iv?.length)setWorkout(r.iv,r.name);
 for(const k of SAVED_FIELDS)if(k!=='iv'&&k!=='name'&&r[k]!==undefined)S[k]=r[k];
 S.log=log;S.clockMs=r.clockMs??S.el*1000;S.realEl=r.realEl??log.length;S.lastT=log.at(-1)?.e??-1;S.i=stepAt(S.el);
 S.hrLastAdj??=S.realEl;
 log.forEach(x=>accAdd(S.acc,x));
 if(r.sessFtp)S.ftp=r.sessFtp;
 $('ftp').value=S.ftp;
 if(r.lap?.s)S.lap={...r.lap};
 else{
  const first=log.findIndex(x=>x.lap===S.lapSeq+1),x=log[first],o=S.iv[S.i];
  S.lap={b:o?.b??0,startEl:x?.e??S.el,startReal:x?.realEl??S.realEl,logStart:first>=0?first:log.length,s:{w:[0,0],h:[0,0],c:[0,0]},mx:0};
  log.slice(S.lap.logStart).forEach(addToLap);
 }
 setErgBtn(S.erg);
 $('scl').textContent=S.scale+'%';notify('Økt gjenopprettet – trykk Fortsett');ui();render();
}

/* Uferdig økt fra forrige gang. */
let pending=null;
async function findPending(){
 /* Engangsflytting av en økt lagret av forrige versjon. */
 const old=localStorage.getItem('sess');
 if(old){
  try{const r=JSON.parse(old);if(r?.log?.length)await api.sessionSave({from:0,records:r.log,state:{...r,log:undefined,count:r.log.length}})}
  catch(e){console.warn('Kunne ikke flytte gammel økt',e)}
  localStorage.removeItem('sess');
 }
 const found=await api.sessionLoad();
 if(!found||found.log.length<=30)return;
 pending=found;
 $('recov').hidden=false;$('recovT').textContent=`Uferdig økt funnet (${Math.round(found.log.length/60)} min)`;
 $('recovS').textContent={hr:'Puls-ERG',workout:found.state.name||'Treningsøkt',free:'Fri tur'}[found.state.kind]||'Økt';
}
/* Før en ny økt starter arkiveres den uferdige, så den ikke overskrives. */
async function keepPending(){
 if(!pending)return true;
 const {state:r,log}=pending;
 if(!await archiveSession({id:log[0].ts,kind:r.kind,name:r.name||'',realEl:r.realEl??log.length,ftp:r.sessFtp||S.ftp,sensors:[],log}))return false;
 pending=null;$('recov').hidden=true;
 await api.sessionClear();
 notify('Den uferdige økten ble lagret i historikken.',{key:'pending'});
 return true;
}
function restorePending(){if(!pending)return;const p=pending;pending=null;$('recov').hidden=true;restore(p)}
async function discardPending(){
 if(!await confirmUi('Slette den uferdige økten? Dette kan ikke angres.'))return;
 pending=null;$('recov').hidden=true;await api.sessionClear();
}
