/* Tolking av treningsøkter (ZWO, MRC, tekstbeskrivelser og Intervals.icu). Ren logikk. */
let bid=0;
function ramp(out,d,a,b,fr,mode){
 const bl=++bid,rng=mode==='range';
 if(rng&&a!==b){const lo=Math.min(a,b),hi=Math.max(a,b),m=(lo+hi)/2;out.push({d:Math.round(d),p:m,p0:m,p1:m,b:bl,free:fr,rg:[lo,hi],rp:0});return}
 const n=a===b?1:Math.max(1,Math.round(d/5));
 for(let i=0;i<n;i++){const dd=Math.round((i+1)*d/n)-Math.round(i*d/n);if(dd>0)out.push({d:dd,p:a+(b-a)*(i+.5)/n,p0:a+(b-a)*i/n,p1:a+(b-a)*(i+1)/n,b:bl,free:fr,rp:a!==b?1:0})}
}
function parseZwo(txt){
 const x=new DOMParser().parseFromString(txt,'application/xml'),w=x.querySelector('workout_file > workout, workout'),out=[];
 if(!w)throw new Error('Ugyldig ZWO');
 const n=(e,a)=>parseFloat(e.getAttribute(a));
 for(const e of w.children){
  const d=n(e,'Duration'),t=e.tagName;
  if(t==='IntervalsT'){
   const r=n(e,'Repeat')||1;
   for(let i=0;i<r;i++){ramp(out,n(e,'OnDuration'),n(e,'OnPower')*100,n(e,'OnPower')*100);ramp(out,n(e,'OffDuration'),n(e,'OffPower')*100,n(e,'OffPower')*100)}
  }else if(t==='FreeRide'){ramp(out,d,60,60,1)}
  else if(e.hasAttribute('PowerLow')){let a=n(e,'PowerLow')*100,c=n(e,'PowerHigh')*100;if(t==='Cooldown'&&a<c)[a,c]=[c,a];ramp(out,d,a,c,0,/^(Warmup|Cooldown|Ramp|Rampup|Rampdown)$/i.test(t)?undefined:'range')}
  else if(e.hasAttribute('Power'))ramp(out,d,n(e,'Power')*100,n(e,'Power')*100);
 }
 return out;
}
function parseMrc(txt){
 let on=false;const pts=[],out=[];
 for(const l of txt.split(/\r?\n/)){
  if(/\[COURSE DATA\]/i.test(l)){on=true;continue}
  if(/\[END COURSE DATA\]/i.test(l))break;
  if(on){const m=l.trim().split(/\s+/).map(Number);if(m.length>=2&&!m.some(isNaN))pts.push(m)}
 }
 for(let i=1;i<pts.length;i++){const d=Math.round((pts[i][0]-pts[i-1][0])*60);if(d>0)ramp(out,d,pts[i-1][1],pts[i][1])}
 return out;
}
function validateWorkout(o){
 if(!o.length)throw new Error('Fant ingen intervaller');
 if(o.length>6000)throw new Error('For mange steg');
 let tot=0;
 o.forEach((x,i)=>{if(!(x.d>0)||!isFinite(x.p)||x.p<0||x.p>400)throw new Error('Ugyldig verdi i steg '+(i+1));tot+=x.d});
 if(tot>12*3600)throw new Error('Økten er lengre enn 12 timer');
}
function readWorkout(t){
 t=t.replace(/^\uFEFF/,'');
 if(/[\x00-\x08\x0E-\x1F]/.test(t.slice(0,4000)))throw new Error('Dette ser ikke ut som en tekstfil');
 if(/<!DOCTYPE|<!ENTITY/i.test(t))throw new Error('Filen avvist: DOCTYPE/ENTITY er ikke tillatt');
 let o;
 if(/<workout_file[\s>]/i.test(t))o=parseZwo(t);
 else if(/\[COURSE DATA\]/i.test(t))o=parseMrc(t);
 else throw new Error('Ukjent filtype – forventet .zwo (Zwift) eller .mrc');
 validateWorkout(o);return o;
}
/* Tekstlinjer som «- 4m30 60%», «1h30m 65%», «10m 220w» og «3x». Linjer som ikke forstås legges i .skipped. */
function parsePresetDescription(description,ftp){
 const out=[],skipped=[],num=v=>Number(String(v).replace(',','.'));
 let repeat=1,group=[];
 const duration=line=>{
  const h=line.match(/(\d+(?:[.,]\d+)?)\s*h(?![a-zæøå])/i),m=line.match(/(\d+(?:[.,]\d+)?)\s*(?:min|m)(?![a-zæøå])(\d{1,2}(?![\d%.,a-zæøå]))?/i),
        s=line.match(/(\d+(?:[.,]\d+)?)\s*s(?:ek)?(?![a-zæøå])/i);
  return Math.round((h?num(h[1])*3600:0)+(m?num(m[1])*60+(m[2]?num(m[2]):0):0)+(s?num(s[1]):0));
 };
 const addStep=({line,d})=>{
  const pm=line.match(/(\d+(?:[.,]\d+)?)\s*(?:-|–|til)\s*(\d+(?:[.,]\d+)?)\s*%|(\d+(?:[.,]\d+)?)\s*%/i);
  if(pm&&pm[3]==null)return ramp(out,d,num(pm[1]),num(pm[2]),0,/\bramp\b/i.test(line)?undefined:'range');
  if(pm)return ramp(out,d,num(pm[3]),num(pm[3]),0);
  const wm=line.match(/(?:(\d+)\s*(?:-|–|til)\s*)?(\d+)\s*w(?![a-zæøå])/i);
  if(wm&&ftp){const lo=(wm[1]?num(wm[1]):num(wm[2]))/ftp*100,hi=num(wm[2])/ftp*100;return ramp(out,d,lo,hi,0,/\bramp\b/i.test(line)?undefined:'range')}
  const zm=line.match(/\bz\s*([1-7])\b|intensity\s*=\s*z\s*([1-7])/i);
  if(!zm)return ramp(out,d,60,60,1);
  const z=Number(zm[1]||zm[2]),bounds=[[44,55],[55,76],[76,91],[91,106],[106,121],[121,151],[151,151]],[lo,hi]=bounds[z-1];
  if(/\bramp\b/i.test(line)&&z<7)return ramp(out,d,lo,hi,0);
  const pct=(lo+hi)/2;ramp(out,d,pct,pct,0);
 };
 const flush=()=>{
  if(group.length)for(let r=0;r<repeat;r++)group.forEach(addStep);
  repeat=1;group=[];
 };
 for(const raw of String(description||'').split(/\r?\n/)){
  const line=raw.trim();
  if(!line){if(group.length)flush();continue}
  const rm=line.match(/(?:^|\s)(\d+)\s*x\s*$/i);
  if(rm){flush();repeat=Math.min(100,Number(rm[1]));continue}
  if(/^(warmup|cooldown)\s*:?$/i.test(line)){flush();continue}
  const d=duration(line);
  if(d>0)group.push({line,d});
  else if(/^-/.test(line))skipped.push(line);
 }
 flush();
 validateWorkout(out);
 out.skipped=skipped;
 return out;
}
function parseIntervalsDoc(event,ftp){
 const out=[];
 const append=(items,reps=1)=>{
  for(let r=0;r<reps;r++)for(const step of items){
   if(Array.isArray(step.steps)&&step.steps.length){append(step.steps,Math.max(1,Number(step.reps)||1));continue}
   const duration=Number(step.duration);
   if(!(duration>0))continue;
   if(step.freeride){ramp(out,duration,60,60,1);continue}
   const power=step.power;
   if(!power)throw new Error('Et steg mangler wattmål');
   const units=String(power.units||'').toLowerCase();
   const convert=value=>units==='w'||units==='watts'?Number(value)/ftp*100:Number(value);
   const from=convert(power.start??power.value??power.end);
   const to=convert(power.end??power.value??power.start);
   if(!Number.isFinite(from)||!Number.isFinite(to))throw new Error('Ugyldig wattmål i Intervals økten');
   ramp(out,duration,from,to,0);
  }
 };
 append(event.workout_doc.steps);
 validateWorkout(out);
 return out;
}
function parseIntervalsWorkout(event,ftp){
 if(event.workout_file_base64){
  const bytes=Uint8Array.from(atob(event.workout_file_base64),c=>c.charCodeAt(0));
  const steps=parseZwo(new TextDecoder().decode(bytes));
  validateWorkout(steps);
  return steps;
 }
 if(event.workout_doc?.steps?.length)return parseIntervalsDoc(event,ftp);
 return parsePresetDescription(event.description_raw||event.description||'',ftp);
}
