import { DB } from './db.js';
import { signOut, getCurrentUser } from './auth.js';
import { showLoading, hideLoading, showPageOverlay, hidePageOverlay } from './loading.js';

// ============================================================
// app.js — Flowtask application logic
// ============================================================

// ============================================================
// CONSTANTS
// ============================================================
const COLUMNS = [
  { status: 'backlog',     label: 'Backlog',     color: '#64748b' },
  { status: 'todo',        label: 'Todo',        color: '#3b82f6' },
  { status: 'in-progress', label: 'In Progress', color: '#f59e0b' },
  { status: 'done',        label: 'Done',        color: '#22c55e' },
];

const PRIORITY_META = {
  urgent: { label: 'Urgent', color: '#ef4444' },
  high:   { label: 'High',   color: '#f97316' },
  medium: { label: 'Medium', color: '#f59e0b' },
  low:    { label: 'Low',    color: '#22c55e' },
};

const ACTION_META = {
  created:            { icon: '✦', label: 'Created',           color: '#22c55e' },
  updated:            { icon: '✎', label: 'Updated',           color: '#3b82f6' },
  moved:              { icon: '⇄', label: 'Moved',             color: '#f59e0b' },
  completed:          { icon: '✓', label: 'Completed',         color: '#22c55e' },
  reopened:           { icon: '↺', label: 'Reopened',          color: '#f97316' },
  deleted:            { icon: '✕', label: 'Deleted',           color: '#ef4444' },
  attachment_added:   { icon: '📎', label: 'Attachment added',  color: '#8b5cf6' },
  attachment_removed: { icon: '🗑', label: 'Attachment removed', color: '#94a3b8' },
};

// ============================================================
// STATE
// ============================================================
const state = {
  currentView: 'kanban',
  search: '',
  filters: { priority: null, due: null, tag: null },
  sidebarOpen: true,
};

let currentTaskId  = null;  // open task in detail modal
let currentViewTaskId = null;        // open task in view modal
let viewHistoryExpanded = false;     // collapsible history state
let lightboxImages = [];
let lightboxIndex = 0;
let pendingDelTask = null;  // task pending confirmation delete
let saveTimer      = null;
let pendingSave    = {};

// Drag state
let dragState  = { taskId: null, sourceStatus: null };
let dropTarget = null;
const dropIndicator = document.createElement('div');
dropIndicator.className = 'drop-indicator';

// ============================================================
// UTILITIES
// ============================================================
function generateId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function formatRelativeTime(dateStr) {
  const date = new Date(dateStr);
  const diff = Date.now() - date.getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.floor(d / 7)}w ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDate(date) {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function dueDateInfo(dueDate) {
  if (!dueDate) return null;
  const due = new Date(dueDate + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tom = new Date(today); tom.setDate(today.getDate() + 1);
  if (due < today)                   return { text: formatDate(due), cls: 'overdue' };
  if (due.getTime() === today.getTime()) return { text: 'Today', cls: 'today' };
  if (due.getTime() === tom.getTime())   return { text: 'Tomorrow', cls: '' };
  return { text: formatDate(due), cls: '' };
}

function formatFileSize(bytes) {
  if (bytes < 1024)        return bytes + ' B';
  if (bytes < 1048576)     return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function parseTags(str) {
  return [...new Set(
    str.split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
  )];
}

function tagBg(tag) {
  let h = 5381;
  for (let i = 0; i < tag.length; i++) h = ((h << 5) + h) ^ tag.charCodeAt(i);
  return `hsl(${Math.abs(h) % 360}, 62%, 48%)`;
}

function fileTypeIcon(mimeType) {
  if (mimeType.startsWith('image/'))       return '🖼';
  if (mimeType.startsWith('video/'))       return '🎬';
  if (mimeType.startsWith('audio/'))       return '🎵';
  if (mimeType.includes('pdf'))            return '📄';
  if (mimeType.includes('spreadsheet') || mimeType.includes('csv')) return '📊';
  if (mimeType.includes('presentation'))   return '📑';
  if (mimeType.includes('zip') || mimeType.includes('tar') || mimeType.includes('gz')) return '📦';
  if (mimeType.includes('text'))           return '📝';
  return '📎';
}

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('data-')) e.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    else e[k] = v;
  }
  for (const child of children) {
    if (typeof child === 'string') e.appendChild(document.createTextNode(child));
    else if (child) e.appendChild(child);
  }
  return e;
}

function isDark() { return document.documentElement.dataset.theme === 'dark'; }

function showSavedIndicator() {
  const el = document.getElementById('save-indicator');
  if (!el) return;
  el.style.display = '';
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.style.display = 'none'; }, 1800);
}

// ============================================================
// INIT
// ============================================================
export async function init() {
  showLoading();
  try {
    await DB.init();

    try {
      const theme = await DB.settings.get('theme');
      if (theme) applyTheme(theme, false);
    } catch (e) { console.warn('Could not restore theme:', e); }

    try {
      const sidebarState = await DB.settings.get('sidebarOpen');
      // DB stores as string — convert properly
      if (sidebarState !== null) state.sidebarOpen = sidebarState !== 'false';
    } catch (e) { console.warn('Could not restore sidebarOpen:', e); }

    const user = getCurrentUser();
    if (user) {
      const emailEl = document.getElementById('user-email-text');
      if (emailEl) emailEl.textContent = user.email;
    }

    updateSidebarDOM();
    setupEventListeners();
    await switchView('kanban');
    await updateTagFilters();
  } finally {
    hideLoading();
  }
}

// ============================================================
// VIEW MANAGEMENT
// ============================================================
async function switchView(view) {
  state.currentView = view;
  DB.settings.put('lastView', view);

  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => {
    n.classList.toggle('active', n.dataset.view === view);
  });

  const viewEl = document.getElementById(`view-${view}`);
  if (viewEl) viewEl.classList.add('active');

  showLoading();
  try {
    if (view === 'kanban')    await renderKanban();
    if (view === 'dashboard') await renderDashboard();
    if (view === 'activity')  await renderActivityLog();
  } finally {
    hideLoading();
  }
}

// ============================================================
// SIDEBAR
// ============================================================
function updateSidebarDOM() {
  const layout = document.getElementById('main-layout');
  if (window.innerWidth <= 768) {
    layout.classList.remove('sidebar-hidden');
    layout.classList.toggle('sidebar-visible', state.sidebarOpen);
  } else {
    layout.classList.remove('sidebar-visible');
    layout.classList.toggle('sidebar-hidden', !state.sidebarOpen);
  }
}

function toggleSidebar() {
  state.sidebarOpen = !state.sidebarOpen;
  DB.settings.put('sidebarOpen', state.sidebarOpen);
  updateSidebarDOM();
}

// ============================================================
// TAG FILTERS (dynamic, from task data)
// ============================================================
async function updateTagFilters() {
  const tags = await DB.tasks.getAllTags();
  const tagSection = document.getElementById('tag-section');
  const tagFilters = document.getElementById('tag-filters');
  tagFilters.innerHTML = '';

  if (tags.length === 0) {
    tagSection.style.display = 'none';
    return;
  }
  tagSection.style.display = '';

  tags.forEach(tag => {
    const btn = document.createElement('button');
    btn.className = 'filter-chip';
    if (state.filters.tag === tag) btn.classList.add('active');
    btn.dataset.filterType = 'tag';
    btn.dataset.filterValue = tag;

    const dot = document.createElement('span');
    dot.style.cssText = `display:inline-block;width:8px;height:8px;border-radius:50%;background:${tagBg(tag)};margin-right:2px;flex-shrink:0`;
    btn.appendChild(dot);
    btn.appendChild(document.createTextNode(tag));
    tagFilters.appendChild(btn);
  });
}

// ============================================================
// KANBAN BOARD
// ============================================================
async function renderKanban() {
  const board = document.getElementById('kanban-board');
  // Preserve columns if they exist, otherwise build fresh
  const existing = board.querySelectorAll('.kanban-column');
  if (existing.length === 0) {
    board.innerHTML = '';
    COLUMNS.forEach(col => board.appendChild(createColumnElement(col)));
  }

  await Promise.all(COLUMNS.map(col => refreshColumn(col.status)));
}

