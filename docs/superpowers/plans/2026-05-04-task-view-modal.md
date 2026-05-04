# Task View Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-focused View modal between clicking an existing task card and editing it. View shows all data in a single-scroll layout with large image previews, while the existing Edit modal is reached via an Edit button. Status, Priority, and Delete remain inline-actionable from View.

**Architecture:** New separate HTML modal element (`#task-view-overlay`) with its own JS open/close/render functions. Two existing helpers refactored to be parameterized so both modals share styling logic. Two new shared helpers (`applyStatusChange`, `applyPriorityChange`) for inline saves. Lightbox is a separate overlay with arrow-key navigation. Entry-points (kanban card, dashboard upcoming, search results, history click) redirected to View; create flow (Quick Add → Edit modal) untouched.

**Tech Stack:** Vanilla JS modules, vanilla CSS variables (light/dark themes), Supabase via existing `DB.*` API in `src/db.js`, Vite dev server.

**Reference spec:** `docs/superpowers/specs/2026-05-04-task-view-modal-design.md`

**Project test convention:** `src/__tests__/db.test.js` is the only test file — UI/DOM code in `src/app.js` is verified manually in the browser. This plan follows that pattern: no automated tests for new UI code; instead, every task ends with manual browser verification + commit.

---

## File Structure

| File | Change |
|------|--------|
| `index.html` | Add `#task-view-overlay` modal markup + `#lightbox-overlay` markup before `</body>` |
| `src/style.css` | Append View modal section (`.modal-view-body`, `.view-*`) and Lightbox section |
| `src/app.js` | Add view-modal state, open/close/render functions, lightbox functions, refactor two helpers, redirect entry-points, extend keyboard handler |

No new files. Project pattern is single-file `app.js`; we follow it.

---

## Task 1: Add View modal + Lightbox HTML

**Files:**
- Modify: `index.html` (append new modal markup before `<script type="module">` line at the bottom)

- [ ] **Step 1: Add View modal markup**

Open `index.html`. Find the line containing `<!-- ============================================================` followed by `AUTH OVERLAY` (around line 409). Insert the following BEFORE that comment block:

```html
<!-- ============================================================
     TASK VIEW MODAL
============================================================ -->
<div id="task-view-overlay" class="modal-overlay hidden" role="dialog" aria-modal="true">
  <div id="task-view-modal" class="modal modal-lg modal-view">

    <div class="modal-header">
      <div class="modal-header-left">
        <div class="select-wrap">
          <select id="view-task-status" class="styled-select status-select">
            <option value="backlog">Backlog</option>
            <option value="todo">Todo</option>
            <option value="in-progress">In Progress</option>
            <option value="done">Done</option>
          </select>
        </div>
        <div class="select-wrap" id="view-priority-select-wrap">
          <button type="button" id="view-priority-select-btn" class="styled-select priority-select prio-btn">
            <span class="prio-dot" id="view-prio-dot-active" style="background-color:#f59e0b"></span>
            <span id="view-prio-label-active">Medium</span>
          </button>
          <div id="view-priority-dropdown" class="prio-dropdown hidden">
            <button type="button" class="prio-option" data-value="low">    <span class="prio-dot" style="background:#22c55e"></span>Low    </button>
            <button type="button" class="prio-option" data-value="medium"> <span class="prio-dot" style="background:#f59e0b"></span>Medium </button>
            <button type="button" class="prio-option" data-value="high">   <span class="prio-dot" style="background:#f97316"></span>High   </button>
            <button type="button" class="prio-option" data-value="urgent"> <span class="prio-dot" style="background:#ef4444"></span>Urgent </button>
          </div>
          <input type="hidden" id="view-task-priority" value="medium">
        </div>
      </div>
      <div class="modal-header-right">
        <button id="view-edit-btn" class="btn btn-primary btn-sm" title="Edit task (E)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
          </svg>
          Edit
        </button>
        <button id="view-delete-btn" class="icon-btn danger" title="Delete task">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
          </svg>
        </button>
        <button id="view-close-btn" class="icon-btn" title="Close (Esc)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    </div>

    <div class="modal-view-body">
      <h2 id="view-title" class="view-title"></h2>

      <div id="view-description-section" class="is-empty">
        <div id="view-description" class="view-description"></div>
      </div>

      <div id="view-meta-row" class="view-meta-row is-empty"></div>

      <div id="view-solution-section" class="view-solution-section is-empty">
        <div class="section-heading-sm">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px">
            <path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
          </svg>
          Solution
        </div>
        <div id="view-solution" class="view-solution"></div>
      </div>

      <div id="view-attachments-section" class="view-attachments is-empty">
        <div class="section-heading-sm">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px">
            <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
          </svg>
          Attachments
        </div>
        <div id="view-attachments-files" class="view-attachments-files"></div>
        <div id="view-attachments-images" class="view-attachments-images"></div>
      </div>

      <div id="view-history-section" class="view-history">
        <button id="view-history-toggle" class="view-history-toggle" type="button">
          <span id="view-history-count">History (0)</span>
          <svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 6 15 12 9 18"/>
          </svg>
        </button>
        <div id="view-history-list" class="view-history-list task-history-list"></div>
      </div>
    </div>

  </div>
</div>
```

