// ============ DTS 工作流 - 渲染进程 ============

// 类型定义（前端的图标/颜色/显示名）
const TYPE_CONFIG = {
  ue: { label: 'UE项目', icon: 'ue', color: '#6366f1', bg: '#6366f120' },
  folder: { label: '文件夹', icon: 'folder', color: '#22c55e', bg: '#22c55e20' },
};

// 换肤配置
const THEME_CONFIG = {
  purple: '深紫', dark: '暗黑', ocean: '海洋', forest: '森林', warm: '暖橙', light: '浅色',
};
const DEFAULT_THEME = 'purple';

// 状态
let items = [];
let groups = ['默认'];
let groupColors = { '默认': '#6366f1' };
let currentEditItem = null;
let currentEditGroup = null;
let selectedGroupColor = '#6366f1';
let searchQuery = '';
let currentGroup = '全部';
let currentType = '全部';   // 当前选中的类型筛选
let currentView = 'grid';
let cardSize = 'medium';
let sortBy = 'default';
let currentTheme = DEFAULT_THEME;

// DOM
const itemsContainer = document.getElementById('items-container');
const emptyState = document.getElementById('empty-state');
const noResults = document.getElementById('no-results');
const searchInput = document.getElementById('search-input');
const modalOverlay = document.getElementById('modal-overlay');
const groupModalOverlay = document.getElementById('group-modal-overlay');
const settingsModalOverlay = document.getElementById('settings-modal-overlay');
const statCount = document.getElementById('stat-count');
const statLaunched = document.getElementById('stat-launched');
const toolbarTitle = document.getElementById('toolbar-title');
const toolbarCount = document.getElementById('toolbar-count');

// ============ 初始化 ============
async function init() {
  items = await window.electronAPI.getItems();
  // 迁移旧字段
  items.forEach(p => {
    if (!p.type) p.type = 'ue';
    if (!p.targetPath && p.uprojectPath) p.targetPath = p.uprojectPath;
    if (!p.meta) p.meta = { engineVersion: p.engineVersion || '未知' };
    if (!p.group) p.group = '默认';
    if (p.favorite === undefined) p.favorite = false;
  });
  loadSettings();
  rebuildGroupsFromItems();
  renderTypeFilters();
  renderGroups();
  renderItems();
  updateStats();
  setupEventListeners();
  setupDropZone();
}

// ============ 设置持久化 ============
function loadSettings() {
  try {
    const saved = localStorage.getItem('dts_workflow_settings');
    if (saved) {
      const s = JSON.parse(saved);
      if (s.cardSize) cardSize = s.cardSize;
      if (s.currentView) currentView = s.currentView;
      if (s.sortBy) sortBy = s.sortBy;
      if (s.currentGroup) currentGroup = s.currentGroup;
      if (s.currentType) currentType = s.currentType;
      if (s.currentTheme) currentTheme = s.currentTheme;
      if (s.groups) groups = s.groups;
      if (s.groupColors) groupColors = s.groupColors;
    }
  } catch (e) {}
  applyUIState();
  applyTheme();
}

function saveSettings() {
  localStorage.setItem('dts_workflow_settings', JSON.stringify({
    cardSize, currentView, sortBy, currentGroup, currentType, currentTheme, groups, groupColors
  }));
}

function applyUIState() {
  document.querySelectorAll('.view-btn').forEach(b => b.classList.toggle('active', b.dataset.view === currentView));
  document.querySelectorAll('.size-btn').forEach(b => b.classList.toggle('active', b.dataset.size === cardSize));
  document.getElementById('sort-select').value = sortBy;
  updateCardSizeClass();
}

// ============ 换肤 ============
function applyTheme(theme) {
  const t = theme || currentTheme;
  document.documentElement.setAttribute('data-theme', t);
  currentTheme = t;
  document.querySelectorAll('#theme-picker .theme-card').forEach(b => b.classList.toggle('active', b.dataset.theme === t));
}

function switchTheme(theme) {
  applyTheme(theme);
  saveSettings();
}

// ============ 类型筛选 ============
function getUsedTypes() {
  const set = new Set();
  items.forEach(p => set.add(p.type || 'ue'));
  return Array.from(set);
}