function createColumnElement(col) {
  const colEl = document.createElement('div');
  colEl.className = 'kanban-column';
  colEl.dataset.columnStatus = col.status;

  // Header
  const header = document.createElement('div');
  header.className = 'column-header';

  const dot = document.createElement('div');
  dot.className = 'column-dot';
  dot.style.background = col.color;

  const name = document.createElement('div');
  name.className = 'column-name';
  name.textContent = col.label;

  const count = document.createElement('div');
  count.className = 'column-count';
  count.dataset.countFor = col.status;

  header.appendChild(dot);
  header.appendChild(name);
  header.appendChild(count);

  // Body
  const body = document.createElement('div');
  body.className = 'column-body';
  body.dataset.status = col.status;
  setupColumnDnd(body);

  // Footer
  const footer = document.createElement('div');
  footer.className = 'column-footer';

  const addBtn = document.createElement('button');
  addBtn.className = 'add-card-btn';
  addBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> Add task`;
  addBtn.addEventListener('click', () => openQuickAdd(col.status));

  footer.appendChild(addBtn);
  colEl.appendChild(header);
  colEl.appendChild(body);
  colEl.appendChild(footer);
  return colEl;
}

async function refreshColumn(status) {
  const board = document.getElementById('kanban-board');
  const colEl = board.querySelector(`[data-column-status="${status}"]`);
  if (!colEl) return;

  const body = colEl.querySelector('.column-body');
  const countEl = colEl.querySelector(`[data-count-for="${status}"]`);

  const tasks = await DB.tasks.getAll({
    status,
    priority: state.filters.priority || undefined,
    due:      state.filters.due || undefined,
    tag:      state.filters.tag || undefined,
    search:   state.search || undefined,
  });

  countEl.textContent = tasks.length;

  // Clear existing cards (preserve drop indicator)
  [...body.children].forEach(child => {
    if (!child.classList.contains('drop-indicator')) child.remove();
  });

  if (tasks.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'column-empty';
    empty.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="15" x2="11" y2="15"/></svg><span>No tasks here</span>`;
    body.appendChild(empty);
  } else {
    tasks.forEach(task => body.appendChild(createCardElement(task)));
  }
}

