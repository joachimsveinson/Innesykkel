/* Soner og treningsberegninger. Ren logikk. */
const ZONES=[[0,55,'#6E9F98'],[55,76,'#6F9B62'],[76,91,'#A18F55'],[91,106,'#B17A55'],[106,121,'#A85F75'],[121,151,'#8069A8'],[151,Infinity,'#777184']]
 .map(([lo,hi,color],i)=>({name:'Z'+(i+1),lo,hi,color}));
const zoneIdx=pct=>{const i=ZONES.findIndex(z=>pct<z.hi);return i<0?ZONES.length-1:i};
const col=pct=>ZONES[zoneIdx(pct)].color;

/* Normalisert watt: 30 s glidende snitt opphøyd i fjerde. Hull i wattdata starter vinduet på nytt. */
function newNp(){return{q:[],sum:0,n4:0,n:0}}
function npAdd(s,w){
 if(w==null){s.q=[];s.sum=0;return}
 s.q.push(w);s.sum+=w;if(s.q.length>30)s.sum-=s.q.shift();
 if(s.q.length===30){s.n4+=Math.pow(s.sum/30,4);s.n++}
}
const npValue=s=>s.n?Math.pow(s.n4/s.n,.25):null;
function npOf(points){const s=newNp();for(const x of points)npAdd(s,x.w);return npValue(s)}
const tssOf=(sec,np,ftp)=>np!=null&&ftp?sec*np*(np/ftp)/(ftp*3600)*100:null;

/* Løpende totaler for økten. */
function newAcc(){return{dist:0,j:0,wN:0,hrS:0,hrN:0,hrMax:0,np:newNp()}}
function accAdd(a,x){
 a.dist+=(x.spd||0)/3.6;
 if(x.hr!=null){a.hrS+=x.hr;a.hrN++;if(x.hr>a.hrMax)a.hrMax=x.hr}
 npAdd(a.np,x.w);
 if(x.w!=null){a.j+=x.w;a.wN++}
}
function totals(a,sec,ftp){
 const np=npValue(a.np),avgW=a.wN?a.j/a.wN:null,avgHr=a.hrN?a.hrS/a.hrN:null;
 return{sec,dist:a.dist/1000,kj:a.j/1000,avgW,np,avgHr,maxHr:a.hrMax||null,
  ef:avgHr&&(np??avgW)!=null?(np??avgW)/avgHr:null,tss:tssOf(sec,np,ftp)};
}
const summaryOf=session=>{const a=newAcc();session.log.forEach(x=>accAdd(a,x));return totals(a,session.realEl,session.ftp)};

function lapMetrics(points,startReal,endReal){
 const p=points.filter(x=>x.realEl>=startReal&&x.realEl<=endReal);
 const hr20=avg(p.filter(x=>x.realEl>=startReal+(endReal-startReal)*.8).map(x=>x.hr));
 const np=npOf(p)??avg(p.map(x=>x.w)),meanHr=avg(p.map(x=>x.hr));
 return{hr20,ef:np!=null&&meanHr>0?np/meanHr:null};
}

