/* Puls-ERG: regulator og statusvisning. */
const HR_ADJ_INTERVAL_S=10,HR_PROTECT_INTERVAL_S=5,HR_PROJ_LIMIT=4,HR_HISTORY_S=60,HR_SHADOW_WINDOW_S=45,HR_SHADOW_AHEAD_S=30,HR_MISSING_WARNING_S=10;
/* Pulsen svarer tregt på watt: et kutt får ikke full effekt før etter et halvt minutt eller mer. Samlet kutt
   innen ett vindu begrenses derfor til så mange watt per slag over siktepunktet. Stiger pulsen mer, økes rommet. */
const HR_CUT_WINDOW_S=90,HR_CUT_W_PER_BPM=3;
/* Puls faller normalt ikke raskere enn 1–2 slag i sekundet. Et brattere fall er som regel et belte uten
   god kontakt. Da økes ikke watten før pulsen er tilbake, eller det har gått så lenge at den må stemme. */
const HR_FALL_BPM=15,HR_FALL_WINDOW_S=8,HR_FALL_HOLD_S=180;
const HR_REASONS=['Holder wattmål','Under målområdet','Målt puls høy','Vern ved målt puls over taket',
 'Prognose og målt puls stiger','Øvre wattgrense','Nedre wattgrense','Pulssignal utdatert','Samler pulsmålinger','Manuell eller fast watt',
 'Venter på at pulsen svarer på kuttet','Pulsen falt brått – øker ikke før målingen virker riktig'];