function createCardElement(task) {
  const card = document.createElement('div');
  card.className = 'task-card';
  card.dataset.taskId = task.id;
  card.dataset.priority = task.priority;
  card.dataset.status = task.status;
  card.draggable = true;

  // Title
  const title = document.createElement('div');
  title.className = 'card-title';
  title.textContent = task.title || 'Untitled';
  card.appendChild(title);

  // Description snippet
  if (task.description) {
    const desc = document.createElement('div');
    desc.className = 'card-description';
    desc.textContent = task.description;
    card.appendChild(desc);
  }

  // Tags
  if (task.tags && task.tags.length > 0) {
    const tagsEl = document.createElement('div');
    tagsEl.className = 'card-tags';
    task.tags.slice(0, 4).forEach(tag => {
      const pill = document.createElement('span');
      pill.className = 'tag-pill';
      pill.style.background = tagBg(tag);
      pill.textContent = tag;
      tagsEl.appendChild(pill);
    });
    if (task.tags.length > 4) {
      const more = document.createElement('span');
      more.className = 'tag-pill';
      more.style.background = 'var(--text-3)';
      more.textContent = `+${task.tags.length - 4}`;
      tagsEl.appendChild(more);
    }
    card.appendChild(tagsEl);
  }

  // Footer: due date + attachments
  const footer = document.createElement('div');
  footer.className = 'card-footer';

  const due = dueDateInfo(task.dueDate);
  if (due) {
    const dueEl = document.createElement('span');
    dueEl.className = `card-due ${due.cls}`;
    dueEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
    dueEl.appendChild(document.createTextNode(' ' + due.text));
    footer.appendChild(dueEl);
  }

  if (task.attachmentIds && task.attachmentIds.length > 0) {
    const att = document.createElement('span');
    att.className = 'card-attach';
    att.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg> ${task.attachmentIds.length}`;
    footer.appendChild(att);
  }

  const pDot = document.createElement('span');
  pDot.className = 'card-priority-dot';
  pDot.style.color = PRIORITY_META[task.priority]?.color || 'var(--text-3)';
  pDot.textContent = '●';
  pDot.title = PRIORITY_META[task.priority]?.label || task.priority;
  footer.appendChild(pDot);

  card.appendChild(footer);

  // Click to open modal
  card.addEventListener('click', () => openTaskViewModal(task.id));

  // Drag events
  card.addEventListener('dragstart', onCardDragStart);
  card.addEventListener('dragend', onCardDragEnd);

  return card;
}

// ============================================================
// DRAG AND DROP
// ============================================================
function setupColumnDnd(body) {
  body.addEventListener('dragover', onColumnDragOver);
  body.addEventListener('dragleave', onColumnDragLeave);
  body.addEventListener('drop', onColumnDrop);
}

function onCardDragStart(e) {
  const card = e.currentTarget;
  dragState.taskId = card.dataset.taskId;
  dragState.sourceStatus = card.dataset.status;
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', card.dataset.taskId);
}

function onCardDragEnd(e) {
  e.currentTarget.classList.remove('dragging');
  removeDropIndicator();
  document.querySelectorAll('.column-body').forEach(b => b.classList.remove('drag-over'));
  dragState = { taskId: null, sourceStatus: null };
  dropTarget = null;
}

function onColumnDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const body = e.currentTarget;
  const after = getDragAfterElement(body, e.clientY);

  removeDropIndicator();
  if (after === null) body.appendChild(dropIndicator);
  else body.insertBefore(dropIndicator, after);

  body.classList.add('drag-over');
  dropTarget = {
    status:   body.dataset.status,
    beforeId: after ? after.dataset.taskId : null,
  };
}

function onColumnDragLeave(e) {
  const body = e.currentTarget;
  if (!body.contains(e.relatedTarget)) {
    body.classList.remove('drag-over');
  }
}

async function onColumnDrop(e) {
  e.preventDefault();
  const body = e.currentTarget;
  body.classList.remove('drag-over');
  removeDropIndicator();

  if (!dragState.taskId || !dropTarget) return;
  await moveTask(dragState.taskId, dropTarget.status, dropTarget.beforeId);
  dropTarget = null;
}

function getDragAfterElement(container, y) {
  const cards = [...container.querySelectorAll('.task-card:not(.dragging)')];
  let closest = null;
  let closestDist = Infinity;
  for (const card of cards) {
    const rect = card.getBoundingClientRect();
    const offset = y - (rect.top + rect.height / 2);
    if (offset < 0 && Math.abs(offset) < closestDist) {
      closestDist = Math.abs(offset);
      closest = card;
    }
  }
  return closest;
}

function removeDropIndicator() {
  if (dropIndicator.parentElement) dropIndicator.parentElement.removeChild(dropIndicator);
}

// ============================================================
// TASK CRUD
// ============================================================
async function createTask(status = 'todo', title = '', priority = 'medium') {
  const now = new Date().toISOString();
  const allInCol = await DB.tasks.getByStatus(status);
  const maxOrder = allInCol.length > 0
    ? Math.max(...allInCol.map(t => t.columnOrder)) + 1000
    : 1000;

  const task = {
    id:            generateId(),
    title:         title.trim() || 'New Task',
    description:   '',
    priority,
    status,
    columnOrder:   maxOrder,
    dueDate:       null,
    tags:          [],
    attachmentIds: [],
    createdAt:     now,
    updatedAt:     now,
    completedAt:   status === 'done' ? now : null,
  };

  await DB.tasks.put(task);
  await DB.history.add({ taskId: task.id, action: 'created', field: null, oldValue: null, newValue: task.title });
  await renderKanban();
  await updateTagFilters();
  return task;
}

async function moveTask(taskId, targetStatus, beforeId) {
  showLoading();
  const [task, tasksInCol] = await Promise.all([
    DB.tasks.get(taskId),
    DB.tasks.getByStatus(targetStatus),
  ]);
  if (!task) { hideLoading(); return; }

  const others = tasksInCol.filter(t => t.id !== taskId);
  let newOrder;

  if (beforeId === null) {
    newOrder = others.length > 0 ? others[others.length - 1].columnOrder + 1000 : 1000;
  } else {
    const idx = others.findIndex(t => t.id === beforeId);
    if (idx === 0) {
      newOrder = others[0].columnOrder - 1000;
    } else if (idx > 0) {
      newOrder = (others[idx - 1].columnOrder + others[idx].columnOrder) / 2;
    } else {
      newOrder = others.length > 0 ? others[others.length - 1].columnOrder + 1000 : 1000;
    }
  }

  const oldStatus = task.status;
  task.status      = targetStatus;
  task.columnOrder = newOrder;
  task.updatedAt   = new Date().toISOString();

  if (targetStatus === 'done' && oldStatus !== 'done') {
    task.completedAt = new Date().toISOString();
  } else if (targetStatus !== 'done' && task.completedAt) {
    task.completedAt = null;
  }

  await DB.tasks.put(task);

  if (oldStatus !== targetStatus) {
    const action = targetStatus === 'done' ? 'completed'
                 : oldStatus === 'done'    ? 'reopened'
                 : 'moved';
    await DB.history.add({ taskId, action, field: 'status', oldValue: oldStatus, newValue: targetStatus });
  }

  await renderKanban();
  hideLoading();
}

async function deleteTask(taskId) {
  const task = await DB.tasks.get(taskId);
  if (!task) return;
  const title = task.title;
  await DB.attachments.deleteByTask(taskId);
  await DB.tasks.delete(taskId);
  // task_id becomes NULL after deletion (ON DELETE SET NULL) — oldValue preserves the title
  await DB.history.add({ taskId: null, action: 'deleted', field: null, oldValue: title, newValue: null });
  await renderKanban();
  await updateTagFilters();
}

// ============================================================
// TASK DETAIL MODAL
// ============================================================
async function openTaskModal(taskId) {
  await flushTaskSave();
  currentTaskId = taskId;
  showLoading();
  try {
    const task = await DB.tasks.get(taskId);
    if (!task) { currentTaskId = null; return; }

    document.getElementById('task-title-input').value       = task.title || '';
    document.getElementById('task-description-input').value = task.description || '';
    document.getElementById('task-solution-input').value    = task.solution || '';
    document.getElementById('task-status').value            = task.status;
    document.getElementById('task-priority').value          = task.priority;
    document.getElementById('task-due-date-input').value    = task.dueDate || '';
    document.getElementById('task-tags-input').value        = (task.tags || []).join(', ');

    updateStatusSelectStyle();
    updatePrioritySelectStyle();
    renderTagsPreview(task.tags || []);

    await renderAttachments(taskId);
    await renderTaskHistory(taskId);

    hidePageOverlay();
    document.getElementById('modal-overlay').classList.remove('hidden');
    setTimeout(() => document.getElementById('task-title-input').focus(), 50);
  } finally {
    hideLoading();
  }
}

async function closeTaskModal() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  try {
    await flushTaskSave();
  } catch (e) {
    console.error('Save failed on close:', e);
  }
  currentTaskId = null;
  pendingSave = {};
  document.getElementById('modal-overlay').classList.add('hidden');
}

function scheduleTaskSave(field, value) {
  if (!currentTaskId) return;
  pendingSave[field] = value;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushTaskSave, 10000);
}

async function flushTaskSave() {
  if (!currentTaskId || Object.keys(pendingSave).length === 0) return;
  const changes = { ...pendingSave };
  pendingSave = {};
  saveTimer = null;

  const task = await DB.tasks.get(currentTaskId);
  if (!task) return;

  const changed = {};
  for (const [f, v] of Object.entries(changes)) {
    const curr = Array.isArray(task[f]) ? JSON.stringify(task[f]) : task[f];
    const next = Array.isArray(v)       ? JSON.stringify(v)       : v;
    if (curr !== next) { changed[f] = { old: task[f], new: v }; task[f] = v; }
  }
  if (Object.keys(changed).length === 0) return;

  task.updatedAt = new Date().toISOString();

  if (changed.status) {
    if (changed.status.new === 'done') task.completedAt = task.completedAt || new Date().toISOString();
    else task.completedAt = null;
  }

  await DB.tasks.put(task);

  for (const [field, { old: oldVal, new: newVal }] of Object.entries(changed)) {
    let action = 'updated';
    if (field === 'status') {
      action = newVal === 'done' ? 'completed' : oldVal === 'done' ? 'reopened' : 'moved';
    }
    await DB.history.add({ taskId: currentTaskId, action, field, oldValue: oldVal, newValue: newVal });
  }

  // Refresh kanban in background
  renderKanban();
  if (changed.tags) { renderTagsPreview(task.tags || []); updateTagFilters(); }
  await renderTaskHistory(currentTaskId);
}

async function applyStatusChange(taskId, newStatus) {
  const task = await DB.tasks.get(taskId);
  if (!task) return null;
  if (task.status === newStatus) return task;
  const oldStatus = task.status;
  task.status = newStatus;
  task.updatedAt = new Date().toISOString();
  if (newStatus === 'done') task.completedAt = task.completedAt || new Date().toISOString();
  else task.completedAt = null;
  await DB.tasks.put(task);
  const action = newStatus === 'done' ? 'completed' : oldStatus === 'done' ? 'reopened' : 'moved';
  await DB.history.add({ taskId, action, field: 'status', oldValue: oldStatus, newValue: newStatus });
  renderKanban();
  return task;
}

async function applyPriorityChange(taskId, newPriority) {
  const task = await DB.tasks.get(taskId);
  if (!task) return null;
  if (task.priority === newPriority) return task;
  const oldPriority = task.priority;
  task.priority = newPriority;
  task.updatedAt = new Date().toISOString();
  await DB.tasks.put(task);
  await DB.history.add({ taskId, action: 'updated', field: 'priority', oldValue: oldPriority, newValue: newPriority });
  renderKanban();
  return task;
}

// ============================================================
// TASK VIEW MODAL
// ============================================================
async function openTaskViewModal(taskId) {
  currentViewTaskId = taskId;
  showLoading();
  try {
    const task = await DB.tasks.get(taskId);
    if (!task) { currentViewTaskId = null; return; }
    renderViewModal(task);
    await renderViewAttachments(taskId);
    await renderViewHistory(taskId);
    document.getElementById('task-view-overlay').classList.remove('hidden');
  } finally {
    hideLoading();
  }
}

function renderViewModal(task) {
  // Title
  document.getElementById('view-title').textContent = task.title || 'Untitled';

  // Status dropdown — track previous for rollback
  const statusEl = document.getElementById('view-task-status');
  statusEl.value = task.status;
  statusEl.dataset.previous = task.status;
  styleStatusSelect(statusEl);

  // Priority dropdown
  document.getElementById('view-task-priority').value = task.priority;
  stylePrioritySelect(
    document.getElementById('view-prio-dot-active'),
    document.getElementById('view-prio-label-active'),
    task.priority
  );

  // Description
  const descSection = document.getElementById('view-description-section');
  const descEl = document.getElementById('view-description');
  if (task.description && task.description.trim()) {
    descEl.textContent = task.description;
    descSection.classList.remove('is-empty');
  } else {
    descSection.classList.add('is-empty');
  }

  // Solution
  const solSection = document.getElementById('view-solution-section');
  const solEl = document.getElementById('view-solution');
  if (task.solution && task.solution.trim()) {
    solEl.textContent = task.solution;
    solSection.classList.remove('is-empty');
  } else {
    solSection.classList.add('is-empty');
  }

  // Meta row: due date + tags
  const metaRow = document.getElementById('view-meta-row');
  metaRow.innerHTML = '';
  let hasMeta = false;

  const due = dueDateInfo(task.dueDate);
  if (due) {
    const pill = document.createElement('span');
    pill.className = `view-meta-pill ${due.cls}`;
    pill.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
    pill.appendChild(document.createTextNode(' ' + due.text));
    metaRow.appendChild(pill);
    hasMeta = true;
  }

  if (task.tags && task.tags.length > 0) {
    task.tags.forEach(tag => {
      const pill = document.createElement('span');
      pill.className = 'tag-pill';
      pill.style.background = tagBg(tag);
      pill.textContent = tag;
      metaRow.appendChild(pill);
    });
    hasMeta = true;
  }

  metaRow.classList.toggle('is-empty', !hasMeta);

  // Reset history collapsed state on each open
  viewHistoryExpanded = false;
  document.getElementById('view-history-toggle').classList.remove('expanded');
  document.getElementById('view-history-list').classList.remove('expanded');
}

async function closeTaskViewModal() {
  currentViewTaskId = null;
  document.getElementById('task-view-overlay').classList.add('hidden');
}

async function renderViewAttachments(taskId) {
  const section   = document.getElementById('view-attachments-section');
  const filesEl   = document.getElementById('view-attachments-files');
  const imagesEl  = document.getElementById('view-attachments-images');
  filesEl.innerHTML  = '';
  imagesEl.innerHTML = '';

  const attachments = await DB.attachments.getByTask(taskId);
  if (attachments.length === 0) {
    section.classList.add('is-empty');
    return;
  }
  section.classList.remove('is-empty');

  const images = attachments.filter(a => a.mimeType.startsWith('image/'));
  const files  = attachments.filter(a => !a.mimeType.startsWith('image/'));

  // Non-image cards (top)
  files.forEach(att => {
    const card = document.createElement('div');
    card.className = 'view-file-card';

    const icon = document.createElement('div');
    icon.className = 'view-file-icon';
    icon.textContent = fileTypeIcon(att.mimeType);

    const info = document.createElement('div');
    info.className = 'view-file-info';
    const name = document.createElement('div');
    name.className = 'view-file-name';
    name.textContent = att.fileName;
    name.title = att.fileName;
    const size = document.createElement('div');
    size.className = 'view-file-size';
    size.textContent = formatFileSize(att.size);
    info.appendChild(name);
    info.appendChild(size);

    const dlBtn = document.createElement('button');
    dlBtn.className = 'icon-btn';
    dlBtn.title = 'Download';
    dlBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    dlBtn.addEventListener('click', () => downloadAttachment(att));

    card.appendChild(icon);
    card.appendChild(info);
    card.appendChild(dlBtn);
    filesEl.appendChild(card);
  });

  // Image previews (bottom, full-width vertical stack)
  const imageUrls = images.map(att => att.signedUrl);
  images.forEach((att, idx) => {
    const img = document.createElement('img');
    img.src = att.signedUrl;
    img.alt = att.fileName;
    img.loading = 'lazy';
    img.addEventListener('error', () => {
      img.alt = 'Image unavailable';
      img.style.cursor = 'default';
      img.dataset.broken = '1';
    });
    img.addEventListener('click', () => {
      if (img.dataset.broken) return;
      openLightbox(imageUrls, idx);
    });
    imagesEl.appendChild(img);
  });
}

async function renderViewHistory(taskId) {
  const list = document.getElementById('view-history-list');
  const countEl = document.getElementById('view-history-count');
  list.innerHTML = '';
  const history = await DB.history.getByTask(taskId);
  countEl.textContent = `History (${history.length})`;

  if (history.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--text-3);font-size:0.78rem;text-align:center;padding:8px 0';
    empty.textContent = 'No history yet';
    list.appendChild(empty);
    return;
  }

  history.forEach(h => {
    const meta = ACTION_META[h.action] || { icon: '○', label: h.action, color: '#94a3b8' };
    const item = document.createElement('div');
    item.className = 'history-item';

    const dot = document.createElement('div');
    dot.className = 'history-dot';
    dot.style.background = meta.color;

    const content = document.createElement('div');
    content.className = 'history-content';

    const action = document.createElement('div');
    action.className = 'history-action';
    action.textContent = `${meta.icon} ${meta.label}`;

    const time = document.createElement('div');
    time.className = 'history-time';
    time.textContent = formatRelativeTime(h.timestamp);

    content.appendChild(action);
    if (h.field && h.field !== 'order' && h.oldValue !== null && h.newValue !== null) {
      const detail = document.createElement('div');
      detail.className = 'history-detail';
      const ov = String(Array.isArray(h.oldValue) ? h.oldValue.join(', ') : h.oldValue);
      const nv = String(Array.isArray(h.newValue) ? h.newValue.join(', ') : h.newValue);
      detail.textContent = `${h.field}: ${ov.slice(0,20)} → ${nv.slice(0,20)}`;
      content.appendChild(detail);
    }
    content.appendChild(time);

    item.appendChild(dot);
    item.appendChild(content);
    list.appendChild(item);
  });
}

function toggleViewHistory() {
  viewHistoryExpanded = !viewHistoryExpanded;
  document.getElementById('view-history-toggle').classList.toggle('expanded', viewHistoryExpanded);
  document.getElementById('view-history-list').classList.toggle('expanded', viewHistoryExpanded);
}

function openLightbox(images, index) {
  if (!images || images.length === 0) return;
  lightboxImages = images;
  lightboxIndex = Math.max(0, Math.min(index, images.length - 1));
  const img = document.getElementById('lightbox-img');
  img.src = lightboxImages[lightboxIndex];
  const multi = lightboxImages.length > 1;
  document.getElementById('lightbox-prev').classList.toggle('hidden', !multi);
  document.getElementById('lightbox-next').classList.toggle('hidden', !multi);
  document.getElementById('lightbox-overlay').classList.remove('hidden');
}

function closeLightbox() {
  document.getElementById('lightbox-overlay').classList.add('hidden');
  document.getElementById('lightbox-img').src = '';
  lightboxImages = [];
  lightboxIndex = 0;
}

function lightboxPrev() {
  if (lightboxImages.length < 2) return;
  lightboxIndex = (lightboxIndex - 1 + lightboxImages.length) % lightboxImages.length;
  document.getElementById('lightbox-img').src = lightboxImages[lightboxIndex];
}

function lightboxNext() {
  if (lightboxImages.length < 2) return;
  lightboxIndex = (lightboxIndex + 1) % lightboxImages.length;
  document.getElementById('lightbox-img').src = lightboxImages[lightboxIndex];
}

function styleStatusSelect(selectEl) {
  const colors = {
    backlog: '#64748b', todo: '#3b82f6', 'in-progress': '#f59e0b', done: '#22c55e'
  };
  selectEl.style.borderColor = colors[selectEl.value] || '';
  selectEl.style.color = colors[selectEl.value] || '';
}

function updateStatusSelectStyle() {
  styleStatusSelect(document.getElementById('task-status'));
}

function stylePrioritySelect(dotEl, labelEl, value) {
  const meta = PRIORITY_META[value] || PRIORITY_META['medium'];
  if (dotEl)   dotEl.style.backgroundColor = meta.color;
  if (labelEl) labelEl.textContent         = meta.label;
}

function updatePrioritySelectStyle() {
  stylePrioritySelect(
    document.getElementById('prio-dot-active'),
    document.getElementById('prio-label-active'),
    document.getElementById('task-priority').value
  );
}

function renderTagsPreview(tags) {
  const preview = document.getElementById('task-tags-preview');
  preview.innerHTML = '';
  tags.forEach(tag => {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.style.background = tagBg(tag);
    pill.textContent = tag;
    preview.appendChild(pill);
  });
}

// ============================================================
// QUICK ADD MODAL
// ============================================================
let quickAddDefaultStatus = 'todo';

function openQuickAdd(status = 'todo') {
  quickAddDefaultStatus = status;
  const sel = document.getElementById('quick-status-select');
  sel.value = status;
  document.getElementById('quick-title-input').value = '';
  document.getElementById('quick-add-overlay').classList.remove('hidden');
  setTimeout(() => document.getElementById('quick-title-input').focus(), 50);
}

function closeQuickAdd() {
  document.getElementById('quick-add-overlay').classList.add('hidden');
}

async function submitQuickAdd() {
  const title    = document.getElementById('quick-title-input').value.trim();
  const status   = document.getElementById('quick-status-select').value;
  const priority = document.getElementById('quick-priority-select').value;
  if (!title) {
    document.getElementById('quick-title-input').classList.add('shake');
    setTimeout(() => document.getElementById('quick-title-input').classList.remove('shake'), 400);
    return;
  }
  const btn = document.getElementById('quick-add-submit');
  btn.disabled = true;
  btn.textContent = 'Creating…';
  showLoading();
  closeQuickAdd();
  showPageOverlay();
  try {
    const task = await createTask(status, title, priority);
    await openTaskModal(task.id);
  } catch (e) {
    console.error('Failed to create task:', e);
    hidePageOverlay();
    openQuickAdd(status);
    document.getElementById('quick-title-input').value = title;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Add Task';
    hideLoading();
  }
}

// ============================================================
// ATTACHMENTS
// ============================================================
async function renderAttachments(taskId) {
  const list = document.getElementById('attachments-list');
  list.innerHTML = '';
  const attachments = await DB.attachments.getByTask(taskId);

  attachments.forEach(att => {
    const item = document.createElement('div');
    item.className = 'attachment-item';

    if (att.mimeType.startsWith('image/')) {
      const img = document.createElement('img');
      img.className = 'attachment-thumb';
      img.src = att.signedUrl;
      img.alt = att.fileName;
      item.appendChild(img);
    } else {
      const icon = document.createElement('div');
      icon.className = 'attachment-icon';
      icon.textContent = fileTypeIcon(att.mimeType);
      item.appendChild(icon);
    }

    const info = document.createElement('div');
    info.className = 'attachment-info';

    const name = document.createElement('div');
    name.className = 'attachment-name';
    name.textContent = att.fileName;

    const size = document.createElement('div');
    size.className = 'attachment-size';
    size.textContent = formatFileSize(att.size);

    info.appendChild(name);
    info.appendChild(size);
    item.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'attachment-actions';

    // Download
    const dlBtn = document.createElement('button');
    dlBtn.className = 'icon-btn';
    dlBtn.title = 'Download';
    dlBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    dlBtn.addEventListener('click', () => downloadAttachment(att));

    // Delete
    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn danger';
    delBtn.title = 'Remove attachment';
    delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;
    delBtn.addEventListener('click', () => removeAttachment(att.id, taskId));

    actions.appendChild(dlBtn);
    actions.appendChild(delBtn);
    item.appendChild(actions);
    list.appendChild(item);
  });
}

async function handleFileUpload(taskId, files) {
  const MAX_SIZE = 50 * 1024 * 1024;
  showLoading();
  try {
    for (const file of files) {
      if (file.size > MAX_SIZE) {
        alert(`File "${file.name}" is too large (max 50MB).`);
        continue;
      }
      const att = {
        id:        generateId(),
        taskId,
        fileName:  file.name,
        mimeType:  file.type || 'application/octet-stream',
        size:      file.size,
        blob:      file,
        createdAt: new Date().toISOString(),
      };
      await DB.attachments.put(att);
      await DB.history.add({ taskId, action: 'attachment_added', field: 'attachment', oldValue: null, newValue: file.name });
    }
    await renderAttachments(taskId);
    renderKanban();
  } finally {
    hideLoading();
  }
}

function downloadAttachment(att) {
  const a    = document.createElement('a');
  a.href     = att.signedUrl;
  a.download = att.fileName;
  a.target   = '_blank';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 1000);
}

async function removeAttachment(attId, taskId) {
  showLoading();
  try {
    const att = await DB.attachments.get(attId);
    if (!att) return;
    await DB.attachments.delete(attId);
    await DB.history.add({ taskId, action: 'attachment_removed', field: 'attachment', oldValue: att.fileName, newValue: null });
    await renderAttachments(taskId);
    renderKanban();
  } finally {
    hideLoading();
  }
}

// ============================================================
// TASK HISTORY (in modal sidebar)
// ============================================================
async function renderTaskHistory(taskId) {
  const list = document.getElementById('task-history-list');
  list.innerHTML = '';
  const history = await DB.history.getByTask(taskId);

  if (history.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--text-3);font-size:0.78rem;text-align:center;padding:16px 0';
    empty.textContent = 'No history yet';
    list.appendChild(empty);
    return;
  }

  history.forEach(h => {
    const meta = ACTION_META[h.action] || { icon: '○', label: h.action, color: '#94a3b8' };
    const item = document.createElement('div');
    item.className = 'history-item';

    const dot = document.createElement('div');
    dot.className = 'history-dot';
    dot.style.background = meta.color;

    const content = document.createElement('div');
    content.className = 'history-content';

    const action = document.createElement('div');
    action.className = 'history-action';
    action.textContent = `${meta.icon} ${meta.label}`;

    const time = document.createElement('div');
    time.className = 'history-time';
    time.textContent = formatRelativeTime(h.timestamp);

    content.appendChild(action);
    if (h.field && h.field !== 'order' && h.oldValue !== null && h.newValue !== null) {
      const detail = document.createElement('div');
      detail.className = 'history-detail';
      const ov = String(Array.isArray(h.oldValue) ? h.oldValue.join(', ') : h.oldValue);
      const nv = String(Array.isArray(h.newValue) ? h.newValue.join(', ') : h.newValue);
      detail.textContent = `${h.field}: ${ov.slice(0,20)} → ${nv.slice(0,20)}`;
      content.appendChild(detail);
    }
    content.appendChild(time);

    item.appendChild(dot);
    item.appendChild(content);
    list.appendChild(item);
  });
}

// ============================================================
// ACTIVITY LOG VIEW
// ============================================================
async function renderActivityLog() {
  const filter = document.getElementById('activity-filter').value;
  const list   = document.getElementById('activity-list');
  list.innerHTML = '';

  const history = await DB.history.getAll(filter, 300);

  if (history.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'activity-empty';
    empty.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><div>No activity yet</div><div style="font-size:0.78rem">Create and manage tasks to see your activity here</div>`;
    list.appendChild(empty);
    return;
  }

  // Fetch all tasks for title lookup
  const allTasks = await DB.tasks.getAll();
  const taskMap = {};
  allTasks.forEach(t => { taskMap[t.id] = t; });

  history.forEach(h => {
    const meta  = ACTION_META[h.action] || { icon: '○', label: h.action, color: '#94a3b8' };
    const taskTitle = taskMap[h.taskId]?.title || (h.oldValue && typeof h.oldValue === 'string' ? h.oldValue : 'Deleted task');

    const item = document.createElement('div');
    item.className = 'activity-item';

    const iconEl = document.createElement('div');
    iconEl.className = 'activity-icon';
    iconEl.style.cssText = `background:${meta.color}22;color:${meta.color}`;
    iconEl.textContent = meta.icon;

    const content = document.createElement('div');
    content.className = 'activity-content';

    const titleEl = document.createElement('div');
    titleEl.className = 'activity-title';
    titleEl.textContent = taskTitle;
    if (taskMap[h.taskId]) {
      titleEl.style.cursor = 'pointer';
      titleEl.addEventListener('click', () => openTaskViewModal(h.taskId));
    }

    const detail = document.createElement('div');
    detail.className = 'activity-detail';
    let detailText = meta.label;
    if (h.field === 'status' && h.oldValue && h.newValue) {
      detailText += ` · ${h.oldValue} → ${h.newValue}`;
    } else if (h.field && h.field !== 'order' && h.newValue) {
      detailText += ` · ${h.field}`;
    }
    detail.textContent = detailText;

    const time = document.createElement('div');
    time.className = 'activity-time';
    time.textContent = formatRelativeTime(h.timestamp);

    content.appendChild(titleEl);
    content.appendChild(detail);
    content.appendChild(time);

    item.appendChild(iconEl);
    item.appendChild(content);
    list.appendChild(item);
  });
}