- [ ] **Step 2: Add Lightbox markup**

Immediately AFTER the View modal block you just added, insert:

```html
<!-- ============================================================
     LIGHTBOX
============================================================ -->
<div id="lightbox-overlay" class="lightbox-overlay hidden" role="dialog" aria-modal="true">
  <button id="lightbox-close" class="lightbox-nav lightbox-close" type="button" title="Close (Esc)">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
    </svg>
  </button>
  <button id="lightbox-prev" class="lightbox-nav lightbox-prev hidden" type="button" title="Previous (←)">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="15 18 9 12 15 6"/>
    </svg>
  </button>
  <img id="lightbox-img" class="lightbox-img" alt="">
  <button id="lightbox-next" class="lightbox-nav lightbox-next hidden" type="button" title="Next (→)">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="9 6 15 12 9 18"/>
    </svg>
  </button>
</div>
```

- [ ] **Step 3: Manual verify HTML loads**

Run: `npm run dev` (in another terminal if not already). Open http://localhost:5173. Open browser DevTools console. Expected: no errors. The new overlays start hidden so nothing visible changes.

In console, verify elements exist:
```js
document.getElementById('task-view-overlay')   // → <div ...>
document.getElementById('lightbox-overlay')     // → <div ...>
```

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "feat(view-modal): add HTML for task view modal and lightbox"
```

---

## Task 2: Add CSS for View modal + Lightbox

**Files:**
- Modify: `src/style.css` (append at end of file)

- [ ] **Step 1: Append View modal CSS**

Open `src/style.css`. Append the following block at the END of the file:

```css
/* ============================================================
   TASK VIEW MODAL
============================================================ */
.is-empty { display: none !important; }

.modal-view-body {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 20px 24px;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}

.view-title {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--text);
  word-break: break-word;
  line-height: 1.3;
}

.view-description,
.view-solution {
  font-size: 0.95rem;
  line-height: 1.6;
  color: var(--text-2);
  white-space: pre-wrap;
  word-break: break-word;
  background: var(--bg-soft);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px 14px;
}

.view-solution-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.view-meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}