function renderTypeFilters() {
  const container = document.getElementById('type-filter-list');
  const used = getUsedTypes();
  const counts = {};
  items.forEach(p => { const t = p.type || 'ue'; counts[t] = (counts[t] || 0) + 1; });

  let html = `<div class="filter-item ${currentType === '全部' ? 'active' : ''}" data-type="全部">
    <span class="filter-name">全部类型</span>
    <span class="filter-count">${items.length}</span>
  </div>`;

  used.forEach(t => {
    const cfg = TYPE_CONFIG[t] || { label: t, color: '#888', bg: '#88820' };
    html += `<div class="filter-item ${currentType === t ? 'active' : ''}" data-type="${t}">
      <span class="filter-dot" style="background:${cfg.color}"></span>
      <span class="filter-name">${cfg.label}</span>
      <span class="filter-count">${counts[t] || 0}</span>
    </div>`;
  });

  container.innerHTML = html;
  container.querySelectorAll('.filter-item').forEach(item => {
    item.addEventListener('click', () => {
      currentType = item.dataset.type;
      renderTypeFilters();
      renderItems();
      saveSettings();
    });
  });
}

// ============ 分组管理 ============
function rebuildGroupsFromItems() {
  const set = new Set(groups);
  items.forEach(p => { if (p.group) set.add(p.group); });
  groups = Array.from(set);
}

function renderGroups() {
  const groupList = document.getElementById('group-list');
  const counts = {};
  const filtered = getFilteredItems();
  filtered.forEach(p => {
    const g = p.group || '默认';
    counts[g] = (counts[g] || 0) + 1;
  });

  let html = '';
  html += renderFilterItem('全部', '全部项目', '#e8e8f0', filtered.length, currentGroup === '全部');

  const favCount = filtered.filter(p => p.favorite).length;
  html += renderFilterItem('__fav__', '⭐ 收藏', '#f59e0b', favCount, currentGroup === '__fav__');

  groups.forEach(g => {
    if (g === '__fav__') return;
    const color = groupColors[g] || '#6366f1';
    html += `<div class="filter-item ${currentGroup === g ? 'active' : ''}" data-group="${esc(g)}">
      <span class="filter-dot" style="background:${color}"></span>
      <span class="filter-name">${esc(g)}</span>
      <span class="filter-count">${counts[g] || 0}</span>
      ${g !== '默认' ? `<button class="group-edit-btn" data-group="${esc(g)}" title="编辑"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button>` : ''}
    </div>`;
  });

  groupList.innerHTML = html;

  groupList.querySelectorAll('.filter-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.group-edit-btn')) return;
      currentGroup = item.dataset.group;
      renderGroups();
      renderItems();
      saveSettings();
    });
  });

  groupList.querySelectorAll('.group-edit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openGroupModal(btn.dataset.group);
    });
  });
}

function renderFilterItem(key, name, color, count, active) {
  return `<div class="filter-item ${active ? 'active' : ''}" data-group="${esc(key)}">
    <span class="filter-dot" style="background:${color}"></span>
    <span class="filter-name">${name}</span>
    <span class="filter-count">${count}</span>
  </div>`;
}

// ============ 筛选与排序 ============
function getFilteredItems() {
  let list = [...items];

  // 类型筛选
  if (currentType !== '全部') {
    list = list.filter(p => (p.type || 'ue') === currentType);
  }

  // 分组筛选
  if (currentGroup === '__fav__') {
    list = list.filter(p => p.favorite);
  } else if (currentGroup !== '全部') {
    list = list.filter(p => (p.group || '默认') === currentGroup);
  }

  // 搜索
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    list = list.filter(p =>
      (p.displayName || '').toLowerCase().includes(q) ||
      (p.originalName || '').toLowerCase().includes(q) ||
      (p.meta && p.meta.engineVersion && p.meta.engineVersion.toLowerCase().includes(q))
    );
  }

  // 排序
  if (sortBy === 'name') {
    list.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'zh'));
  } else if (sortBy === 'recent') {
    list.sort((a, b) => (b.lastLaunched || '') > (a.lastLaunched || '') ? 1 : -1);
  } else if (sortBy === 'count') {
    list.sort((a, b) => (b.launchCount || 0) - (a.launchCount || 0));
  } else {
    list.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));
  }

  return list;
}

