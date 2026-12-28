const { app, BrowserWindow, dialog, ipcMain, nativeImage, powerSaveBlocker, session, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const bluetooth = require('./bluetooth')
const intervals = require('./intervals')
const { sessionStore } = require('./storage')

const root = path.join(__dirname, '..')
let mainWindow = null
let awake = null

const exportDir = () => path.join(app.getPath('documents'), 'Innesykkel')
const sessions = () => sessionStore(app.getPath('userData'), exportDir())

// Skjermen holdes på bare mens en økt pågår.
function keepAwake(on) {
  if (on && awake === null) awake = powerSaveBlocker.start('prevent-display-sleep')
  if (!on && awake !== null) { powerSaveBlocker.stop(awake); awake = null }
}

const fromMainWindow = event => mainWindow && event.sender === mainWindow.webContents

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromMainWindow(event)) throw new Error('Ugyldig forespørsel')
    return fn(...args)
  })
}

function registerIpc() {
  handle('workouts:load', () => JSON.parse(fs.readFileSync(path.join(root, 'app', 'workouts.json'), 'utf8')))
  handle('intervals:status', () => intervals.status())
  handle('intervals:sync', () => intervals.sync())
  handle('intervals:save-key', key => intervals.saveKey(key))
  handle('intervals:remove-key', () => intervals.removeKey())
  handle('bluetooth:remember', (category, device) => bluetooth.remember(category, device))
  handle('bluetooth:forget', category => bluetooth.forget(category))
  handle('bluetooth:manual', category => bluetooth.prepareManual(category))
  handle('session:save', payload => sessions().save(payload))
  handle('session:load', () => sessions().load())
  handle('session:clear', () => sessions().clear())
  handle('session:archive', payload => sessions().archive(payload))
  handle('session:list', () => sessions().list())
  handle('session:get', id => sessions().get(id))
  handle('session:reveal', fitPath => {
    fs.mkdirSync(exportDir(), { recursive: true })
    if (fitPath && path.dirname(path.resolve(fitPath)) === exportDir() && fs.existsSync(fitPath)) shell.showItemInFolder(fitPath)
    else shell.openPath(exportDir())
  })
  handle('power:keep-awake', on => keepAwake(!!on))
  // Synkron variant brukt når vinduet er i ferd med å lukkes.
  ipcMain.on('session:save-sync', (event, payload) => {
    try {
      if (fromMainWindow(event)) sessions().save(payload)
    } catch (error) {
      console.error('Could not save session', error)
    }
    event.returnValue = true
  })
  bluetooth.registerPickerIpc()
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
  const win = mainWindow

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  // Siden ber om å få bli stående mens en økt pågår: spør brukeren.
  win.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Fortsett økten', 'Avslutt'],
      defaultId: 0,
      cancelId: 0,
      message: 'En økt pågår',
      detail: 'Vil du avslutte likevel? Økten er lagret og kan gjenopprettes neste gang.'
    })
    if (choice === 1) event.preventDefault()
  })
  bluetooth.installChooser(win)
  win.loadFile(path.join(root, 'app', 'index.html'))
  win.webContents.once('did-finish-load', () => { bluetooth.autoConnectLoop(win) })

  win.on('closed', () => {
    keepAwake(false)
    mainWindow = null
  })
}

app.whenReady().then(() => {
  app.setName('Innesykkel')

  // Bare Bluetooth er tillatt. Alt annet avvises.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'bluetooth'))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'bluetooth')

  // Pakket app får ikonet fra bygget; dette gjelder bare «npm start».
  if (process.platform === 'darwin' && !app.isPackaged) {
    app.dock.setIcon(nativeImage.createFromPath(path.join(root, 'build', 'icon.icns')))
  }

  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
