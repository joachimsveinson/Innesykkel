/* Øktbibliotek, Intervals.icu, historikk og øktsammendrag med eksport. */

/* ---------- øktkort ---------- */
function miniWorkoutSvg(steps){
 const total=Math.max(1,steps.reduce((sum,x)=>sum+x.d,0));
 const max=Math.max(100,...steps.map(x=>Math.max(x.p0??x.p??0,x.p1??x.p??0,x.rg?.[1]??0)));
 const top=5,bottom=65,height=bottom-top,width=300;
 const y=p=>bottom-clamp(p/max,0,1)*height;
 const shapes=[];
 let elapsed=0;
 steps.forEach(step=>{
  const x1=elapsed/total*width,x2=(elapsed+step.d)/total*width;
  const p0=step.p0??step.p??0,p1=step.p1??step.p??p0;
  const mid=step.rg?(step.rg[0]+step.rg[1])/2:(p0+p1)/2;
  const color=step.free?'#5A6266':col(mid);
  const y0=y(p0),y1=y(p1),ym=y(mid);
  shapes.push('<path d="M'+x1.toFixed(2)+' '+bottom+' L'+x1.toFixed(2)+' '+y0.toFixed(2)+' L'+x2.toFixed(2)+' '+y1.toFixed(2)+' L'+x2.toFixed(2)+' '+bottom+' Z" fill="'+color+'" fill-opacity=".78" stroke="'+color+'" stroke-width=".45"/>');
  if(step.rg){
   const ya=y(step.rg[1]),yb=y(step.rg[0]);
   shapes.push('<path d="M'+x1.toFixed(2)+' '+ya.toFixed(2)+' H'+x2.toFixed(2)+' M'+x1.toFixed(2)+' '+yb.toFixed(2)+' H'+x2.toFixed(2)+'" stroke="rgba(255,255,255,.9)" stroke-width="1.2" fill="none"/>');
  }
  if(step.free){
   shapes.push('<path d="M'+x1.toFixed(2)+' '+bottom+' L'+x1.toFixed(2)+' '+y0.toFixed(2)+' L'+x2.toFixed(2)+' '+y1.toFixed(2)+' L'+x2.toFixed(2)+' '+bottom+'" fill="none" stroke="#a4a4a4" stroke-width=".7" stroke-dasharray="2 2"/>');
  }
  elapsed+=step.d;
 });
 const guides=[55,76,91,106,121,151].filter(v=>v<max).map(v=>'<line x1="0" y1="'+y(v).toFixed(2)+'" x2="'+width+'" y2="'+y(v).toFixed(2)+'" stroke="#ffffff" stroke-opacity=".13" stroke-width=".7"/>').join('');
 return '<svg viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true">'+guides+'<path d="M0 '+bottom+' H300" stroke="#777" stroke-opacity=".5" stroke-width=".8"/>'+shapes.join('')+'</svg>';
}
function formatWorkoutDate(value){
 const raw=String(value||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw||'Dato ikke oppgitt';
 return new Date(raw+'T12:00:00').toLocaleDateString('nb-NO',{weekday:'short',day:'numeric',month:'short'});
}
const el=(tag,props={})=>Object.assign(document.createElement(tag),props);
function workoutCard(name,date,parse){
 const card=el('button',{type:'button',className:'workout-card'}),profile=el('div',{className:'workout-profile'}),meta=el('small');
 card.append(el('strong',{textContent:name||'Økt uten navn'}),profile,meta);
 try{
  const steps=parse();
  profile.innerHTML=miniWorkoutSvg(steps);
  meta.textContent=(date?formatWorkoutDate(date)+' · ':'')+fmt(steps.reduce((sum,x)=>sum+x.d,0))+' · '+steps.length+' steg';
  if(steps.skipped?.length){meta.textContent+=` · ${steps.skipped.length} linje(r) ikke forstått`;card.title='Ikke forstått:\n'+steps.skipped.join('\n')}
  card.onclick=async()=>{if(await loadWorkout(name,steps))$('workoutLibraryDialog').close()};
 }catch(error){
  card.disabled=true;profile.textContent='Ingen øktprofil';meta.textContent='Kan ikke bygge økten: '+error.message;
 }
 return card;
}
const emptyCard=textContent=>el('div',{className:'workout-empty',textContent});

/* ---------- forhåndslagrede og egne filer ---------- */
let presets=[];
function renderPresets(){
 $('presetMeta').textContent=presets.length+' økter i biblioteket';
 $('presetCards').replaceChildren(...presets.map(w=>workoutCard(w.name,null,()=>parsePresetDescription(w.description_raw||w.description,S.ftp))));
}
async function loadPresets(){
 try{presets=(await api.loadWorkouts()).workouts;renderPresets()}
 catch(error){$('presetMeta').textContent='Kunne ikke laste øktbiblioteket: '+error.message}
}
async function loadWorkoutFile(input){
 const f=input.files[0];input.value='';
 if(!f)return;
 try{
  if(f.size>1e6)throw new Error('Filen er for stor (maks 1 MB)');
  if(await loadWorkout(f.name.replace(/\.(zwo|mrc)$/i,''),readWorkout(await f.text())))$('workoutLibraryDialog').close();
 }catch(err){notify('Kunne ikke lese filen: '+err.message,{err:true,key:'load'})}
}

/* ---------- Intervals.icu ---------- */
let intervalsEvents=[],intervalsBusy=false;
function showIntervals(result){
 intervalsEvents=[...result.events].sort((a,b)=>String(a.start_date_local).localeCompare(String(b.start_date_local)));
 renderIntervals();
 const saved=result.cachedAt?new Date(result.cachedAt).toLocaleString('nb-NO'):'ingen lokal kopi';
 $('intervalsMeta').textContent=result.message+' · Sist lagret: '+saved;
}
function renderIntervals(){
 $('intervalsCards').replaceChildren(...(intervalsEvents.length
  ?intervalsEvents.map(e=>workoutCard(e.name,e.start_date_local,()=>parseIntervalsWorkout(e,S.ftp)))
  :[emptyCard('Ingen planlagte økter.')]));
}
async function syncIntervals(){
 if(intervalsBusy)return;
 intervalsBusy=true;$('intervalsSync').disabled=true;
 try{showIntervals(await api.intervalsSync())}
 catch(error){$('intervalsMeta').textContent='Kunne ikke synkronisere: '+error.message}
 finally{intervalsBusy=false;$('intervalsSync').disabled=false}
}
async function initIntervals(){
 const status=await api.intervalsStatus();
 showIntervals({...status,message:status.connected?'Lokal kopi lastet':'Ikke tilkoblet'});
 if(status.connected)syncIntervals();
}
async function openCredentials(){
 $('intervalsApiKey').value='';
 const {connected}=await api.intervalsStatus();
 $('intervalsSaveStatus').textContent=connected?'En nøkkel er lagret. Lim inn en ny bare hvis du vil erstatte den.':'';
 $('intervalsRemove').hidden=!connected;
 $('intervalsDialog').showModal();
}
/* Dialogen blir stående med feilmeldingen hvis nøkkelen ikke godtas. */
async function saveCredentials(){
 const apiKey=$('intervalsApiKey').value.trim(),out=$('intervalsSaveStatus');
 if(!apiKey){out.textContent='Lim inn API-nøkkelen først.';return}
 $('intervalsSave').disabled=true;out.textContent='Kontrollerer nøkkelen …';
 try{
  showIntervals(await api.intervalsSaveKey(apiKey));
  $('intervalsApiKey').value='';$('intervalsDialog').close();
  notify('Intervals.icu er tilkoblet');
 }catch(error){out.textContent=error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/,'')}
 finally{$('intervalsSave').disabled=false}
}
async function removeCredentials(){
 await api.intervalsRemoveKey();
 $('intervalsDialog').close();
 showIntervals({events:[],cachedAt:null,message:'Ikke tilkoblet'});
}

