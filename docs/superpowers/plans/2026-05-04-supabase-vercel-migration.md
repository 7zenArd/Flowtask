# Flowtask — Supabase + Vite + Vercel Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate Flowtask dari IndexedDB ke Supabase (Postgres + Storage + Auth) dengan Vite sebagai build tool, mendukung multi-user dan deployable ke Vercel/Netlify/Cloudflare Pages.

**Architecture:** Browser-only static app (vanilla JS) dengan supabase-js untuk semua operasi data. Auth menggunakan Supabase Auth (email + password). File attachment disimpan di Supabase Storage, metadata di Postgres. Row Level Security memastikan tiap user hanya bisa akses data miliknya.

**Tech Stack:** Vite 5, @supabase/supabase-js 2.x, Vitest (unit test), Vanilla JS/HTML/CSS

---

## File Map

| File | Status | Tanggung Jawab |
|---|---|---|
| `package.json` | Buat baru | Dependencies dan scripts |
| `vite.config.js` | Buat baru | Vite config |
| `vitest.config.js` | Buat baru | Vitest config |
| `.gitignore` | Buat baru | Exclude .env, dist, node_modules |
| `.env.example` | Buat baru | Template env vars |
| `src/supabase.js` | Buat baru | Supabase client singleton |
| `src/db.js` | Ganti total | Semua DB ops via Supabase (menggantikan db.js lama di root) |
| `src/auth.js` | Buat baru | Auth functions + UI controller |
| `src/main.js` | Buat baru | Entry point — orchestrate auth + app init |
| `src/app.js` | Pindah + modifikasi | Logika kanban (dari root app.js, minimal changes) |
| `src/style.css` | Pindah + tambah | Style lama + tambah auth overlay styles |
| `index.html` | Modifikasi | Tambah auth overlay HTML + logout btn + ganti script tags |
| `src/__tests__/db.test.js` | Buat baru | Unit test untuk toDb/fromDb/applyFilters |

---

## Task 1: Initialize Vite Project

**Files:**
- Create: `package.json`
- Create: `vite.config.js`
- Create: `vitest.config.js`
- Create: `.gitignore`
- Create: `.env.example`

- [ ] **Step 1: Buat `package.json`**

```json
{
  "name": "flowtask",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.49.4"
  },
  "devDependencies": {
    "vite": "^5.4.19",
    "vitest": "^3.1.3"
  }
}
```

- [ ] **Step 2: Buat `vite.config.js`**

```js
import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  build: {
    outDir: 'dist',
  },
});
```

- [ ] **Step 3: Buat `vitest.config.js`**

```js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
  },
  // Provide placeholder values so supabase-js can initialize during tests
  // without throwing "supabaseUrl is required"
  define: {
    'import.meta.env.VITE_SUPABASE_URL':      JSON.stringify('https://placeholder.supabase.co'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('placeholder-anon-key-for-tests'),
  },
});
```

- [ ] **Step 4: Buat `.gitignore`**

```
node_modules/
dist/
.env
.DS_Store
```

- [ ] **Step 5: Buat `.env.example`**

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

- [ ] **Step 6: Install dependencies**

Jalankan:
```bash
npm install
```

Expected: folder `node_modules/` terbuat, tidak ada error.

- [ ] **Step 7: Commit**

```bash
git init
git add package.json vite.config.js vitest.config.js .gitignore .env.example
git commit -m "feat: initialize Vite project with Supabase dependency"
```

---

## Task 2: Setup Supabase Project (Manual)

**Files:** Tidak ada perubahan kode — ini adalah langkah setup di Supabase dashboard.

- [ ] **Step 1: Buat Supabase project**

1. Buka https://supabase.com
2. Login / daftar
3. Klik "New project"
4. Isi nama project: `flowtask`
5. Pilih region terdekat (Singapore atau Asia)
6. Tunggu project selesai dibuat (~2 menit)

- [ ] **Step 2: Jalankan SQL schema**

Di Supabase Dashboard → SQL Editor → New query, paste dan jalankan SQL berikut:

```sql
-- Tasks
CREATE TABLE tasks (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID        REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title           TEXT        NOT NULL DEFAULT 'New Task',
  description     TEXT        DEFAULT '',
  priority        TEXT        NOT NULL DEFAULT 'medium',
  status          TEXT        NOT NULL DEFAULT 'todo',
  column_order    FLOAT       NOT NULL DEFAULT 1000,
  due_date        DATE,
  tags            TEXT[]      NOT NULL DEFAULT '{}',
  attachment_ids  TEXT[]      NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ
);

-- Attachments (metadata; file disimpan di Storage)
CREATE TABLE attachments (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id       UUID        REFERENCES tasks(id) ON DELETE CASCADE NOT NULL,
  user_id       UUID        REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  file_name     TEXT        NOT NULL,
  mime_type     TEXT        NOT NULL DEFAULT 'application/octet-stream',
  size          BIGINT      NOT NULL DEFAULT 0,
  storage_path  TEXT        NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- History
CREATE TABLE history (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id       UUID        REFERENCES tasks(id) ON DELETE CASCADE NOT NULL,
  user_id       UUID        REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  action        TEXT        NOT NULL,
  field         TEXT,
  old_value     TEXT,
  new_value     TEXT,
  timestamp     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Settings per user
CREATE TABLE settings (
  user_id       UUID        REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  key           TEXT        NOT NULL,
  value         TEXT,
  PRIMARY KEY (user_id, key)
);

-- Row Level Security
ALTER TABLE tasks       ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE history     ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings    ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own data only" ON tasks
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own data only" ON attachments
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own data only" ON history
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "own data only" ON settings
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
```