// ============ 渲染项目 ============
function renderItems() {
  const filtered = getFilteredItems();

  if (items.length === 0) {
    emptyState.classList.remove('hidden');
    itemsContainer.innerHTML = '';
    noResults.classList.add('hidden');
    toolbarCount.textContent = '';
  } else if (filtered.length === 0) {
    emptyState.classList.add('hidden');
    itemsContainer.innerHTML = '';
    noResults.classList.remove('hidden');
    toolbarCount.textContent = '';
  } else {
    emptyState.classList.add('hidden');
    noResults.classList.add('hidden');
    toolbarCount.textContent = `(${filtered.length})`;

    itemsContainer.className = currentView === 'list' ? 'items-list' : 'items-grid';
    itemsContainer.innerHTML = filtered.map(item => createCard(item)).join('');
    filtered.forEach(item => bindCardEvents(item));
  }

  // 工具栏标题
  if (currentGroup === '__fav__') toolbarTitle.textContent = '收藏';
  else if (currentGroup === '全部') toolbarTitle.textContent = '全部项目';
  else toolbarTitle.textContent = currentGroup;

  renderGroups(); // 更新分组计数
}

function createCard(item) {
  const type = item.type || 'ue';
  const cfg = TYPE_CONFIG[type] || { label: type, color: '#888', bg: '#88820' };
  const group = item.group || '默认';
  const groupColor = groupColors[group] || '#6366f1';
  const target = item.targetPath || item.uprojectPath || '';

  const thumbHtml = item.thumbnail
    ? `<img src="thumb://${encodeURIComponent(item.thumbnail)}" alt="${esc(item.displayName)}" />`
    : renderPlaceholder(type, cfg);

  const favIcon = item.favorite ? '★' : '☆';
  const favClass = item.favorite ? 'favorited' : '';
  const launchLabel = type === 'folder' ? '打开' : '启动';

  if (currentView === 'list') {
    return `
      <div class="item-row item-type-${type}" data-id="${item.id}">
        <div class="item-row-thumb">${thumbHtml}</div>
        <div class="item-row-info">
          <div class="item-row-name">${esc(item.displayName)}</div>
          <div class="item-row-sub">${esc(item.originalName)}</div>
        </div>
        <div class="item-row-meta">
          <span class="meta-badge type-badge-${type}" style="background:${cfg.bg};color:${cfg.color}">${cfg.label}</span>
          <span class="meta-group-tag" style="background:${groupColor}20;color:${groupColor}">${esc(group)}</span>
        </div>
        <div class="item-row-stats">
          ${(item.launchCount || 0) >= 3 ? '<span class="meta-badge frequent">⭐ 常用</span>' : ''}
          <span class="text-muted">${item.lastLaunched ? fmtTime(item.lastLaunched) : '从未使用'}</span>
        </div>
        <div class="item-row-actions">
          <button class="card-fav-btn ${favClass}" data-action="favorite" data-id="${item.id}" title="收藏">${favIcon}</button>
          <button class="card-action-btn launch-btn" data-action="launch" data-id="${item.id}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              ${type === 'folder'
                ? '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'
                : '<polygon points="5 3 19 12 5 21 5 3"/>'}
            </svg>
            ${launchLabel}
          </button>
          <button class="card-action-btn" data-action="folder" data-id="${item.id}" title="打开所在位置">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
          </button>
        </div>
      </div>`;
  }

  // 网格视图
  return `
    <div class="item-card item-type-${type}" data-id="${item.id}">
      <div class="item-card-thumbnail">${thumbHtml}
        <button class="card-fav-btn ${favClass}" data-action="favorite" data-id="${item.id}" title="收藏">${favIcon}</button>
      </div>
      <div class="item-card-actions">
        <button class="card-action-btn launch-btn" data-action="launch" data-id="${item.id}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            ${type === 'folder'
              ? '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'
              : '<polygon points="5 3 19 12 5 21 5 3"/>'}
          </svg>
          ${launchLabel}
        </button>
        <button class="card-action-btn" data-action="folder" data-id="${item.id}" title="打开所在位置">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
          </svg>
        </button>
      </div>
      <div class="item-card-info">
        <div class="item-card-name" title="${esc(item.displayName)}">${esc(item.displayName)}</div>
        <div class="item-card-sub">${esc(item.originalName)}</div>
        <div class="item-card-meta">
          <span class="meta-badge type-badge-${type}" style="background:${cfg.bg};color:${cfg.color}">${cfg.label}</span>
          <span class="meta-group-tag" style="background:${groupColor}20;color:${groupColor}">${esc(group)}</span>
          ${(item.launchCount || 0) >= 3 ? '<span class="meta-badge frequent">⭐ 常用</span>' : ''}
        </div>
      </div>
    </div>`;
}