// ============================================================
// DASHBOARD
// ============================================================
async function renderDashboard() {
  // Date label
  const dateEl = document.getElementById('dashboard-date');
  dateEl.textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const now     = new Date();
  const todayStart = new Date(now); todayStart.setHours(0,0,0,0);
  const weekStart  = new Date(now); weekStart.setDate(now.getDate() - 7);
  const monthStart = new Date(now); monthStart.setDate(now.getDate() - 30);

  const [todayItems, weekItems, monthItems, allTasks] = await Promise.all([
    DB.history.getCompletedBetween(todayStart, now),
    DB.history.getCompletedBetween(weekStart, now),
    DB.history.getCompletedBetween(monthStart, now),
    DB.tasks.getAll(),
  ]);

  const today    = todayStart;
  const overdue  = allTasks.filter(t => t.dueDate && new Date(t.dueDate + 'T00:00:00') < today && t.status !== 'done');
  const total    = allTasks.length;
  const totalDone = allTasks.filter(t => t.status === 'done').length;

  // Stats
  renderStats([
    { label: 'Completed Today',     value: todayItems.length,  sub: `of ${total} total tasks`,       cls: todayItems.length > 0 ? 'success' : '' },
    { label: 'Completed This Week', value: weekItems.length,   sub: 'last 7 days',                    cls: 'accent' },
    { label: 'Completed All Time',  value: totalDone,          sub: `${total > 0 ? Math.round(totalDone/total*100) : 0}% completion rate`, cls: '' },
    { label: 'Overdue Tasks',       value: overdue.length,     sub: overdue.length > 0 ? 'need attention' : 'all on track!', cls: overdue.length > 0 ? 'danger' : 'success' },
  ]);

  // Charts
  // Group completions by date for trend
  const completionsByDate = {};
  monthItems.forEach(h => {
    const d = h.timestamp.slice(0,10);
    completionsByDate[d] = (completionsByDate[d] || 0) + 1;
  });

  // Priority counts
  const priorityCounts = { urgent: 0, high: 0, medium: 0, low: 0 };
  allTasks.filter(t => t.status !== 'done').forEach(t => {
    if (priorityCounts[t.priority] !== undefined) priorityCounts[t.priority]++;
  });

  // Wait for view to be visible before measuring canvas
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      drawTrendChart(document.getElementById('chart-trend'), completionsByDate);
      drawPriorityChart(document.getElementById('chart-priority'), priorityCounts);
    });
  });

  // Upcoming + overdue tasks
  renderUpcoming(allTasks);
}

