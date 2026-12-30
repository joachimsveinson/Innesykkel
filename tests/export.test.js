const test = require('node:test')
const assert = require('node:assert')
const { load } = require('./helpers')

const { context, run } = load(['metrics', 'export'], { avg: a => a.filter(x => x != null).reduce((s, x, _, all) => s + x / all.length, 0) })

// 100 målinger med 60 sekunders pause midtveis.
const log = Array.from({ length: 100 }, (_, i) => ({ e: i, realEl: i, ts: 1798450000000 + i * 1000 + (i >= 50 ? 60000 : 0), w: 200, hr: 130, cad: 90, spd: 36, lap: 1 }))
const session = { log, realEl: 99, ftp: 300, sensors: [] }

// Minimal FIT-leser: returnerer alle datameldinger som {global, felt}.
function decode(bytes) {
  const definitions = {}, messages = []
  let p = 14
  while (p < bytes.length - 2) {
    const header = bytes[p++], local = header & 15
    if (header & 0x40) {
      p += 2
      const global = bytes[p] | bytes[p + 1] << 8
      p += 2
      const fields = []
      for (let n = bytes[p++]; n--; p += 3) fields.push([bytes[p], bytes[p + 1]])
      let extra = 0
      if (header & 32) for (let n = bytes[p++]; n--; p += 3) extra += bytes[p + 1]
      definitions[local] = { global, fields, extra }
    } else {
      const d = definitions[local], values = {}
      for (const [number, size] of d.fields) {
        values[number] = [...bytes.slice(p, p + size)].reduce((v, b, i) => v + b * 256 ** i, 0)
        p += size
      }
      p += d.extra
      messages.push({ global: d.global, values })
    }
  }
  assert.strictEqual(p, bytes.length - 2)
  return messages
}

test('FIT har gyldig CRC og registrerer pausen', () => {
  const bytes = context.buildFit(session, { serial: 1 })
  assert.strictEqual(context.fitCrc(bytes), 0)
  const messages = decode(bytes)
  assert.strictEqual(messages.filter(m => m.global === 20).length, 100)
  // hendelsestype: 0 = start, 1 = stopp, 4 = stopp alt
  assert.deepStrictEqual(messages.filter(m => m.global === 21).map(m => m.values[1]), [0, 1, 0, 4])
})

test('TCX har kalorier og distanse per punkt', () => {
  const xml = context.buildTcx(session)
  assert.strictEqual((xml.match(/<Calories>/g) || []).length, 1)
  assert.strictEqual((xml.match(/<Trackpoint><Time>[^<]+<\/Time><DistanceMeters>/g) || []).length, 100)
  assert.match(xml, /<Calories>20<\/Calories>/)
})

test('CSV har en rad per måling', () => {
  assert.strictEqual(context.buildCsv(session).split('\n').length, 101)
})

test('beste innsats og totaler', () => {
  assert.strictEqual(context.anBestEfforts(log)[1].value, 200)
  const a = run('summaryOf')(session)
  assert.strictEqual(a.avgW, 200)
  assert.strictEqual(Math.round(a.np), 200)
})