function renderPlaceholder(type, cfg) {
  if (type === 'folder') {
    return `<div class="card-thumb-placeholder" style="color:${cfg.color}">
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
      </svg>
      <span>文件夹</span>
    </div>`;
  }
  return `<div class="card-thumb-placeholder">
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
      <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2"/>
    </svg>
    <span>UE 项目</span>
  </div>`;
}

function bindCardEvents(item) {
  const el = document.querySelector(`[data-id="${item.id}"]`);
  if (!el) return;

  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-action]')) return;
    openEditModal(item);
  });

  const launchBtn = el.querySelector('[data-action="launch"]');
  if (launchBtn) {
    launchBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await launchItem(item);
    });
  }

  const folderBtn = el.querySelector('[data-action="folder"]');
  if (folderBtn) {
    folderBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const target = item.targetPath || item.uprojectPath || item.projectDir;
      await window.electronAPI.openItemFolder(target);
    });
  }

  const favBtn = el.querySelector('[data-action="favorite"]');
  if (favBtn) {
    favBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      toggleFavorite(item);
    });
  }
}

// ============ 操作 ============
async function toggleFavorite(item) {
  item.favorite = !item.favorite;
  await window.electronAPI.saveItems(items);
  renderItems();
  showToast(item.favorite ? `已收藏: ${item.displayName}` : `已取消收藏: ${item.displayName}`, 'info');
}

async function launchItem(item) {
  const result = await window.electronAPI.launchItem(item);
  if (result.success) {
    item.lastLaunched = new Date().toISOString();
    item.launchCount = (item.launchCount || 0) + 1;
    await window.electronAPI.saveItems(items);
    renderItems();
    updateStats();
    showToast(`正在打开: ${item.displayName}`, 'success');
  } else {
    showToast(result.error || '打开失败', 'error');
  }
}

async function addUEItem() {
  const result = await window.electronAPI.addUEItem();
  if (!result) return;
  if (result.error) { showToast(result.error, 'error'); return; }
  if (items.find(p => p.targetPath === result.targetPath)) { showToast('该项目已在列表中', 'info'); return; }
  result.group = '默认';
  result.favorite = false;
  items.push(result);
  await window.electronAPI.saveItems(items);
  renderTypeFilters(); renderItems(); renderGroups(); updateStats();
  showToast(`已添加: ${result.displayName}`, 'success');
}

async function addFolderItem() {
  const result = await window.electronAPI.addFolderItem();
  if (!result) return;
  if (result.error) { showToast(result.error, 'error'); return; }
  if (items.find(p => p.targetPath === result.targetPath)) { showToast('该文件夹已在列表中', 'info'); return; }
  result.group = '默认';
  result.favorite = false;
  items.push(result);
  await window.electronAPI.saveItems(items);
  renderTypeFilters(); renderItems(); renderGroups(); updateStats();
  showToast(`已添加: ${result.displayName}`, 'success');
}

async function addItemByPath(filePath) {
  const result = await window.electronAPI.addItemByPath(filePath);
  if (!result) return;
  if (result.error) { showToast(result.error, 'error'); return; }
  if (items.find(p => p.targetPath === result.targetPath)) { showToast('已在列表中', 'info'); return; }
  result.group = '默认';
  result.favorite = false;
  items.push(result);
  await window.electronAPI.saveItems(items);
  renderTypeFilters(); renderItems(); renderGroups(); updateStats();
  showToast(`已添加: ${result.displayName}`, 'success');
}

