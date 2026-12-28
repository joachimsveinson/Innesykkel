/* Tegner hovedskjermen: tallkort, klokker, rundeliste, diagram og stegliste. */
function render(){
 const analysis=$('analysisPage').open;
 if(analysis&&Date.now()-(S.anLast||0)>=5000)renderAnalysis();
 const w3=avg(S.wb),hr=fresh('hr','hr'),cad=liveCad(),core=fresh('core','core'),skin=fresh('core','skin'),spd=fresh('trainer','speed');

 const curO=S.iv.length?(S.i>=0?S.iv[S.i]:(S.el<S.total?S.iv[0]:null)):null;
 const curPc=curO?pctAt(curO,S.el):null;
 const stepW=S.kind==='hr'?(S.tgt!=null?Math.round(S.tgt):null):curO&&!curO.free?stepWatt(curPc):(S.erg?S.fixW:null);
 $('w3s').textContent=fm(w3);
 $('tgtl').textContent=stepW!=null?`Mål ${stepW} W`:'Fri giring';
 if(stepW!=null&&curO?.rg){const small=document.createElement('small');small.textContent=` (${stepWatt(curO.rg[0])}–${stepWatt(curO.rg[1])})`;$('tgtl').append(small)}
 if(Math.abs(S.off)>5){const chip=document.createElement('button');chip.className='offchip';chip.title='ERG-autokorreksjon. Trykk for å nullstille.';chip.textContent=`${S.off>0?'+':''}${Math.round(S.off)} W`;$('tgtl').append(' ',chip)}
 {const bs=curO?S.blocks[curO.b].s:0,settled=(curO?S.el-bs:S.realEl)>=5,d=w3!=null&&stepW&&settled&&S.state==='running'?Math.abs(w3-stepW)/stepW:null;
  $('tgtl').style.color=d==null?'':d<.05?'var(--ok)':d<.1?'var(--warn)':'var(--bad)';$('tgtl').title=d==null?'':`Avvik fra mål: ${(d*100).toFixed(0)}%`}
 const on=S.state==='running'?S.mode==='erg'&&D.trainer.ok&&S.lastErg!=null:S.erg;
 $('wt').className='t '+((on?'ergon':'ergoff')+(Date.now()-(S.hd.pw?.t||0)>8000&&w3==null?' stale':''));
 $('wtl').textContent='Watt · 5 s snitt'+(S.wSource==='power'?' · wattmåler':S.wSource==='trainer'?' · trener':'');
 $('wchip').textContent=S.autoPaused?'Autopause':on?'ERG på':S.state==='running'&&S.erg&&S.mode==='erg'?'ERG venter':'Fri giring';$('wchip').className='chip '+(on&&!S.autoPaused?'on':'off');
 const zc=curO&&!curO.free?zoneIdx(curPc*S.scale/100):null;
 [...$('wz').children].forEach((el,i)=>el.className=i===zc?'lit':'');

 $('hr').textContent=fm(hr);$('hrmax').textContent=S.hrmax||'–';
 const hrpct=S.maxHrSetting&&hr!=null?hr/S.maxHrSetting:null;
 $('hrz').textContent=hrpct?Math.round(hrpct*100)+'%':'–';
 $('hr').style.color=hrpct?(hrpct>.9?'var(--bad)':hrpct>.8?'var(--warn)':''):'';
 $('cad').textContent=fm(cad);$('spd').textContent=fm(spd,1)+' km/t';
 $('core').textContent=fm(core,1);$('skin').textContent=fm(skin,1);

 const L=S.lap,m=k=>L?lapAvg(L,k):null;
 [['w3s',w3],['hr',hr],['cad',cad],['core',core],['skin',skin]].forEach(([id,v])=>$(id).classList.toggle('nil',v==null));
 {const a=totals(S.acc,S.realEl,S.sessFtp||S.ftp);
  for(const [id,v,text] of [['sDist',a.dist||null,a.dist.toFixed(a.dist<10?2:1)],['sKj',a.kj||null,Math.round(a.kj)],['sEf',a.ef,fm(a.ef,2)],
   ['sTss',a.tss,fm(a.tss)],['sNp',a.np,fm(a.np)],['sAh',a.avgHr,fm(a.avgHr)]]){$(id).textContent=text;$(id).classList.toggle('nil',v==null)}}

 {const wOf=x=>x.free?'Fri':stepWatt(x.p0!=null?(x.p0+x.p1)/2:x.p)+' W';
  let pulse=false;
  $('tot').textContent=fmt(S.realEl);
  if(S.iv.length&&S.el<S.total){
   const o=S.iv[Math.max(0,Math.min(S.i,S.iv.length-1))],b=S.blocks[o.b],nx=S.iv.find(x=>x.s>=b.e),nb=nx?S.blocks[nx.b]:null;
   $('ivtl').textContent='Steg igjen ('+wOf(o)+')';
   $('ivn').textContent=nx?'Neste: '+wOf(nx)+' · '+fmt(nb.e-nb.s):'Siste steg';
   $('ivt').textContent=fmt(b.e-S.el);
   $('totn').textContent='Prog. igjen '+fmt(S.total-S.el);
   pulse=S.state==='running'&&b.e-S.el>0&&b.e-S.el<=5;
  }else{
   $('ivtl').textContent=S.post?'Etter programmet · rundetid':'Rundetid';
   $('ivt').textContent=S.lap?fmt(S.realEl-S.lap.startReal):'00:00';
   $('ivn').textContent=$('totn').textContent='';
  }
  $('clkI').classList.toggle('pulse',pulse);$('wt').classList.toggle('pulse',pulse)}

 const rw=(n,sec,w,h,c,mx,hr20,ef,cls)=>`<div class="lr ${cls||''}"><span>${n}</span><span>${fmt(sec)}</span><span>${fm(w)}</span><span>${fm(h)}</span><span>${fm(c)}</span><span>${mx||'–'}</span><span>${fm(hr20)}</span><span>${fm(ef,2)}</span></div>`;
 let html='';
 if(L){
  if(!L.metrics||S.realEl-L.metricsAt>=5||S.state!=='running'){
   L.metrics=lapMetrics(S.log.slice(L.logStart??0),L.startReal,S.realEl);L.metricsAt=S.realEl;
  }
  html+=rw('→',S.realEl-L.startReal,m('w'),m('h'),m('c'),L.mx,L.metrics.hr20,L.metrics.ef,'cur')}
 for(let i=S.laps.length-1;i>=0;i--){const l=S.laps[i];html+=rw(i+1,l.sec,l.w,l.h,l.c,l.mx,l.hr20,l.ef)}
 if(S.log.length){
  const a=totals(S.acc,S.realEl,S.ftp);
  html+=rw('Tot',S.realEl,a.avgW,a.avgHr,null,a.maxHr,null,null,'tot');
 }
 $('lrows').innerHTML=html||'<div class="empty">Ingen runder ennå – trykk «Runde» for å markere</div>';

 const workout=S.kind==='workout';
 $('legend').hidden=!(workout&&S.iv.length);$('wname').textContent=S.name;
 if(workout){$('grpFix').hidden=!S.post;$('grpScale').hidden=S.post;$('bSkip').hidden=S.post}
 fxLabel();hrUi();stepsUi();sensorInfo();draw();
}

