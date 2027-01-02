/* ---------- hjelpere ---------- */
const api=window.electronApp;
const $=id=>document.getElementById(id);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const avg=a=>{a=a.filter(x=>x!=null);return a.length?a.reduce((s,x)=>s+x,0)/a.length:null};
const fmt=s=>{s=Math.max(0,Math.round(s));const h=s/3600|0,m=(s%3600)/60|0,x=s%60,p=n=>String(n).padStart(2,'0');return (h?h+':':'')+p(m)+':'+p(x)};
const fm=(v,d=0)=>v==null||!Number.isFinite(v)?'–':v.toFixed(d);

/* ---------- konstanter ---------- */
const DEFAULT_FTP=310,DEFAULT_MAX_HR=188,DEFAULT_VOLUME=30;
const PM_JUMP_PCT=10,PM_SETTLE_S=6,PM_WINDOW_S=10,PM_EVERY_S=5,PM_STEP_W=3,PM_DEADBAND_W=1,PM_MAX_PCT=15,
 PM_MIN_STEP_S=60,PM_BLOCK_SETTLE_S=6,PM_CACHE_TOLERANCE_W=2;
/* Treneren bruker 2–3 s på å nå et nytt wattmål. I treningsøkter sendes neste mål så mye før stegbyttet. */
const ERG_LEAD_S=2.5;
/* Korte arbeidsdrag korrigeres mellom dragene, ut fra snittet av hele forrige drag med samme mål. */
const REP_MIN_S=15,REP_MIN_PCT=76,REP_GAIN=.5,REP_STEP_W=4,REP_DEADBAND_W=2,REP_MAX_PCT=5,REP_REJECT_PCT=10,REP_MIN_CAD=60;
const CURVE_WINDOW_S=1200,CURVE_SMOOTH_S=10;
const PEDAL_START_W=20,POST_MIN_PCT=40,SOFT_START_MS=10000,AUTOPAUSE_MS=5000,SAVE_EVERY_S=5;

/* ---------- innstillinger og tilstand ---------- */
const HC={cap:130,band:5,lo:56,hi:72,warm:10,wp:50,ramp:false,wp2:60,cool:0,mode:'auto'};
try{Object.assign(HC,JSON.parse(localStorage.getItem('hrcfg')||'{}'))}catch(e){}

/* Alt som nullstilles for hver ny økt. */
const freshSession=()=>({
 log:[],laps:[],lap:null,lapSeq:0,freeLap:0,el:0,realEl:0,clockMs:0,clockLast:null,clockWall:null,lastT:-1,
 off:0,pb:[],wb:[],wSource:null,hrmax:0,tgt:null,prev:null,i:-1,scale:100,grade:0,mode:null,lastErg:null,
 wasFree:undefined,ergSaved:null,hd:{},post:false,armed:false,sessFtp:null,acc:newAcc(),pmOffsets:[],pmGapAt:null,
 lastBlock:undefined,settleUntil:0,halfN:0,rampAt:null,idleSince:null,autoPaused:false,saved:0,archived:false,
 hrPhase:null,hrb:[],hrStamp:null,hrOverCapCount:0,hrClip:null,hrClipW:null,hrShadowQueue:[],hrShadowStats:null,
 hrShadowSampleAt:null,hrFall:null,hrLastChange:null,hrLastAdj:null,hrCut:null,hrMissingSince:null,hrMissingWarned:false,hrW:null,warmAdj:0,
 coolT0:null,hrT:null,hrFast:null,hrProj:null,hrShadow:null,hrBaseline30:null,hrAction:0,hrReason:0,hrDelta:0
});
const S={kind:null,state:'idle',erg:true,iv:[],blocks:{},steps:[],total:0,maxp:100,name:'',
 ftp:+localStorage.getItem('ftp')||DEFAULT_FTP,
 maxHrSetting:clamp(+localStorage.getItem('maxhr')||DEFAULT_MAX_HR,80,230),
 autoPause:localStorage.getItem('autopause')!=='0',
 volume:clamp(+(localStorage.getItem('volume')??DEFAULT_VOLUME),0,100)};
S.fixW=+localStorage.getItem('fixw')||Math.round(S.ftp*.5/5)*5;
Object.assign(S,freshSession());
const isActive=()=>S.state==='running'||S.state==='paused';

/* ---------- varsler og bekreftelser ---------- */
/* Vises øverst, også over dialoger. Feil blir stående til de lukkes eller ryddes med key. */
function notify(text,{err=false,key='info'}={}){
 const box=$('notices');
 notifyClear(key);
 const n=document.createElement('div');n.className='notice'+(err?' err':'');n.dataset.key=key;n.setAttribute('role',err?'alert':'status');
 const msg=document.createElement('span');msg.textContent=String(text);n.append(msg);
 if(err){const x=document.createElement('button');x.textContent='×';x.setAttribute('aria-label','Lukk melding');x.onclick=()=>notifyClear(key);n.append(x)}
 else n.timer=setTimeout(()=>notifyClear(key),8000);
 box.append(n);
 while(box.children.length>3)box.firstElementChild.remove();
 box.hidePopover();box.showPopover();
}
function notifyClear(key){for(const n of [...$('notices').children])if(n.dataset.key===key){clearTimeout(n.timer);n.remove()}}
function confirmUi(msg,{skipKey=false}={}){
 const d=$('cfmdlg');
 if(d.open)return Promise.resolve(false);
 $('cfmtxt').textContent=msg;d.dataset.skip=skipKey?'1':'';d.returnValue='';d.showModal();
 return new Promise(res=>d.addEventListener('close',()=>res(d.returnValue==='yes'),{once:true}));
}