// ============ 事件 ============
function setupEventListeners() {
  document.getElementById('btn-minimize').addEventListener('click', () => window.electronAPI.windowMinimize());
  document.getElementById('btn-maximize').addEventListener('click', () => window.electronAPI.windowMaximize());
  document.getElementById('btn-close').addEventListener('click', () => window.electronAPI.windowClose());

  document.getElementById('btn-add-ue').addEventListener('click', addUEItem);
  document.getElementById('btn-add-folder').addEventListener('click', addFolderItem);
  document.getElementById('btn-empty-add-ue').addEventListener('click', addUEItem);
  document.getElementById('btn-empty-add-folder').addEventListener('click', addFolderItem);

  searchInput.addEventListener('input', (e) => { searchQuery = e.target.value; renderItems(); });

  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentView = btn.dataset.view;
      document.querySelectorAll('.view-btn').forEach(b => b.classList.toggle('active', b.dataset.view === currentView));
      renderItems();
      saveSettings();
    });
  });

  document.querySelectorAll('.size-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      cardSize = btn.dataset.size;
      document.querySelectorAll('.size-btn').forEach(b => b.classList.toggle('active', b.dataset.size === cardSize));
      updateCardSizeClass();
      saveSettings();
    });
  });

  document.getElementById('sort-select').addEventListener('change', (e) => {
    sortBy = e.target.value;
    renderItems();
    saveSettings();
  });

  // 设置弹窗
  document.getElementById('btn-settings').addEventListener('click', openSettingsModal);
  document.getElementById('settings-modal-close').addEventListener('click', closeSettingsModal);
  settingsModalOverlay.addEventListener('click', (e) => {
    if (e.target === settingsModalOverlay) closeSettingsModal();
  });
  document.querySelectorAll('#theme-picker .theme-card').forEach(btn => {
    btn.addEventListener('click', () => switchTheme(btn.dataset.theme));
  });

  // 分组弹窗
  document.getElementById('btn-add-group').addEventListener('click', () => openGroupModal(null));
  document.getElementById('group-modal-close').addEventListener('click', closeGroupModal);
  document.getElementById('btn-group-cancel').addEventListener('click', closeGroupModal);
  groupModalOverlay.addEventListener('click', (e) => { if (e.target === groupModalOverlay) closeGroupModal(); });
  document.getElementById('btn-group-save').addEventListener('click', saveGroup);
  document.getElementById('btn-group-delete').addEventListener('click', deleteGroup);

  document.getElementById('group-color-picker').addEventListener('click', (e) => {
    const dot = e.target.closest('.color-dot');
    if (!dot) return;
    document.querySelectorAll('#group-color-picker .color-dot').forEach(d => d.classList.remove('active'));
    dot.classList.add('active');
    selectedGroupColor = dot.dataset.color;
  });

  // 编辑弹窗
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('btn-modal-cancel').addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', (e) => { if (e.target === modalOverlay) closeModal(); });
  document.getElementById('btn-modal-save').addEventListener('click', saveEdit);
  document.getElementById('btn-delete-item').addEventListener('click', deleteItem);
  document.getElementById('modal-thumbnail').addEventListener('click', changeThumbnail);
  document.getElementById('btn-change-thumb').addEventListener('click', changeThumbnail);
  document.getElementById('btn-remove-thumb').addEventListener('click', removeThumbnail);

  // 编辑弹窗中的新建分组按钮
  document.getElementById('btn-add-group-inline').addEventListener('click', () => {
    openGroupModal(null);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!modalOverlay.classList.contains('hidden')) closeModal();
      else if (!groupModalOverlay.classList.contains('hidden')) closeGroupModal();
      else if (!settingsModalOverlay.classList.contains('hidden')) closeSettingsModal();
    }
  });

  updateCardSizeClass();
}

function updateCardSizeClass() {
  itemsContainer.classList.remove('size-small', 'size-medium', 'size-large');
  itemsContainer.classList.add(`size-${cardSize}`);
}

// ============ 拖拽 ============
function setupDropZone() {
  document.body.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
  document.body.addEventListener('drop', async (e) => {
    e.preventDefault(); e.stopPropagation();
    const files = e.dataTransfer.files;
    for (const file of files) {
      if (file.path) await addItemByPath(file.path);
    }
  });
  document.getElementById('btn-drag-hint').addEventListener('click', () => {
    showToast('将 .uproject 文件或文件夹拖拽到此窗口即可添加', 'info');
  });
}

