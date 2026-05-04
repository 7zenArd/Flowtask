# Flowtask — Migrasi ke Supabase + Vite + Vercel

**Tanggal:** 2026-05-04  
**Status:** Disetujui

## Ringkasan

Migrasi app Flowtask dari penyimpanan IndexedDB (browser-only) ke Supabase (Postgres + Storage + Auth), dengan menambahkan Vite sebagai build tool. Tujuan: multi-user support, data tersimpan di cloud, bisa di-deploy ke platform static hosting manapun.

---

## 1. Tech Stack

| Layer | Sebelum | Sesudah |
|---|---|---|
| Build tool | Tidak ada (plain HTML) | Vite |
| Storage | IndexedDB (browser) | Supabase Postgres |
| File upload | IndexedDB blob | Supabase Storage |
| Auth | Tidak ada | Supabase Auth (email + password) |
| Deploy | - | Vercel / Netlify / Cloudflare Pages |

**Dependency baru:** `@supabase/supabase-js` (satu-satunya package baru).

---

## 2. Struktur Project

```
todo/
├── index.html
├── package.json
├── vite.config.js
├── .env                    ← tidak di-commit
├── .env.example
├── .gitignore
└── src/
    ├── main.js             ← entry point
    ├── db.js               ← diganti total: supabase-js client
    ├── app.js              ← logika utama, perubahan minimal
    ├── auth.js             ← baru: login/register/logout
    └── style.css
```

---

## 3. Database Schema (Supabase Postgres)

```sql
-- Tasks
CREATE TABLE tasks (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        REFERENCES auth.users(id) ON DELETE CASCADE,
  title           TEXT        NOT NULL DEFAULT 'New Task',
  description     TEXT        DEFAULT '',
  priority        TEXT        DEFAULT 'medium',
  status          TEXT        DEFAULT 'todo',
  column_order    FLOAT       DEFAULT 1000,
  due_date        DATE,
  tags            TEXT[]      DEFAULT '{}',
  attachment_ids  TEXT[]      DEFAULT '{}',
  created_at      TIMESTAMPTZ DEFAULT now(),
  updated_at      TIMESTAMPTZ DEFAULT now(),
  completed_at    TIMESTAMPTZ
);
-- attachment_ids dipertahankan agar kanban card bisa menampilkan
-- badge jumlah attachment tanpa N+1 query ke tabel attachments.

-- Attachments (metadata saja; file di Supabase Storage)
CREATE TABLE attachments (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id       UUID        REFERENCES tasks(id) ON DELETE CASCADE,
  user_id       UUID        REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name     TEXT        NOT NULL,
  mime_type     TEXT        DEFAULT 'application/octet-stream',
  size          BIGINT      DEFAULT 0,
  storage_path  TEXT        NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- History
CREATE TABLE history (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id       UUID        REFERENCES tasks(id) ON DELETE CASCADE,
  user_id       UUID        REFERENCES auth.users(id) ON DELETE CASCADE,
  action        TEXT        NOT NULL,
  field         TEXT,
  old_value     TEXT,
  new_value     TEXT,
  timestamp     TIMESTAMPTZ DEFAULT now()
);

-- Settings per user
CREATE TABLE settings (
  user_id       UUID        REFERENCES auth.users(id) ON DELETE CASCADE,
  key           TEXT        NOT NULL,
  value         TEXT,
  PRIMARY KEY (user_id, key)
);
```

### Row Level Security

Setiap tabel menggunakan kebijakan yang sama: user hanya bisa mengakses baris miliknya sendiri.

```sql
-- Aktifkan RLS di semua tabel
ALTER TABLE tasks       ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE history     ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings    ENABLE ROW LEVEL SECURITY;

-- Policy untuk tasks (sama polanya untuk tabel lain)
CREATE POLICY "own data only" ON tasks
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
```

### Supabase Storage

- Bucket: `attachments` (private)
- Path per file: `{user_id}/{task_id}/{uuid}-{filename}`
- Storage policy: user hanya bisa akses folder `{user_id}/*` miliknya

---

## 4. Auth Flow

```
App dibuka
    │
    ▼
initAuth() → cek session di localStorage
    │
    ├── Session valid → sembunyikan auth overlay → init app
    │
    └── Tidak ada session → tampilkan auth overlay
              │
              ├── Tab Login  → signInWithPassword(email, password)
              └── Tab Register → signUp(email, password)
                        │
                        └── Sukses → sembunyikan overlay → init app
```