Expected: 4 tabel terbuat, tidak ada error.

- [ ] **Step 3: Buat Storage bucket dan policies**

Di SQL Editor, jalankan:

```sql
-- Buat bucket private
INSERT INTO storage.buckets (id, name, public)
VALUES ('attachments', 'attachments', false);

-- User bisa upload ke folder miliknya
CREATE POLICY "users upload own files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'attachments' AND
    (storage.foldername(name))[1] = auth.uid()::text
  );

-- User bisa baca file miliknya
CREATE POLICY "users read own files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'attachments' AND
    (storage.foldername(name))[1] = auth.uid()::text
  );

-- User bisa hapus file miliknya
CREATE POLICY "users delete own files" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'attachments' AND
    (storage.foldername(name))[1] = auth.uid()::text
  );
```

- [ ] **Step 4: Nonaktifkan email confirmation (opsional, untuk development)**

Di Supabase Dashboard → Authentication → Email → matikan "Enable email confirmations".
Ini membuat user langsung bisa login setelah register tanpa perlu konfirmasi email. Aktifkan kembali saat production.

- [ ] **Step 5: Copy API keys ke .env**

Di Supabase Dashboard → Settings → API:
- Copy "Project URL" → paste ke `VITE_SUPABASE_URL`
- Copy "anon public" key → paste ke `VITE_SUPABASE_ANON_KEY`

Buat file `.env` di root project:
```
VITE_SUPABASE_URL=https://xxxxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

---

## Task 3: Create `src/supabase.js`

**Files:**
- Create: `src/supabase.js`

- [ ] **Step 1: Buat direktori src**

```bash
mkdir -p src
```

- [ ] **Step 2: Buat `src/supabase.js`**

```js
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);
```

- [ ] **Step 3: Commit**

```bash
git add src/supabase.js
git commit -m "feat: add Supabase client singleton"
```

---

## Task 4: Write Failing Tests for `src/db.js` Helpers

**Files:**
- Create: `src/__tests__/db.test.js`

- [ ] **Step 1: Buat direktori tests**

```bash
mkdir -p src/__tests__
```

- [ ] **Step 2: Buat `src/__tests__/db.test.js`**

```js
import { describe, it, expect } from 'vitest';
import { toDb, fromDb, applyFilters } from '../db.js';

const MOCK_USER_ID = 'user-123';

const MOCK_TASK = {
  id:            'task-abc',
  title:         'Fix bug',
  description:   'Something broke',
  priority:      'high',
  status:        'todo',
  columnOrder:   2000,
  dueDate:       '2026-05-10',
  tags:          ['bug', 'urgent'],
  attachmentIds: ['att-1'],
  createdAt:     '2026-05-01T10:00:00Z',
  updatedAt:     '2026-05-02T10:00:00Z',
  completedAt:   null,
};

const MOCK_ROW = {
  id:             'task-abc',
  user_id:        MOCK_USER_ID,
  title:          'Fix bug',
  description:    'Something broke',
  priority:       'high',
  status:         'todo',
  column_order:   2000,
  due_date:       '2026-05-10',
  tags:           ['bug', 'urgent'],
  attachment_ids: ['att-1'],
  created_at:     '2026-05-01T10:00:00Z',
  updated_at:     '2026-05-02T10:00:00Z',
  completed_at:   null,
};

describe('toDb', () => {
  it('converts camelCase task to snake_case row', () => {
    const row = toDb(MOCK_TASK, MOCK_USER_ID);
    expect(row.column_order).toBe(2000);
    expect(row.due_date).toBe('2026-05-10');
    expect(row.attachment_ids).toEqual(['att-1']);
    expect(row.created_at).toBe('2026-05-01T10:00:00Z');
    expect(row.updated_at).toBe('2026-05-02T10:00:00Z');
    expect(row.completed_at).toBeNull();
    expect(row.user_id).toBe(MOCK_USER_ID);
  });

  it('converts null dueDate to null', () => {
    const row = toDb({ ...MOCK_TASK, dueDate: null }, MOCK_USER_ID);
    expect(row.due_date).toBeNull();
  });

  it('converts null completedAt to null', () => {
    const row = toDb({ ...MOCK_TASK, completedAt: null }, MOCK_USER_ID);
    expect(row.completed_at).toBeNull();
  });
});