/* ---------- diagram ---------- */
let _h;
function hatch(g){if(!_h){const c=document.createElement('canvas');c.width=c.height=8;const k=c.getContext('2d');k.strokeStyle='rgba(0,0,0,.7)';k.lineWidth=2;k.beginPath();k.moveTo(0,8);k.lineTo(8,0);k.stroke();_h=g.createPattern(c,'repeat')}return _h}
const hexA=(h,a)=>{const n=parseInt(h.slice(1),16);return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${a})`};
function rrTop(g,x,y,w,h,r){r=Math.min(r,w/2,h);g.beginPath();g.moveTo(x,y+h);g.lineTo(x,y+r);g.quadraticCurveTo(x,y,x+r,y);g.lineTo(x+w-r,y);g.quadraticCurveTo(x+w,y,x+w,y+r);g.lineTo(x+w,y+h);g.closePath()}
let plotCache=null;
function visiblePlotLog(start,end,width){
 const r=S.log,n=r.length,cap=Math.max(100,Math.round(width));
 if(plotCache&&plotCache.log===r&&plotCache.n===n&&plotCache.start===start&&plotCache.end===end&&plotCache.cap===cap)return plotCache.rows;
 let lo=0,hi=n;
 while(lo<hi){const m=(lo+hi)>>1;if(r[m].e<start)lo=m+1;else hi=m}
 const rows=[];let bucket=-1,indices=[];
 const flush=()=>{
  indices.sort((a,b)=>a-b);
  for(const i of [...new Set(indices)])rows.push(r[i]);
  indices=[];
 };
 let first=-1,last=-1,minW=-1,maxW=-1,minH=-1,maxH=-1,missingW=-1,missingH=-1;
 const finish=()=>{
  if(first<0)return;
  indices.push(first,last,minW,maxW,minH,maxH,missingW,missingH);
  indices=indices.filter(i=>i>=0);flush();
 };
 for(let i=lo;i<n&&r[i].e<=start+end;i++){
  const x=r[i],b=Math.floor((x.e-start)/Math.max(1,end)*cap);
  if(b!==bucket){
   finish();bucket=b;first=i;minW=maxW=minH=maxH=missingW=missingH=-1;
  }
  last=i;
  if(x.w==null){if(missingW<0)missingW=i}
  else{if(minW<0||x.w<r[minW].w)minW=i;if(maxW<0||x.w>r[maxW].w)maxW=i}
  if(x.hr==null){if(missingH<0)missingH=i}
  else{if(minH<0||x.hr<r[minH].hr)minH=i;if(maxH<0||x.hr>r[maxH].hr)maxH=i}
 }
 finish();plotCache={log:r,n,start,end,cap,rows};return rows;
}
function draw(){
 const c=$('tl'),dpr=window.devicePixelRatio||1,W=c.clientWidth,H=c.clientHeight;
 if(!W||!H)return;
 if(c.width!==Math.round(W*dpr)||c.height!==Math.round(H*dpr)){c.width=W*dpr;c.height=H*dpr}
 const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
 const padL=44,padB=18,padT=22,padR=38,plotW=W-padL-padR,plotH=H-padT-padB;
 g.font='10px "DM Mono", monospace';
 if(S.kind!=='workout'){drawCurves(g,W,H);return}
 if(!S.iv.length)return;
 const ym=Math.max(100,S.maxp*S.scale/100)*1.15,T=S.post?S.total:Math.max(S.total,S.el,1),vs=S.post?Math.max(0,S.el-S.total):0,hHi=Math.max(180,(S.hrmax||0)+5),hLo=60;
 const yW=w=>padT+plotH-clamp(w/(S.ftp*ym/100),0,1)*plotH,yH=h=>padT+plotH-clamp((h-hLo)/(hHi-hLo),0,1)*plotH;

 g.fillStyle='#7f7f7f';g.strokeStyle='#282828';g.lineWidth=1;
 ZONES.slice(1).map(z=>z.lo).forEach(pz=>{const w=S.ftp*pz/100,y=yW(w);
  if(w>S.ftp*ym/100)return; /* sone over synlig område: hopp over linje og tall */
  g.beginPath();g.moveTo(padL,y);g.lineTo(W-padR,y);g.stroke();
  g.fillText(Math.round(w),4,y+3)});
 g.strokeStyle='#282828';
 const stepMin=T>3600?15:T>1200?10:5;
 for(let m=Math.max(stepMin,Math.ceil(vs/60/stepMin)*stepMin);m*60<=vs+T;m+=stepMin){const x=padL+(m*60-vs)/T*plotW;
  g.beginPath();g.moveTo(x,padT);g.lineTo(x,padT+plotH);g.stroke();
  g.fillText(m+'′',x-8,H-4)}

 S.iv.forEach(o=>{
  const sp=o.free?o.p:o.p*S.scale/100;
  const x1=padL+(o.s+o.d-vs)/T*plotW;if(x1<=padL)return;const x=Math.max(padL,padL+(o.s-vs)/T*plotW),w=Math.max(1.5,x1-x),h=plotH-(yW(S.ftp*sp/100)-padT);
  const done=o.s+o.d<=S.el,cur=S.i>=0&&S.iv[S.i]===o;
  g.globalAlpha=done?.32:cur?1:.82;
  const by=yW(S.ftp*sp/100),c0=o.free?'#5A6266':col(sp),gr=g.createLinearGradient(0,by,0,by+h);
  gr.addColorStop(0,hexA(c0,.85));gr.addColorStop(1,hexA(c0,.22));
  g.fillStyle=gr;rrTop(g,x,by,w,h,4);g.fill();
  if(o.free){g.fillStyle=hatch(g);rrTop(g,x,by,w,h,4);g.fill()}
  if(o.rg){g.strokeStyle='rgba(255,255,255,.8)';g.lineWidth=1.5;o.rg.forEach(v=>{const yy=yW(S.ftp*(v*S.scale/100)/100);g.beginPath();g.moveTo(x,yy);g.lineTo(x+w,yy);g.stroke()});g.lineWidth=1}
  if(cur){g.strokeStyle='rgba(25,208,232,.65)';g.strokeRect(x+.5,yW(S.ftp*sp/100)+.5,w-1,h-1)}
 });
 g.globalAlpha=1;

 /* pulsakse og puls-kurve */
 g.fillStyle='#AD5358';for(let h=80;h<=hHi;h+=20)g.fillText(h,W-padR+6,yH(h)+3);
 const visible=visiblePlotLog(vs,T,plotW);
 const hrPath=()=>{g.beginPath();let on=false;visible.forEach(r=>{if(r.hr==null){on=false;return}const x=padL+(r.e-vs)/T*plotW,y=yH(r.hr);on?g.lineTo(x,y):g.moveTo(x,y);on=true})};
 g.lineJoin='round';hrPath();g.strokeStyle='rgba(0,0,0,.75)';g.lineWidth=3;g.stroke();
 hrPath();g.strokeStyle='#AD5358';g.lineWidth=2;g.stroke();

 /* FTP-referanselinje */
 g.strokeStyle='rgba(255,255,255,.22)';g.setLineDash([4,4]);
 g.beginPath();g.moveTo(padL,yW(S.ftp));g.lineTo(W-padR,yW(S.ftp));g.stroke();g.setLineDash([]);

 if(S.post){const xt=Math.max(padL,padL+(S.total-vs)/T*plotW),xe=padL+(S.el-vs)/T*plotW;if(xe>xt){g.fillStyle='rgba(25,208,232,.18)';g.fillRect(xt,yW(S.fixW),xe-xt,padT+plotH-yW(S.fixW))}}
 /* effektkurve */
 g.strokeStyle='#ffffff';g.lineWidth=1;g.beginPath();let st=false;
 visible.forEach(r=>{if(r.w==null){st=false;return}const x=padL+(r.e-vs)/T*plotW,y=yW(r.w);st?g.lineTo(x,y):g.moveTo(x,y);st=true});
 g.stroke();
 
 /* tidsmarkør: Electric Cyan gnist */
 const px=clamp(padL+(S.el-vs)/T*plotW,padL,W-padR);
 g.save();g.shadowColor='rgba(25,208,232,.85)';g.shadowBlur=10;g.strokeStyle='#19d0e8';g.lineWidth=2;g.beginPath();g.moveTo(px,padT);g.lineTo(px,padT+plotH);g.stroke();g.restore();
}
function drawCurves(g,W,H){
 const padL=40,padR=40,padT=22,padB=16,pw=W-padL-padR,ph=H-padT-padB,N=CURVE_WINDOW_S,L=S.log,n=L.length,i0=Math.max(0,n-N);
 let wMax=S.ftp*1.2;for(let i=i0;i<n;i++)if(L[i].w>wMax)wMax=L[i].w;
 const hLo=60,hHi=Math.max(180,(S.hrmax||0)+5),yW=w=>padT+ph-clamp(w/wMax,0,1)*ph,yH=h=>padT+ph-clamp((h-hLo)/(hHi-hLo),0,1)*ph,xx=i=>padL+(i-i0)/(N-1)*pw;
 g.font='10px "DM Mono", monospace';
 if(S.kind==='hr'){
  const lo=S.ftp*HC.lo/100,hi=S.ftp*HC.hi/100;
  g.fillStyle='rgba(25,208,232,.1)';g.fillRect(padL,yW(hi),pw,yW(lo)-yW(hi));
  g.fillStyle='rgba(173,83,88,.18)';g.fillRect(padL,yH(HC.cap),pw,yH(HC.cap-HC.band)-yH(HC.cap));
 }
 g.strokeStyle='#282828';g.fillStyle='#7f7f7f';g.lineWidth=1;
 for(let w=0;w<=wMax;w+=100){const y=yW(w);g.beginPath();g.moveTo(padL,y);g.lineTo(W-padR,y);g.stroke();g.fillText(w,4,y+3)}
 for(let h=80;h<=hHi;h+=20)g.fillText(h,W-padR+6,yH(h)+3);
 for(let t=Math.ceil(i0/300)*300;t<=i0+N-1;t+=300){const x=xx(t);g.fillText(Math.round(t/60)+' min',Math.min(x,W-padR-26),H-3)}
 const line=(f,y,c,wd)=>{g.strokeStyle=c;g.lineWidth=wd;g.beginPath();let st=false;for(let i=i0;i<n;i++){const v=f(L[i],i);if(v==null){st=false;continue}st?g.lineTo(xx(i),y(v)):g.moveTo(xx(i),y(v));st=true}g.stroke()};
 if(S.kind==='hr'){g.setLineDash([5,4]);line(r=>r.tgt,yW,'rgba(25,208,232,.9)',1.5);g.setLineDash([])}
 const wsm=i=>{let a=0,c=0;for(let j=Math.max(0,i-CURVE_SMOOTH_S+1);j<=i;j++){const v=L[j].w;if(v!=null){a+=v;c++}}return c?a/c:null};
 line(r=>r.hr,yH,'#AD5358',2);
 if(S.kind==='hr'){g.setLineDash([3,4]);line(r=>r.hrPred,yH,'#e5b567',1.5);g.setLineDash([])}
 line((r,i)=>wsm(i),yW,'#ffffff',2);
 if(n<2){g.fillStyle='#7f7f7f';g.textAlign='center';g.textBaseline='middle';g.font='13px "DM Mono", monospace';g.fillText('Venter på data – start økten',W/2,H/2);g.textAlign='left';g.textBaseline='alphabetic';g.font='10px "DM Mono", monospace'}
 g.fillStyle='#7f7f7f';g.fillText('Watt (hvit, '+CURVE_SMOOTH_S+' s snitt, venstre) · Puls (rød, høyre)'+(S.kind==='hr'?' · cyan stiplet = regulatorens watt · gul stiplet = pulsprognose':'')+' · vindu '+Math.round(N/60)+' min',padL,13);
}

/* ---------- stegliste og verktøytips ---------- */
function stepTxt(st){
 const w=p=>Math.round(S.ftp*p/100*S.scale/100),f0=v=>Math.round(v);
 if(st.free)return['Fri giring',''];
 if(st.rg)return[`${w(st.p0)} W`,`Område ${f0(st.rg[0])}–${f0(st.rg[1])} % = ${w(st.rg[0])}–${w(st.rg[1])} W`];
 if(st.rp&&Math.abs(st.p1-st.p0)>=1)return[`${w(st.p0)} → ${w(st.p1)} W`,`Ramp ${f0(st.p0)} → ${f0(st.p1)} %`];
 return[`${w(st.p0)} W`,`${f0(st.p0)} % av FTP`];
}
function stepZoneColor(st){
 if(st.free)return '';
 let pct=null;
 if(st.rg&&Array.isArray(st.rg))pct=(st.rg[0]+st.rg[1])/2;
 else if(st.rp&&Number.isFinite(st.p1))pct=(st.p0+st.p1)/2;
 else if(Number.isFinite(st.p0))pct=st.p0;
 if(pct==null||!Number.isFinite(pct))return '';
 return col(pct*S.scale/100);
}
function stepsUi(){
 if($('steps').hidden||!S.steps)return;
 const cur=S.steps.findIndex(q=>S.el>=q.s&&S.el<q.s+q.d),key=[S.steps.length,S.ftp,S.scale,cur].join();
 if(S.stepKey===key)return;S.stepKey=key;
 $('stl').innerHTML=S.steps.map((q,i)=>{const[m,sm]=stepTxt(q),zone=stepZoneColor(q),cls=['sr',zone?'zoned':'',i===cur?'cur':q.s+q.d<=S.el?'done':''].filter(Boolean).join(' '),style=zone?` style="--step-zone:${zone}"`:'';return `<div class="${cls}"${style}><span>${q.n}</span><span>${fmt(q.s)}</span><span>${fmt(q.d)}</span><div><b>${m}</b><small>${sm}</small></div></div>`}).join('')||'<div class="sr"><div>Ingen økt lastet</div></div>';
 const c=$('stl').querySelector('.cur');if(c&&c.scrollIntoView)c.scrollIntoView({block:'center'});
}
function initChartTip(){
 const tl=$('tl'),tip=$('tip');
 const tipAt=ev=>{
  if(S.kind!=='workout'||!S.steps||!S.steps.length)return;
  const r=tl.getBoundingClientRect(),x=ev.clientX-r.left,T=Math.max(S.total,S.el,1),t=(x-44)/(r.width-50)*T;
  const st=S.steps.find(q=>t>=q.s&&t<q.s+q.d);
  if(!st){tip.style.display='none';return}
  const[m,sm]=stepTxt(st);
  tip.innerHTML=`<b>Steg ${st.n}</b> · ${fmt(st.s)}–${fmt(st.s+st.d)} (${fmt(st.d)})<br>${m}<br><span style="color:var(--mut)">${sm}</span>`;
  tip.style.display='block';tip.style.left=clamp(x+12,0,Math.max(0,r.width-tip.offsetWidth-4))+'px';tip.style.top='4px';
  clearTimeout(tipAt.t);if(ev.pointerType==='touch')tipAt.t=setTimeout(()=>{tip.style.display='none'},4000);
 };
 tl.addEventListener('pointermove',tipAt);tl.addEventListener('pointerdown',tipAt);tl.addEventListener('pointerleave',()=>{tip.style.display='none'});
}
