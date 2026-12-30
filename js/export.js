/* FIT-, TCX- og CSV-eksport. Tar en «session»: {log, realEl, ftp, sensors}. Ren logikk. */
const VIRTUAL_LAT=-20.1338,VIRTUAL_LON=-67.4891,VIRTUAL_ROUTE_M=40000,GARMIN_EDGE840_PRODUCT=4062;
function oslo(ms){const p={};new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Oslo',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(ms).forEach(x=>p[x.type]=x.value);
 const off=Math.round((Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-Math.floor(ms/1000)*1000)/60000),a=Math.abs(off);
 return{s:`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off<0?'-':'+'}${String(a/60|0).padStart(2,'0')}:${String(a%60|0).padStart(2,'0')}`,f:`${p.year}${p.month}${p.day}_${p.hour}${p.minute}`}}
/* ---------- FIT-eksport ---------- */
function activeTimes(r){let t=0,prevTs=null;return r.map((x,i)=>{if(Number.isFinite(x.realEl))t=x.realEl;else if(i)t+=Math.min(1.5,Math.max(0,(x.ts-prevTs)/1000));else t=0;prevTs=x.ts;return t})}
function groupLaps(r,endTs,endRealEl){const times=activeTimes(r),idx=new Map(r.map((x,i)=>[x,i])),L=[];let c=null;r.forEach(x=>{if(!c||x.lap!==c.lapNo){if(c)L.push(c);c={lapNo:x.lap,pts:[],startTs:x.ts,startEl:times[idx.get(x)]}}c.pts.push(x)});if(c)L.push(c);L.forEach((l,i)=>{const next=L[i+1],last=l.pts[l.pts.length-1],lastIndex=idx.get(last),end=next?next.startTs:endTs??(last.ts+1000),endEl=next?next.startEl:(endRealEl??times[lastIndex]);l.endTs=end;l.endEl=endEl;l.sec=Math.max(0,(end-l.startTs)/1000);l.timerSec=Math.max(0,endEl-l.startEl)});return L}
function fitCrc(b){const T=[0x0000,0xCC01,0xD801,0x1400,0xF001,0x3C00,0x2800,0xE401,0xA001,0x6C00,0x7800,0xB401,0x5000,0x9C01,0x8801,0x4400];let c=0;for(const x of b){let t=T[c&15];c=(c>>4)&0xFFF;c=c^t^T[x&15];t=T[c&15];c=(c>>4)&0xFFF;c=c^t^T[(x>>4)&15]}return c}
let _route=null;
function buildRoute(shape){
 const N=4000,L=VIRTUAL_ROUTE_M,ds=L/N,pts=[];
 if(shape==='circle'){const R0=L/(2*Math.PI);for(let i=0;i<=N;i++){const a=i/N*2*Math.PI;pts.push([R0*Math.sin(a),-R0*Math.cos(a)])}}
 else{
  const A=[[3,.9,.4],[5,.6,2.1],[8,.45,4.2],[13,.3,1.3],[21,.2,5.0]];let x=0,y=0;pts.push([0,0]);
  for(let i=0;i<N;i++){const u=(i+.5)/N;let th=2*Math.PI*u;for(const[k,a,ph]of A)th+=a*Math.sin(2*Math.PI*k*u+ph);x+=Math.cos(th)*ds;y+=Math.sin(th)*ds;pts.push([x,y])}
  const dx=x,dy=y;for(let i=0;i<=N;i++){pts[i][0]-=dx*i/N;pts[i][1]-=dy*i/N}
 }
 const cum=[0];for(let i=1;i<=N;i++)cum.push(cum[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
 let cx=0,cy=0;for(const q of pts){cx+=q[0];cy+=q[1]}
 return{pts,cum,len:cum[N],cx:cx/pts.length,cy:cy/pts.length,N,shape}
}
function routePos(shape,d){
 if(!_route||_route.shape!==shape)_route=buildRoute(shape);
 const r=_route,sd=((d%r.len)+r.len)%r.len;let lo=0,hi=r.N;
 while(hi-lo>1){const m=(lo+hi)>>1;if(r.cum[m]<=sd)lo=m;else hi=m}
 const f=(sd-r.cum[lo])/((r.cum[lo+1]-r.cum[lo])||1),x=r.pts[lo][0]+(r.pts[lo+1][0]-r.pts[lo][0])*f-r.cx,y=r.pts[lo][1]+(r.pts[lo+1][1]-r.pts[lo][1])*f-r.cy;
 const semi=v=>Math.round(v*2147483648/180);
 return[semi(VIRTUAL_LAT+y/111320),semi(VIRTUAL_LON+x/(111320*Math.cos(VIRTUAL_LAT*Math.PI/180)))]
}

function buildProfileRoute(r,times,targetLen){
 const n=r?r.length:0,W=14000,H=4000,M=400,fin=Number.isFinite;
 const semi=v=>Math.round(v*2147483648/180);let scale=1;
 const geo=(x,y)=>[semi(VIRTUAL_LAT+(y-H/2)*scale/111320),semi(VIRTUAL_LON+(x-W/2)*scale/(111320*Math.cos(VIRTUAL_LAT*Math.PI/180)))];
 if(!n)return()=>geo(0,0);
 const step=i=>{const a=r[i]&&r[i].ts,b=i>0&&r[i-1]&&r[i-1].ts;return fin(a)&&fin(b)?Math.min(1.5,Math.max(0,(a-b)/1000)):1};
 let t=new Array(n),prev=0;
 for(let i=0;i<n;i++){let v=times&&fin(times[i])?times[i]:NaN;if(!fin(v))v=prev+(i?step(i):0);if(v<prev)v=prev;t[i]=v;prev=v}
 if(n>1&&!(t[n-1]-t[0]>0)){t=[0];for(let i=1;i<n;i++)t.push(t[i-1]+step(i));if(!(t[n-1]>0))t=t.map((_,i)=>i)}
 const t0=t[0];t=t.map(x=>x-t0);const end=t[n-1];
 const tv=r.map(x=>fin(x.tgt)?Math.max(0,x.tgt):null),mv=r.map(x=>fin(x.w)?Math.max(0,x.w):null),hv=r.map(x=>fin(x.hr)&&x.hr>=30&&x.hr<=230?x.hr:null);
 const cov=a=>a.filter(x=>x!=null).length/n,use=a=>cov(a)>=.2&&a.filter(x=>x>0).length>=Math.min(5,n);
 let mode='flat',v=null;
 if(use(tv)&&cov(tv)>=.9){mode='w';v=tv}else if(use(mv)){mode='w';v=mv}else if(use(tv)){mode='w';v=tv}else if(use(hv)){mode='hr';v=hv}
 let ys;
 if(!v)ys=new Array(M).fill(null);
 else{
  const win=(a,half,fn)=>{const o=new Array(n);let lo=0,hi=0;for(let i=0;i<n;i++){while(hi<n&&t[hi]<=t[i]+half)hi++;while(lo<n&&t[lo]<t[i]-half)lo++;const w=[];for(let j=lo;j<hi;j++)if(a[j]!=null)w.push(a[j]);o[i]=w.length?fn(w):null}return o};
  const med=w=>{w.sort((x,y)=>x-y);return w[w.length>>1]},avg=w=>w.reduce((x,y)=>x+y,0)/w.length;
  let medWindow=3,smoothWindow=5;
  if(mode==='hr'){if(n>=30){const m15=win(v,15,med),m2=win(v,2,med),c15=win(v,15,w=>w.length);v=v.map((x,i)=>x!=null&&c15[i]>=5&&Math.abs(x-m15[i])>25&&Math.abs(x-m2[i])>25?null:x)}medWindow=5;smoothWindow=10}
  const sm=win(win(v,medWindow,med),smoothWindow,avg),sums=new Array(M).fill(0),counts=new Array(M).fill(0);
  for(let i=0;i<n;i++)if(sm[i]!=null){const k=end>0?Math.min(M-1,Math.floor(t[i]/end*M)):0;sums[k]+=sm[i];counts[k]++}
  ys=sums.map((x,k)=>counts[k]?x/counts[k]:null);
 }
 const known=[];ys.forEach((x,k)=>{if(x!=null)known.push(k)});
 let Y;
 if(!known.length)Y=new Array(M).fill(H/2);
 else{
  const original=ys.slice();let j=0;
  for(let k=0;k<M;k++){if(original[k]!=null)continue;while(j<known.length&&known[j]<k)j++;const b=j<known.length?known[j]:-1,a=j>0?known[j-1]:-1;ys[k]=a<0?original[b]:b<0?original[a]:original[a]+(original[b]-original[a])*(k-a)/(b-a)}
  const sorted=ys.slice().sort((a,b)=>a-b),q=f=>sorted[Math.floor(f*(M-1))],low=mode==='hr'?q(.02):0,high=q(.98);
  Y=high-low>(mode==='hr'?10:0)?ys.map(x=>Math.min(1,Math.max(0,(x-low)/(high-low)))*H*.9+H*.05):new Array(M).fill(H/2);
 }
 const U1=.03,U2=.87,U3=.90;
 const at=u=>{u=Math.min(1,Math.max(0,u));if(u<U1)return[0,Y[0]*(u/U1)];if(u<U2){const f=(u-U1)/(U2-U1)*(M-1),k=Math.min(M-2,Math.floor(f)),g=f-k;return[(u-U1)/(U2-U1)*W,Y[k]+(Y[k+1]-Y[k])*g]}if(u<U3)return[W,Y[M-1]*(1-(u-U2)/(U3-U2))];return[W*(1-(u-U3)/(1-U3)),0]};
 if(fin(targetLen)&&targetLen>0){let length=0,px=0,py=0;for(let k=0;k<=4000;k++){const p=at(k/4000);if(k)length+=Math.hypot(p[0]-px,p[1]-py);px=p[0];py=p[1]}if(length>0)scale=targetLen/length}
 return i=>{const k=Math.min(n-1,Math.max(0,i|0)),p=at(end>0?t[k]/end:0);return geo(p[0],p[1])};
}

function buildFit(session,{gps=false,edge=false,route='loop',serial=1}={}){
 const r=session.log;
 const out=[],def={},BT={e:0,u8:2,s16:0x83,u16:0x84,s32:0x85,u32:0x86,z32:0x8C,f32:0x88,s:7,b:13},
  SZ={e:1,u8:1,s16:2,u16:2,s32:4,u32:4,z32:4,f32:4},
  INV={e:255,u8:255,s16:32767,u16:65535,s32:2147483647,u32:4294967295,z32:0,f32:null};
 const num=(t,v)=>{
  if(v==null){
   if(t==='f32'){out.push(255,255,255,255);return}
   v=INV[t];
  }
  if(t==='f32'){
   const b=new ArrayBuffer(4);new DataView(b).setFloat32(0,v,true);
   const a=new Uint8Array(b);for(const q of a)out.push(q);return;
  }
  for(let i=0;i<SZ[t];i++)out.push(Math.floor(v/Math.pow(256,i))&255);
 };
 const wr=f=>{const t=f[1],v=f[2],sz=f[3];if(t==='s'){const a=String(v);for(let i=0;i<sz;i++)out.push(i<a.length?a.charCodeAt(i)&127:0)}else if(t==='b'){for(let i=0;i<sz;i++)out.push(v[i]||0)}else num(t,v)};
 const M=(loc,gm,fields,dv)=>{
  if(!def[loc]){def[loc]=1;out.push(0x40|(dv?0x20:0)|loc,0,0,gm&255,gm>>8,fields.length);
   fields.forEach(f=>out.push(f[0],f[3]||SZ[f[1]],BT[f[1]]));
   if(dv){out.push(dv.length);dv.forEach(d=>out.push(d[0],SZ[d[1]],0))}}
  out.push(loc);fields.forEach(wr);if(dv)dv.forEach(d=>num(d[1],d[2]));
 };
 const T=ms=>Math.floor(ms/1000)-631065600,R=x=>x==null?null:Math.round(x),
  mx=a=>a.length?Math.max(...a):null,mn=a=>a.length?Math.min(...a):null,
  mean=a=>a.length?a.reduce((p,q)=>p+q,0)/a.length:null;
 const SUB=gps?58:6;
 const stepList=r.slice(1).map((x,i)=>Math.max(0,x.ts-r[i].ts)).filter(x=>x>0).sort((a,b)=>a-b);
 const sampleMs=stepList.length?stepList[Math.floor(stepList.length/2)]:1000;
 const t0=T(r[0].ts),endMs=r[r.length-1].ts+sampleMs,tN=T(endMs),elapsedMs=Math.max(0,endMs-r[0].ts);
 const timerMs=Math.max(0,Math.round((session.realEl||elapsedMs/1000)*1000));
 const off=(m=>(m[0]==='-'?-1:1)*(+m.slice(1,3)*3600+ +m.slice(4)*60))(oslo(r[0].ts).s.slice(-6));
 const appId=[...'InnesykkelFIT01'].map(c=>c.charCodeAt(0));
 while(appId.length<16)appId.push(0);
 const desc=(n,name,type,units,nativeMsg,nativeField)=>{
  const f=[[0,'u8',0],[1,'u8',n],[2,'u8',BT[type]],[3,'s',name,64]];
  f.push([8,'s',units||'',16],[14,'u16',nativeMsg==null?65535:nativeMsg],[15,'u8',nativeField==null?255:nativeField]);
  M(2,206,f);
 };
 M(0,0,[[0,'e',4],[1,'u16',edge?1:65535],[2,'u16',edge?GARMIN_EDGE840_PRODUCT:0],[3,'z32',serial],[4,'u32',t0]]);
 M(8,49,[[0,'u16',100]]);
 M(1,207,[[0,'b',Array(16).fill(255),16],[1,'b',appId,16],[2,'u16',65535],[3,'u8',0],[4,'u32',100]]);
 desc(0,'core_temperature','f32','C',20,139);
 desc(10,'skin_temperature','f32','C',20,null);
 desc(19,'core_data_quality','u8','Q',20,null);
 desc(95,'heat_strain_index','f32','a.u.',20,null);
 desc(81,'CIQ_core_temperature','f32','C',20,null);
 desc(82,'CIQ_skin_temperature','f32','C',20,null);
 desc(20,'target_power','u16','W',20,null);
 desc(21,'erg_setpoint','u16','W',20,null);
 desc(22,'hr_cap','u8','bpm',20,null);
 desc(23,'hr_band_low','u8','bpm',20,null);
 desc(24,'hr_band_target','f32','bpm',20,null);
 desc(25,'hr_control_action','u8','code',20,null);
 desc(26,'hr_min_power','u16','W',20,null);
 desc(27,'hr_max_power','u16','W',20,null);
 desc(28,'hr_prediction','f32','bpm',20,null);
 desc(29,'hr_adjustment','s16','W',20,null);
 desc(30,'hr_reason','u8','code',20,null);
 desc(31,'hr_shadow_30s','f32','bpm',20,null);
 desc(32,'hr_baseline_30s','f32','bpm',20,null);
 desc(1,'avg_core_temperature','f32','C',19,158);
 desc(2,'max_core_temperature','f32','C',19,160);
 desc(3,'min_core_temperature','f32','C',19,159);
 desc(5,'avg_core_temperature','f32','C',18,208);
 desc(6,'max_core_temperature','f32','C',18,210);
 desc(7,'min_core_temperature','f32','C',18,209);
 const bst=b=>b==null?null:b>=60?2:b>=30?3:b>=15?4:5;
 const DEVICE_TYPE={trainer:['Kickr',7],power:['Wattpedaler',2],hr:['Pulsbelte',1],core:['CORE',null]};
 const devs=(session.sensors||[]).map((c,i)=>({c,lab:DEVICE_TYPE[c.key][0],ty:DEVICE_TYPE[c.key][1],ix:i+1}));
 const devInfo=(ts,end)=>{
  if(!end)M(9,23,[[253,'u32',ts],[0,'u8',0],[2,'u16',edge?1:65535],[3,'z32',serial],[4,'u16',edge?GARMIN_EDGE840_PRODUCT:0],[5,'u16',edge?2026:100],[25,'e',5],[27,'s',edge?'Edge 840':'Innesykkel',32]]);
  devs.forEach(d=>{const bt=end?d.c.bat:d.c.bat0;if(end&&bt==null)return;
   M(12,23,[[253,'u32',ts],[0,'u8',d.ix],[1,'u8',d.ty],[25,'e',3],[27,'s',d.c.name||d.lab,32],[19,'s',d.lab,16],[11,'e',bst(bt)],[32,'u8',bt]])});
 };
 devInfo(t0,false);
 M(10,12,[[0,'e',2],[1,'e',SUB],[3,'s','Innesykkel',16]]);
 M(11,7,[[3,'u16',session.ftp]]);
 M(3,21,[[253,'u32',t0],[0,'e',0],[1,'e',0]]);
 const times=activeTimes(r),activeEnd=Math.max(session.realEl||0,times[times.length-1]||0),laps=groupLaps(r,endMs,activeEnd),all={w:[],h:[],c:[],spd:[],core:[],skin:[],hsi:[],quality:[]};
 const sampleDistances=new Array(r.length);let totalDistance=0;
 for(let i=0;i<r.length;i++){sampleDistances[i]=totalDistance;const dt=Math.max(0,(times[i+1]??activeEnd)-times[i]);if(r[i].spd!=null)totalDistance+=r[i].spd/3.6*dt}
 const profilePos=gps&&route==='profile'?buildProfileRoute(r,times,totalDistance):null;
 let dist=totalDistance,workJ=0,firstPos=null,lastPos=null;
 const distAt=new Map(),workAt=new Map();
 r.forEach((x,i)=>{
  /* Pause (klokken sto, veggklokken gikk): registrer stopp og start. */
  if(i&&(x.ts-r[i-1].ts)-(times[i]-times[i-1])*1000>2500){
   M(3,21,[[253,'u32',T(r[i-1].ts+sampleMs)],[0,'e',0],[1,'e',1]]);
   M(3,21,[[253,'u32',T(x.ts)],[0,'e',0],[1,'e',0]]);
  }
  distAt.set(x,sampleDistances[i]);workAt.set(x,workJ);
  const dt=Math.max(0,(times[i+1]??activeEnd)-times[i]);
  const speed=x.spd==null?null:x.spd/3.6;

  if(x.w!=null)workJ+=x.w*dt;
  if(x.w!=null)all.w.push(x.w);
  if(x.hr!=null)all.h.push(x.hr);
  if(x.cad!=null&&x.cad>0)all.c.push(x.cad);
  if(speed!=null)all.spd.push(speed);
  if(x.core!=null)all.core.push(x.core);
  if(x.skin!=null)all.skin.push(x.skin);
  if(x.hsi!=null)all.hsi.push(x.hsi);
  if(x.quality!=null)all.quality.push(x.quality);
  const f=[[253,'u32',T(x.ts)],[3,'u8',R(x.hr)],[4,'u8',R(x.cad)],[5,'u32',Math.round(distAt.get(x)*100)],
   [6,'u16',speed==null?null:Math.round(speed*1000)],[7,'u16',x.w==null?null:Math.max(0,Math.round(x.w))],
   [29,'u32',Math.round(workAt.get(x))],[73,'u32',speed==null?null:Math.round(speed*1000)]];
  if(gps){const q=profilePos?profilePos(i):routePos(route,distAt.get(x));if(!firstPos)firstPos=q;lastPos=q;f.push([0,'s32',q[0]],[1,'s32',q[1]])}
  const dv=[[0,'f32',x.core],[10,'f32',x.skin],[19,'u8',x.quality],[95,'f32',x.hsi],[81,'f32',x.core],[82,'f32',x.skin],[20,'u16',R(x.tgt)],[21,'u16',R(x.set)],[22,'u8',R(x.cap)],[23,'u8',R(x.hrLow)],[24,'f32',x.hrAim],[25,'u8',x.hrAction],[26,'u16',R(x.hrMinW)],[27,'u16',R(x.hrMaxW)],[28,'f32',x.hrPred],[29,'s16',R(x.hrDelta)],[30,'u8',x.hrReason],[31,'f32',x.hrShadow],[32,'f32',x.hrBaseline30]];
  M(4,20,f,dv);
 });
 laps.forEach((l,li)=>{
  const pts=l.pts,lh=pts.map(x=>x.hr).filter(x=>x!=null),lc=pts.map(x=>x.cad).filter(x=>x!=null&&x>0),
   lw=pts.map(x=>x.w).filter(x=>x!=null),lcore=pts.map(x=>x.core).filter(x=>x!=null);
  const startIndex=r.indexOf(pts[0]),endIndex=startIndex+pts.length;
  let ld=0,lj=0;for(let j=startIndex;j<endIndex;j++){const x=r[j],dt=Math.max(0,(times[j+1]??activeEnd)-times[j]);if(x.spd!=null)ld+=x.spd/3.6*dt;if(x.w!=null)lj+=x.w*dt}
  const lf=[[253,'u32',T(l.endTs)],[2,'u32',T(l.startTs)],[7,'u32',Math.round(l.sec*1000)],[8,'u32',Math.round(l.timerSec*1000)],
   [9,'u32',Math.round(ld*100)],[0,'e',9],[1,'e',1],
   [13,'u16',l.timerSec?Math.round(ld/l.timerSec*1000):null],
   [14,'u16',mx(pts.map(x=>x.spd==null?null:x.spd/3.6*1000))],[15,'u8',R(mean(lh))],[16,'u8',mx(lh)],
   [17,'u8',R(mean(lc))],[18,'u8',mx(lc)],[19,'u16',R(mean(lw))],[20,'u16',mx(lw)],
   [24,'e',li===laps.length-1?7:0],[25,'e',2],[39,'e',SUB],[254,'u16',li]];
  M(5,19,lf,[[1,'f32',mean(lcore)],[2,'f32',mx(lcore)],[3,'f32',mn(lcore)]]);
 });
 M(3,21,[[253,'u32',tN],[0,'e',0],[1,'e',4]]);
 devInfo(tN,true);
 const avgW=mean(all.w),avgH=mean(all.h),avgC=mean(all.c),avgSpeed=timerMs?dist/(timerMs/1000):null,
  maxSpeed=mx(all.spd),ftp=session.ftp;
 const np=npOf(r);
 const ifv=ftp&&np!=null?np/ftp:null,tss=ifv!=null&&timerMs?(timerMs/1000*np*ifv)/(ftp*3600)*100:null;
 const sf=[[253,'u32',tN],[2,'u32',t0],[7,'u32',Math.round(elapsedMs)],[8,'u32',timerMs],[9,'u32',Math.round(dist*100)],
  [0,'e',8],[1,'e',1],[5,'e',2],[6,'e',SUB],[25,'u16',0],[26,'u16',laps.length],
  [14,'u16',avgSpeed==null?null:Math.round(avgSpeed*1000)],[15,'u16',maxSpeed==null?null:Math.round(maxSpeed*1000)],
  [16,'u8',R(avgH)],[17,'u8',mx(all.h)],[18,'u8',R(avgC)],[19,'u8',mx(all.c)],
  [20,'u16',R(avgW)],[21,'u16',mx(all.w)],[34,'u16',R(np)],[35,'u16',tss==null?null:Math.round(tss*10)],
  [36,'u16',ifv==null?null:Math.round(ifv*1000)],[45,'u16',ftp],[48,'u32',Math.round(workJ)],[254,'u16',0]];
 if(gps&&firstPos)sf.push([3,'s32',firstPos[0]],[4,'s32',firstPos[1]],[38,'s32',lastPos[0]],[39,'s32',lastPos[1]]);
 M(6,18,sf,[[5,'f32',mean(all.core)],[6,'f32',mx(all.core)],[7,'f32',mn(all.core)]]);
 M(7,34,[[253,'u32',tN],[0,'u32',timerMs],[1,'u16',1],[2,'e',0],[3,'e',26],[4,'e',1],[5,'u32',tN+off]]);
 const d=out,h=[14,0x20,0xD0,0x52,d.length&255,(d.length>>8)&255,(d.length>>16)&255,(d.length>>>24)&255,0x2E,0x46,0x49,0x54,0,0];
 const hc=fitCrc(h.slice(0,12));h[12]=hc&255;h[13]=hc>>8;
 const body=h.concat(d),c=fitCrc(body);body.push(c&255,c>>8);return new Uint8Array(body);
}
function buildTcx(session){
 const r=session.log,times=activeTimes(r),activeEnd=Math.max(session.realEl||0,times[times.length-1]||0),indexOf=new Map(r.map((x,i)=>[x,i]));
 let meters=0;
 const lapsXml=groupLaps(r,undefined,activeEnd).map(l=>{
  const hrs=l.pts.map(p=>p.hr).filter(v=>v!=null);
  const lapHr=hrs.length?`<AverageHeartRateBpm><Value>${Math.round(avg(hrs))}</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>${Math.max(...hrs)}</Value></MaximumHeartRateBpm>`:'';
  const lapStartM=meters;let joules=0;
  const trackPts=l.pts.map(x=>{
   const i=indexOf.get(x),dt=Math.max(0,(times[i+1]??activeEnd)-times[i]),at=meters;
   meters+=(x.spd||0)/3.6*dt;joules+=(x.w||0)*dt;
   let ext='';
   if(x.w!=null||x.core!=null||x.skin!=null||x.hsi!=null){
    ext=`<Extensions><ns3:TPX>`+
     (x.w!=null?`<ns3:Watts>${Math.round(x.w)}</ns3:Watts>`:'')+
     (x.core!=null?`<ns3:CoreTemp>${x.core.toFixed(2)}</ns3:CoreTemp>`:'')+
     (x.skin!=null?`<ns3:SkinTemp>${x.skin.toFixed(2)}</ns3:SkinTemp>`:'')+
     (x.hsi!=null?`<ns3:HeatStrainIndex>${x.hsi.toFixed(2)}</ns3:HeatStrainIndex>`:'')+
     `</ns3:TPX></Extensions>`;
   }
   return `<Trackpoint><Time>${oslo(x.ts).s}</Time><DistanceMeters>${at.toFixed(1)}</DistanceMeters>`+
    (x.hr!=null?`<HeartRateBpm><Value>${Math.round(x.hr)}</Value></HeartRateBpm>`:'')+
    (x.cad!=null?`<Cadence>${Math.round(x.cad)}</Cadence>`:'')+ext+`</Trackpoint>`;
  }).join('\n');
  /* Forbrent energi i kcal er omtrent lik mekanisk arbeid i kJ. */
  return `<Lap StartTime="${oslo(l.startTs).s}"><TotalTimeSeconds>${Math.round(l.timerSec)}</TotalTimeSeconds><DistanceMeters>${(meters-lapStartM).toFixed(1)}</DistanceMeters><Calories>${Math.round(joules/1000)}</Calories>${lapHr}<Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>${trackPts}</Track></Lap>`;
 }).join('\n');
 const t0=oslo(r[0].ts).s;
 const xml=`<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Activities><Activity Sport="Biking"><Id>${t0}</Id>
${lapsXml}
</Activity></Activities></TrainingCenterDatabase>`;
 return xml;
}
function buildCsv(session){
 const v=(x,d=0)=>x==null?'':(d?x.toFixed(d):Math.round(x));
 let dist=0;const r=session.log,times=activeTimes(r),activeEnd=Math.max(session.realEl||0,times[times.length-1]||0);
 const rows=r.map((x,i)=>{
  const dt=Math.max(0,(times[i+1]??activeEnd)-times[i]);
  const speed=x.spd==null?null:x.spd/3.6;
  if(speed!=null)dist+=speed*dt;
  return [((x.ts-r[0].ts)/1000).toFixed(3),v(x.w),v(x.hr),v(x.cad),speed==null?'':speed.toFixed(3),dist.toFixed(2),
   v(x.core,2),v(x.skin,2),v(x.hsi,2),v(x.quality),v(x.tgt),v(x.set),v(x.cap),v(x.hrLow),v(x.hrAim,1),v(x.hrAction),v(x.hrMinW),v(x.hrMaxW),v(x.hrPred,1),v(x.hrDelta,1),v(x.hrReason),v(x.hrShadow,1),v(x.hrBaseline30,1)].join(',');
 });
 return 'time,watts,heartrate,cadence,velocity_smooth,distance,core_temperature,skin_temperature,heat_strain_index,core_data_quality,target_watts,erg_setpoint,hr_cap,hr_band_low,hr_band_target,hr_control_action,hr_min_power,hr_max_power,hr_prediction,hr_adjustment,hr_reason,hr_shadow_30s,hr_baseline_30s\n'+rows.join('\n');
}
const fileStem=session=>'okt_'+oslo(session.log[0].ts).f;
