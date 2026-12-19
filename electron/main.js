const { app, BrowserWindow, ipcMain, nativeImage, powerSaveBlocker, session } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
 
let mainWindow
 
const { safeStorage } = require('electron')
 
function intervalsPaths() {
  const dir = app.getPath('userData')
  return {
    credentials: path.join(dir, 'intervals-credentials.json'),
    cache: path.join(dir, 'intervals-plan-cache.json'),
    bluetooth: path.join(dir, 'bluetooth-devices.json')
  }
}
 
const BLUETOOTH_CATEGORIES = new Set(['trainer', 'power', 'hr', 'core'])
let bluetoothPickerCategory = null
 
async function readRememberedBluetoothSensors() {
  try {
    const saved = JSON.parse(await fs.promises.readFile(intervalsPaths().bluetooth, 'utf8'))
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch {
    return {}
  }
}
 
let bluetoothWriteQueue = Promise.resolve()
 
function writeRememberedBluetoothSensor(category, device) {
  const operation = bluetoothWriteQueue.then(async () => {
    if (!BLUETOOTH_CATEGORIES.has(category) || !device || typeof device !== 'object') return
    const id = String(device.id || '').slice(0, 512)
    const name = String(device.name || '').trim().slice(0, 200)
    if (!id || !name) return
    const saved = await readRememberedBluetoothSensors()
    saved[category] = { id, name }
    const file = intervalsPaths().bluetooth
    const temp = file + '.tmp'
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(temp, JSON.stringify(saved), { mode: 0o600 })
    await fs.promises.rename(temp, file)
  })
  bluetoothWriteQueue = operation.catch(() => {})
  return operation
}
 
async function readIntervalsCredentials() {
  const file = intervalsPaths().credentials
  try {
    const saved = JSON.parse(await fs.promises.readFile(file, 'utf8'))
    if (!saved || !saved.encryptedKey || !safeStorage.isEncryptionAvailable()) return null
    return { apiKey: safeStorage.decryptString(Buffer.from(saved.encryptedKey, 'base64')) }
  } catch {
    return null
  }
}
 
async function readIntervalsCache() {
  try {
    const data = JSON.parse(await fs.promises.readFile(intervalsPaths().cache, 'utf8'))
    if (!data || !Array.isArray(data.events)) return null
    return data
  } catch {
    return null
  }
}
 
async function writeIntervalsCache(data) {
  const file = intervalsPaths().cache
  const temp = file + '.tmp'
  await fs.promises.writeFile(temp, JSON.stringify(data), { mode: 0o600 })
  await fs.promises.rename(temp, file)
}
 
function checkMainSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('Ugyldig forespørsel til Intervals.icu')
  }
}
 
ipcMain.handle('intervals:status', async event => {
  checkMainSender(event)
  const credentials = await readIntervalsCredentials()
  const cache = await readIntervalsCache()
  return {
    connected: !!credentials,
    cachedAt: cache?.cachedAt || null,
    events: cache?.events || []
  }
})
 
ipcMain.handle('intervals:save-credentials', async (event, input) => {
  checkMainSender(event)
  const apiKey = String(input?.apiKey || '').trim()
  if (apiKey.length < 12 || apiKey.length > 300) throw new Error('API-nøkkelen ser ikke gyldig ut')
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('macOS sikker nøkkellagring er ikke tilgjengelig. Nøkkelen ble ikke lagret.')
  }
  const encryptedKey = safeStorage.encryptString(apiKey).toString('base64')
  const file = intervalsPaths().credentials
  const temp = file + '.tmp'
  await fs.promises.writeFile(temp, JSON.stringify({ encryptedKey }), { mode: 0o600 })
  await fs.promises.rename(temp, file)
  return { connected: true }
})
 