describe('fromDb', () => {
  it('converts snake_case row to camelCase task', () => {
    const task = fromDb(MOCK_ROW);
    expect(task.columnOrder).toBe(2000);
    expect(task.dueDate).toBe('2026-05-10');
    expect(task.attachmentIds).toEqual(['att-1']);
    expect(task.createdAt).toBe('2026-05-01T10:00:00Z');
    expect(task.updatedAt).toBe('2026-05-02T10:00:00Z');
    expect(task.completedAt).toBeNull();
  });

  it('defaults description to empty string when null', () => {
    const task = fromDb({ ...MOCK_ROW, description: null });
    expect(task.description).toBe('');
  });

  it('defaults tags to [] when null', () => {
    const task = fromDb({ ...MOCK_ROW, tags: null });
    expect(task.tags).toEqual([]);
  });

  it('defaults attachmentIds to [] when null', () => {
    const task = fromDb({ ...MOCK_ROW, attachment_ids: null });
    expect(task.attachmentIds).toEqual([]);
  });

  it('toDb then fromDb is identity (minus user_id)', () => {
    const row = toDb(MOCK_TASK, MOCK_USER_ID);
    const task = fromDb(row);
    expect(task.id).toBe(MOCK_TASK.id);
    expect(task.title).toBe(MOCK_TASK.title);
    expect(task.columnOrder).toBe(MOCK_TASK.columnOrder);
    expect(task.dueDate).toBe(MOCK_TASK.dueDate);
    expect(task.tags).toEqual(MOCK_TASK.tags);
  });
});

describe('applyFilters', () => {
  const tasks = [
    { id: '1', status: 'todo',        priority: 'high',   tags: ['bug'],       dueDate: null,         title: 'Fix login',     description: '' },
    { id: '2', status: 'in-progress', priority: 'medium', tags: ['feature'],   dueDate: '2020-01-01', title: 'Add search',    description: '' },
    { id: '3', status: 'done',        priority: 'low',    tags: ['bug'],       dueDate: null,         title: 'Old bug fixed', description: '' },
    { id: '4', status: 'todo',        priority: 'urgent', tags: ['design'],    dueDate: null,         title: 'Design nav',    description: 'homepage nav' },
  ];

  it('returns all tasks when no filters', () => {
    expect(applyFilters(tasks, {})).toHaveLength(4);
  });

  it('filters by status', () => {
    const result = applyFilters(tasks, { status: 'todo' });
    expect(result).toHaveLength(2);
    expect(result.every(t => t.status === 'todo')).toBe(true);
  });

  it('filters by priority', () => {
    const result = applyFilters(tasks, { priority: 'high' });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('1');
  });

  it('filters by tag', () => {
    const result = applyFilters(tasks, { tag: 'bug' });
    expect(result).toHaveLength(2);
  });

  it('filters by search (title)', () => {
    const result = applyFilters(tasks, { search: 'fix' });
    expect(result).toHaveLength(2);
  });

  it('filters by search (description)', () => {
    const result = applyFilters(tasks, { search: 'homepage' });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('4');
  });

  it('filters overdue (dueDate in the past, not done)', () => {
    const result = applyFilters(tasks, { due: 'overdue' });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('2');
  });
});
```

- [ ] **Step 3: Jalankan test — pastikan FAIL karena db.js belum ada**

```bash
npm test
```

Expected output: error "Cannot find module '../db.js'" atau serupa. Ini benar — kita sedang TDD.

---

## Task 5: Create `src/db.js`

**Files:**
- Create: `src/db.js`

- [ ] **Step 1: Buat `src/db.js`** dengan konten lengkap berikut:

```js
import { supabase } from './supabase.js';
import { getCurrentUser } from './auth.js';

// ============================================================
// Helpers (exported for testing)
// ============================================================

export function toDb(task, userId) {
  return {
    id:             task.id,
    user_id:        userId,
    title:          task.title,
    description:    task.description || '',
    priority:       task.priority,
    status:         task.status,
    column_order:   task.columnOrder,
    due_date:       task.dueDate || null,
    tags:           task.tags || [],
    attachment_ids: task.attachmentIds || [],
    created_at:     task.createdAt,
    updated_at:     task.updatedAt,
    completed_at:   task.completedAt || null,
  };
}

export function fromDb(row) {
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

export function applyFilters(tasks, filters) {
  let result = tasks;
  if (filters.status)   result = result.filter(t => t.status === filters.status);
  if (filters.priority) result = result.filter(t => t.priority === filters.priority);
  if (filters.tag)      result = result.filter(t => Array.isArray(t.tags) && t.tags.includes(filters.tag));
  if (filters.search) {
    const q = filters.search.toLowerCase();
    result = result.filter(t =>
      t.title.toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q)
    );
  }
  if (filters.due === 'overdue') {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    result = result.filter(t => t.dueDate && new Date(t.dueDate) < today && t.status !== 'done');
  }
  if (filters.due === 'today') {
    const today = new Date().toISOString().slice(0, 10);
    result = result.filter(t => t.dueDate === today);
  }
  if (filters.due === 'week') {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const week = new Date(now); week.setDate(now.getDate() + 7);
    result = result.filter(t => t.dueDate && new Date(t.dueDate) >= now && new Date(t.dueDate) <= week);
  }
  return result;
}

