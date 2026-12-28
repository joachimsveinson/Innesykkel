// Lokal lagring: atomisk JSON, pågående økt og historikk.
const fs = require('node:fs')
const path = require('node:path')

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file + '.tmp', data, { mode: 0o600 })
  fs.renameSync(file + '.tmp', file)
}

const writeJson = (file, value) => writeFileAtomic(file, JSON.stringify(value))

// Pågående økt: målingene legges til fortløpende (én per linje), øvrig tilstand skrives atomisk.
function sessionStore(dataDir, exportDir) {
  const logFile = path.join(dataDir, 'active-session.jsonl')
  const stateFile = path.join(dataDir, 'active-session.json')
  const historyDir = path.join(dataDir, 'sessions')
  const validId = id => /^\d{1,16}$/.test(String(id))

  return {
    save({ from, records, state }) {
      fs.mkdirSync(dataDir, { recursive: true })
      const lines = records.map(record => JSON.stringify(record) + '\n').join('')
      if (from === 0) writeFileAtomic(logFile, lines)
      else fs.appendFileSync(logFile, lines)
      writeJson(stateFile, state)
    },

    load() {
      const state = readJson(stateFile)
      if (!state) return null
      const log = []
      let text = ''
      try { text = fs.readFileSync(logFile, 'utf8') } catch { return null }
      for (const line of text.split('\n')) {
        if (log.length >= state.count || !line) break
        try { log.push(JSON.parse(line)) } catch { break }
      }
      return { state, log }
    },

    clear() {
      for (const file of [stateFile, logFile]) fs.rmSync(file, { force: true })
    },

    // Ferdig økt: full kopi og sammendrag i historikken, FIT-fil i eksportmappen.
    archive({ session, summary, stem, fit }) {
      if (!validId(session.id)) throw new Error('Ugyldig økt-id')
      const previous = readJson(path.join(historyDir, session.id + '.summary.json'))
      let fitPath = previous?.fitPath
      if (!fitPath) {
        const safe = String(stem).replace(/[^\w-]/g, '_')
        fitPath = path.join(exportDir, safe + '.fit')
        for (let i = 2; fs.existsSync(fitPath); i++) fitPath = path.join(exportDir, `${safe}_${i}.fit`)
      }
      writeFileAtomic(fitPath, Buffer.from(fit))
      writeJson(path.join(historyDir, session.id + '.json'), session)
      writeJson(path.join(historyDir, session.id + '.summary.json'), { ...summary, id: session.id, fitPath })
      return { fitPath }
    },

    list() {
      let names = []
      try { names = fs.readdirSync(historyDir) } catch { return [] }
      return names
        .filter(name => name.endsWith('.summary.json'))
        .map(name => readJson(path.join(historyDir, name)))
        .filter(Boolean)
        .sort((a, b) => Number(b.id) - Number(a.id))
    },

    get(id) {
      if (!validId(id)) return null
      const session = readJson(path.join(historyDir, id + '.json'))
      if (!session) return null
      return { session, fitPath: readJson(path.join(historyDir, id + '.summary.json'))?.fitPath || null }
    }
  }
}

module.exports = { readJson, writeJson, sessionStore }
