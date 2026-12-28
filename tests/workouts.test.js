const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const { load } = require('./helpers')

const { context } = load(['workouts'], { clamp: (x, a, b) => Math.min(b, Math.max(a, x)) })
const parse = (text, ftp = 300) => context.parsePresetDescription(text, ftp)
const seconds = steps => steps.reduce((sum, x) => sum + x.d, 0)

test('alle øktene i biblioteket kan tolkes uten ukjente linjer', () => {
  const { workouts } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'workouts.json')))
  for (const workout of workouts) {
    const steps = parse(workout.description_raw)
    assert.ok(seconds(steps) > 0, workout.name)
    assert.deepStrictEqual([...steps.skipped], [], workout.name)
  }
})

test('timer, minutter uten s og watt', () => {
  assert.strictEqual(seconds(parse('- 1h 65%')), 3600)
  assert.strictEqual(seconds(parse('- 1h30m 65%')), 5400)
  assert.strictEqual(seconds(parse('- 4m30 60%')), 270)
  assert.strictEqual(seconds(parse('- 4m30s 60%')), 270)
  assert.strictEqual(seconds(parse('-157 til 165 i HR 12m 90%')), 720)
  const [step] = parse('- 10m 210w')
  assert.strictEqual(step.p, 70)
  assert.ok(!step.free)
})

test('gjentak og linjer som ikke forstås', () => {
  assert.strictEqual(seconds(parse('3x\n- 8m 90%\n- 2m 50%')), 1800)
  assert.deepStrictEqual([...parse('- 5m 50%\n- spinn lett til slutt').skipped], ['- spinn lett til slutt'])
})