function serializeValue(v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return JSON.stringify(v);
  return String(v);
}

function deserializeValue(v) {
  if (v === null) return null;
  try { return JSON.parse(v); } catch { return v; }
}

function uid() {
  const user = getCurrentUser();
  if (!user) throw new Error('Not authenticated');
  return user.id;
}

// ============================================================
// Public DB API
// ============================================================
export const DB = {
  async init() {
    // No-op: auth handled by initAuth() in auth.js
  },

  // ---- Tasks ----
  tasks: {
    async getAll(filters = {}) {
      let query = supabase.from('tasks').select('*').eq('user_id', uid());
      if (filters.status)   query = query.eq('status', filters.status);
      if (filters.priority) query = query.eq('priority', filters.priority);
      query = query.order('column_order', { ascending: true });

      const { data, error } = await query;
      if (error) throw error;

      let tasks = data.map(fromDb);
      // Client-side filters: search, tag, due (status+priority already applied server-side)
      tasks = applyFilters(tasks, { ...filters, status: undefined, priority: undefined });
      return tasks;
    },

    async getByStatus(status) {
      const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('user_id', uid())
        .eq('status', status)
        .order('column_order', { ascending: true });
      if (error) throw error;
      return data.map(fromDb);
    },

    async get(id) {
      const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('user_id', uid())
        .eq('id', id)
        .single();
      if (error) throw error;
      return fromDb(data);
    },

    async put(task) {
      const { error } = await supabase
        .from('tasks')
        .upsert(toDb(task, uid()), { onConflict: 'id' });
      if (error) throw error;
    },

    async delete(id) {
      const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('user_id', uid())
        .eq('id', id);
      if (error) throw error;
    },

    async getAllTags() {
      const { data, error } = await supabase
        .from('tasks')
        .select('tags')
        .eq('user_id', uid());
      if (error) throw error;
      const tags = new Set();
      data.forEach(row => (row.tags || []).forEach(tag => tags.add(tag)));
      return [...tags].sort();
    },
  },

  // ---- Attachments ----
  attachments: {
    async getByTask(taskId) {
      const { data, error } = await supabase
        .from('attachments')
        .select('*')
        .eq('user_id', uid())
        .eq('task_id', taskId);
      if (error) throw error;

      return Promise.all(data.map(async (att) => {
        const { data: urlData } = await supabase.storage
          .from('attachments')
          .createSignedUrl(att.storage_path, 3600);
        return {
          id:          att.id,
          taskId:      att.task_id,
          fileName:    att.file_name,
          mimeType:    att.mime_type,
          size:        att.size,
          signedUrl:   urlData?.signedUrl || '',
          storagePath: att.storage_path,
          createdAt:   att.created_at,
        };
      }));
    },

    async get(id) {
      const { data, error } = await supabase
        .from('attachments')
        .select('*')
        .eq('user_id', uid())
        .eq('id', id)
        .single();
      if (error) throw error;

      const { data: urlData } = await supabase.storage
        .from('attachments')
        .createSignedUrl(data.storage_path, 3600);
      return {
        id:          data.id,
        taskId:      data.task_id,
        fileName:    data.file_name,
        mimeType:    data.mime_type,
        size:        data.size,
        signedUrl:   urlData?.signedUrl || '',
        storagePath: data.storage_path,
        createdAt:   data.created_at,
      };
    },

    async put(att) {
      // att = { id, taskId, fileName, mimeType, size, blob: File, createdAt }
      const userId = uid();
      const storagePath = `${userId}/${att.taskId}/${att.id}-${att.fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('attachments')
        .upload(storagePath, att.blob, {
          contentType: att.mimeType,
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase
        .from('attachments')
        .insert({
          id:           att.id,
          task_id:      att.taskId,
          user_id:      userId,
          file_name:    att.fileName,
          mime_type:    att.mimeType,
          size:         att.size,
          storage_path: storagePath,
          created_at:   att.createdAt,
        });
      if (insertError) throw insertError;

      // Update tasks.attachment_ids
      const task = await DB.tasks.get(att.taskId);
      task.attachmentIds = [...(task.attachmentIds || []), att.id];
      task.updatedAt = new Date().toISOString();
      await DB.tasks.put(task);
    },

    async delete(id) {
      const { data, error } = await supabase
        .from('attachments')
        .select('storage_path, task_id')
        .eq('user_id', uid())
        .eq('id', id)
        .single();
      if (error) throw error;

      await supabase.storage.from('attachments').remove([data.storage_path]);

      const { error: delError } = await supabase
        .from('attachments')
        .delete()
        .eq('user_id', uid())
        .eq('id', id);
      if (delError) throw delError;

      // Update tasks.attachment_ids
      const task = await DB.tasks.get(data.task_id);
      task.attachmentIds = (task.attachmentIds || []).filter(aid => aid !== id);
      task.updatedAt = new Date().toISOString();
      await DB.tasks.put(task);
    },

    async deleteByTask(taskId) {
      // Hapus file dari Storage (DB rows dihapus otomatis via CASCADE saat task dihapus)
      const { data, error } = await supabase
        .from('attachments')
        .select('storage_path')
        .eq('user_id', uid())
        .eq('task_id', taskId);
      if (error) throw error;

      if (data.length > 0) {
        const paths = data.map(a => a.storage_path);
        await supabase.storage.from('attachments').remove(paths);
      }
    },
  },

  // ---- History ----
  history: {
    async add(entry) {
      const { error } = await supabase
        .from('history')
        .insert({
          task_id:   entry.taskId,
          user_id:   uid(),
          action:    entry.action,
          field:     entry.field || null,
          old_value: serializeValue(entry.oldValue),
          new_value: serializeValue(entry.newValue),
          timestamp: entry.timestamp || new Date().toISOString(),
        });
      if (error) throw error;
    },

    async getAll(actionFilter = '', limit = 300) {
      let query = supabase
        .from('history')
        .select('*')
        .eq('user_id', uid())
        .order('timestamp', { ascending: false })
        .limit(limit);
      if (actionFilter) query = query.eq('action', actionFilter);

      const { data, error } = await query;
      if (error) throw error;
      return data.map(row => ({
        id:        row.id,
        taskId:    row.task_id,
        action:    row.action,
        field:     row.field,
        oldValue:  deserializeValue(row.old_value),
        newValue:  deserializeValue(row.new_value),
        timestamp: row.timestamp,
      }));
    },

    async getByTask(taskId) {
      const { data, error } = await supabase
        .from('history')
        .select('*')
        .eq('user_id', uid())
        .eq('task_id', taskId)
        .order('timestamp', { ascending: false });
      if (error) throw error;
      return data.map(row => ({
        id:        row.id,
        taskId:    row.task_id,
        action:    row.action,
        field:     row.field,
        oldValue:  deserializeValue(row.old_value),
        newValue:  deserializeValue(row.new_value),
        timestamp: row.timestamp,
      }));
    },

    async getCompletedBetween(start, end) {
      const { data, error } = await supabase
        .from('history')
        .select('*')
        .eq('user_id', uid())
        .eq('action', 'completed')
        .gte('timestamp', start.toISOString())
        .lte('timestamp', end.toISOString());
      if (error) throw error;
      return data.map(row => ({
        id:        row.id,
        taskId:    row.task_id,
        action:    row.action,
        timestamp: row.timestamp,
      }));
    },

    async deleteByTask(_taskId) {
      // No-op: CASCADE on tasks.id handles DB deletion automatically
    },
  },

  // ---- Settings ----
  settings: {
    async get(key) {
      const { data, error } = await supabase
        .from('settings')
        .select('value')
        .eq('user_id', uid())
        .eq('key', key)
        .maybeSingle();
      if (error) throw error;
      return data ? data.value : null;
    },

    async put(key, value) {
      const { error } = await supabase
        .from('settings')
        .upsert({ user_id: uid(), key, value: String(value) }, { onConflict: 'user_id,key' });
      if (error) throw error;
    },
  },
};
```

- [ ] **Step 2: Jalankan tests — pastikan PASS**

```bash
npm test
```

Expected output:
```
✓ src/__tests__/db.test.js (13 tests)
Test Files  1 passed (1)
Tests       13 passed (13)
```

- [ ] **Step 3: Commit**

```bash
git add src/db.js src/__tests__/db.test.js
git commit -m "feat: add Supabase DB layer with unit tests"
```

---

## Task 6: Create `src/auth.js`

**Files:**
- Create: `src/auth.js`

- [ ] **Step 1: Buat `src/auth.js`**

```js
import { supabase } from './supabase.js';

let _currentUser = null;

export function getCurrentUser() {
  return _currentUser;
}

export async function initAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  _currentUser = session?.user ?? null;

  supabase.auth.onAuthStateChange((_event, sess) => {
    _currentUser = sess?.user ?? null;
  });

  if (_currentUser) {
    _hideOverlay();
  } else {
    _showOverlay();
    _setupForms();
  }
  return _currentUser;
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signUp(email, password) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.reload();
}

// ---- UI Helpers ----

function _showOverlay() {
  document.getElementById('auth-overlay').classList.remove('hidden');
}

function _hideOverlay() {
  document.getElementById('auth-overlay').classList.add('hidden');
}

function _showAuthError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.style.display = '';
}

function _clearAuthError() {
  const el = document.getElementById('auth-error');
  el.textContent = '';
  el.style.display = 'none';
}

function _setLoading(loading) {
  const btn = document.getElementById('auth-submit-btn');
  btn.disabled = loading;
  btn.textContent = loading ? 'Loading…' : document.getElementById('auth-tab-login').classList.contains('active') ? 'Sign In' : 'Create Account';
}

function _setupForms() {
  const tabLogin    = document.getElementById('auth-tab-login');
  const tabRegister = document.getElementById('auth-tab-register');
  const submitBtn   = document.getElementById('auth-submit-btn');
  let mode = 'login';

  tabLogin.addEventListener('click', () => {
    mode = 'login';
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    submitBtn.textContent = 'Sign In';
    _clearAuthError();
  });

  tabRegister.addEventListener('click', () => {
    mode = 'register';
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    submitBtn.textContent = 'Create Account';
    _clearAuthError();
  });

  submitBtn.addEventListener('click', _handleSubmit);
  document.getElementById('auth-password').addEventListener('keydown', e => {
    if (e.key === 'Enter') _handleSubmit();
  });

  async function _handleSubmit() {
    const email    = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    if (!email || !password) {
      _showAuthError('Email and password are required.');
      return;
    }
    _clearAuthError();
    _setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        await signUp(email, password);
      }
      // Session sekarang aktif — reload agar main.js memulai ulang dengan session baru
      window.location.reload();
    } catch (err) {
      _showAuthError(err.message);
      _setLoading(false);
    }
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add src/auth.js
git commit -m "feat: add Supabase Auth module with login/register UI controller"
```

---

## Task 7: Update `index.html`

**Files:**
- Modify: `index.html`

- [ ] **Step 1: Tambahkan auth overlay HTML**

Tambahkan kode berikut tepat sebelum tag `<script src="db.js">` (baris 376), yaitu setelah `</div>` dari `confirm-overlay`:

```html
<!-- ============================================================
     AUTH OVERLAY
============================================================ -->
<div id="auth-overlay" class="modal-overlay hidden" role="dialog" aria-modal="true">
  <div class="modal modal-sm auth-modal">
    <div class="auth-brand">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:32px;height:32px">
        <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
        <rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>
      </svg>
      <span>Flowtask</span>
    </div>
    <div class="auth-tabs">
      <button id="auth-tab-login" class="auth-tab active">Sign In</button>
      <button id="auth-tab-register" class="auth-tab">Create Account</button>
    </div>
    <div class="auth-form">
      <input type="email"    id="auth-email"    class="auth-input" placeholder="Email address" autocomplete="email">
      <input type="password" id="auth-password" class="auth-input" placeholder="Password"      autocomplete="current-password">
      <div id="auth-error" class="auth-error" style="display:none"></div>
      <button id="auth-submit-btn" class="btn btn-primary btn-full">Sign In</button>
    </div>
  </div>
</div>
```

- [ ] **Step 2: Tambahkan tombol Logout di sidebar**

Tambahkan kode berikut tepat sebelum tag penutup `</aside>` (setelah baris `</button>` dari `clear-filters`):

```html
      <div style="margin-top:auto;padding-top:16px">
        <button id="logout-btn" class="nav-item" style="width:100%;color:var(--text-3)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
            <polyline points="16 17 21 12 16 7"/>
            <line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
          <span>Logout</span>
        </button>
      </div>
```

- [ ] **Step 3: Ganti script tags dan CSS link**

Ganti kedua baris script di bagian bawah `index.html`:
```html
<script src="db.js"></script>
<script src="app.js"></script>
```

Menjadi satu baris:
```html
<script type="module" src="src/main.js"></script>
```

Ganti juga CSS link di `<head>`:
```html
<link rel="stylesheet" href="style.css">
```

Menjadi:
```html
<link rel="stylesheet" href="src/style.css">
```

- [ ] **Step 4: Commit**

```bash
git add index.html
git commit -m "feat: add auth overlay UI and update script/style references for Vite"
```

---

## Task 8: Create `src/main.js`

**Files:**
- Create: `src/main.js`

- [ ] **Step 1: Buat `src/main.js`**

```js
import { initAuth } from './auth.js';
import { init } from './app.js';

document.addEventListener('DOMContentLoaded', async () => {
  const user = await initAuth();
  if (user) await init();
});
```

- [ ] **Step 2: Commit**

```bash
git add src/main.js
git commit -m "feat: add entry point that gates app init behind auth"
```

---

## Task 9: Migrate `src/app.js`

**Files:**
- Create: `src/app.js` (berdasarkan `app.js` lama di root, dengan modifikasi)

- [ ] **Step 1: Copy app.js ke src/**

```bash
cp app.js src/app.js
```

- [ ] **Step 2: Tambahkan imports di atas `src/app.js`**

Tambahkan 3 baris berikut di baris paling atas file, sebelum komentar apapun:

```js
import { DB } from './db.js';
import { signOut } from './auth.js';
```

- [ ] **Step 3: Hapus baris DOMContentLoaded di bawah `src/app.js`**

Cari dan hapus baris terakhir:
```js
document.addEventListener('DOMContentLoaded', init);
```

- [ ] **Step 4: Export fungsi `init`**

Cari baris:
```js
async function init() {
```

Ganti menjadi:
```js
export async function init() {
```

- [ ] **Step 5: Update `renderAttachments` — ganti blob URL dengan signed URL**

Cari blok kode berikut di `renderAttachments` (sekitar baris 742):
```js
    if (att.mimeType.startsWith('image/')) {
      const img = document.createElement('img');
      img.className = 'attachment-thumb';
      const url = URL.createObjectURL(att.blob);
      img.src = url;
      img.alt = att.fileName;
      img.onload = () => {}; // url released on component teardown
      item.appendChild(img);
```

Ganti menjadi:
```js
    if (att.mimeType.startsWith('image/')) {
      const img = document.createElement('img');
      img.className = 'attachment-thumb';
      img.src = att.signedUrl;
      img.alt = att.fileName;
      item.appendChild(img);
```

- [ ] **Step 6: Update `handleFileUpload` — hapus manual attachment_ids update**

Cari blok ini di `handleFileUpload` (sekitar baris 813):
```js
    await DB.attachments.put(att);

    // Update task.attachmentIds
    const task = await DB.tasks.get(taskId);
    if (task) {
      task.attachmentIds = [...(task.attachmentIds || []), att.id];
      task.updatedAt = new Date().toISOString();
      await DB.tasks.put(task);
    }
    await DB.history.add({ taskId, action: 'attachment_added', field: 'attachment', oldValue: null, newValue: file.name });
```

Ganti menjadi (DB.attachments.put sudah menangani update attachment_ids):
```js
    await DB.attachments.put(att);
    await DB.history.add({ taskId, action: 'attachment_added', field: 'attachment', oldValue: null, newValue: file.name });
```

- [ ] **Step 7: Update `downloadAttachment` — gunakan signed URL**

Cari fungsi:
```js
function downloadAttachment(att) {
  const url = URL.createObjectURL(att.blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = att.fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}
```

Ganti menjadi:
```js
function downloadAttachment(att) {
  const a    = document.createElement('a');
  a.href     = att.signedUrl;
  a.download = att.fileName;
  a.target   = '_blank';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 1000);
}
```

- [ ] **Step 8: Update `removeAttachment` — hapus manual attachment_ids update**

Cari blok ini di `removeAttachment`:
```js
  await DB.attachments.delete(attId);
  const task = await DB.tasks.get(taskId);
  if (task) {
    task.attachmentIds = (task.attachmentIds || []).filter(id => id !== attId);
    task.updatedAt = new Date().toISOString();
    await DB.tasks.put(task);
  }
  await DB.history.add({ taskId, action: 'attachment_removed', field: 'attachment', oldValue: att.fileName, newValue: null });
```

Ganti menjadi:
```js
  await DB.attachments.delete(attId);
  await DB.history.add({ taskId, action: 'attachment_removed', field: 'attachment', oldValue: att.fileName, newValue: null });
```

- [ ] **Step 9: Tambahkan logout button listener di `setupEventListeners`**

Cari baris:
```js
  // ---- Help / shortcuts ----
  document.getElementById('help-btn').addEventListener('click', () => {
```

Tambahkan baris berikut SEBELUM baris di atas:
```js
  // ---- Logout ----
  document.getElementById('logout-btn').addEventListener('click', signOut);

```

- [ ] **Step 10: Commit**

```bash
git add src/app.js
git commit -m "feat: migrate app.js to src/ with Supabase attachment handling"
```

---

## Task 10: Create `src/style.css`

**Files:**
- Create: `src/style.css` (copy dari root + tambah auth styles)

- [ ] **Step 1: Copy style.css ke src/**

```bash
cp style.css src/style.css
```

- [ ] **Step 2: Tambahkan auth styles di akhir `src/style.css`**

Append kode berikut ke bagian paling bawah file:

```css
/* ============================================================
   AUTH OVERLAY
============================================================ */
.auth-modal {
  width: 100%;
  max-width: 380px;
  padding: 32px;
}

.auth-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--text-1);
  margin-bottom: 28px;
  justify-content: center;
}

.auth-tabs {
  display: flex;
  gap: 4px;
  background: var(--surface-2);
  border-radius: 8px;
  padding: 4px;
  margin-bottom: 20px;
}

.auth-tab {
  flex: 1;
  padding: 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-2);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.auth-tab.active {
  background: var(--surface-1);
  color: var(--text-1);
  box-shadow: 0 1px 3px rgba(0,0,0,0.1);
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.auth-input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-1);
  color: var(--text-1);
  font-size: 0.9rem;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.15s;
}

