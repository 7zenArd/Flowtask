# Task View Modal — Design

**Date:** 2026-05-04
**Project:** Flowtask
**Status:** Approved

## Problem

Saat ini, klik kartu task di kanban langsung membuka **Edit modal** (`#task-modal`) — sebuah modal 2-kolom dengan banyak input field, sidebar history, attachments yang ditampilkan sebagai thumbnail kecil, dan beberapa section (description, solution) yang masing-masing punya inner-scroll terbatas.

Untuk sekadar **melihat isi task** (yang sudah selesai dibuat), Edit modal terasa berat: input field membuat layout terasa "form-y", thumbnail attachment kecil harus diklik untuk lihat full image, dan informasi tersebar di dua kolom dengan inner-scroll yang bikin scanning sulit.

## Goal

Tambahkan **View modal** sebagai layer baca antara klik-task dan editing:

- Klik kartu task yang sudah ada → buka View modal (single-scroll, semua data terlihat jelas dengan scroll modal saja)
- Image preview ditampilkan besar inline di bagian bawah — tidak perlu klik-untuk-lihat
- Field utama tampil read-only, tidak ada input field yang membingungkan
- Tombol **Edit** di header → tutup View, buka Edit modal existing untuk full editing
- Status, Priority, dan Delete tetap bisa langsung dari View (tidak perlu masuk ke Edit untuk aksi ringan)

Flow create task baru (Quick Add → Edit modal) **tidak berubah** — Edit modal tetap dipakai saat task pertama kali dibuat.

## Approach

**Pendekatan:** Modal HTML baru yang terpisah (`#task-view-overlay`) + shared utility helpers dengan Edit modal existing.

Alasan vs alternatif lain:

- **vs reuse `#task-modal` dengan mode flag:** Karena transisi View→Edit dipilih sebagai close-then-open (modal terpisah dari sisi UX), tidak ada benefit dari shared container. Dua modal terpisah lebih jelas mental model-nya dan menghindari kompleksitas conditional rendering di JS.
- **vs duplikasi penuh:** Hindari image-rendering / dropdown styling ditulis dua kali. Refactor kecil di awal supaya helpers parameterized.

## User Flow

### Skenario A — Buat task baru (tidak berubah)
1. Klik "New Task" → Quick Add modal
2. Isi title/status/priority, submit → `createTask()`
3. **Edit modal langsung terbuka** untuk lengkapi detail
4. Tutup → kembali ke kanban

### Skenario B — Klik task yang sudah ada (perubahan utama)
1. Klik kartu task di kanban
2. **View modal terbuka** (sebelumnya: Edit modal)
3. User bisa: ubah Status, ubah Priority, expand/collapse History, klik image (lightbox), Delete, Close
4. Klik **Edit** di header → View close, Edit modal terbuka untuk task yang sama
5. Tutup Edit modal → kembali ke kanban (tidak balik ke View)

### Skenario C — Entry-point lain
Semua tempat yang panggil `openTaskModal(taskId)` saat ini (search results, dashboard "Upcoming", history list) dialihkan ke `openTaskViewModal(taskId)`. Edit hanya dicapai via tombol Edit di View modal. Pengecualian: `createTask` flow tetap langsung membuka Edit modal.

## HTML Structure

Tambah elemen baru di `index.html` setelah `#modal-overlay` Edit existing:

```
#task-view-overlay (.modal-overlay.hidden)
  #task-view-modal (.modal.modal-lg.modal-view)

    .modal-header
      .modal-header-left
        Status dropdown   (reuse .styled-select.status-select)
        Priority dropdown (reuse .prio-btn + .prio-dropdown)
      .modal-header-right
        Edit button   (.btn.btn-primary.btn-sm) — pencil icon
        Delete button (.icon-btn.danger)        — trash icon
        Close button  (.icon-btn)               — X icon

    .modal-view-body  (single column, scroll vertikal)
      .view-title          (h2 read-only)
      .view-description    (div read-only, white-space pre-wrap, hide if empty)
      .view-meta-row
        Due date pill      (icon + tanggal, color overdue/today/future)
        Tags pills         (sama style .card-tags)
      .view-solution       (read-only, hide if empty)
      .view-attachments
        .view-attachments-files   (grid card non-image, hide if empty)
        .view-attachments-images  (vertical full-width image previews, hide if empty)
      .view-history (collapsible)
        .view-history-toggle      (button "History (N entries)" + chevron)
        .view-history-list        (hidden by default)

#lightbox-overlay (.modal-overlay.hidden)
  img.lightbox-img + close button + prev/next nav (kalau >1 image)
```

