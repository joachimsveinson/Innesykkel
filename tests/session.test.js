const test = require('node:test')
const assert = require('node:assert')
const { loadApp } = require('./helpers')

const flush = () => new Promise(resolve => setImmediate(resolve))
const step = (b, pct, free) => ({ d: 60, p: pct, p0: pct, p1: pct, b, free })
const logOf = n => Array.from({ length: n }, (_, i) => ({ e: i, realEl: i, ts: 1798450000000 + i * 1000, w: 150, hr: 120, lap: 1 }))

test('gjenoppretting finner riktig steg og husker ERG gjennom fri giring', () => {
  const { context, run } = loadApp()
  const state = { kind: 'workout', count: 70, el: 70, realEl: 70, scale: 100, erg: false, wasFree: true, ergSaved: true,
    iv: [step(1, 60), step(2, 60, 1), step(3, 90)] }
  context.restore({ state, log: logOf(70) })
  assert.strictEqual(run('S.i'), 1)
  assert.strictEqual(run('S.wasFree'), true)
  run('S.state="running";S.el=120;runStep()')
  assert.strictEqual(run('S.erg'), true)
})

test('ny økt nullstiller skalaen', async () => {
  const { context, run } = loadApp()
  run('S.scale=80')
  await context.newSession()
  assert.strictEqual(run('S.scale'), 100)
})

test('start etter en lagret økt beholder kopien i historikken og starter tomt', async () => {
  const { context, run, calls } = loadApp()
  run('S.kind="free";S.state="done";S.archived=true;S.log=[{}]')
  await context.start()
  assert.strictEqual(run('S.state'), 'running')
  assert.strictEqual(run('S.log.length'), 0)
  assert.ok(calls.some(([name]) => name === 'sessionClear'))
})

test('lagringen sender bare nye målinger', async () => {
  const { context, run, calls } = loadApp()
  run('S.kind="free";S.state="running";S.log=[{e:0},{e:1}]')
  context.save()
  run('S.log.push({e:2})')
  context.save()
  await flush()
  const saves = calls.filter(([name]) => name === 'sessionSave').map(([, p]) => [p.from, p.records.length, p.state.count])
  assert.strictEqual(JSON.stringify(saves), '[[0,2,2],[2,1,3]]')
})

test('skjermen holdes våken bare mens en økt pågår', () => {
  const { context, run, calls } = loadApp()
  run('S.state="running"'); context.ui()
  run('S.state="paused"'); context.ui()
  run('S.state="done"'); context.ui()
  assert.strictEqual(JSON.stringify(calls.filter(([n]) => n === 'keepAwake').map(([, on]) => on)), '[true,false]')
})

test('autopause etter fem sekunder uten tråkk, og fortsetter ved tråkk', async () => {
  const { context, run, clock } = loadApp()
  run('S.kind="free";S.state="running";S.clockLast=0;S.clockWall=Date.now();D.trainer.ok=true;D.trainer.fieldTimes={cad:Date.now(),w:Date.now()};D.trainer.cad=0;D.trainer.w=0')
  for (clock.now = 200; clock.now <= 5600; clock.now += 200) context.tick()
  assert.strictEqual(run('S.state'), 'paused')
  assert.strictEqual(run('S.autoPaused'), true)
  run('D.trainer.cad=80;D.trainer.w=150;D.trainer.fieldTimes={cad:Date.now(),w:Date.now()}')
  context.tick()
  await flush()
  assert.strictEqual(run('S.state'), 'running')
})

test('puls under 30 regnes som ingen data', () => {
  const { run } = loadApp()
  run('receive(D.hr,{getUint8:i=>[0,0][i]});D.hr.ok=true')
  assert.strictEqual(run('fresh("hr","hr")'), null)
  run('receive(D.hr,{getUint8:i=>[0,128][i]})')
  assert.strictEqual(run('fresh("hr","hr")'), 128)
})

test('puls-ERG senker watten når pulsen er over taket', () => {
  const { context, run } = loadApp()
  run('S.kind="hr";HC.warm=0;HC.wp=70;D.hr.ok=true')
  for (let second = 0; second < 30; second++) {
    run(`S.realEl=${second};D.hr.hr=140;D.hr.fieldTimes={hr:Date.now()-(30-${second})}`)
    context.hrTick(true, 140)
  }
  assert.ok(run('S.hrW') < run('S.ftp*HC.wp/100'))
})

test('puls-ERG kutter ikke videre før pulsen har rukket å svare', () => {
  const { context, run } = loadApp()
  run('S.kind="hr";S.ftp=310;Object.assign(HC,{cap:130,band:5,lo:58,hi:70,warm:0,wp:66});D.hr.ok=true')
  const reasons = []
  const feed = (from, to, hr) => {
    for (let second = from; second < to; second++) {
      run(`S.realEl=${second};D.hr.hr=${hr};D.hr.fieldTimes={hr:Date.now()-(${to}-${second})}`)
      context.hrTick(true, hr)
      reasons.push(run('S.hrReason'))
    }
  }
  feed(0, 30, 127)
  const before = run('S.hrW')
  feed(30, 60, 133)
  const cut = before - run('S.hrW')
  assert.ok(cut >= 10 && cut <= 17, `kuttet ${cut} W`)
  assert.ok(reasons.includes(10))
  run('S.state="running"')
  assert.match(run('hrHeadline(Math.round(S.hrW))'), /pulsen synker|Senker watten/)
  feed(60, 75, 137)
  assert.ok(before - run('S.hrW') > cut, 'høyere puls skal gi mer kutt')
})

test('puls-ERG gir ikke nytt kuttrom midt i samme episode', () => {
  const { context, run } = loadApp()
  run('S.kind="hr";S.ftp=310;Object.assign(HC,{cap:130,band:5,lo:58,hi:70,warm:0,wp:66});D.hr.ok=true')
  const feed = (from, to, hr) => {
    for (let second = from; second < to; second++) {
      run(`S.realEl=${second};D.hr.hr=${hr};D.hr.fieldTimes={hr:Date.now()-(${to}-${second})}`)
      context.hrTick(true, hr)
    }
    return run('S.hrW')
  }
  feed(0, 30, 127)
  const first = feed(30, 60, 133)
  assert.strictEqual(feed(60, 110, 133), first, 'samme episode etter 60 s')
  assert.ok(feed(110, 160, 133) < first, 'fortsatt høy puls etter 90 s gir nytt rom')
  feed(160, 220, 127)
  assert.strictEqual(run('S.hrCut'), null, 'tilbake i båndet nullstiller')
})

test('puls-ERG kan rampe opp i oppvarmingen', () => {
  const { context, run } = loadApp()
  run('S.kind="hr";S.ftp=300;Object.assign(HC,{lo:56,hi:72,warm:10,wp:50,ramp:true,wp2:60});D.hr.ok=true')
  const at = second => { run(`S.realEl=${second}`); context.hrTick(true, 110); return run('S.tgt') }
  assert.strictEqual(at(0), 150)
  assert.strictEqual(at(300), 165)
  context.fx(5)
  assert.strictEqual(at(450), 177.5)
  assert.strictEqual(at(600), 185)
  assert.strictEqual(run('S.hrPhase'), 'reg')
  run('HC.ramp=false;S.hrPhase="warm";S.warmAdj=0;S.realEl=300')
  context.hrTick(true, 110)
  assert.strictEqual(run('S.tgt'), 150)
})
