const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { sessionStore } = require('../electron/storage')

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'innesykkel-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return { dir, store: sessionStore(path.join(dir, 'data'), path.join(dir, 'export')) }
}

test('pågående økt skrives fortløpende og tåler en avbrutt linje', t => {
  const { dir, store } = setup(t)
  store.save({ from: 0, records: [{ e: 0 }, { e: 1 }], state: { count: 2 } })
  store.save({ from: 2, records: [{ e: 2 }], state: { count: 3 } })
  fs.appendFileSync(path.join(dir, 'data', 'active-session.jsonl'), '{"e":')
  assert.deepStrictEqual(store.load().log.map(x => x.e), [0, 1, 2])
  store.clear()
  assert.strictEqual(store.load(), null)
})

test('arkivering lager FIT og historikk uten å overskrive andre økter', t => {
  const { store } = setup(t)
  const archive = id => store.archive({ session: { id, log: [] }, summary: { sec: 1 }, stem: 'okt_1', fit: new Uint8Array([1]) })
  const first = archive(1), second = archive(2)
  assert.notStrictEqual(first.fitPath, second.fitPath)
  assert.strictEqual(archive(1).fitPath, first.fitPath)
  assert.deepStrictEqual(store.list().map(x => x.id), [2, 1])
  assert.strictEqual(store.get(1).fitPath, first.fitPath)
  assert.strictEqual(store.get('../x'), null)
})