**Catatan struktural:**
- `.modal-lg` (max-width 860px) — konsisten dengan Edit modal.
- `.modal-view-body` mengganti `.modal-body` Edit yang grid 2-kolom — ini single-column scrollable.
- Empty state: section yang kosong (description/solution/tags/attachments/history) → tidak dirender atau di-hide via `.is-empty`. Hindari whitespace canggung.

## JavaScript Module

### State baru di `src/app.js`

```js
let currentViewTaskId = null;
let lightboxImages = [];
let lightboxIndex = 0;
```

### Fungsi baru

```js
async function openTaskViewModal(taskId)
async function closeTaskViewModal()
async function renderViewModal(task)         // fills in all sections
async function renderViewAttachments(taskId) // splits files vs images
function toggleViewHistory()
function openLightbox(images, index)
function closeLightbox()
function lightboxPrev() / lightboxNext()
```

### Refactor existing supaya shared

```js
// Sebelum hardcoded ke #task-status / #task-priority, sesudah parameterized:
function styleStatusSelect(selectEl)
function stylePrioritySelect(buttonEl, dotEl, labelEl, value)

// Helpers untuk inline-save dipakai di kedua modal:
async function applyStatusChange(taskId, newValue)
async function applyPriorityChange(taskId, newValue)
// Internal: DB.tasks.put + DB.history.add + renderKanban
```

### Wiring perubahan (entry-point redirect)

| Lokasi | Sebelum | Sesudah |
|--------|---------|---------|
| `card.click` (app.js:431) | `openTaskModal(task.id)` | `openTaskViewModal(task.id)` |
| dashboard upcoming click | `openTaskModal` | `openTaskViewModal` |
| history title click (app.js:995) | `openTaskModal` | `openTaskViewModal` |
| search result click (app.js:1122) | `openTaskModal` | `openTaskViewModal` |
| post-`createTask` flow | `openTaskModal` | **tetap `openTaskModal`** (create flow) |
| Edit button di View modal | — | `await closeTaskViewModal(); openTaskModal(taskId);` |

### Inline save di View modal

Pattern berbeda dari Edit:
- Edit modal: `pendingSave + 10s debounce` (banyak field text yang ngetik).
- View modal: hanya 2 dropdown (status, priority) — tidak butuh debounce. Save langsung pada change. Lebih sederhana, tidak ada unsaved state saat close.

## CSS Layout

Class baru di `src/style.css`:

```css
.modal-view-body
  flex column, gap 18px, padding 20px 24px
  overflow-y: auto, flex 1, min-height 0

.view-title
  font-size 1.4rem, font-weight 700, letter-spacing -0.02em
  color var(--text), word-break break-word

.view-description, .view-solution
  font-size 0.95rem, line-height 1.6, color var(--text-2)
  white-space pre-wrap, word-break break-word
  background var(--bg-soft), border 1px solid var(--border)
  radius var(--radius), padding 12px 14px

.view-meta-row
  flex row wrap, gap 10px, align-items center

.view-meta-pill
  inline-flex, gap 6px, padding 6px 10px
  border 1px solid var(--border), radius pill
  color matched ke overdue/today/future (reuse dueDateInfo)

.view-attachments-files
  grid auto-fill minmax(220px, 1fr), gap 10px
  card: icon + filename + size + download (mirip .attachment-item)

.view-attachments-images
  flex column, gap 12px
  img: width 100%, max-height 600px, object-fit contain
  radius var(--radius), cursor zoom-in
  background var(--bg-soft)

.view-history
  border-top 1px solid var(--border), padding-top 14px

.view-history-toggle
  button ghost, full-width, justify-between
  chevron rotate 90deg saat expanded

.view-history-list
  display none default
  .expanded → flex column, gap 8px
  reuse .task-history-list styling

.lightbox-overlay
  fixed inset 0, background rgba(0,0,0,0.92)
  z-index 2000 (di atas modal-overlay)
  flex center

.lightbox-img
  max-width 95vw, max-height 95vh, object-fit contain

.lightbox-nav (prev/next/close)
  position absolute, white icon buttons
```