const hrLimits=()=>({lo:S.ftp*HC.lo/100,hi:S.ftp*HC.hi/100,w0:S.ftp*HC.wp/100});
const hrIsWarm=()=>S.hrPhase==='warm'||(S.hrPhase==null&&HC.warm>0);
/* Oppvarmingen er enten fast watt eller en jevn ramp fra wp til wp2 prosent av FTP. */
const warmBase=()=>S.ftp*(HC.ramp&&HC.warm>0?HC.wp+(HC.wp2-HC.wp)*clamp(S.realEl/(HC.warm*60),0,1):HC.wp)/100;
const warmWatt=()=>warmBase()+S.warmAdj;
const coolWatt=()=>S.ftp*HC.lo*.85/100;
const hcSave=()=>localStorage.setItem('hrcfg',JSON.stringify(HC));
function hrMeanSince(points,now,seconds,minCount,minSpan){
 const v=points.filter(x=>x.t>now-seconds&&x.t<=now);
 if(v.length<minCount||v[v.length-1].t-v[0].t<minSpan)return null;
 return avg(v.map(x=>x.hr));
}
function hrRegression(points,now){
 const p=points.filter(x=>x.t>now-HR_SHADOW_WINDOW_S&&x.t<=now);
 if(p.length<20||p[p.length-1].t-p[0].t<30)return null;
 for(let i=1;i<p.length;i++)if(p[i].t-p[i-1].t>5)return null;
 const mt=avg(p.map(x=>x.t-now)),mh=avg(p.map(x=>x.hr));
 let xy=0,xx=0;
 for(const x of p){const dt=x.t-now-mt;xy+=dt*(x.hr-mh);xx+=dt*dt}
 return xx>0?mh+xy/xx*(HR_SHADOW_AHEAD_S-mt):null;
}
function hrTick(newSec,hr){
 const {lo,hi}=hrLimits(),re=S.realEl;
 if(S.hrPhase==null){S.hrW=S.hrW??clamp(warmWatt(),lo,hi);S.hrPhase=HC.warm>0?'warm':'reg';S.hrLastAdj=re}
 if(newSec){
  S.hrAction=0;S.hrDelta=0;S.hrReason=0;
  if(hr==null)S.hrOverCapCount=0;
  const stamp=D.hr.fieldTimes?.hr;
  if(hr!=null&&stamp!=null&&stamp!==S.hrStamp){
   const age=Math.max(0,(Date.now()-stamp)/1000);
   S.hrStamp=stamp;
   const accepted=S.hrb.slice(-5).map(x=>x.hr).sort((a,b)=>a-b);
   const median=accepted.length?accepted[Math.floor(accepted.length/2)]:null;
   const peak=Math.max(...S.hrb.filter(x=>x.t>re-age-HR_FALL_WINDOW_S).map(x=>x.hr));
   if(!S.hrFall){if(peak-hr>=HR_FALL_BPM)S.hrFall={ref:peak,at:re}}
   else if(hr>=S.hrFall.ref-HR_FALL_BPM/2||re-S.hrFall.at>=HR_FALL_HOLD_S)S.hrFall=null;
   if(median==null||Math.abs(hr-median)<=20){
    S.hrb.push({t:re-age,hr});
    S.hrOverCapCount=hr>=HC.cap+1?(S.hrOverCapCount||0)+1:0;
   }
  }
  S.hrb=S.hrb.filter(x=>x.t>re-HR_HISTORY_S);
  S.hrShadow=hr!=null?hrRegression(S.hrb,re):null;
 }
 if(hr==null){
  const stamp=D.hr.fieldTimes?.hr,now=Date.now();
  S.hrMissingSince??=stamp!=null&&now-stamp<HR_MISSING_WARNING_S*1000?stamp:now;
  const missingMs=now-S.hrMissingSince;
  if(S.hrPhase==='reg'&&HC.mode==='auto'&&missingMs>=HR_MISSING_WARNING_S*1000&&!S.hrMissingWarned){
   S.hrMissingWarned=true;notify('Pulssignal mangler. Wattmålet holdes til målingen kommer tilbake.',{err:true,key:'hr-signal'});
  }
 }else{S.hrMissingSince=null;S.hrMissingWarned=false;notifyClear('hr-signal')}
 if(S.hrPhase==='warm'&&re>=HC.warm*60){S.hrPhase='reg';S.hrLastAdj=re;S.hrW=clamp(warmWatt(),lo,hi);newLap(S.freeLap)}
 if(S.hrPhase==='cool'&&re-S.coolT0>=HC.cool*60){
  S.hrPhase='done';S.hrW=coolWatt();newLap(S.freeLap);ui();
  notify(`Nedkjøringen er ferdig – fortsetter på ${Math.round(S.hrW)} W. Trykk Stopp når du er ferdig.`);
 }
 const fast=hr!=null?hrMeanSince(S.hrb,re,8,5,3):null;
 const last5=hr!=null?hrMeanSince(S.hrb,re,5.5,4,2.5):null;
 const recent=hr!=null?hrMeanSince(S.hrb,re,10,7,5):null;
 const prior=hr!=null?hrMeanSince(S.hrb,re-10,10,7,5):null;
 const trend=recent!=null&&prior!=null?(recent-prior)/10:0;
 S.hrFast=fast;
 S.hrProj=recent!=null&&prior!=null?recent+clamp(trend*10,-HR_PROJ_LIMIT,HR_PROJ_LIMIT):null;
 S.hrBaseline30=S.hrProj!=null?recent+clamp(trend*34.5,-HR_PROJ_LIMIT,HR_PROJ_LIMIT):null;
 if(newSec){
  S.hrShadowQueue??=[];S.hrShadowStats??={n:0,baseline:0,regression:0};
  const stamp=D.hr.fieldTimes?.hr,observed=hr!=null&&stamp!=null&&Date.now()-stamp<2500;
  S.hrShadowQueue=S.hrShadowQueue.filter(p=>{
   if(re<p.due)return true;
   if(observed&&re-p.due<=2.5){
    const stats=S.hrShadowStats;stats.n++;
    stats.baseline+=Math.abs(p.baseline-hr);stats.regression+=Math.abs(p.regression-hr);
   }
   return false;
  });
  if(S.hrBaseline30!=null&&S.hrShadow!=null&&observed&&re-(S.hrShadowSampleAt??-Infinity)>=10){
   S.hrShadowQueue.push({due:re+HR_SHADOW_AHEAD_S,baseline:S.hrBaseline30,regression:S.hrShadow});
   S.hrShadowSampleAt=re;
  }
 }
 if(S.hrPhase==='reg'&&newSec){
  if(HC.mode!=='auto')S.hrReason=9;
  else if(hr==null) {S.hrAction=5;S.hrReason=7}
  else if(fast==null)S.hrReason=8;
  else{
   const bottom=HC.cap-HC.band,aim=(bottom+HC.cap)/2,dead=Math.min(1,HC.band/4);
   const elapsed=re-(S.hrLastAdj??re);
   let delta=0,reason=0;
  if(last5!=null&&last5>=HC.cap+1&&(S.hrOverCapCount||0)>=2&&elapsed>=HR_PROTECT_INTERVAL_S){
    delta=-clamp(Math.round(3+(last5-HC.cap)*2),3,8);reason=3;
   }else if(elapsed>=HR_ADJ_INTERVAL_S){
    if(fast>aim+dead){
     delta=-clamp(Math.round(fast-aim),1,4);reason=2;
    }else if(fast<aim-dead){
     const nearTop=S.hrProj!=null&&S.hrProj>=HC.cap-.5&&trend>0;
     if(!nearTop){delta=trend>.12?1:clamp(Math.round((aim-fast)*.8),1,4);reason=1}
    }else if(fast>=aim&&S.hrProj!=null&&S.hrProj>=HC.cap-.5&&trend>.12){
     delta=-1;reason=4;
    }
   }
   if(delta>0&&S.hrFall){delta=0;S.hrReason=11}
   if(delta>0||fast<=aim+dead)S.hrCut=null;
   else if(delta<0){
    if(!S.hrCut||re-S.hrCut.at>=HR_CUT_WINDOW_S)S.hrCut={at:re,w:S.hrW};
    const floor=S.hrCut.w-Math.round(HR_CUT_W_PER_BPM*(Math.max(fast,last5??fast)-aim));
    delta=Math.min(0,Math.max(delta,floor-S.hrW));
    if(delta===0){S.hrReason=10;S.hrLastAdj=re}
   }
   if(delta!==0){
    const next=clamp(S.hrW+delta,lo,hi),actual=next-S.hrW;
    S.hrAction=actual>0?1:actual<0?2:delta>0?3:4;
    S.hrReason=actual===0?(delta>0?5:6):reason;
    if(actual!==0){S.hrLastChange={delta:actual,at:re,reason};S.hrDelta=actual}
    S.hrW=next;S.hrLastAdj=re;
   }else if(S.hrReason>=10){}
   else if(fast<bottom&&S.hrW>=hi-.5){S.hrAction=3;S.hrReason=5}
   else if(fast>HC.cap&&S.hrW<=lo+.5){S.hrAction=4;S.hrReason=6}
  }
 }
 if(S.hrPhase!=='done')S.hrW=clamp(S.hrW,lo,hi);
 S.hrT=S.hrPhase==='warm'?warmWatt():S.hrPhase==='cool'?coolWatt():S.hrW;
 S.tgt=S.hrT;
}
/* Én kort linje om hva regulatoren gjør nå. */
function hrHeadline(W){
 const low=HC.cap-HC.band,band=`${low}–${HC.cap} bpm`;
 if(S.armed)return'Venter på første tråkk';
 if(S.state==='idle'||S.hrPhase==null)return HC.warm>0?`${HC.warm} min oppvarming, så puls ${band}`:`Klar · puls ${band}`;
 if(S.hrPhase==='warm')return`Oppvarming · ${fmt(HC.warm*60-S.realEl)} igjen`;
 if(S.hrPhase==='done')return'Nedkjøring ferdig · trykk Stopp';
 if(S.hrPhase==='cool')return`Nedkjøring · ${fmt(HC.cool*60-(S.realEl-S.coolT0))} igjen`;
 if(HC.mode!=='auto')return`Manuell watt · ${W} W`;
 if(fresh('hr','hr')==null)return'Mangler puls – holder watten';
 if(S.hrFast==null)return'Samler pulsmålinger';
 if(S.hrReason===11)return'Holder watten – pulsen falt brått, sjekk beltet';
 const last=S.hrLastChange;
 if(last&&S.realEl-last.at<HR_ADJ_INTERVAL_S)return last.delta>0?'Øker watten – pulsen er under målet':last.reason===3?'Senker watten – pulsen er over taket':'Senker watten – pulsen er høy';
 if(S.hrCut&&S.realEl-S.hrCut.at<HR_CUT_WINDOW_S&&S.hrFast>HC.cap)return'Holder watten – venter på at pulsen synker';
 if(S.hrClip==='high'||S.hrReason===5)return'På øvre wattgrense';
 if(S.hrClip==='low'||S.hrReason===6)return'På nedre wattgrense';
 return`Holder watten – pulsen er ${S.hrFast<low?'under':S.hrFast>HC.cap?'over':'i'} målet`;
}
function hrUi(){
 if(S.kind!=='hr')return;
 $('bCool').hidden=HC.cool<=0;$('bCool').disabled=!(S.state==='running'&&S.hrPhase==='reg'&&HC.cool>0);
 const {lo,hi}=hrLimits(),low=HC.cap-HC.band,W=S.tgt!=null?Math.round(S.tgt):null;
 $('wRange').textContent=Math.round(lo)+'–'+Math.round(hi)+' W';$('hBand').textContent=low+'–'+HC.cap+' bpm';
 $('hrhead').textContent=hrHeadline(W);
 let m=`Mål ${low}–${HC.cap} bpm`,control='';
 if(S.hrPhase==null)m+=HC.ramp?` · oppvarming ${Math.round(warmWatt())}→${Math.round(S.ftp*HC.wp2/100+S.warmAdj)} W`:` · oppvarming på ${Math.round(warmWatt())} W`;
 else{
  const valid=fresh('hr','hr')!=null;
  if(valid&&S.hrFast!=null)m+=` · puls 8 s ${S.hrFast.toFixed(1)}`;
  if(valid&&S.hrProj!=null)m+=` · trendprognose ${S.hrProj.toFixed(1)}`;
  if(W!=null)m+=` · ${W} W`;
  if(S.hrClip)m+=` · klippet ${S.hrClipW} W (${S.hrClip==='high'?'øvre':'nedre'} grense)`;
  if(S.state==='running'&&S.hrPhase==='reg'){
   const last=S.hrLastChange,age=last?Math.max(0,Math.floor(S.realEl-last.at)):null;
   const change=last?` · sist ${last.delta>0?'+':''}${Math.round(last.delta)} W (${HR_REASONS[last.reason]}) for ${age} s siden`:'';
   control=`Regulator: ${HC.mode==='auto'?'Auto':HC.mode==='off'?'Av':'Manuell'} · ${HR_REASONS[S.hrReason]}${change}`;
  }
 }
 $('hrstxt').textContent=m;
 $('hrcontrol').textContent=control;$('hrcontrol').hidden=!control;
 const stats=S.hrShadowStats,shadow=stats?.n>=3&&S.state==='running'
  ?`Prognose 30 s · gj.sn. absolutt feil: kort trend ${(stats.baseline/stats.n).toFixed(1)} bpm · regresjon ${(stats.regression/stats.n).toFixed(1)} bpm · ${stats.n} målinger`:'';
 $('hrshadow').textContent=shadow;$('hrshadow').hidden=!shadow;
 const h=fresh('hr','hr');if(h!=null)$('hr').style.color=h>HC.cap+2?'var(--bad)':h>HC.cap?'var(--warn)':h>=low?'var(--ok)':'var(--cyan)';
}
