const { app, BrowserWindow, ipcMain, dialog, shell, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

// 数据存储路径
const dataPath = path.join(app.getPath('userData'), 'dts_items.json');
const thumbnailsDir = path.join(app.getPath('userData'), 'thumbnails');

let mainWindow = null;

// 已支持的类型定义
const ITEM_TYPES = {
  ue: { label: 'UE 项目', icon: 'ue', launch: 'editor' },
  folder: { label: '文件夹', icon: 'folder', launch: 'explorer' },
};

function ensureThumbnailsDir() {
  if (!fs.existsSync(thumbnailsDir)) {
    fs.mkdirSync(thumbnailsDir, { recursive: true });
  }
}

function loadItems() {
  try {
    if (fs.existsSync(dataPath)) {
      const data = fs.readFileSync(dataPath, 'utf-8');
      const items = JSON.parse(data);
      // 迁移旧数据
      items.forEach(p => {
        if (!p.type) p.type = 'ue';
        if (!p.group) p.group = '默认';
        if (p.favorite === undefined) p.favorite = false;
      });
      return items;
    }
  } catch (err) {
    console.error('读取数据失败:', err);
  }
  return [];
}

function saveItems(items) {
  try {
    const dir = path.dirname(dataPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dataPath, JSON.stringify(items, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('保存数据失败:', err);
    return false;
  }
}

function generateId() {
  return 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// 获取uproject文件信息
function getUEProjectInfo(uprojectPath) {
  try {
    if (!fs.existsSync(uprojectPath)) return null;
    const content = fs.readFileSync(uprojectPath, 'utf-8');
    const projectData = JSON.parse(content);
    return {
      originalName: path.basename(uprojectPath, '.uproject'),
      engineVersion: projectData.EngineAssociation || '未知',
      projectDir: path.dirname(uprojectPath),
    };
  } catch (err) {
    return null;
  }
}

function findUEEditor() {
  const possiblePaths = [];
  const epicDir = 'C:\\Program Files\\Epic Games';
  if (fs.existsSync(epicDir)) {
    const dirs = fs.readdirSync(epicDir);
    for (const dir of dirs) {
      if (dir.startsWith('UE_')) {
        const editorPath = path.join(epicDir, dir, 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe');
        if (fs.existsSync(editorPath)) possiblePaths.push(editorPath);
      }
    }
  }
  possiblePaths.sort().reverse(); // 最新版本优先
  return possiblePaths;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#1a1a2e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'app.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });
}

// ============ IPC 处理 ============

ipcMain.handle('get-items', () => {
  return loadItems();
});

ipcMain.handle('save-items', (event, items) => {
  return saveItems(items);
});

// 添加 UE 项目
ipcMain.handle('add-ue-item', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择UE工程文件',
    filters: [{ name: 'UE工程文件', extensions: ['uproject'] }],
    properties: ['openFile']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const uproj = result.filePaths[0];
  const info = getUEProjectInfo(uproj);
  if (!info) return { error: '无法读取.uproject文件' };
  return {
    id: generateId(),
    type: 'ue',
    targetPath: uproj,
    displayName: info.originalName,
    originalName: info.originalName,
    meta: { engineVersion: info.engineVersion },
    projectDir: info.projectDir,
    thumbnail: null,
    group: '默认',
    favorite: false,
    addedTime: new Date().toISOString(),
    lastLaunched: null,
    launchCount: 0,
  };
});

// 添加文件夹
ipcMain.handle('add-folder-item', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择文件夹',
    properties: ['openDirectory']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const dirPath = result.filePaths[0];
  const folderName = path.basename(dirPath);
  return {
    id: generateId(),
    type: 'folder',
    targetPath: dirPath,
    displayName: folderName,
    originalName: folderName,
    meta: {},
    projectDir: dirPath,
    thumbnail: null,
    group: '默认',
    favorite: false,
    addedTime: new Date().toISOString(),
    lastLaunched: null,
    launchCount: 0,
  };
});

// 拖拽添加（自动识别类型）
ipcMain.handle('add-item-by-path', async (event, filePath) => {
  try {
    if (!fs.existsSync(filePath)) return { error: '文件不存在' };
    const ext = path.extname(filePath).toLowerCase();
    const stat = fs.statSync(filePath);

    if (stat.isDirectory()) {
      return {
        id: generateId(),
        type: 'folder',
        targetPath: filePath,
        displayName: path.basename(filePath),
        originalName: path.basename(filePath),
        meta: {},
        projectDir: filePath,
        thumbnail: null,
        group: '默认',
        favorite: false,
        addedTime: new Date().toISOString(),
        lastLaunched: null,
        launchCount: 0,
      };
    }

    if (ext === '.uproject') {
      const info = getUEProjectInfo(filePath);
      if (!info) return { error: '无法读取.uproject文件' };
      return {
        id: generateId(),
        type: 'ue',
        targetPath: filePath,
        displayName: info.originalName,
        originalName: info.originalName,
        meta: { engineVersion: info.engineVersion },
        projectDir: info.projectDir,
        thumbnail: null,
        group: '默认',
        favorite: false,
        addedTime: new Date().toISOString(),
        lastLaunched: null,
        launchCount: 0,
      };
    }

    return { error: '不支持的文件类型，请拖入.uproject文件或文件夹' };
  } catch (err) {
    return { error: '无法读取文件' };
  }
});

// 启动/打开项目（根据类型不同行为不同）
ipcMain.handle('launch-item', async (event, item) => {
  try {
    const target = item.targetPath || item.uprojectPath;
    if (!fs.existsSync(target)) {
      return { success: false, error: '目标不存在: ' + target };
    }

    const type = item.type || 'ue';

    if (type === 'folder') {
      shell.openPath(target);
      return { success: true, method: 'explorer' };
    }

    if (type === 'ue') {
      const editors = findUEEditor();
      if (editors.length > 0) {
        const proc = spawn(editors[0], [target], { detached: true, stdio: 'ignore' });
        proc.unref();
        return { success: true, method: editors[0] };
      }
      shell.openPath(target);
      return { success: true, method: '系统默认' };
    }

    // 未来其他类型：默认用系统关联打开
    shell.openPath(target);
    return { success: true, method: '系统默认' };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('open-item-folder', async (event, itemPath) => {
  const dir = fs.statSync(itemPath).isDirectory() ? itemPath : path.dirname(itemPath);
  shell.openPath(dir);
  return true;
});

ipcMain.handle('remove-item', async (event, itemId) => {
  const thumbPath = path.join(thumbnailsDir, `${itemId}.png`);
  if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
  return true;
});

// 缩略图
ipcMain.handle('select-thumbnail', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择缩略图',
    filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp'] }],
    properties: ['openFile']
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('save-thumbnail', async (event, itemId, sourcePath) => {
  try {
    ensureThumbnailsDir();
    const destPath = path.join(thumbnailsDir, `${itemId}.png`);
    fs.copyFileSync(sourcePath, destPath);
    return destPath;
  } catch (err) {
    console.error('保存缩略图失败:', err);
    return null;
  }
});

ipcMain.handle('get-thumbnail-path', async (event, itemId) => {
  const thumbPath = path.join(thumbnailsDir, `${itemId}.png`);
  return fs.existsSync(thumbPath) ? thumbPath : null;
});

ipcMain.handle('remove-thumbnail', async (event, itemId) => {
  const thumbPath = path.join(thumbnailsDir, `${itemId}.png`);
  if (fs.existsSync(thumbPath)) fs.unlinkSync(thumbPath);
  return true;
});

// 打开UE编辑器
ipcMain.handle('open-ue-editor', async () => {
  const editors = findUEEditor();
  if (editors.length > 0) {
    spawn(editors[0], [], { detached: true, stdio: 'ignore' }).unref();
    return { success: true, path: editors[0] };
  }
  return { success: false, error: '未找到UE编辑器' };
});

// 获取支持的类型列表
ipcMain.handle('get-item-types', () => ITEM_TYPES);

// 窗口控制
ipcMain.handle('window-minimize', () => mainWindow.minimize());
ipcMain.handle('window-maximize', () => {
  mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
});
ipcMain.handle('window-close', () => mainWindow.close());

ipcMain.handle('get-app-version', () => app.getVersion());

// ============ 应用就绪 ============
app.whenReady().then(() => {
  protocol.registerFileProtocol('thumb', (request, callback) => {
    const filePath = decodeURIComponent(request.url.replace('thumb://', ''));
    try {
      callback({ path: filePath });
    } catch (err) {
      callback({ error: -2 });
    }
  });
  ensureThumbnailsDir();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