ipcMain.handle('intervals:sync', async event => {
  checkMainSender(event)
  const credentials = await readIntervalsCredentials()
  const cache = await readIntervalsCache()
  if (!credentials) return { ok: false, connected: false, cachedAt: cache?.cachedAt || null, events: cache?.events || [], message: 'Intervals.icu er ikke tilkoblet' }
 
  const now = new Date()
  const localDate = date => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
  const oldest = localDate(now)
  const newest = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7))
  const query = new URLSearchParams({ oldest, newest, category: 'WORKOUT', resolve: 'true', ext: 'zwo' })
  const auth = Buffer.from('API_KEY:' + credentials.apiKey, 'utf8').toString('base64')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
 
  try {
    const response = await fetch('https://intervals.icu/api/v1/athlete/0/events?' + query.toString(), {
      method: 'GET',
      headers: { Authorization: 'Basic ' + auth, Accept: 'application/json' },
      signal: controller.signal
    })
    if (!response.ok) throw new Error('Intervals.icu svarte med HTTP ' + response.status)
    const payload = await response.json()
    if (!Array.isArray(payload)) throw new Error('Intervals.icu returnerte et ugyldig kalenderformat')
    const events = payload.filter(item =>
      item && item.id != null &&
      String(item.category || '').toUpperCase() === 'WORKOUT' &&
      typeof item.name === 'string' &&
      typeof item.start_date_local === 'string'
    )
    // An empty or malformed result must not erase a previously useful local plan.
    if (events.length === 0 && cache?.events?.length) {
      return {
        ok: false,
        connected: true,
        cachedAt: cache.cachedAt || null,
        events: cache.events,
        message: 'Intervals.icu returnerte ingen gyldige økter. Beholder forrige lokale kopi.'
      }
    }
    const result = { cachedAt: new Date().toISOString(), oldest, newest, events }
    await writeIntervalsCache(result)
    return { ok: true, connected: true, ...result, message: events.length + ' planlagte økter synkronisert' }
  } catch (error) {
    return {
      ok: false,
      connected: true,
      cachedAt: cache?.cachedAt || null,
      events: cache?.events || [],
      message: error.name === 'AbortError' ? 'Tidsavbrudd mot Intervals.icu. Bruker lokal kopi.' : (error.message || 'Synkronisering feilet') + '. Bruker lokal kopi.'
    }
  } finally {
    clearTimeout(timeout)
  }
})
 
ipcMain.handle('bluetooth:remembered', async event => {
  checkMainSender(event)
  return readRememberedBluetoothSensors()
})
 
ipcMain.handle('bluetooth:remember', async (event, input) => {
  checkMainSender(event)
  await writeRememberedBluetoothSensor(input?.category, input?.device)
  return { ok: true }
})
 
ipcMain.handle('bluetooth:picker-category', async (event, category) => {
  checkMainSender(event)
  bluetoothPickerCategory = BLUETOOTH_CATEGORIES.has(category) ? category : null
  return { ok: true }
})
 
let activeBluetoothRequest = null
let silentAutoCategory = null
const pauseMs = ms => new Promise(resolve => setTimeout(resolve, ms))
 
function finishBluetoothRequest(request, deviceId = '') {
  if (!request || activeBluetoothRequest !== request) return
  activeBluetoothRequest = null
  if (request.timer) clearTimeout(request.timer)
  try {
    request.callback(deviceId)
  } catch (error) {
    console.error('Could not finish Bluetooth selection', error)
  }
  if (request.picker && !request.picker.isDestroyed()) {
    request.picker.close()
  }
}
 
function updateBluetoothPicker(request, devices) {
  request.devices = (devices || []).filter(device => device.deviceId)
  // The user has already chosen this sensor category in the main window.
  // Reuse the exact previously approved device without showing another picker.
  // The saved id comes from the web page (Web Bluetooth id) and differs from
  // Electron's native deviceId, so match by id first and then by unique name.
  const sameName = value => String(value || '').trim().toLocaleLowerCase()
  let rememberedDevice = null
  if (request.preferred) {
    rememberedDevice = request.preferred.id && request.devices.find(device => device.deviceId === request.preferred.id)
    if (!rememberedDevice && request.preferred.name) {
      const matches = request.devices.filter(device => sameName(device.deviceName) === sameName(request.preferred.name))
      if (matches.length === 1) rememberedDevice = matches[0]
    }
  }
  if (rememberedDevice && request.pickerReady && !request.autoSelected) {
    request.autoSelected = true
    finishBluetoothRequest(request, rememberedDevice.deviceId)
    return
  }
  if (request.picker && !request.picker.isDestroyed() && request.picker.webContents.isLoading() === false) {
    request.picker.webContents.send('bluetooth-picker:update', {
      devices: request.devices.map((device, index) => ({
        id: device.deviceId,
        name: device.deviceName || 'Bluetooth-enhet uten navn',
        preferred: !!request.preferred && (
          (request.preferred.id && request.preferred.id === device.deviceId) ||
          (request.preferred.name && request.preferred.name.toLocaleLowerCase() === String(device.deviceName || '').toLocaleLowerCase())
        ),
        index: index + 1
      })),
      preferredName: request.preferred?.name || null
    })
  }
}
 
