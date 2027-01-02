/* Kobler sammen grensesnittet og starter appen. */
function setKind(k){
 S.kind=k;document.body.classList.toggle('landing',!k);
 if(k)localStorage.setItem('kind',k);
 if(k!=='workout')setWorkout([]);
 const show=(id,on)=>{$(id).hidden=!on};
 show('grpScale',k==='workout');show('bSkip',k==='workout');show('bSteps',k==='workout');
 show('grpFix',k==='free'||k==='hr');show('bErg',k==='free'||k==='workout');show('hrstat',k==='hr');show('bCool',k==='hr');
 $('steps').hidden=true;$('hr').style.color='';
 if(k==='hr')setErgBtn(true);else if(k==='free')setErgBtn(false);
 ui();render();
 if(k==='hr'&&S.state==='idle'){$('hrdlg').showModal();if(!localStorage.getItem('hrhelp'))$('helpdlg').showModal()}
}
let awake=false;
function ui(){
 const r=S.state==='running',p=S.state==='paused',active=r||p;
 $('bGo').textContent=p?'Fortsett':(S.armed&&r?'Venter …':'Start');$('bGo').disabled=r||(S.kind==='workout'&&!S.iv.length);$('bPa').disabled=!r;$('bSt').disabled=!active;
 $('bLap').disabled=!r;$('bSkip').disabled=!S.iv.length;
 $('bBack').hidden=!(S.kind&&!active);
 $('pick').hidden=!(S.kind==='workout'&&!S.iv.length);$('bExp').hidden=!(S.state==='done'&&S.log.length);
 for(const id of ['ftp','maxHrSet']){$(id).disabled=active;$(id).title=active?'Låst mens økten pågår':''}
 $('bCool').disabled=!(r&&S.hrPhase==='reg'&&HC.cool>0);
 if(active!==awake){awake=active;api.keepAwake(active)}
}

/* ---------- innstillinger ---------- */
function initSettings(){
 const number=(id,key,storage,lo,hi,fallback)=>{
  $(id).value=S[key];
  $(id).onchange=()=>{S[key]=clamp(+$(id).value||fallback,lo,hi);$(id).value=S[key];localStorage.setItem(storage,S[key]);renderPresets();renderIntervals();render()};
 };
 number('ftp','ftp','ftp',50,600,DEFAULT_FTP);
 number('maxHrSet','maxHrSetting','maxhr',80,230,DEFAULT_MAX_HR);
 const showVolume=()=>{$('volumeOut').textContent=S.volume+' %'};
 $('volume').value=S.volume;showVolume();
 $('volume').oninput=()=>{S.volume=+$('volume').value;localStorage.setItem('volume',S.volume);showVolume()};
 /* Et prøvepip når glideren slippes, så nivået kan høres. */
 $('volume').onchange=()=>{wakeAudio();beep(880,.3)};
 $('autoPause').checked=S.autoPause;
 $('autoPause').onchange=()=>{S.autoPause=$('autoPause').checked;localStorage.setItem('autopause',S.autoPause?'1':'0')};
}
function initHrSettings(){
 const fields={hrCap:['cap',80,210],hrBand:['band',2,15],wLo:['lo',30,120],wHi:['hi',35,150],hrWarm:['warm',0,60],wWarm:['wp',25,100],wWarm2:['wp2',25,100],hrCool:['cool',0,30],hrMode:['mode']};
 const fill=()=>{
  for(const [id,[k]] of Object.entries(fields))$(id).value=HC[k];
  $('hrRamp').checked=HC.ramp;$('warmTo').hidden=!HC.ramp;$('warmFrom').textContent=HC.ramp?'fra':'på';
 };
 fill();
 $('hrRamp').onchange=()=>{HC.ramp=$('hrRamp').checked;fill();hcSave();fxLabel();render()};
 for(const [id,[k,lo,hi]] of Object.entries(fields))$(id).onchange=()=>{
  HC[k]=k==='mode'?$(id).value:clamp(Math.round(+$(id).value)||HC[k],lo,hi);
  if(HC.hi<=HC.lo){if(k==='lo')HC.hi=HC.lo+5;else HC.lo=HC.hi-5}
  fill();hcSave();render();
 };
}

/* Gjentar handlingen mens knappen holdes. Tastatur (click uten mus) gir ett steg. */
function holdButton(button,fn){
 let t=null,n=0;
 const stop=()=>{clearInterval(t);t=null;n=0};
 button.addEventListener('pointerdown',e=>{e.preventDefault();stop();fn();n=1;t=setInterval(()=>{fn();n++},Math.max(90,300-n*20))});
 ['pointerup','pointerleave','pointercancel'].forEach(ev=>button.addEventListener(ev,stop));
 button.addEventListener('click',e=>{if(e.detail===0)fn()});
}

/* ---------- hurtigtaster ---------- */
const openDialog=id=>{if(!$(id).open)$(id).showModal()};
const toggleAnalysis=()=>{const d=$('analysisPage');if(d.open)d.close();else{d.showModal();renderAnalysis()}};
function onKey(e){
 if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||e.metaKey||e.ctrlKey||e.altKey)return;
 const key=e.key.toLowerCase(),dialog=[...document.querySelectorAll('dialog[open]')].pop();
 /* Mens en dialog er åpen virker ingen hurtigtaster, bare bekreftelse av hopp og lukking av analysen. */
 if(dialog&&!(dialog.id==='analysisPage')){
  if($('cfmdlg').open&&$('cfmdlg').dataset.skip==='1'&&!e.repeat&&(key==='n'||key==='pagedown')){e.preventDefault();$('cfmdlg').close('yes')}
  return;
 }
 if(e.key==='Escape'){$('steps').hidden=true;return}
 if(e.key==='?'){openDialog('keysdlg');return}
 if(!S.kind)return;
 if(e.code==='Space'){
  if(e.target.closest('button:focus-visible,summary'))return;
  e.preventDefault();if(e.repeat)return;
  if(S.state==='running')pause();else start();
 }
 else if(key==='a'&&!e.repeat)toggleAnalysis();
 else if(dialog)return;
 else if(key==='l')manualLap();
 else if(key==='e'&&!$('bErg').hidden)$('bErg').click();
 else if((key==='n'||key==='pagedown')&&!e.repeat){if(isActive())skipStep()}
 else if(e.key==='ArrowRight')setScale(1);
 else if(e.key==='ArrowLeft')setScale(-1);
}