**`src/auth.js` exports:**
- `initAuth()` — dipanggil pertama kali saat app load
- `signIn(email, password)` → `supabase.auth.signInWithPassword()`
- `signUp(email, password)` → `supabase.auth.signUp()`
- `signOut()` → `supabase.auth.signOut()` + reload halaman
- `getUser()` → `supabase.auth.getUser()` — ambil user aktif

Session disimpan otomatis oleh supabase-js di localStorage, token di-refresh otomatis.

---

## 5. Migrasi `db.js`

Interface publik `DB.*` dipertahankan agar `app.js` tidak perlu banyak berubah.

### Mapping operasi

| Operasi lama (IndexedDB) | Operasi baru (Supabase) |
|---|---|
| `DB.tasks.getAll(filters)` | `supabase.from('tasks').select('*').eq('user_id', uid)` + filter lokal |
| `DB.tasks.getByStatus(status)` | `.eq('status', status).order('column_order')` |
| `DB.tasks.get(id)` | `.eq('id', id).single()` |
| `DB.tasks.put(task)` | `.upsert(toDb(task))` |
| `DB.tasks.delete(id)` | `.delete().eq('id', id)` |
| `DB.attachments.put(att)` | Upload ke Storage → insert metadata ke tabel `attachments` |
| `DB.attachments.getByTask(id)` | `.eq('task_id', id)` → generate signed URL |
| `DB.attachments.delete(id)` | Hapus dari Storage → delete dari tabel |
| `DB.history.add(entry)` | `.insert(toDbHistory(entry))` |
| `DB.history.getAll(filter, limit)` | `.select('*').order('timestamp', {ascending: false}).limit(limit)` |
| `DB.settings.get(key)` | `.eq('key', key).single()` → return `row.value` |
| `DB.settings.put(key, value)` | `.upsert({user_id, key, value})` |

### Naming convention helper

Postgres menggunakan snake_case; app menggunakan camelCase. Helper di `db.js`:

```js
function toDb(task) {
  return {
    id:           task.id,
    user_id:      getUser().id,
    title:        task.title,
    description:  task.description,
    priority:     task.priority,
    status:       task.status,
    column_order: task.columnOrder,
    due_date:     task.dueDate || null,
    tags:         task.tags || [],
    created_at:   task.createdAt,
    updated_at:   task.updatedAt,
    completed_at: task.completedAt || null,
  };
}

function fromDb(row) {
  return {
    id:            row.id,
    title:         row.title,
    description:   row.description || '',
    priority:      row.priority,
    status:        row.status,
    columnOrder:   row.column_order,
    dueDate:       row.due_date,
    tags:          row.tags || [],
    attachmentIds: row.attachment_ids || [],
    createdAt:     row.created_at,
    updatedAt:     row.updated_at,
    completedAt:   row.completed_at,
  };
}
```

### Perubahan di `app.js`

1. **Thumbnail attachment** — ganti `URL.createObjectURL(blob)` dengan signed URL dari Supabase Storage (`supabase.storage.from('attachments').createSignedUrl(path, 3600)`)
2. **`generateId()`** — tetap ada untuk digunakan jika perlu, tapi UUID untuk tasks/attachments/history di-generate di Postgres
3. **`DB.init()`** — tidak lagi membuka IndexedDB, hanya memastikan user sudah login
4. **`attachmentIds`** di task — tetap ada sebagai `attachment_ids TEXT[]` di Postgres. Saat add/remove attachment, array ini juga diupdate bersamaan agar badge count di kanban card bisa tampil tanpa query tambahan.

---

## 6. Deployment

### Konfigurasi Vite

```js
// vite.config.js
export default {
  root: '.',
  build: { outDir: 'dist' },
}
```

### Environment Variables

```bash
# .env (tidak di-commit)
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

Prefix `VITE_` diperlukan agar Vite mengekspos variable ke browser.

### Platform Gratis

| Platform | Bandwidth | Rekomendasi |
|---|---|---|
| Cloudflare Pages | Unlimited | Terbaik untuk bandwidth |
| Vercel | 100GB/bulan | Termudah setup |
| Netlify | 100GB/bulan | Alternatif Vercel |

### Supabase Free Tier

- 500MB database storage
- 1GB file storage
- 50MB max file upload
- 2 project aktif
- Cukup untuk skala personal/small team

---

## 7. Perubahan yang Tidak Ada

- Logika kanban, drag & drop, filter, search — **tidak berubah**
- Tampilan UI — **tidak berubah**
- Struktur data tasks — **tidak berubah** (hanya naming convention)
- Keyboard shortcuts — **tidak berubah**