.auth-input:focus {
  border-color: var(--accent);
}

.auth-error {
  font-size: 0.8rem;
  color: #ef4444;
  padding: 8px 10px;
  background: rgba(239,68,68,0.08);
  border-radius: 6px;
  border: 1px solid rgba(239,68,68,0.2);
}

.btn-full {
  width: 100%;
  justify-content: center;
}
```

- [ ] **Step 3: Commit**

```bash
git add src/style.css
git commit -m "feat: move style.css to src/ and add auth overlay styles"
```

---

## Task 11: Manual End-to-End Test

**Files:** Tidak ada perubahan kode.

- [ ] **Step 1: Pastikan .env sudah terisi**

```bash
cat .env
```

Expected: berisi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` yang valid.

- [ ] **Step 2: Jalankan dev server**

```bash
npm run dev
```

Expected: output seperti:
```
  VITE v5.x.x  ready in xxx ms
  ➜  Local:   http://localhost:5173/
```

Buka http://localhost:5173 di browser.

- [ ] **Step 3: Test auth flow**

1. App harus menampilkan auth overlay (karena belum login)
2. Klik "Create Account", isi email + password, klik "Create Account"
3. Halaman reload, auth overlay hilang, app Flowtask tampil
4. Buka Supabase Dashboard → Authentication → Users — user baru harus muncul

