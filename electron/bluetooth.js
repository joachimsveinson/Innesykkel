// Web Bluetooth: enhetsvelger, huskede sensorer og stille automatisk tilkobling.
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const { readJson, writeJson } = require('./storage')

const CATEGORIES = ['trainer', 'hr', 'power', 'core']
const SILENT_SCAN_MS = 8000
const RETRY_MIN_MS = 8000
const RETRY_MAX_MS = 60000

const rememberedFile = () => path.join(app.getPath('userData'), 'bluetooth-devices.json')

function remembered() {
  const saved = readJson(rememberedFile(), {})
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

function remember(category, device) {
  const id = String(device?.id || '').slice(0, 512)
  const name = String(device?.name || '').trim().slice(0, 200)
  if (CATEGORIES.includes(category) && id && name) writeJson(rememberedFile(), { ...remembered(), [category]: { id, name } })
}

function forget(category) {
  const saved = remembered()
  delete saved[category]
  writeJson(rememberedFile(), saved)
}

let request = null         // pågående valg: {callback, devices, picker, preferred, silent, timer}
let silentCategory = null  // satt mens en automatisk tilkobling venter på første skanneresultat
let pickerCategory = null

function finish(current, deviceId = '') {
  if (!current || request !== current) return
  request = null
  clearTimeout(current.timer)
  try { current.callback(deviceId) } catch (error) { console.error('Could not finish Bluetooth selection', error) }
  if (current.picker && !current.picker.isDestroyed()) current.picker.close()
}

// Sist brukte enhet gjenkjennes på id, ellers på entydig navn.
// (Id-en fra nettsiden er ikke den samme som Electrons egen enhets-id.)
function preferredDevice(current) {
  const { preferred, devices } = current
  if (!preferred) return null
  const sameName = value => String(value || '').trim().toLocaleLowerCase()
  const byId = devices.find(device => device.deviceId === preferred.id)
  if (byId) return byId
  const matches = devices.filter(device => sameName(device.deviceName) === sameName(preferred.name))
  return matches.length === 1 ? matches[0] : null
}

function update(current, devices) {
  current.devices = (devices || []).filter(device => device.deviceId)
  const preferred = preferredDevice(current)
  if (current.silent) {
    if (preferred) finish(current, preferred.deviceId)
    return
  }
  if (current.picker.isDestroyed() || current.picker.webContents.isLoading()) return
  const list = current.devices.map(device => ({
    id: device.deviceId,
    name: device.deviceName || 'Bluetooth-enhet uten navn',
    preferred: device === preferred
  }))
  list.sort((a, b) => b.preferred - a.preferred)
  current.picker.webContents.send('bluetooth-picker:update', { devices: list })
}

function openPicker(parent, callback) {
  const picker = new BrowserWindow({
    width: 440, height: 520, minWidth: 360, minHeight: 360,
    title: 'Velg Bluetooth-enhet', parent, modal: true, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'picker-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  const current = { callback, devices: [], picker, preferred: remembered()[pickerCategory] || null, silent: false }
  pickerCategory = null
  picker.on('closed', () => finish(current))
  picker.loadFile(path.join(__dirname, 'bluetooth-picker.html'))
    .then(() => { if (request === current) update(current, current.devices) })
    .catch(error => { console.error('Could not open Bluetooth picker', error); finish(current) })
  return current
}

function installChooser(win) {
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault()
    if (!request && silentCategory) {
      const current = { callback, devices: [], picker: null, preferred: remembered()[silentCategory] || null, silent: true }
      current.timer = setTimeout(() => finish(current), SILENT_SCAN_MS)
      request = current
      silentCategory = null
    } else if (!request) {
      request = openPicker(win, callback)
    } else {
      // Electron sender hendelsen flere ganger under samme søk.
      request.callback = callback
    }
    update(request, devices)
  })
}

// Prøver huskede sensorer i bakgrunnen, med økende pause når ingenting dukker opp.
async function autoConnectLoop(win) {
  let delay = RETRY_MIN_MS
  while (!win.isDestroyed()) {
    const saved = remembered()
    let connected = false
    for (const category of CATEGORIES) {
      if (win.isDestroyed()) return
      if (!saved[category]) continue
      try {
        if (!await win.webContents.executeJavaScript(`canAutoConnect('${category}')`)) continue
        silentCategory = category
        // Andre argument får Chromium til å regne kallet som en brukerhandling.
        connected = await win.webContents.executeJavaScript(`pair('${category}',{silent:true})`, true) || connected
      } catch (error) {
        console.warn('Automatic Bluetooth connection failed', category, error.message)
      }
      silentCategory = null
    }
    delay = connected ? RETRY_MIN_MS : Math.min(RETRY_MAX_MS, delay * 1.5)
    await new Promise(resolve => setTimeout(resolve, delay))
  }
}

// Brukeren trykker på en sensorknapp: avbryt eventuelt stille søk først.
function prepareManual(category) {
  silentCategory = null
  if (request?.silent) finish(request)
  pickerCategory = CATEGORIES.includes(category) ? category : null
}

function registerPickerIpc() {
  const fromPicker = event => request?.picker && event.sender === request.picker.webContents
  ipcMain.on('bluetooth-picker:select', (event, deviceId) => {
    if (fromPicker(event) && request.devices.some(device => device.deviceId === deviceId)) finish(request, deviceId)
  })
  ipcMain.on('bluetooth-picker:cancel', event => { if (fromPicker(event)) finish(request) })
}

module.exports = { remember, forget, prepareManual, installChooser, autoConnectLoop, registerPickerIpc }