// ============ 弹窗 ============
function openEditModal(item) {
  currentEditItem = item;
  const type = item.type || 'ue';
  const cfg = TYPE_CONFIG[type] || { label: type };

  document.getElementById('edit-type-label').textContent = `编辑 - ${cfg.label}`;
  document.getElementById('edit-type-badge').textContent = cfg.label;
  document.getElementById('edit-type-badge').style.cssText = `background:${cfg.bg};color:${cfg.color}`;
  document.getElementById('edit-display-name').value = item.displayName || '';
  document.getElementById('edit-item-path').textContent = item.projectDir || item.targetPath || '';
  document.getElementById('edit-path-group').style.display = '';

  const count = item.launchCount || 0;
  document.getElementById('edit-launch-count').textContent =
    count >= 10 ? `🔥 高频 (${count}次)` : count >= 3 ? `⭐ 常用 (${count}次)` : count > 0 ? `${count} 次` : '尚未使用';

  document.getElementById('edit-last-launched').textContent =
    item.lastLaunched ? fmtTime(item.lastLaunched) : '从未使用';

  // 强制从 items 收集所有分组（修复分组丢失 bug）
  rebuildGroupsFromItems();

  const groupSelect = document.getElementById('edit-group');
  // 确保当前 item 的分组在列表中
  const allGroups = [...groups];
  const itemGroup = item.group || '默认';
  if (!allGroups.includes(itemGroup)) {
    allGroups.push(itemGroup);
  }
  groupSelect.innerHTML = allGroups.map(g =>
    `<option value="${esc(g)}" ${itemGroup === g ? 'selected' : ''}>${esc(g)}</option>`
  ).join('');

  updateModalThumbnail(item);
  modalOverlay.classList.remove('hidden');
  setTimeout(() => document.getElementById('edit-display-name').focus(), 100);
}

function closeModal() { modalOverlay.classList.add('hidden'); currentEditItem = null; }

function updateModalThumbnail(item) {
  const img = document.getElementById('modal-thumbnail-img');
  const placeholder = document.getElementById('thumbnail-placeholder');
  if (item.thumbnail) {
    img.src = `thumb://${encodeURIComponent(item.thumbnail)}`;
    img.classList.remove('hidden');
    placeholder.classList.add('hidden');
  } else {
    img.src = '';
    img.classList.add('hidden');
    placeholder.classList.remove('hidden');
  }
}

async function saveEdit() {
  if (!currentEditItem) return;
  const displayName = document.getElementById('edit-display-name').value.trim();
  if (!displayName) { showToast('名称不能为空', 'error'); return; }
  const group = document.getElementById('edit-group').value;
  const idx = items.findIndex(p => p.id === currentEditItem.id);
  if (idx !== -1) {
    items[idx].displayName = displayName;
    items[idx].group = group;
    await window.electronAPI.saveItems(items);
    rebuildGroupsFromItems();
    renderTypeFilters(); renderGroups(); renderItems(); updateStats(); saveSettings();
    showToast('保存成功', 'success');
  }
  closeModal();
}

async function changeThumbnail() {
  if (!currentEditItem) return;
  const filePath = await window.electronAPI.selectThumbnail();
  if (!filePath) return;
  const savedPath = await window.electronAPI.saveThumbnail(currentEditItem.id, filePath);
  if (savedPath) {
    currentEditItem.thumbnail = savedPath;
    const idx = items.findIndex(p => p.id === currentEditItem.id);
    if (idx !== -1) items[idx].thumbnail = savedPath;
    await window.electronAPI.saveItems(items);
    updateModalThumbnail(currentEditItem);
    renderItems();
    showToast('缩略图已更新', 'success');
  }
}

async function removeThumbnail() {
  if (!currentEditItem) return;
  await window.electronAPI.removeThumbnail(currentEditItem.id);
  currentEditItem.thumbnail = null;
  const idx = items.findIndex(p => p.id === currentEditItem.id);
  if (idx !== -1) items[idx].thumbnail = null;
  await window.electronAPI.saveItems(items);
  updateModalThumbnail(currentEditItem);
  renderItems();
  showToast('缩略图已移除', 'info');
}

async function deleteItem() {
  if (!currentEditItem) return;
  const item = currentEditItem;
  if (confirm(`确定要移除 "${item.displayName}" 吗？\n不会删除源文件。`)) {
    items = items.filter(p => p.id !== item.id);
    await window.electronAPI.removeItem(item.id);
    await window.electronAPI.saveItems(items);
    closeModal();
    renderTypeFilters(); renderItems(); renderGroups(); updateStats();
    showToast(`已移除: ${item.displayName}`, 'info');
  }
}

