// Laster nettsidens skript inn i en isolert kontekst med et minimalt DOM-stubb.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function fakeElement() {
  const store = { textContent: '', value: '', checked: false, hidden: false, open: false, style: {}, dataset: {}, children: [], clientWidth: 0, clientHeight: 0 }
  const classList = { add() {}, remove() {}, toggle() {}, contains: () => false }
  return new Proxy(store, {
    get(target, key) {
      if (key in target) return target[key]
      if (key === 'classList') return classList
      if (key === 'querySelector') return () => fakeElement()
      return () => {}
    }
  })
}

function load(names, extra = {}) {
  const elements = new Map()
  const storage = new Map()
  const calls = []
  const api = new Proxy({}, { get: (_, name) => async (...args) => { calls.push([name, ...args]); return name === 'sessionArchive' ? { fitPath: '/tmp/x.fit' } : null } })
  const clock = { now: 0 }
  const context = {
    console, Intl, TextDecoder, atob, setTimeout, clearTimeout,
    window: { electronApp: api },
    document: {
      body: fakeElement(),
      getElementById: id => elements.get(id) || elements.set(id, fakeElement()).get(id),
      querySelector: () => fakeElement(),
      querySelectorAll: () => [],
      createElement: fakeElement
    },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
    performance: { now: () => clock.now },
    navigator: {},
    ...extra
  }
  vm.createContext(context)
  for (const name of names) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'js', name + '.js'), 'utf8'), context)
  // const-deklarasjoner er ikke egenskaper på konteksten, så de hentes med run().
  return { context, calls, clock, storage, run: code => vm.runInContext(code, context) }
}

const APP = ['metrics', 'core', 'workouts', 'export', 'sensors', 'hr', 'session', 'view', 'analysis', 'library', 'app']

// app.js uten oppstartskallet.
function loadApp() {
  const env = load(APP.slice(0, -1))
  env.run(fs.readFileSync(path.join(__dirname, '..', 'app', 'js', 'app.js'), 'utf8').replace(/\ninit\(\);\s*$/, '\n'))
  return env
}

module.exports = { load, loadApp }
