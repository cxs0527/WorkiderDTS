const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 数据管理
  getItems: () => ipcRenderer.invoke('get-items'),
  saveItems: (items) => ipcRenderer.invoke('save-items', items),

  // 添加条目
  addUEItem: () => ipcRenderer.invoke('add-ue-item'),
  addFolderItem: () => ipcRenderer.invoke('add-folder-item'),
  addItemByPath: (filePath) => ipcRenderer.invoke('add-item-by-path', filePath),

  // 启动/打开
  launchItem: (item) => ipcRenderer.invoke('launch-item', item),
  openItemFolder: (itemPath) => ipcRenderer.invoke('open-item-folder', itemPath),

  // 删除
  removeItem: (itemId) => ipcRenderer.invoke('remove-item', itemId),

  // 缩略图
  selectThumbnail: () => ipcRenderer.invoke('select-thumbnail'),
  saveThumbnail: (itemId, sourcePath) => ipcRenderer.invoke('save-thumbnail', itemId, sourcePath),
  getThumbnailPath: (itemId) => ipcRenderer.invoke('get-thumbnail-path', itemId),
  removeThumbnail: (itemId) => ipcRenderer.invoke('remove-thumbnail', itemId),

  // 其他
  openUEEditor: () => ipcRenderer.invoke('open-ue-editor'),
  getItemTypes: () => ipcRenderer.invoke('get-item-types'),

  // 窗口
  windowMinimize: () => ipcRenderer.invoke('window-minimize'),
  windowMaximize: () => ipcRenderer.invoke('window-maximize'),
  windowClose: () => ipcRenderer.invoke('window-close'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
});
