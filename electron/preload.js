const { contextBridge, ipcRenderer } = require('electron')

const invoke = channel => (...args) => ipcRenderer.invoke(channel, ...args)

contextBridge.exposeInMainWorld('electronApp', {
  loadWorkouts: invoke('workouts:load'),
  intervalsStatus: invoke('intervals:status'),
  intervalsSync: invoke('intervals:sync'),
  intervalsSaveKey: invoke('intervals:save-key'),
  intervalsRemoveKey: invoke('intervals:remove-key'),
  bluetoothRemember: invoke('bluetooth:remember'),
  bluetoothForget: invoke('bluetooth:forget'),
  bluetoothManual: invoke('bluetooth:manual'),
  sessionSave: invoke('session:save'),
  sessionSaveSync: payload => ipcRenderer.sendSync('session:save-sync', payload),
  sessionLoad: invoke('session:load'),
  sessionClear: invoke('session:clear'),
  sessionArchive: invoke('session:archive'),
  sessionList: invoke('session:list'),
  sessionGet: invoke('session:get'),
  sessionReveal: invoke('session:reveal'),
  keepAwake: invoke('power:keep-awake')
})