function renderStats(items) {
  const grid = document.getElementById('stats-grid');
  grid.innerHTML = '';
  items.forEach(({ label, value, sub, cls }) => {
    const card = document.createElement('div');
    card.className = `stat-card ${cls || ''}`;

    const l = document.createElement('div'); l.className = 'stat-label'; l.textContent = label;
    const v = document.createElement('div'); v.className = 'stat-value'; v.textContent = value;
    const s = document.createElement('div'); s.className = 'stat-sub';   s.textContent = sub;

    card.appendChild(l); card.appendChild(v); card.appendChild(s);
    grid.appendChild(card);
  });
}

function renderUpcoming(allTasks) {
  const list = document.getElementById('upcoming-list');
  list.innerHTML = '';

  const today = new Date(); today.setHours(0,0,0,0);
  const nextWeek = new Date(today); nextWeek.setDate(today.getDate() + 7);

  const relevant = allTasks
    .filter(t => t.dueDate && t.status !== 'done')
    .filter(t => new Date(t.dueDate + 'T00:00:00') <= nextWeek)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
    .slice(0, 10);

  if (relevant.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--text-3);font-size:0.875rem;padding:20px 0;text-align:center';
    empty.textContent = 'No upcoming due dates in the next 7 days.';
    list.appendChild(empty);
    return;
  }

  relevant.forEach(task => {
    const due = dueDateInfo(task.dueDate);
    const item = document.createElement('div');
    item.className = 'upcoming-item';
    item.addEventListener('click', () => openTaskViewModal(task.id));

    const dot = document.createElement('div');
    dot.className = 'upcoming-priority-dot';
    dot.style.background = PRIORITY_META[task.priority]?.color || 'var(--text-3)';

    const title = document.createElement('div');
    title.className = 'upcoming-title';
    title.textContent = task.title;

    const dueEl = document.createElement('div');
    dueEl.className = `upcoming-due ${due ? due.cls : ''}`;
    dueEl.textContent = due ? due.text : '';

    const status = document.createElement('div');
    status.style.cssText = 'font-size:0.72rem;color:var(--text-3);margin-left:4px';
    status.textContent = COLUMNS.find(c => c.status === task.status)?.label || task.status;

    item.appendChild(dot);
    item.appendChild(title);
    item.appendChild(status);
    item.appendChild(dueEl);
    list.appendChild(item);
  });
}

