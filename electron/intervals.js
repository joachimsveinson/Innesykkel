// Intervals.icu: kryptert API-nøkkel, synkronisering og lokal kopi.
const { app, safeStorage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { readJson, writeJson } = require('./storage')

const credentialsFile = () => path.join(app.getPath('userData'), 'intervals-credentials.json')
const cacheFile = () => path.join(app.getPath('userData'), 'intervals-plan-cache.json')

const localDate = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')

function readKey() {
  const saved = readJson(credentialsFile())
  if (!saved?.encryptedKey || !safeStorage.isEncryptionAvailable()) return null
  try { return safeStorage.decryptString(Buffer.from(saved.encryptedKey, 'base64')) } catch { return null }
}

// Lokal kopi uten passerte økter.
function readCache() {
  const data = readJson(cacheFile())
  if (!Array.isArray(data?.events)) return { cachedAt: null, events: [] }
  const today = localDate(new Date())
  return { cachedAt: data.cachedAt || null, events: data.events.filter(event => String(event.start_date_local).slice(0, 10) >= today) }
}

async function fetchEvents(apiKey) {
  const now = new Date()
  const query = new URLSearchParams({
    oldest: localDate(now),
    newest: localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)),
    category: 'WORKOUT', resolve: 'true', ext: 'zwo'
  })
  let response
  try {
    response = await fetch('https://intervals.icu/api/v1/athlete/0/events?' + query, {
      headers: { Authorization: 'Basic ' + Buffer.from('API_KEY:' + apiKey).toString('base64'), Accept: 'application/json' },
      signal: AbortSignal.timeout(12000)
    })
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? 'Tidsavbrudd mot Intervals.icu' : 'Får ikke kontakt med Intervals.icu')
  }
  if (response.status === 401 || response.status === 403) throw new Error('Intervals.icu godtok ikke API-nøkkelen')
  if (!response.ok) throw new Error('Intervals.icu svarte med HTTP ' + response.status)
  const payload = await response.json()
  if (!Array.isArray(payload)) throw new Error('Intervals.icu returnerte et ugyldig kalenderformat')
  const events = payload.filter(item =>
    item && item.id != null &&
    String(item.category || '').toUpperCase() === 'WORKOUT' &&
    typeof item.name === 'string' &&
    typeof item.start_date_local === 'string')
  // En tom kalender er gyldig. Bare uleselige svar skal beholde forrige kopi.
  if (payload.length && !events.length) throw new Error('Intervals.icu returnerte ingen lesbare økter')
  return events
}

function storeEvents(events) {
  const cache = { cachedAt: new Date().toISOString(), events }
  writeJson(cacheFile(), cache)
  return { ok: true, connected: true, ...cache, message: events.length + ' planlagte økter synkronisert' }
}

async function sync() {
  const apiKey = readKey()
  if (!apiKey) return { ok: false, connected: false, ...readCache(), message: 'Intervals.icu er ikke tilkoblet' }
  try {
    return storeEvents(await fetchEvents(apiKey))
  } catch (error) {
    return { ok: false, connected: true, ...readCache(), message: error.message + '. Bruker lokal kopi.' }
  }
}

// Nøkkelen lagres først når Intervals.icu har godtatt den.
async function saveKey(input) {
  const apiKey = String(input || '').trim()
  if (apiKey.length < 12 || apiKey.length > 300) throw new Error('API-nøkkelen ser ikke gyldig ut')
  if (!safeStorage.isEncryptionAvailable()) throw new Error('macOS sikker nøkkellagring er ikke tilgjengelig. Nøkkelen ble ikke lagret.')
  const events = await fetchEvents(apiKey)
  writeJson(credentialsFile(), { encryptedKey: safeStorage.encryptString(apiKey).toString('base64') })
  return storeEvents(events)
}

function removeKey() {
  for (const file of [credentialsFile(), cacheFile()]) fs.rmSync(file, { force: true })
}

module.exports = { status: () => ({ connected: !!readKey(), ...readCache() }), sync, saveKey, removeKey }