function init(){
 const on=(id,fn,event='click')=>$(id).addEventListener(event,fn);
 document.querySelectorAll('.card').forEach(c=>c.onclick=()=>setKind(c.dataset.kind));
 document.querySelector(`.card[data-kind="${localStorage.getItem('kind')}"]`)?.classList.add('last');
 document.querySelectorAll('.conn[data-k]').forEach(b=>b.onclick=()=>sensorClick(b.dataset.k));
 /* Museklikk skal ikke etterlate fokus, så Mellomrom fortsatt styrer økten. */
 document.addEventListener('click',e=>{if(e.detail>0)e.target.closest('button')?.blur()});
 document.addEventListener('keydown',onKey);
 /* Knapper med data-close lukker dialogen de står i. */
 document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
 for(const id of ['workoutLibraryDialog','historyDialog','intervalsDialog'])on(id,e=>{if(e.target===$(id))$(id).close()});

 on('bBack',async()=>{if(!isActive()){await newSession();setKind(null)}});
 on('recovYes',restorePending);on('recovNo',discardPending);
 on('bGo',start);on('bPa',()=>pause());
 on('bSt',()=>{if(S.state==='running')pause();S.autoPaused=false;openDialog('stopdlg')});
 on('dRes',()=>{$('stopdlg').close();start()});
 on('dFin',()=>{$('stopdlg').close();finish()});
 on('dNew',async()=>{if(S.log.length>60&&!await confirmUi('Forkaste økten uten å lagre?'))return;$('stopdlg').close();newSession()});
 on('bLap',manualLap);on('bSkip',skipStep);
 on('bErg',()=>{setErgBtn(!S.erg);render()});
 holdButton($('up'),()=>setScale(1));holdButton($('dn'),()=>setScale(-1));
 holdButton($('fUp'),()=>fx(5));holdButton($('fDn'),()=>fx(-5));
 on('wt',e=>{if(e.target.classList.contains('offchip')){S.off=0;S.pmOffsets=[];render();notify('ERG-justering nullstilt')}});
 on('bCool',()=>{if(S.hrPhase!=='reg')return;S.hrPhase='cool';S.coolT0=S.realEl;newLap(S.freeLap);ui();render()});
 on('bSteps',()=>{$('steps').hidden=!$('steps').hidden;S.stepKey=null;render()});
 on('stClose',()=>{$('steps').hidden=true});
 on('bAnalysis',toggleAnalysis);on('anClose',toggleAnalysis);
 on('hrToggle',()=>openDialog('hrdlg'));on('hrHelp',()=>openDialog('helpdlg'));
 on('helpdlg',()=>localStorage.setItem('hrhelp','1'),'close');
 on('bSettings',()=>openDialog('settingsdlg'));on('bKeys',()=>openDialog('keysdlg'));
 on('sdOff',()=>{if(sdK)disconnectSensor(sdK);$('sensordlg').hidePopover()});
 on('sdForget',async()=>{if(!sdK)return;const k=sdK;disconnectSensor(k);$('sensordlg').hidePopover();await api.bluetoothForget(k);status(k,'Ikke tilkoblet')});
 on('sensordlg',e=>{if(e.newState==='closed')sdK=null},'toggle');

 on('bHistory',openHistory);on('historyFolder',()=>api.sessionReveal());
 on('bExp',()=>openSummary(currentSession(),shownPath));
 on('sumReveal',()=>api.sessionReveal(shownPath));
 on('bFit',()=>exportShown('fit'));on('bTcx',()=>exportShown('tcx'));on('bCsv',()=>exportShown('csv'));

 on('bIntervals',()=>openDialog('workoutLibraryDialog'));
 const tab=intervals=>{
  $('intervalsLibraryPanel').hidden=!intervals;$('presetLibraryPanel').hidden=intervals;
  for(const [id,active] of [['tabIntervals',intervals],['tabPresets',!intervals]]){$(id).classList.toggle('active',active);$(id).setAttribute('aria-selected',active)}
 };
 on('tabIntervals',()=>tab(true));on('tabPresets',()=>tab(false));
 on('intervalsSync',syncIntervals);on('intervalsCredentials',openCredentials);
 on('intervalsSave',saveCredentials);on('intervalsRemove',removeCredentials);
 on('pick',()=>$('file').click());on('openFile',()=>$('file').click());
 on('file',()=>loadWorkoutFile($('file')),'change');

 window.addEventListener('beforeunload',e=>{if(isActive()){save(true);e.preventDefault();e.returnValue=''}});
 window.addEventListener('resize',draw);
 window.addEventListener('online',syncIntervals);

 initSettings();initHrSettings();initExportOptions();initChartTip();
 setKind(null);
 setInterval(tick,200);setInterval(watchdog,3000);setInterval(syncIntervals,30*60*1000);
 loadPresets();initIntervals();findPending();
}
init();
