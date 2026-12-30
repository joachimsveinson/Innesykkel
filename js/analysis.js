/* Treningsanalyse-siden. */
const anTime=v=>{if(!Number.isFinite(v))return '–';const n=Math.round(v);return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
function anCell(label,value,unit=''){return '<div class="an-metric"><span>'+label+'</span><b>'+value+(unit&&value!=='–'?' '+unit:'')+'</b></div>'}
function anKv(label,val){return `<div class="an-kv"><span>${label}</span><b>${val}</b></div>`}
const anUnit=(v,d,unit)=>v==null||!Number.isFinite(v)?'–':v.toFixed(d)+' '+unit;
function renderAnalysis() {
  S.anLast = Date.now();
  const r = S.log, lastPt = r.at(-1);
  const a = anCalc(r, S.sessFtp || S.ftp, S.realEl, S.state === 'running');
  $('anBestEfforts').innerHTML = anBestEfforts(r).map(x=>anCell(x.label,fm(x.value),'W')).join('');
  const curZone = S.state === 'running' ? anZone(anMean(r.slice(-2).map(x=>x.w).filter(v=>v!=null)), a.ftp) : -1;
  $('anStatus').textContent = r.length ? `${S.state === 'running' ? 'Live' : 'Pauset/Ferdig'} · FTP ${a.ftp} W · Maks puls ${S.maxHrSetting} bpm` : 'Ingen øktdata. Start en økt for sanntidsanalyse.';
  const w3 = (() => { const v = r.slice(-3).map(x=>x.w).filter(x=>x!=null); return v.length>=2 ? anMean(v) : null; })();
  const w10 = (() => { const v = r.slice(-10).map(x=>x.w).filter(x=>x!=null); return v.length>=7 ? anMean(v) : null; })();
  const w5 = (() => { const v = r.slice(-5).map(x=>x.w).filter(x=>x!=null); return v.length ? anMean(v) : null; })();
  
  const kjPerHourNow = w5 != null ? w5 * 3.6 : null;
  const kjPerHourAvg = a.elapsed >= 10 ? (a.totalJ / 1000) / (a.elapsed / 3600) : null;

  $('anPowerMetrics').innerHTML = [
    anCell('Nå', fm(lastPt?.w), 'W'),
    anCell('3 s', fm(w3), 'W'),
    anCell('10 s', fm(w10), 'W'),
    anCell('Snitt', fm(a.avgW), 'W'),
    anCell('NP', fm(a.np), 'W'),
    anCell('IF', fm(a.IF, 2)),
    anCell('TSS', fm(a.TSS, 0)),
    anCell('Arbeid', fm(a.totalJ/1000, 0), 'kJ'),
    anCell('kJ/t nå', fm(kjPerHourNow, 0)),
    anCell('Ø kJ/t', fm(kjPerHourAvg, 0))
  ].join('');

  const curHr = lastPt?.hr;
  const pctMaxHrNow = S.maxHrSetting && curHr != null ? (curHr / S.maxHrSetting * 100) : null;
  const pctMaxHrAvg = S.maxHrSetting && a.avgHr != null ? (a.avgHr / S.maxHrSetting * 100) : null;
  const pctMaxHrStr = pctMaxHrNow != null 
    ? `${fm(pctMaxHrNow, 0)}%`
    : (pctMaxHrAvg != null ? `Ø ${fm(pctMaxHrAvg, 0)}%` : '–');

  $('anHrMetrics').innerHTML = [
    anCell('Nå', fm(curHr), 'bpm'),
    anCell('% Maks', pctMaxHrStr),
    anCell('Snitt', fm(a.avgHr), 'bpm'),
    anCell('Maks', fm(a.hrPeak), 'bpm')
  ].join('');

  const curNm = calcNm(lastPt?.w, lastPt?.cad);
  $('anSessMetrics').innerHTML = [
    anCell('Kadens nå', fm(lastPt?.cad), 'rpm'),
    anCell('Ø Kadens', fm(a.avgCad), 'rpm'),
    anCell('Torque nå', fm(curNm, 1), 'Nm'),
    anCell('Ø Torque', fm(a.avgNm, 1), 'Nm'),
    anCell('Tid', anTime(a.elapsed))
  ].join('');

  $('anZones').innerHTML = a.z.map((q, i) => {
    const z = ZONES[i];
    const rng = z.hi === Infinity ? '>150%' : `${z.lo}–${z.hi}%`;
    const lrL = q.lr == null ? null : Math.round(q.lr);
    const lr = lrL == null ? '–' : `${lrL}/${100-lrL}`;
    return `
      <article class="zone-card ${curZone === i ? 'active' : ''}" style="--zc:${z.color}">
        <h3><span>${z.name}</span><small>${rng}</small></h3>
        <div class="zone-stats">
          <div><span>Tid</span><b>${anTime(q.sec)}</b></div>
          <div><span>Arbeid</span><b>${fm(q.j/1000, 0)} kJ</b></div>
          <div><span>Andel</span><b>${fm(q.share, 0)} %</b></div>
          <div><span>Puls</span><b>${anUnit(q.avgHr,0,'bpm')}</b></div>
          <div><span>Kadens</span><b>${anUnit(q.avgCad,0,'rpm')}</b></div>
          <div><span>Torque</span><b>${anUnit(q.avgNm,1,'Nm')}</b></div>
          <div><span>W/bpm</span><b>${fm(q.ef, 2)}</b></div>
          <div><span>L/R %</span><b>${lr}</b></div>
        </div>
      </article>`;
  }).join('');

  $('anTemps').innerHTML =
    anKv('Core (Start/Snitt/Maks)', `${fm(a.core.start,2)} / ${fm(a.core.avg,2)} / ${fm(a.core.max,2)} °C`) +
    anKv('Hud (Start/Snitt/Maks)', `${fm(a.skin.start,1)} / ${fm(a.skin.avg,1)} / ${fm(a.skin.max,1)} °C`) +
    anKv('Core økning / HSI maks', `${a.core.rise!=null?(a.core.rise>0?'+':'')+fm(a.core.rise,2)+' °C':'–'} / ${fm(a.hsi.max,2)}`);

  const lrL1 = Math.round(a.lrLeft*10)/10;
  const lrTot = a.lrN && Number.isFinite(lrL1) ? `${lrL1.toFixed(1)}% / ${(Math.round((100-lrL1)*10)/10).toFixed(1)}%` : 'Ikke tilgjengelig';
  $('anDrift').innerHTML =
    anKv('EF (NP/puls, 1. → 2. halvdel)', `${fm(a.ef1, 2)} → ${fm(a.ef2, 2)}`) +
    anKv('Pw:Hr drift', a.drift != null ? `${fm(a.drift, 1)} %${a.elapsed < 1200 ? ' (foreløpig)' : ''}` : 'Venter på data') +
    anKv('L/R pedalbalanse', lrTot);

  const h1 = a.halfStats[0], h2 = a.halfStats[1];
  $('anHalves').innerHTML =
    anKv('1. halvdel (W / bpm / Nm)', `${fm(h1.w,0)} W · ${fm(h1.hr,0)} bpm · ${fm(h1.nm,1)} Nm`) +
    anKv('2. halvdel (W / bpm / Nm)', `${fm(h2.w,0)} W · ${fm(h2.hr,0)} bpm · ${fm(h2.nm,1)} Nm`);

  $('anRelations').innerHTML =
    anKv('Watt ↔ Puls (r)', fm(a.corrWH, 2)) +
    anKv('Torque ↔ Puls (r)', fm(a.corrNH, 2)) +
    anKv('Watt ↔ Core (r)', fm(a.corrWC, 2)) +
    anKv('Puls ↔ Core (r)', fm(a.corrHC, 2));

  // Tegn HSI-graf
  const c = $('anHsi'), g = c.getContext('2d'), dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth, h = c.clientHeight || 40;
  if (w > 0 && h > 0) {
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const pts = r.filter(x => x.hsi != null);
    if (pts.length > 1) {
      const lo = Math.min(...pts.map(x => x.hsi)), hi = Math.max(...pts.map(x => x.hsi)), span = hi - lo || 1;
      g.strokeStyle = '#19d0e8'; g.lineWidth = 2; g.beginPath();
      pts.forEach((x, i) => {
        const px = i / (pts.length - 1) * (w - 8) + 4;
        const py = h - 6 - (x.hsi - lo) / span * (h - 12);
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      });
      g.stroke();
    } else {
      g.fillStyle = '#a6a6a6'; g.font = '12px "DM Mono", monospace';
      g.fillText('Venter på HSI-data...', 6, h / 2 + 3);
    }
  }
}