**Reuse:**
- `.section-heading-sm` untuk label Solution & Attachments.
- `.styled-select`, `.prio-btn`, `.prio-dropdown` untuk dropdown header.
- `.tag-pill` untuk tags.

**Dark mode:** semua pakai CSS variable existing — otomatis support tanpa rule khusus.

**Mobile (< 720px):** `.modal-view-body` padding 14px 16px, image max-height 400px. Mengikuti breakpoint existing.

## Edge Cases & Error Handling

### 1. Task dihapus saat View terbuka
- `openTaskViewModal()` fetch task → kalau `null`, tidak buka modal.
- `applyStatusChange` / `applyPriorityChange` saat task hilang: catch error, `console.error` + `alert()` (mengikuti pola existing untuk error feedback), close View modal.

### 2. Race condition Edit button
- Pattern: `await closeTaskViewModal(); await openTaskModal(taskId);`
- `closeTaskViewModal` hanya toggle hidden + reset state (no debounce flush). Aman.

### 3. Status/priority change saat View terbuka
- Save langsung via `applyStatusChange` / `applyPriorityChange`.
- Setelah save: refresh kanban background, refresh styling dropdown.
- History entry baru → kalau section expanded, re-render list.
- Save gagal: rollback dropdown ke nilai lama, `console.error` + `alert()` user-facing (mengikuti pola existing).

### 4. Attachment besar / banyak
- `<img loading="lazy">` supaya tidak semua image load sekaligus.
- `onerror` handler → placeholder "Image unavailable" untuk signedUrl yang expired.

### 5. Lightbox
- Esc → tutup lightbox dulu (bukan View modal).
- Arrow keys → prev/next.
- Klik backdrop → tutup.
- `lightboxImages` di-refresh tiap buka View (signed URL kadaluarsa).

### 6. Keyboard shortcut
- Esc di View → close View; Esc di lightbox → close lightbox dulu.
- "E" saat View terbuka → trigger Edit (opsional, tambah ke help overlay).
- "N" saat View terbuka → close View, buka Quick Add (sama seperti Edit modal).
- "/" saat View terbuka → close View, focus search.

### 7. Delete dari View
- Reuse `showDeleteConfirm(taskId)` + `#confirm-overlay` existing.
- Setelah confirm: `DB.tasks.delete` + `DB.history.add` + close View + refresh kanban.

### 8. Empty task
- Section description/solution/tags/attachments/history kosong → hide.
- Modal jadi minimal: Header + Title + (mungkin) due date pill.

### 9. Entry-point audit
Semua call `openTaskModal(...)` di-audit ulang saat implementasi:
- `card.click` (app.js:431) → redirect
- dashboard upcoming click (app.js:~770 area) → redirect
- history title click (app.js:995) → redirect
- search result click (app.js:1122) → redirect
- post-`createTask()` flow → tetap Edit

## Success Criteria

- Klik kartu task di kanban → View modal terbuka, semua data utama terlihat dengan satu scroll modal.
- Image preview tampil besar inline (max-height 600px desktop), klik membuka lightbox full-screen.
- Tombol Edit di header → buka Edit modal dengan task yang sama, tanpa kehilangan context taskId.
- Status & Priority bisa diubah langsung di View, tersimpan ke DB + history, kanban auto-refresh.
- History collapsible default tertutup; klik header expand list.
- Empty state field tidak menyebabkan whitespace canggung.
- Dark mode support otomatis.
- Mobile responsive (image lebih kecil, padding compact).
- Flow create task (Quick Add → Edit modal) tidak berubah.