.view-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-soft);
  font-size: 0.82rem;
  color: var(--text-2);
}
.view-meta-pill svg { width: 14px; height: 14px; }
.view-meta-pill.overdue { color: #ef4444; border-color: #fca5a5; }
.view-meta-pill.today   { color: #f59e0b; border-color: #fcd34d; }

.view-attachments {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.view-attachments-files {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.view-attachments-files:empty { display: none; }

.view-file-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-soft);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.view-file-icon {
  font-size: 1.4rem;
  flex-shrink: 0;
}
.view-file-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.view-file-name {
  font-size: 0.85rem;
  font-weight: 500;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.view-file-size {
  font-size: 0.75rem;
  color: var(--text-3);
}

.view-attachments-images {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.view-attachments-images:empty { display: none; }
.view-attachments-images img {
  width: 100%;
  max-height: 600px;
  object-fit: contain;
  border-radius: var(--radius);
  background: var(--bg-soft);
  cursor: zoom-in;
  border: 1px solid var(--border);
}

.view-history {
  border-top: 1px solid var(--border);
  padding-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.view-history-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: transparent;
  border: none;
  padding: 6px 0;
  color: var(--text-2);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}
.view-history-toggle:hover { color: var(--text); }
.view-history-toggle .chevron {
  width: 14px;
  height: 14px;
  transition: transform 150ms ease;
}
.view-history-toggle.expanded .chevron {
  transform: rotate(90deg);
}

.view-history-list { display: none; }
.view-history-list.expanded {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 6px;
}

/* ============================================================
   LIGHTBOX
============================================================ */
.lightbox-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.92);
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px;
  animation: overlay-in 150ms ease;
}
.lightbox-overlay.hidden { display: none; }

.lightbox-img {
  max-width: 95vw;
  max-height: 95vh;
  object-fit: contain;
  border-radius: var(--radius);
}

.lightbox-nav {
  position: absolute;
  background: rgba(255,255,255,0.1);
  border: 1px solid rgba(255,255,255,0.2);
  border-radius: 50%;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  cursor: pointer;
  transition: background 150ms ease;
  padding: 0;
}
.lightbox-nav:hover { background: rgba(255,255,255,0.2); }
.lightbox-nav svg { width: 20px; height: 20px; }
.lightbox-close { top: 20px; right: 20px; }
.lightbox-prev  { left: 20px; top: 50%; transform: translateY(-50%); }
.lightbox-next  { right: 20px; top: 50%; transform: translateY(-50%); }
.lightbox-nav.hidden { display: none; }

@media (max-width: 720px) {
  .modal-view-body { padding: 14px 16px; gap: 14px; }
  .view-attachments-images img { max-height: 400px; }
  .lightbox-overlay { padding: 16px; }
}
```

- [ ] **Step 2: Manual verify CSS loads**

Reload http://localhost:5173. In console, temporarily un-hide the View overlay to inspect styling:

```js
document.getElementById('task-view-overlay').classList.remove('hidden');
```

Expected: empty modal appears with header (status/priority dropdowns + Edit/Delete/Close buttons) and empty body. No console errors. Click Close has no effect yet — that's wired up in Task 5.

Re-hide:
```js
document.getElementById('task-view-overlay').classList.add('hidden');
```

- [ ] **Step 3: Commit**

```bash
git add src/style.css
git commit -m "feat(view-modal): add CSS for view modal layout and lightbox"
```

---

## Task 3: Refactor status & priority styling helpers to be parameterized

**Files:**
- Modify: `src/app.js:705-721` (replace `updateStatusSelectStyle` and `updatePrioritySelectStyle`)

The existing helpers hardcode `#task-status` and `#task-priority` element IDs. We refactor them to accept elements as parameters, and add thin wrappers for the Edit modal so existing call-sites keep working.

- [ ] **Step 1: Replace `updateStatusSelectStyle` with parameterized version**

Find this code at `src/app.js:705-712`:

```js
function updateStatusSelectStyle() {
  const sel = document.getElementById('task-status');
  const colors = {
    backlog: '#64748b', todo: '#3b82f6', 'in-progress': '#f59e0b', done: '#22c55e'
  };
  sel.style.borderColor = colors[sel.value] || '';
  sel.style.color = colors[sel.value] || '';
}
```

Replace with:

```js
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
```

- [ ] **Step 2: Replace `updatePrioritySelectStyle` with parameterized version**

Find this code at `src/app.js:714-721`:

```js
function updatePrioritySelectStyle() {
  const val  = document.getElementById('task-priority').value;
  const meta = PRIORITY_META[val] || PRIORITY_META['medium'];
  const dot   = document.getElementById('prio-dot-active');
  const label = document.getElementById('prio-label-active');
  if (dot)   dot.style.backgroundColor = meta.color;
  if (label) label.textContent         = meta.label;
}
```

Replace with:

```js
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
```

- [ ] **Step 3: Manual verify Edit modal still works**

Reload http://localhost:5173. Click any existing task card to open Edit modal. Change status dropdown → border color updates. Open priority dropdown → click an option → label and dot update. Expected: identical behavior to before.

- [ ] **Step 4: Run existing tests**

Run: `npm test`

Expected: all `db.test.js` tests pass (the helpers we changed don't touch DB).

- [ ] **Step 5: Commit**

```bash
git add src/app.js
git commit -m "refactor(view-modal): parameterize status/priority styling helpers for reuse"
```

---

## Task 4: Add `applyStatusChange` and `applyPriorityChange` helpers

**Files:**
- Modify: `src/app.js` (insert new functions immediately after `flushTaskSave`, around line 703)

These helpers encapsulate the immediate-save flow used by View modal. Edit modal keeps its existing debounced flow via `flushTaskSave` — we don't refactor it (YAGNI).

- [ ] **Step 1: Add the two helpers**

Find `src/app.js:702-703` (the closing `}` of `flushTaskSave` followed by a blank line). Insert these functions right after `flushTaskSave`:

```js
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
```

- [ ] **Step 2: Manual verify helpers callable**

Reload http://localhost:5173. Open browser console. Pick any existing task, get its id, then test:

```js
// Get a real task id from the kanban
const someCard = document.querySelector('.task-card');
const taskId = someCard.dataset.taskId;
console.log('Testing with task:', taskId);
```

You don't need to actually call the helpers from console (they'll be exercised in Task 7). Just verify no syntax errors blocked the bundle from loading.

- [ ] **Step 3: Commit**

```bash
git add src/app.js
git commit -m "feat(view-modal): add applyStatusChange and applyPriorityChange helpers"
```

---

## Task 5: Implement `openTaskViewModal` core (open, render, close)

**Files:**
- Modify: `src/app.js` — add new state vars and functions after the `applyPriorityChange` helper from Task 4

This task gets a basic View modal opening with title, description, due date, tags, solution rendered. Attachments and history come in Task 6. Wiring of Edit/Delete/dropdowns/close button comes in Task 7.

- [ ] **Step 1: Add state variables**

Find `src/app.js:47` (`let currentTaskId = null;`). Insert two new state variables right after the existing ones around line 48:

```js
let currentViewTaskId = null;        // open task in view modal
let viewHistoryExpanded = false;     // collapsible history state
```

- [ ] **Step 2: Add `openTaskViewModal`, `renderViewModal`, `closeTaskViewModal`**

Insert the following functions immediately after `applyPriorityChange` (the helper added in Task 4):

```js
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
```

- [ ] **Step 3: Add stub `renderViewAttachments` and `renderViewHistory`**

We need stubs so `openTaskViewModal` doesn't error. They'll be filled in Task 6. Insert directly after `closeTaskViewModal`:

```js
async function renderViewAttachments(taskId) {
  // Implemented in Task 6
  document.getElementById('view-attachments-section').classList.add('is-empty');
}

async function renderViewHistory(taskId) {
  // Implemented in Task 6
  document.getElementById('view-history-count').textContent = 'History (0)';
}
```

- [ ] **Step 4: Wire close button + backdrop click**

Find the event-listeners setup function. Search for the line `document.getElementById('modal-overlay').addEventListener('click', e =>` (around line 1475). Insert these lines immediately AFTER its full block (after the `});` that closes the listener):

```js
  // ---- View modal: close button + backdrop ----
  document.getElementById('view-close-btn').addEventListener('click', closeTaskViewModal);
  document.getElementById('task-view-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('task-view-overlay')) closeTaskViewModal();
  });
```

- [ ] **Step 5: Wire one card temporarily for testing**

We'll redirect ALL entry points in Task 9. For now, temporarily test by opening View modal from console.

Reload http://localhost:5173. In console:

```js
const someCard = document.querySelector('.task-card');
const taskId = someCard.dataset.taskId;
openTaskViewModal(taskId);
```

Expected: View modal opens showing the task's title, description (or hidden if empty), status/priority dropdowns reflecting current values, due date pill (if set), tags pills (if any), solution (if any). Attachments and history sections placeholder/hidden. Click outside modal or Close button → modal closes.

- [ ] **Step 6: Commit**

```bash
git add src/app.js
git commit -m "feat(view-modal): implement core open/render/close for task view modal"
```

---

## Task 6: Implement view attachments rendering + history collapsible

**Files:**
- Modify: `src/app.js` — replace stubs from Task 5

- [ ] **Step 1: Replace `renderViewAttachments` stub with full implementation**

Find the stub `async function renderViewAttachments(taskId)` (added in Task 5). Replace its body so the full function looks like:

```js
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
    });
    img.addEventListener('click', () => openLightbox(imageUrls, idx));
    imagesEl.appendChild(img);
  });
}
```

- [ ] **Step 2: Replace `renderViewHistory` stub with full implementation**

Find `async function renderViewHistory(taskId)`. Replace with:

```js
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
```

- [ ] **Step 3: Add `toggleViewHistory` function**

Insert this right after `renderViewHistory`:

```js
function toggleViewHistory() {
  viewHistoryExpanded = !viewHistoryExpanded;
  document.getElementById('view-history-toggle').classList.toggle('expanded', viewHistoryExpanded);
  document.getElementById('view-history-list').classList.toggle('expanded', viewHistoryExpanded);
}
```

- [ ] **Step 4: Wire history toggle button**

Find the event listeners block where you added the close button wiring in Task 5 Step 4. Add this line right after those listeners:

```js
  document.getElementById('view-history-toggle').addEventListener('click', toggleViewHistory);
```

- [ ] **Step 5: Add lightbox stub** (filled in Task 8)

Insert this stub function near the other view-modal functions so step 1's `openLightbox` reference doesn't error:

```js
function openLightbox(images, index) {
  // Implemented in Task 8
  console.log('openLightbox stub:', images.length, 'images, index', index);
}
```

- [ ] **Step 6: Manual verify**

Reload http://localhost:5173. From console:

```js
const taskId = document.querySelector('.task-card').dataset.taskId;
openTaskViewModal(taskId);
```

Verify:
- If task has attachments: image previews show full-width at bottom, files show as cards above
- If task has history: clicking "History (N)" header expands the list, click again collapses
- If image present: clicking it logs "openLightbox stub" in console (lightbox itself filled in Task 8)
- Empty states: tasks without attachments hide the section entirely

- [ ] **Step 7: Commit**

```bash
git add src/app.js
git commit -m "feat(view-modal): render attachments (split files/images) and collapsible history"
```

---

## Task 7: Wire status & priority dropdowns + Edit & Delete buttons

**Files:**
- Modify: `src/app.js` — wire dropdowns and buttons in event-listeners section

- [ ] **Step 1: Add wiring for status dropdown**

Find the event-listeners block where you added view modal close button (after Task 5/6). Add the following block right after the history toggle wiring:

```js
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
```

- [ ] **Step 2: Add wiring for priority dropdown (open/close + select)**

Add this block right after the status dropdown wiring:

```js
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
```

- [ ] **Step 3: Add wiring for Edit button (close-then-open)**

Add this block right after priority dropdown wiring:

```js
  // ---- View modal: Edit button ----
  document.getElementById('view-edit-btn').addEventListener('click', async () => {
    if (!currentViewTaskId) return;
    const taskId = currentViewTaskId;
    await closeTaskViewModal();
    await openTaskModal(taskId);
  });
```

- [ ] **Step 4: Add wiring for Delete button**

Add this block right after the Edit button wiring:

```js
  // ---- View modal: Delete button ----
  document.getElementById('view-delete-btn').addEventListener('click', () => {
    if (!currentViewTaskId) return;
    showDeleteConfirm(currentViewTaskId);
  });
```

- [ ] **Step 5: Update `confirmDelete` to also close view modal**

Find `src/app.js:1404-1415` (`async function confirmDelete()`). Replace with:

```js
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
```

- [ ] **Step 6: Manual verify**

Reload http://localhost:5173. From console open a task in view:

```js
const taskId = document.querySelector('.task-card').dataset.taskId;
openTaskViewModal(taskId);
```

Test each interaction:
- **Status dropdown:** change to a different status → kanban updates in background, dropdown border color changes. Open history (toggle) → new entry appears.
- **Priority dropdown:** click button → menu opens. Click an option → menu closes, dot/label updates, kanban card priority dot changes.
- **Edit button:** click → View closes, Edit modal opens with the same task's full editor.
- **Close from Edit:** Edit modal closes → returns to kanban (NOT back to View — confirms "no parent stack").
- **Delete button:** open view, click trash → confirmation dialog. Click Delete → both modals close, task removed from kanban.

- [ ] **Step 7: Commit**

```bash
git add src/app.js
git commit -m "feat(view-modal): wire status/priority dropdowns, Edit and Delete buttons"
```

---

## Task 8: Implement Lightbox interactions

**Files:**
- Modify: `src/app.js` — replace lightbox stub from Task 6

- [ ] **Step 1: Add lightbox state variables**

Find `let viewHistoryExpanded = false;` (added in Task 5). Insert after it:

```js
let lightboxImages = [];
let lightboxIndex = 0;
```

- [ ] **Step 2: Replace `openLightbox` stub with full implementation + helpers**

Find `function openLightbox(images, index)` stub. Replace with this complete block:

```js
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
```

- [ ] **Step 3: Wire lightbox buttons + backdrop**

In the event-listeners block (after Delete button wiring from Task 7), add:

```js
  // ---- Lightbox ----
  document.getElementById('lightbox-close').addEventListener('click', closeLightbox);
  document.getElementById('lightbox-prev').addEventListener('click', lightboxPrev);
  document.getElementById('lightbox-next').addEventListener('click', lightboxNext);
  document.getElementById('lightbox-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('lightbox-overlay')) closeLightbox();
  });
```

- [ ] **Step 4: Manual verify lightbox**

Reload http://localhost:5173. Open a task that has images:

```js
const cards = document.querySelectorAll('.task-card');
// Pick one with attachments — look at card-attach badge in DOM
for (const c of cards) { const taskId = c.dataset.taskId; const t = await DB.tasks.get(taskId); if (t.attachmentIds?.length) { console.log('Has attachments:', taskId); break; } }
// Then open it
openTaskViewModal('<the-taskId-from-above>');
```

Or just open any task you know has images. Verify:
- Click image in view → lightbox opens, image fills screen
- Click prev/next (if multi-image) → cycles through
- Click close button (top-right X) → lightbox closes, back to view modal
- Click backdrop (outside image) → lightbox closes
- Single image: prev/next buttons hidden

Keyboard navigation comes in Task 10.

- [ ] **Step 5: Commit**

```bash
git add src/app.js
git commit -m "feat(view-modal): implement lightbox with prev/next navigation"
```

---

## Task 9: Redirect entry points to View modal

**Files:**
- Modify: `src/app.js:431` (kanban card click)
- Modify: `src/app.js:995` (history title click)
- Modify: `src/app.js:1122` (dashboard upcoming click)
- Search and verify `src/app.js:770` (post-create flow) — DO NOT change

- [ ] **Step 1: Redirect kanban card click**

Find `src/app.js:431`:

```js
  card.addEventListener('click', () => openTaskModal(task.id));
```

Replace with:

```js
  card.addEventListener('click', () => openTaskViewModal(task.id));
```

- [ ] **Step 2: Redirect history title click in activity log**

Find `src/app.js:995`:

```js
      titleEl.addEventListener('click', () => openTaskModal(h.taskId));
```

Replace with:

```js
      titleEl.addEventListener('click', () => openTaskViewModal(h.taskId));
```

- [ ] **Step 3: Redirect dashboard upcoming click**

Find `src/app.js:1122`:

```js
    item.addEventListener('click', () => openTaskModal(task.id));
```

Replace with:

```js
    item.addEventListener('click', () => openTaskViewModal(task.id));
```

- [ ] **Step 4: Verify post-create flow is UNCHANGED**

Find `src/app.js:770`. The line should still be:

```js
    await openTaskModal(task.id);
```

This is the Quick Add → Edit modal flow — it must NOT be redirected. Verify the line is still `openTaskModal`.

- [ ] **Step 5: Verify search results entry point**

Search the file for any other `openTaskModal(` call sites:

Run: `grep -n "openTaskModal(" src/app.js`

Expected output:
- The function definition itself (`async function openTaskModal(taskId) {`)
- The post-create line at `:770` (`await openTaskModal(task.id);`) — kept as-is
- The Edit button wire from Task 7 (`await openTaskModal(taskId);`) — correct, this is the View→Edit transition
- No other call sites should remain

If any other line still calls `openTaskModal` for a click handler, redirect it to `openTaskViewModal`. (Note: search-result clicks may exist but if not found by grep, the search feature uses kanban-card filtering, not separate result items — already covered.)

- [ ] **Step 6: Manual verify all entry points**

Reload http://localhost:5173. Test each entry-point opens View modal (not Edit):

1. **Kanban:** click any card → View modal opens
2. **Dashboard:** switch to Dashboard view (sidebar nav or `2` shortcut) → click an item in "Upcoming & Overdue" → View modal opens
3. **Activity log:** switch to Activity (`3` shortcut) → click a task title in any history entry → View modal opens
4. **Search:** type a query in search → kanban filters down → click a filtered card → View modal opens
5. **New task creation:** click "New Task" → fill title → submit → Edit modal opens (NOT View). This is the create flow that must remain Edit.

- [ ] **Step 7: Commit**

```bash
git add src/app.js
git commit -m "feat(view-modal): redirect kanban/dashboard/activity entry-points to view modal"
```

---

## Task 10: Wire keyboard shortcuts + final integration

**Files:**
- Modify: `src/app.js:1597-1642` (global keydown handler)

- [ ] **Step 1: Update Escape key handling priority**

Find `src/app.js:1614-1628` (the `if (e.key === 'Escape')` block). Replace it with:

```js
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
```

The order matters: lightbox is innermost, so closes first.

- [ ] **Step 2: Update `modalOpen` check to include View modal**

Find `src/app.js:1600-1601`:

```js
    const modalOpen = !document.getElementById('modal-overlay').classList.contains('hidden')
                   || !document.getElementById('quick-add-overlay').classList.contains('hidden');
```

Replace with:

```js
    const modalOpen = !document.getElementById('modal-overlay').classList.contains('hidden')
                   || !document.getElementById('quick-add-overlay').classList.contains('hidden')
                   || !document.getElementById('task-view-overlay').classList.contains('hidden')
                   || !document.getElementById('lightbox-overlay').classList.contains('hidden');
```

This prevents `N`, `/`, `T`, `S`, `?` global shortcuts from firing when View or Lightbox is open (consistent with existing modal blocking behavior).

- [ ] **Step 3: Add lightbox arrow-key navigation**

Find the `if (e.key === 'Escape')` block you just edited. Add this block IMMEDIATELY AFTER the closing `}` of that Escape block, BEFORE the `if (typing || modalOpen) return;` line:

```js
    if (!document.getElementById('lightbox-overlay').classList.contains('hidden')) {
      if (e.key === 'ArrowLeft')  { lightboxPrev(); return; }
      if (e.key === 'ArrowRight') { lightboxNext(); return; }
    }
```

- [ ] **Step 4: Add "E" shortcut for Edit from View**

Find the `switch (e.key)` block at `src/app.js:1632`. Add a new case BEFORE the `default` (or just append at end of switch). The block currently looks like:

```js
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
```

Note: because of `if (typing || modalOpen) return;` above, this switch never fires when View is open — so we can't put "E" inside it. Instead, add an "E" handler ABOVE the `if (typing || modalOpen) return;` line, right after the lightbox arrow-keys block from Step 3:

```js
    if (!document.getElementById('task-view-overlay').classList.contains('hidden')) {
      if ((e.key === 'e' || e.key === 'E') && !typing) {
        e.preventDefault();
        document.getElementById('view-edit-btn').click();
        return;
      }
    }
```

- [ ] **Step 5: Add "E" to keyboard shortcut help**

Find the help overlay shortcuts in `index.html` around line 384 (the `<div class="shortcuts-section-title">Tasks</div>` block). Add a new shortcut row after `<kbd>N</kbd>`:

```html
      <div class="shortcut-row"><kbd>E</kbd><span>Edit task (from view modal)</span></div>
```

So the Tasks section becomes:

```html
      <div class="shortcuts-section-title">Tasks</div>
      <div class="shortcut-row"><kbd>N</kbd><span>New task</span></div>
      <div class="shortcut-row"><kbd>E</kbd><span>Edit task (from view modal)</span></div>
      <div class="shortcut-row"><kbd>/</kbd><span>Search tasks</span></div>
      <div class="shortcut-row"><kbd>Esc</kbd><span>Close modal / clear search</span></div>
      <div class="shortcut-row"><kbd>?</kbd><span>Show this help</span></div>
```

- [ ] **Step 6: Manual verify keyboard shortcuts**

Reload http://localhost:5173. Test:
- **Esc nesting:** open task → View opens → click image → Lightbox opens → press Esc → Lightbox closes (View still open) → Esc again → View closes.
- **Lightbox arrows:** open multi-image task → click image → press ←/→ → cycles images.
- **E shortcut:** open View modal → press E → View closes, Edit modal opens.
- **N/“/” blocked:** open View modal → press N → nothing happens (modal blocks). Close View → press N → Quick Add opens.
- **Help dialog:** press ? → help shows new "E" shortcut row.

- [ ] **Step 7: Commit**

```bash
git add src/app.js index.html
git commit -m "feat(view-modal): add keyboard shortcuts (Esc nesting, lightbox arrows, E for edit)"
```

---

## Task 11: End-to-end manual verification

This task is pure verification. No code change unless an issue surfaces.

- [ ] **Step 1: Verify create flow unchanged**

1. Click "New Task" (or press N).
2. Type title, set priority, submit.
3. Expected: Edit modal opens (NOT View), all fields editable.
4. Add description, due date, tag, upload an image.
5. Close Edit modal.
6. Click the new card in kanban.
7. Expected: View modal opens (NOT Edit), all data visible.

- [ ] **Step 2: Verify View → Edit → close transition**

1. Open any task in View.
2. Click Edit button.
3. Expected: View closes, Edit opens, same taskId.
4. Make a change in Edit (e.g., edit description).
5. Close Edit.
6. Expected: returns to kanban (NOT back to View).
7. Click that card again.
8. Expected: View opens with the change visible.

- [ ] **Step 3: Verify inline status/priority updates**

1. Open a task in View.
2. Change status from Todo → Done.
3. Expected: kanban auto-updates (card moves columns), View dropdown border becomes green (done color).
4. Expand history. Expected: new "Completed" entry visible.
5. Change priority Medium → Urgent.
6. Expected: dot turns red, kanban card priority dot updates, history shows "Updated priority".

- [ ] **Step 4: Verify Delete from View**

1. Open a task in View.
2. Click trash button.
3. Expected: confirmation overlay appears.
4. Click Delete.
5. Expected: View closes, task gone from kanban, activity log shows "Deleted" entry.

- [ ] **Step 5: Verify image preview & lightbox**

1. Open a task with multiple images.
2. Verify images shown full-width, max-height capped (~600px desktop).
3. Click any image.
4. Expected: lightbox opens with that image full-screen.
5. Use arrow keys → cycles images.
6. Press Esc → lightbox closes, View still open.

- [ ] **Step 6: Verify empty-state task**

1. Create a new task with only a title (no description, no due date, no tags, no attachments).
2. Close Edit modal (or save).
3. Click the card.
4. Expected: View modal shows title only — no empty whitespace boxes for description/solution/attachments. History section shows (a few entries from creation/update).

- [ ] **Step 7: Verify dark mode**

1. Press T (or click theme toggle).
2. Open a View modal.
3. Expected: all text readable, backgrounds match theme, no light-mode flashes.
4. Open lightbox.
5. Expected: black backdrop (already dark — neutral in both themes).

- [ ] **Step 8: Verify mobile responsive**

1. Open DevTools → toggle device toolbar → set width ≤ 720px (e.g., iPhone preset).
2. Open a task in View.
3. Expected: padding tighter, image previews max-height ~400px, layout still readable.
4. Open lightbox on mobile width.
5. Expected: image fits viewport with smaller padding.

- [ ] **Step 9: Verify entry points**

1. Switch to Dashboard (`2`) → click an "Upcoming & Overdue" item → View opens.
2. Switch to Activity (`3`) → click any task title → View opens.
3. Type something in search → click a filtered card → View opens.
4. All three should open View, not Edit.

- [ ] **Step 10: Run automated tests**

Run: `npm test`

Expected: all `db.test.js` tests still pass (we didn't change the data layer).

- [ ] **Step 11: Final commit (if anything was tweaked during verification)**

If verification surfaced any small issues you fixed, commit them:

```bash
git add -A
git commit -m "fix(view-modal): polish from end-to-end verification"
```

If no fixes were needed, skip this step.

---

## Spec Coverage Map

| Spec section | Implemented in |
|--------------|----------------|
| User Flow A (create) | Task 9 Step 4 — verifies post-create still uses Edit |
| User Flow B (click existing) | Tasks 5, 6, 9 |
| User Flow C (other entry-points) | Task 9 |
| HTML structure | Tasks 1, 2 |
| JS state vars | Task 5 Step 1, Task 8 Step 1 |
| `openTaskViewModal`, `closeTaskViewModal`, `renderViewModal` | Task 5 |
| `renderViewAttachments` | Task 6 Step 1 |
| `toggleViewHistory` + `renderViewHistory` | Task 6 Steps 2-3 |
| `openLightbox` / `closeLightbox` / `lightboxPrev` / `lightboxNext` | Task 8 |
| `styleStatusSelect` / `stylePrioritySelect` (parameterized) | Task 3 |
| `applyStatusChange` / `applyPriorityChange` | Task 4 |
| Inline save (immediate, no debounce) | Task 7 Steps 1-2 |
| Edit button (close-then-open) | Task 7 Step 3 |
| Delete (reuse showDeleteConfirm) | Task 7 Steps 4-5 |
| Entry-point redirects | Task 9 |
| CSS layout + dark mode + mobile | Task 2 |
| Edge case: task deleted while View open | Task 7 Step 5 |
| Edge case: status/priority save fails | Task 7 Steps 1-2 (rollback) |
| Edge case: image broken | Task 6 Step 1 (`onerror` handler) |
| Lightbox keyboard navigation | Task 10 Step 3 |
| Esc nesting (lightbox > view > help > confirm > etc.) | Task 10 Step 1 |
| "E" shortcut for Edit | Task 10 Steps 4-5 |
| Empty section hide | Task 5 Step 2 (`is-empty` toggle) |