// ============ 分组弹窗 ============
function openGroupModal(groupName) {
  currentEditGroup = groupName;
  const title = document.getElementById('group-modal-title');
  const input = document.getElementById('group-name-input');
  const deleteBtn = document.getElementById('btn-group-delete');
  if (groupName) {
    title.textContent = '编辑分组';
    input.value = groupName;
    selectedGroupColor = groupColors[groupName] || '#6366f1';
    deleteBtn.style.display = '';
  } else {
    title.textContent = '新建分组';
    input.value = '';
    selectedGroupColor = '#6366f1';
    deleteBtn.style.display = 'none';
  }
  document.querySelectorAll('#group-color-picker .color-dot').forEach(d => {
    d.classList.toggle('active', d.dataset.color === selectedGroupColor);
  });
  groupModalOverlay.classList.remove('hidden');
  setTimeout(() => input.focus(), 100);
}

function closeGroupModal() { groupModalOverlay.classList.add('hidden'); currentEditGroup = null; }

// ============ 设置弹窗 ============
async function openSettingsModal() {
  applyTheme();
  const version = await window.electronAPI.getAppVersion();
  document.getElementById('settings-version').textContent = 'v' + version;
  settingsModalOverlay.classList.remove('hidden');
}

function closeSettingsModal() {
  settingsModalOverlay.classList.add('hidden');
}

// ============ 刷新编辑弹窗分组下拉 ============
function refreshEditGroupSelect(item) {
  rebuildGroupsFromItems();
  const groupSelect = document.getElementById('edit-group');
  const allGroups = [...groups];
  const itemGroup = item.group || '默认';
  if (!allGroups.includes(itemGroup)) allGroups.push(itemGroup);
  groupSelect.innerHTML = allGroups.map(g =>
    `<option value="${esc(g)}" ${itemGroup === g ? 'selected' : ''}>${esc(g)}</option>`
  ).join('');
}

async function saveGroup() {
  const name = document.getElementById('group-name-input').value.trim();
  if (!name) { showToast('分组名称不能为空', 'error'); return; }
  if (currentEditGroup) {
    const oldName = currentEditGroup;
    if (oldName !== name) {
      items.forEach(p => { if (p.group === oldName) p.group = name; });
      const idx = groups.indexOf(oldName);
      if (idx !== -1) groups[idx] = name;
      delete groupColors[oldName];
    }
    groupColors[name] = selectedGroupColor;
  } else {
    if (groups.includes(name)) { showToast('分组已存在', 'error'); return; }
    groups.push(name);
    groupColors[name] = selectedGroupColor;
  }
  await window.electronAPI.saveItems(items);
  saveSettings();
  renderGroups();
  renderItems();
  // 如果编辑弹窗开着，刷新其分组下拉
  if (currentEditItem) refreshEditGroupSelect(currentEditItem);
  closeGroupModal();
  showToast(currentEditGroup ? '分组已更新' : '分组已创建', 'success');
}

async function deleteGroup() {
  if (!currentEditGroup || currentEditGroup === '默认') return;
  if (confirm(`确定要删除分组 "${currentEditGroup}" 吗？\n该分组下的项目将移至"默认"分组。`)) {
    items.forEach(p => { if (p.group === currentEditGroup) p.group = '默认'; });
    groups = groups.filter(g => g !== currentEditGroup);
    delete groupColors[currentEditGroup];
    if (currentGroup === currentEditGroup) currentGroup = '全部';
    await window.electronAPI.saveItems(items);
    saveSettings();
    renderGroups(); renderItems();
    if (currentEditItem) refreshEditGroupSelect(currentEditItem);
    closeGroupModal();
    showToast('分组已删除', 'info');
  }
}

// ============ 统计 ============
function updateStats() {
  statCount.textContent = items.length;
  const today = new Date().toDateString();
  statLaunched.textContent = items.filter(p => p.lastLaunched && new Date(p.lastLaunched).toDateString() === today).length;
}

// ============ 工具函数 ============
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

function fmtTime(iso) {
  const d = new Date(iso), now = new Date();
  const diff = now - d;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return d.getFullYear() === now.getFullYear() ? `${m}-${day} ${h}:${min}` : `${d.getFullYear()}-${m}-${day}`;
}

function esc(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

init();