/* ---------- sammendrag og eksport ---------- */
let shown=null,shownPath=null;
const KIND_NAMES={free:'Fri tur',workout:'Treningsøkt',hr:'Puls-ERG'};
const sessionDate=ts=>new Date(ts).toLocaleString('nb-NO',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
function openSummary(session,fitPath,justFinished=false){
 shown=session;
 const a=summaryOf(session),cell=(l,v)=>`<div><span>${l}</span><b>${v}</b></div>`,unit=(v,u,d=0)=>v==null?'–':v.toFixed(d)+u;
 $('sumTitle').textContent=justFinished?'Økten er ferdig':sessionDate(session.log[0].ts);
 $('sumName').textContent=session.name||KIND_NAMES[session.kind]||'';
 $('sumgrid').innerHTML=cell('Tid syklet',fmt(a.sec))+cell('Distanse',unit(a.dist,' km',2))+cell('Energi',unit(a.kj,' kJ'))
  +cell('Snitt watt',unit(a.avgW,' W'))+cell('NP',unit(a.np,' W'))+cell('Snitt puls',unit(a.avgHr,' bpm'))
  +cell('Maks puls',unit(a.maxHr,' bpm'))+cell('EF',unit(a.ef,'',2))+cell('TSS',unit(a.tss,''));
 showSavedPath(fitPath,justFinished?'Lagrer FIT-fil …':'');
 $('sumdlg').showModal();
}
function showSavedPath(fitPath,fallback='Ikke lagret automatisk'){
 shownPath=fitPath;
 $('sumSaved').textContent=fitPath?'FIT lagret automatisk: '+fitPath:fallback;
 $('sumReveal').hidden=!fitPath;
}
function devSerial(){
 let v=+localStorage.getItem('devid')||0;
 if(!v){v=(Math.random()*4294967295)>>>0||1;localStorage.setItem('devid',v)}
 return v;
}
const exportOptions=()=>({gps:$('vGps').checked,edge:$('vEdge').checked,route:$('vRoute').value,serial:devSerial()});
function download(name,data,type){
 const a=el('a',{href:URL.createObjectURL(new Blob([data],{type})),download:name});
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function exportShown(kind){
 if(!shown?.log.length)return;
 const stem=fileStem(shown);
 if(kind==='fit')download(stem+'.fit',buildFit(shown,exportOptions()),'application/octet-stream');
 else if(kind==='tcx')download(stem+'.tcx',buildTcx(shown),'application/vnd.garmin.tcx+xml');
 else download(stem+'_streams.csv',buildCsv(shown),'text/csv');
}
function initExportOptions(){
 const bind=(id,key,fallback)=>{
  const input=$(id),check=input.type==='checkbox',saved=localStorage.getItem(key)??fallback;
  if(check)input.checked=saved==='1';else input.value=saved;
  input.onchange=()=>localStorage.setItem(key,check?(input.checked?'1':'0'):input.value);
 };
 bind('vGps','vgps','1');bind('vEdge','vedge','0');bind('vRoute','vroute','loop');
}

/* ---------- historikk ---------- */
async function openHistory(){
 const list=await api.sessionList();
 $('historyRows').replaceChildren(...(list.length?list.map(s=>{
  const row=el('button',{type:'button',className:'history-row'});
  for(const text of [sessionDate(s.startedAt),s.name||KIND_NAMES[s.kind]||'Økt',fmt(s.sec),s.dist.toFixed(1)+' km',
   s.np!=null?'NP '+Math.round(s.np)+' W':'–',s.avgHr!=null?Math.round(s.avgHr)+' bpm':'–',s.tss!=null?'TSS '+Math.round(s.tss):'–'])row.append(el('span',{textContent:text}));
  row.onclick=async()=>{
   const found=await api.sessionGet(s.id);
   if(found)openSummary(found.session,found.fitPath);else notify('Fant ikke økten på disk.',{err:true,key:'history'});
  };
  return row;
 }):[emptyCard('Ingen lagrede økter ennå. De legges her når du velger «Avslutt og lagre».')]));
 $('historyDialog').showModal();
}