/* ---------- analyse ---------- */
const anMean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const calcNm=(w,cad)=>(w!=null&&cad!=null&&cad>10)?w/(cad*Math.PI/30):null;
function anZone(w,ftp){return w==null||!ftp?null:zoneIdx(w/ftp*100)}
function anCalc(r,ftp,elapsed,active){
 const validW=r.filter(x=>x.w!=null),ws=validW.map(x=>x.w),hrs=r.filter(x=>x.hr!=null).map(x=>x.hr);
 const avgW=anMean(ws),avgHr=anMean(hrs),cad=r.filter(x=>x.cad!=null&&x.cad>0).map(x=>x.cad);
 const nms=r.map(x=>calcNm(x.w,x.cad)).filter(v=>v!=null);
 const np=npOf(r),IF=np!=null&&ftp?np/ftp:null,TSS=tssOf(elapsed,np,ftp);
 const z=ZONES.map(()=>({sec:0,j:0,hr:[],cad:[],nm:[],lr:[],core:[],skin:[],hsi:[],entries:0}));
 const smW=i=>{let sum=0,n=0;for(let k=i-1;k<=i+1;k++){const v=r[k]&&r[k].w;if(v!=null){sum+=v;n++}}return n?sum/n:null};
 let lastZone=null;
 for(let i=0;i<r.length;i++){
  const x=r[i],next=r[i+1],dt=next?Math.max(0,Math.min(2,(next.realEl??x.realEl+1)-(x.realEl??0))):(active?Math.max(0,Math.min(1,elapsed-(x.realEl||0))):0);
  if(!dt||x.w==null)continue;
  const zi=anZone(smW(i),ftp);
  if(zi==null)continue;
  const q=z[zi];if(zi!==lastZone){q.entries++;lastZone=zi}
  q.sec+=dt;q.j+=x.w*dt;
  if(x.hr!=null)q.hr.push(x.hr);
  if(x.cad!=null&&x.cad>0)q.cad.push(x.cad);
  const nm=calcNm(x.w,x.cad);if(nm!=null)q.nm.push(nm);
  if(x.lrLeft!=null)q.lr.push(x.lrLeft);
  if(x.core!=null)q.core.push(x.core);
  if(x.skin!=null)q.skin.push(x.skin);if(x.hsi!=null)q.hsi.push(x.hsi);
 }
 const totalJ=z.reduce((a,q)=>a+q.j,0);
 z.forEach(q=>{q.avgHr=anMean(q.hr);q.avgCad=anMean(q.cad);q.avgNm=anMean(q.nm);q.lr=anMean(q.lr);q.ef=q.avgHr&&q.j>0?(q.j/Math.max(q.sec,1))/q.avgHr:null;q.share=totalJ>0?q.j/totalJ*100:null});
 const firstTs=r.length?r[0].realEl||0:0,mid=firstTs+(elapsed-firstTs)/2,halfStats=[0,1].map(h=>{
  const a=r.filter(x=>x.realEl>=(h?mid:firstTs)&&(h?x.realEl<=elapsed:x.realEl<mid)&&anZone(x.w,ftp)===1);
  const p=a.filter(x=>x.w!=null).map(x=>x.w),hr=a.filter(x=>x.hr!=null).map(x=>x.hr),nm=a.map(x=>calcNm(x.w,x.cad)).filter(v=>v!=null),c=a.filter(x=>x.core!=null).map(x=>x.core);
  return{w:anMean(p),hr:anMean(hr),nm:anMean(nm),core:c.length?c[c.length-1]-c[0]:null,n:a.length}
 });
 const lrSamples=r.filter(x=>x.lrLeft!=null).map(x=>x.lrLeft);const temps={core:r.filter(x=>x.core!=null).map(x=>x.core),skin:r.filter(x=>x.skin!=null).map(x=>x.skin),hsi:r.filter(x=>x.hsi!=null).map(x=>x.hsi)};
 const tempStats=a=>({start:a.length?a[0]:null,avg:anMean(a),max:a.length?Math.max(...a):null,rise:a.length?a[a.length-1]-a[0]:null});
 const corr=(fnA,fnB)=>{const pairs=r.map(x=>[fnA(x),fnB(x)]).filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b));if(pairs.length<10)return null;const aa=anMean(pairs.map(p=>p[0])),bb=anMean(pairs.map(p=>p[1]));let n=0,d1=0,d2=0;for(const[a,b]of pairs){const da=a-aa,db=b-bb;n+=da*db;d1+=da*da;d2+=db*db}return d1&&d2?n/Math.sqrt(d1*d2):null};
 const npOrAvg=p=>npOf(p)??anMean(p.map(x=>x.w).filter(v=>v!=null));
 const efOf=p=>{const hrs=p.map(x=>x.hr).filter(v=>v!=null),np=npOrAvg(p);return hrs.length&&np>0?np/anMean(hrs):null};
 const ef1=efOf(r.filter(x=>x.realEl<mid)),ef2=efOf(r.filter(x=>x.realEl>=mid));
 const drift=ef1&&ef2?(ef1-ef2)/ef1*100:null;
 return{ftp,elapsed,avgW,avgHr,avgCad:anMean(cad),avgNm:anMean(nms),np,IF,TSS,z,totalJ,halfStats,lrLeft:anMean(lrSamples),lrN:lrSamples.length,corrWH:corr(x=>x.w,x=>x.hr),corrWC:corr(x=>x.w,x=>x.core),corrHC:corr(x=>x.hr,x=>x.core),corrNH:corr(x=>calcNm(x.w,x.cad),x=>x.hr),core:tempStats(temps.core),skin:tempStats(temps.skin),hsi:tempStats(temps.hsi),drift,ef1,ef2,hrPeak:hrs.length?Math.max(...hrs):null,validW:ws.length};
}
const AN_BEST_EFFORTS=[['5 sek',5],['30 sek',30],['1 min',60],['5 min',300],['10 min',600],['20 min',1200],['60 min',3600]];
function anBestEfforts(points){
 const r=points.filter(x=>Number.isFinite(x.realEl)).slice().sort((a,b)=>a.realEl-b.realEl);
 const n=r.length,prefix=[0],bad=[0],gapBad=[0];
 for(let i=0;i<n;i++){prefix.push(prefix[i]+(r[i].w==null?0:r[i].w));bad.push(bad[i]+(r[i].w==null?1:0));gapBad.push(gapBad[i]+(i>0&&r[i].realEl-r[i-1].realEl>2.5?1:0))}
 return AN_BEST_EFFORTS.map(([label,duration])=>{
  let best=null,j=0;
  for(let i=0;i<n;i++){
   const end=r[i].realEl,threshold=end-(duration-1);
   while(j<i&&r[j].realEl<threshold)j++;
   const span=end-r[j].realEl;
   if(span<duration-2||bad[i+1]-bad[j]>0)continue;
   if(gapBad[i+1]-gapBad[j+1]>0)continue;
   const count=i-j+1;
   if(count<Math.max(2,duration))continue;
   const value=(prefix[i+1]-prefix[j])/count;
   if(best==null||value>best)best=value;
  }
  return{label,value:best};
 });
}