- [ ] **Step 4: Test CRUD task**

1. Klik "+ New Task", isi judul, klik "Add Task"
2. Task muncul di kolom Todo
3. Drag task ke "In Progress"
4. Klik task, ubah title/description/tags, tekan Ctrl+S
5. Refresh halaman — task harus tetap ada (tersimpan di Supabase)
6. Buka Supabase Dashboard → Table Editor → tasks — data harus terlihat

- [ ] **Step 5: Test attachment upload**

1. Buka task detail (klik kartu)
2. Upload file gambar via dropzone
3. Thumbnail gambar harus tampil di modal
4. Refresh halaman, buka task — thumbnail masih ada (signed URL)
5. Klik tombol download — file ter-download
6. Buka Supabase Dashboard → Storage → attachments — file harus ada

- [ ] **Step 6: Test multi-user**

1. Buka tab incognito
2. Register akun baru dengan email berbeda
3. Buat task di akun baru
4. Kembali ke tab pertama — task dari akun lain tidak muncul (RLS bekerja)

- [ ] **Step 7: Test logout**

1. Klik tombol Logout di sidebar
2. Halaman reload, auth overlay muncul kembali

---

## Task 12: Deploy ke Vercel

**Files:** Tidak ada perubahan kode.

- [ ] **Step 1: Install Vercel CLI**