function installBluetoothDevicePicker(win) {
  win.webContents.on('select-bluetooth-device', async (event, devices, callback) => {
    event.preventDefault()
 
    let request = activeBluetoothRequest
    if (!request && silentAutoCategory) {
      // Automatic connection at startup: no picker window. Pick the remembered
      // sensor when it appears, and give up quietly after 8 seconds.
      request = { callback, devices: [], picker: null, category: silentAutoCategory, preferred: null, pickerReady: true, silent: true }
      silentAutoCategory = null
      activeBluetoothRequest = request
      request.timer = setTimeout(() => finishBluetoothRequest(request, ''), 8000)
      const remembered = await readRememberedBluetoothSensors()
      request.preferred = remembered[request.category] || null
    }
    if (!request) {
      const picker = new BrowserWindow({
        width: 440,
        height: 520,
        minWidth: 360,
        minHeight: 360,
        title: 'Velg Bluetooth-enhet',
        parent: win,
        modal: true,
        resizable: true,
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, 'picker-preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      })
 
      request = {
        callback,
        devices: [],
        picker,
        category: bluetoothPickerCategory,
        preferred: null
      }
      bluetoothPickerCategory = null
      activeBluetoothRequest = request
 
      picker.on('closed', () => {
        if (activeBluetoothRequest === request) {
          finishBluetoothRequest(request, '')
        }
      })
 
      const remembered = await readRememberedBluetoothSensors()
      if (activeBluetoothRequest !== request) return
      request.preferred = remembered[request.category] || null
      updateBluetoothPicker(request, devices)
 
      picker.loadFile(path.join(__dirname, 'bluetooth-picker.html')).then(() => {
        if (activeBluetoothRequest === request && !picker.isDestroyed()) {
          request.pickerReady = true
          updateBluetoothPicker(request, request.devices)
        }
      }).catch(error => {
        console.error('Could not open Bluetooth picker', error)
        finishBluetoothRequest(request, '')
      })
    } else {
      // Electron can emit this event more than once during the same scan.
      // Keep the latest callback and refresh the available device list.
      request.callback = callback
    }
 
    updateBluetoothPicker(request, devices)
  })
}
 
ipcMain.handle('workouts:load', async event => {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('Ugyldig forespørsel om øktbiblioteket')
  }
  const workoutsPath = path.join(app.getAppPath(), 'workouts.json')
  const contents = await fs.promises.readFile(workoutsPath, 'utf8')
  return JSON.parse(contents)
})
 
ipcMain.on('bluetooth-picker:select', (event, deviceId) => {
  const request = activeBluetoothRequest
  if (!request || !request.picker || event.sender !== request.picker.webContents) return
  const selected = request.devices.find(device => device.deviceId === deviceId)
  if (selected) finishBluetoothRequest(request, selected.deviceId)
})
 
ipcMain.on('bluetooth-picker:cancel', event => {
  const request = activeBluetoothRequest
  if (!request || !request.picker || event.sender !== request.picker.webContents) return
  finishBluetoothRequest(request, '')
})
 
async function autoConnectLoop(win) {
  const order = ['trainer', 'hr', 'power', 'core']
  while (!win.isDestroyed()) {
    const remembered = await readRememberedBluetoothSensors()
    for (const k of order) {
      if (win.isDestroyed()) return
      if (!remembered[k]) continue
      let busy = true
      try {
        busy = await win.webContents.executeJavaScript(
          `(()=>{const c=D['${k}'];return !!(BT_PAIRING||c.ok||c.dev||c.manual||c.retrying)})()`
        )
      } catch { busy = true }
      if (busy) continue
      silentAutoCategory = k
      try {
        // The second argument makes Chromium treat the call as a user gesture.
        await win.webContents.executeJavaScript(`pair('${k}',{silent:true})`, true)
      } catch (error) {
        console.warn('Automatic Bluetooth connection failed', k, error)
      }
      silentAutoCategory = null
    }
    await pauseMs(8000)
  }
}
 
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 900,
    minHeight: 650,
    title: 'Innesykkel',
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  })
 
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', event => event.preventDefault())
  installBluetoothDevicePicker(mainWindow)
  mainWindow.loadFile(path.join(__dirname, '..', 'index.html'))
  mainWindow.webContents.once('did-finish-load', () => { autoConnectLoop(mainWindow) })
 
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}
 
app.whenReady().then(() => {
  powerSaveBlocker.start('prevent-display-sleep')
  app.setName('Innesykkel')
 
  // Allow only Bluetooth for the app window. Deny all other permission requests.
  const allowed = new Set(['bluetooth'])
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed.has(permission)))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission))
 
  if (process.platform === 'darwin') {
    const iconPath = path.join(__dirname, '..', 'assets', 'innesykkel.icns')
    if (fs.existsSync(iconPath)) {
      app.dock.setIcon(nativeImage.createFromPath(iconPath))
    }
  }
 
  createWindow()
 
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})
 
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