// ============================================================
// CANVAS CHARTS
// ============================================================
function drawTrendChart(canvas, completionsByDate) {
  if (!canvas) return;
  const wrap = canvas.parentElement;
  const w = wrap.clientWidth  || 400;
  const h = wrap.clientHeight || 160;
  if (!w || !h) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width  = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const dark       = isDark();
  const textColor  = dark ? '#9aa0c0' : '#5a6270';
  const gridColor  = dark ? '#2c2f4533' : '#e2e6ef';
  const accent     = '#8b5cf6';
  const pad = { top: 16, right: 16, bottom: 32, left: 32 };
  const cw = w - pad.left - pad.right;
  const ch = h - pad.top - pad.bottom;
  const days = 14;

  const labels = [];
  const values = [];
  const now2   = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now2); d.setDate(now2.getDate() - i);
    const key = d.toISOString().slice(0,10);
    labels.push(d);
    values.push(completionsByDate[key] || 0);
  }
  const maxVal = Math.max(...values, 1);
  const xStep  = cw / (days - 1);

  // Grid lines + Y labels
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (ch / 4) * i;
    ctx.strokeStyle = gridColor;
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(pad.left + cw, y); ctx.stroke();
    const val = Math.round(maxVal * (1 - i / 4));
    ctx.fillStyle = textColor;
    ctx.font = '10px system-ui,sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(val, pad.left - 4, y + 4);
  }

  // X labels (every 2 days)
  const dnames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.font = '10px system-ui,sans-serif';
  for (let i = 0; i < days; i += 2) {
    const x = pad.left + i * xStep;
    ctx.fillText(dnames[labels[i].getDay()], x, h - 6);
  }

  // Fill gradient
  const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ch);
  grad.addColorStop(0, dark ? 'rgba(139,92,246,0.35)' : 'rgba(124,58,237,0.15)');
  grad.addColorStop(1, 'rgba(139,92,246,0)');
  ctx.beginPath();
  for (let i = 0; i < days; i++) {
    const x = pad.left + i * xStep;
    const y = pad.top + ch - (values[i] / maxVal) * ch;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.lineTo(pad.left + (days-1) * xStep, pad.top + ch);
  ctx.lineTo(pad.left, pad.top + ch);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Line
  ctx.beginPath();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  for (let i = 0; i < days; i++) {
    const x = pad.left + i * xStep;
    const y = pad.top + ch - (values[i] / maxVal) * ch;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Dots for non-zero days
  for (let i = 0; i < days; i++) {
    if (values[i] === 0) continue;
    const x = pad.left + i * xStep;
    const y = pad.top + ch - (values[i] / maxVal) * ch;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = dark ? '#1a1d2e' : '#fff';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawPriorityChart(canvas, counts) {
  if (!canvas) return;
  const wrap = canvas.parentElement;
  const w = wrap.clientWidth  || 400;
  const h = wrap.clientHeight || 160;
  if (!w || !h) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width  = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const dark      = isDark();
  const textColor = dark ? '#9aa0c0' : '#5a6270';
  const bgBar     = dark ? '#2c2f45' : '#f1f3f9';

  const priorities = [
    { key: 'urgent', label: 'Urgent', color: '#ef4444' },
    { key: 'high',   label: 'High',   color: '#f97316' },
    { key: 'medium', label: 'Medium', color: '#f59e0b' },
    { key: 'low',    label: 'Low',    color: '#22c55e' },
  ];

  const maxCount = Math.max(...priorities.map(p => counts[p.key] || 0), 1);
  const barH  = 26;
  const gap   = 12;
  const padL  = 72;
  const padR  = 30;
  const padT  = 8;
  const cw    = w - padL - padR;
  const total = priorities.length * (barH + gap) - gap;
  const startY = padT + (h - padT - total) / 2;

  ctx.font = '11px system-ui,sans-serif';
  priorities.forEach((p, i) => {
    const count = counts[p.key] || 0;
    const y     = startY + i * (barH + gap);
    const barW  = (count / maxCount) * cw;

    // Label
    ctx.fillStyle = textColor;
    ctx.textAlign = 'right';
    ctx.fillText(p.label, padL - 8, y + barH / 2 + 4);

    // Background
    ctx.fillStyle = bgBar;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(padL, y, cw, barH, 5);
    else { ctx.rect(padL, y, cw, barH); }
    ctx.fill();

    // Value bar
    if (count > 0) {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(padL, y, barW, barH, 5);
      else { ctx.rect(padL, y, barW, barH); }
      ctx.fill();
    }

    // Count text
    ctx.textAlign = 'center';
    ctx.font = 'bold 11px system-ui,sans-serif';
    if (barW > 28) {
      ctx.fillStyle = '#fff';
      ctx.fillText(count, padL + barW / 2, y + barH / 2 + 4);
    } else {
      ctx.fillStyle = textColor;
      ctx.fillText(count, padL + cw + 16, y + barH / 2 + 4);
    }
    ctx.font = '11px system-ui,sans-serif';
  });
}

// ============================================================
// SEARCH & FILTERS
// ============================================================
async function handleSearch(query) {
  state.search = query.trim();
  if (state.currentView === 'kanban') await renderKanban();
}

function setFilter(type, value) {
  // Toggle off if same value
  if (state.filters[type] === value) {
    state.filters[type] = null;
  } else {
    state.filters[type] = value;
  }

  // Update UI
  document.querySelectorAll('.filter-chip').forEach(btn => {
    if (btn.dataset.filterType === type) {
      btn.classList.toggle('active', btn.dataset.filterValue === state.filters[type]);
    }
  });

  const hasAny = Object.values(state.filters).some(Boolean) || state.search;
  document.getElementById('clear-filters').style.display = hasAny ? '' : 'none';

  if (state.currentView === 'kanban') renderKanban();
}

function clearAllFilters() {
  state.filters = { priority: null, due: null, tag: null };
  state.search  = '';
  document.getElementById('search-input').value = '';
  document.querySelectorAll('.filter-chip').forEach(btn => btn.classList.remove('active'));
  document.getElementById('clear-filters').style.display = 'none';
  if (state.currentView === 'kanban') renderKanban();
}

// ============================================================
// THEME
// ============================================================
function applyTheme(theme, save = true) {
  document.documentElement.dataset.theme = theme;
  const sun  = document.getElementById('icon-sun');
  const moon = document.getElementById('icon-moon');
  if (theme === 'dark') {
    sun.style.display  = 'none';
    moon.style.display = '';
  } else {
    sun.style.display  = '';
    moon.style.display = 'none';
  }
  if (save) DB.settings.put('theme', theme);

  // Redraw charts if dashboard visible
  if (state.currentView === 'dashboard') {
    setTimeout(() => renderDashboard(), 100);
  }
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

// ============================================================
// DELETE CONFIRMATION
// ============================================================
function showDeleteConfirm(taskId) {
  pendingDelTask = taskId;
  document.getElementById('confirm-overlay').classList.remove('hidden');
}

function closeDeleteConfirm() {
  pendingDelTask = null;
  document.getElementById('confirm-overlay').classList.add('hidden');
}

async function confirmDelete() {
  if (!pendingDelTask) return;
  showLoading();
  try {
    const id = pendingDelTask;
    closeDeleteConfirm();
    if (currentTaskId === id) await closeTaskModal();
    if (currentViewTaskId === id) await closeTaskViewModal();
    await deleteTask(id);
  } finally {
    hideLoading();
  }
}

// ============================================================
// EVENT LISTENERS
// ============================================================
function setupEventListeners() {

  // ---- Navigation ----
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // ---- Sidebar toggle ----
  document.getElementById('sidebar-toggle').addEventListener('click', toggleSidebar);

  // ---- Theme toggle ----
  document.getElementById('theme-toggle').addEventListener('click', toggleTheme);

  // ---- Logout ----
  document.getElementById('logout-btn').addEventListener('click', signOut);

  // ---- Help / shortcuts ----
  document.getElementById('help-btn').addEventListener('click', () => {
    document.getElementById('help-overlay').classList.remove('hidden');
  });
  document.getElementById('close-help').addEventListener('click', () => {
    document.getElementById('help-overlay').classList.add('hidden');
  });

  // ---- New task button ----
  document.getElementById('new-task-btn').addEventListener('click', () => openQuickAdd());

  // ---- Search ----
  const searchInput = document.getElementById('search-input');
  let searchTimer;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => handleSearch(searchInput.value), 250);
  });
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Escape') { searchInput.value = ''; handleSearch(''); searchInput.blur(); }
  });

  // ---- Filters ----
  document.addEventListener('click', e => {
    const chip = e.target.closest('.filter-chip');
    if (chip) setFilter(chip.dataset.filterType, chip.dataset.filterValue);
  });
  document.getElementById('clear-filters').addEventListener('click', clearAllFilters);

  // ---- Activity filter ----
  document.getElementById('activity-filter').addEventListener('change', () => {
    if (state.currentView === 'activity') renderActivityLog();
  });

  // ---- Modal: task detail ----
  document.getElementById('close-modal-btn').addEventListener('click', closeTaskModal);
  document.getElementById('save-task-btn').addEventListener('click', async () => {
    await closeTaskModal();
  });
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('modal-overlay')) closeTaskModal();
  });
  // ---- View modal: close button + backdrop ----
  document.getElementById('view-close-btn').addEventListener('click', closeTaskViewModal);
  document.getElementById('task-view-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('task-view-overlay')) closeTaskViewModal();
  });
  document.getElementById('view-history-toggle').addEventListener('click', toggleViewHistory);

  // ---- View modal: status dropdown ----
  // `dataset.previous` is set in renderViewModal before any change fires.
  // We read it BEFORE updating because the browser already mutated `.value` by the time `change` fires.
  const viewStatusEl = document.getElementById('view-task-status');
  viewStatusEl.addEventListener('change', async () => {
    if (!currentViewTaskId) return;
    const newValue = viewStatusEl.value;
    const previous = viewStatusEl.dataset.previous;
    try {
      await applyStatusChange(currentViewTaskId, newValue);
      styleStatusSelect(viewStatusEl);
      viewStatusEl.dataset.previous = newValue;
      // Re-render history if expanded so new entry shows
      if (viewHistoryExpanded) await renderViewHistory(currentViewTaskId);
      // Always update count
      const history = await DB.history.getByTask(currentViewTaskId);
      document.getElementById('view-history-count').textContent = `History (${history.length})`;
    } catch (err) {
      console.error('Failed to update status:', err);
      alert('Failed to update status. Please try again.');
      viewStatusEl.value = previous;
      styleStatusSelect(viewStatusEl);
    }
  });

  // ---- View modal: priority dropdown ----
  const viewPrioBtn = document.getElementById('view-priority-select-btn');
  const viewPrioMenu = document.getElementById('view-priority-dropdown');

  viewPrioBtn.addEventListener('click', e => {
    e.stopPropagation();
    viewPrioMenu.classList.toggle('hidden');
  });

  document.addEventListener('click', e => {
    if (!viewPrioMenu.contains(e.target) && e.target !== viewPrioBtn) {
      viewPrioMenu.classList.add('hidden');
    }
  });

  viewPrioMenu.querySelectorAll('.prio-option').forEach(opt => {
    opt.addEventListener('click', async e => {
      e.stopPropagation();
      if (!currentViewTaskId) return;
      const newValue = opt.dataset.value;
      const hidden = document.getElementById('view-task-priority');
      const previous = hidden.value;
      viewPrioMenu.classList.add('hidden');
      try {
        await applyPriorityChange(currentViewTaskId, newValue);
        hidden.value = newValue;
        stylePrioritySelect(
          document.getElementById('view-prio-dot-active'),
          document.getElementById('view-prio-label-active'),
          newValue
        );
        if (viewHistoryExpanded) await renderViewHistory(currentViewTaskId);
        const history = await DB.history.getByTask(currentViewTaskId);
        document.getElementById('view-history-count').textContent = `History (${history.length})`;
      } catch (err) {
        console.error('Failed to update priority:', err);
        alert('Failed to update priority. Please try again.');
        // hidden.value remained previous; styling still old, no rollback needed
      }
    });
  });

  // ---- View modal: Edit button ----
  document.getElementById('view-edit-btn').addEventListener('click', async () => {
    if (!currentViewTaskId) return;
    const taskId = currentViewTaskId;
    await closeTaskViewModal();
    await openTaskModal(taskId);
  });

  // ---- View modal: Delete button ----
  document.getElementById('view-delete-btn').addEventListener('click', () => {
    if (!currentViewTaskId) return;
    showDeleteConfirm(currentViewTaskId);
  });

  // ---- Lightbox ----
  document.getElementById('lightbox-close').addEventListener('click', closeLightbox);
  document.getElementById('lightbox-prev').addEventListener('click', lightboxPrev);
  document.getElementById('lightbox-next').addEventListener('click', lightboxNext);
  document.getElementById('lightbox-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('lightbox-overlay')) closeLightbox();
  });

  // Auto-save: title
  const titleInput = document.getElementById('task-title-input');
  titleInput.addEventListener('input',  () => scheduleTaskSave('title', titleInput.value.trim() || 'Untitled'));
  titleInput.addEventListener('blur',   () => { if (saveTimer) { clearTimeout(saveTimer); flushTaskSave(); }});

  // Auto-save: description
  const descInput = document.getElementById('task-description-input');
  descInput.addEventListener('input',  () => scheduleTaskSave('description', descInput.value));
  descInput.addEventListener('blur',   () => { if (saveTimer) { clearTimeout(saveTimer); flushTaskSave(); }});

  // Auto-save: solution
  const solutionInput = document.getElementById('task-solution-input');
  solutionInput.addEventListener('input',  () => scheduleTaskSave('solution', solutionInput.value));
  solutionInput.addEventListener('blur',   () => { if (saveTimer) { clearTimeout(saveTimer); flushTaskSave(); }});

  // Immediate save: status
  document.getElementById('task-status').addEventListener('change', e => {
    scheduleTaskSave('status', e.target.value);
    updateStatusSelectStyle();
    clearTimeout(saveTimer);
    flushTaskSave();
  });

  // Custom priority dropdown
  const prioBtn      = document.getElementById('priority-select-btn');
  const prioDropdown = document.getElementById('priority-dropdown');
  const prioInput    = document.getElementById('task-priority');

  prioBtn.addEventListener('click', () => prioDropdown.classList.toggle('hidden'));

  prioDropdown.querySelectorAll('.prio-option').forEach(opt => {
    opt.addEventListener('click', () => {
      prioInput.value = opt.dataset.value;
      prioDropdown.classList.add('hidden');
      updatePrioritySelectStyle();
      scheduleTaskSave('priority', opt.dataset.value);
      clearTimeout(saveTimer);
      flushTaskSave();
    });
  });

  document.addEventListener('click', e => {
    if (!prioBtn.contains(e.target) && !prioDropdown.contains(e.target)) {
      prioDropdown.classList.add('hidden');
    }
  });

  // Immediate save: due date
  document.getElementById('task-due-date-input').addEventListener('change', e => {
    scheduleTaskSave('dueDate', e.target.value || null);
    clearTimeout(saveTimer);
    flushTaskSave();
  });

  // Tags: parse on blur
  const tagsInput = document.getElementById('task-tags-input');
  tagsInput.addEventListener('blur', () => {
    const tags = parseTags(tagsInput.value);
    tagsInput.value = tags.join(', ');
    scheduleTaskSave('tags', tags);
    clearTimeout(saveTimer);
    flushTaskSave();
  });
  tagsInput.addEventListener('input', () => {
    const preview = parseTags(tagsInput.value);
    renderTagsPreview(preview);
  });

  // Delete task
  document.getElementById('delete-task-btn').addEventListener('click', () => {
    if (currentTaskId) showDeleteConfirm(currentTaskId);
  });

  // ---- Modal: attachments ----
  const fileInput = document.getElementById('attachment-file-input');
  fileInput.addEventListener('change', async () => {
    if (currentTaskId && fileInput.files.length > 0) {
      await handleFileUpload(currentTaskId, [...fileInput.files]);
      fileInput.value = '';
    }
  });

  const dropzone = document.getElementById('attachment-dropzone');
  dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('drag-over'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
  dropzone.addEventListener('drop', async e => {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    if (currentTaskId && e.dataTransfer.files.length > 0) {
      await handleFileUpload(currentTaskId, [...e.dataTransfer.files]);
    }
  });

  // ---- Modal: quick add ----
  document.getElementById('close-quick-add').addEventListener('click', closeQuickAdd);
  document.getElementById('quick-add-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('quick-add-overlay')) closeQuickAdd();
  });
  document.getElementById('quick-add-submit').addEventListener('click', submitQuickAdd);
  document.getElementById('quick-title-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') submitQuickAdd();
  });

  // ---- Delete confirmation ----
  document.getElementById('confirm-delete-btn').addEventListener('click', confirmDelete);
  document.getElementById('cancel-delete-btn').addEventListener('click', closeDeleteConfirm);
  document.getElementById('confirm-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('confirm-overlay')) closeDeleteConfirm();
  });

  // ---- Help overlay ----
  document.getElementById('help-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('help-overlay')) {
      document.getElementById('help-overlay').classList.add('hidden');
    }
  });

  // ---- Keyboard shortcuts ----
  document.addEventListener('keydown', e => {
    const active = document.activeElement;
    const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
    const modalOpen = !document.getElementById('modal-overlay').classList.contains('hidden')
                   || !document.getElementById('quick-add-overlay').classList.contains('hidden')
                   || !document.getElementById('task-view-overlay').classList.contains('hidden')
                   || !document.getElementById('lightbox-overlay').classList.contains('hidden');

    // Ctrl+S / Cmd+S — save task from anywhere, even while typing
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      const taskModalOpen = !document.getElementById('modal-overlay').classList.contains('hidden');
      if (taskModalOpen) {
        e.preventDefault();
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
        flushTaskSave().then(showSavedIndicator);
        return;
      }
    }

    if (e.key === 'Escape') {
      if (!document.getElementById('lightbox-overlay').classList.contains('hidden')) {
        closeLightbox(); return;
      }
      if (!document.getElementById('help-overlay').classList.contains('hidden')) {
        document.getElementById('help-overlay').classList.add('hidden'); return;
      }
      if (!document.getElementById('confirm-overlay').classList.contains('hidden')) {
        closeDeleteConfirm(); return;
      }
      if (!document.getElementById('quick-add-overlay').classList.contains('hidden')) {
        closeQuickAdd(); return;
      }
      if (!document.getElementById('task-view-overlay').classList.contains('hidden')) {
        closeTaskViewModal(); return;
      }
      if (!document.getElementById('modal-overlay').classList.contains('hidden')) {
        closeTaskModal(); return;
      }
      if (state.search) { clearAllFilters(); return; }
    }

    if (!document.getElementById('lightbox-overlay').classList.contains('hidden')) {
      if (e.key === 'ArrowLeft')  { lightboxPrev(); return; }
      if (e.key === 'ArrowRight') { lightboxNext(); return; }
    }

    if (!document.getElementById('task-view-overlay').classList.contains('hidden')) {
      if ((e.key === 'e' || e.key === 'E') && !typing) {
        e.preventDefault();
        document.getElementById('view-edit-btn').click();
        return;
      }
    }

    if (typing || modalOpen) return;

    switch (e.key) {
      case '1': switchView('kanban');    break;
      case '2': switchView('dashboard'); break;
      case '3': switchView('activity');  break;
      case 'n': case 'N': e.preventDefault(); openQuickAdd(); break;
      case '/': e.preventDefault(); document.getElementById('search-input').focus(); break;
      case 't': case 'T': toggleTheme(); break;
      case 's': case 'S': toggleSidebar(); break;
      case '?': document.getElementById('help-overlay').classList.remove('hidden'); break;
    }
  });

  // ---- Responsive sidebar ----
  window.addEventListener('resize', () => {
    updateSidebarDOM();
    if (state.currentView === 'dashboard') {
      clearTimeout(window._resizeChartTimer);
      window._resizeChartTimer = setTimeout(() => renderDashboard(), 200);
    }
  });
}

// ============================================================
// BOOTSTRAP
// ============================================================