```bash
npm i -g vercel
```

- [ ] **Step 2: Login ke Vercel**

```bash
vercel login
```

Ikuti instruksi login di browser.

- [ ] **Step 3: Deploy pertama kali (konfigurasi)**

```bash
vercel
```

Jawab pertanyaan:
- Set up and deploy? → `Y`
- Which scope? → pilih akun kamu
- Link to existing project? → `N`
- Project name? → `flowtask` (atau nama lain)
- In which directory is your code located? → `.` (enter)
- Want to override settings? → `N`

Vercel otomatis mendeteksi Vite dan menggunakan `npm run build` + output `dist/`.

- [ ] **Step 4: Set environment variables di Vercel**

```bash
vercel env add VITE_SUPABASE_URL
# Paste nilai dari .env saat diminta, pilih environment: Production, Preview, Development

vercel env add VITE_SUPABASE_ANON_KEY
# Paste nilai dari .env saat diminta, pilih environment: Production, Preview, Development
```

- [ ] **Step 5: Deploy ke production**

```bash
vercel --prod
```

Expected output: URL production seperti `https://flowtask-xxx.vercel.app`

- [ ] **Step 6: Verifikasi deployment**

Buka URL production di browser. Test auth flow (register/login), buat task, upload attachment — semua harus bekerja sama seperti di localhost.

- [ ] **Step 7: Commit final**

```bash
git add -A
git commit -m "feat: complete Supabase + Vite migration, ready for Vercel deployment"
```

---

## Catatan Penting

### Perubahan Behavior dari Versi Lama

1. **Activity log tidak menampilkan task yang sudah dihapus** — Karena `ON DELETE CASCADE` pada history, semua history task dihapus bersamaan dengan tasknya. Ini berbeda dari IndexedDB yang mempertahankan history.

2. **Attachment preview menggunakan signed URL** yang expired setelah 1 jam. Jika modal task dibuka lebih dari 1 jam, gambar tidak akan muncul. Tutup dan buka kembali modal untuk refresh URL.

3. **Semua data tersimpan di cloud** — Data antar session dan perangkat selalu sinkron.

### Cleanup (Opsional, Setelah Semua Berjalan)

File lama di root yang sudah tidak dipakai bisa dihapus setelah memastikan semua berfungsi:
```bash
rm app.js db.js style.css
```
