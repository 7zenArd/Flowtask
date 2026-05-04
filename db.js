// ============================================================
// db.js — IndexedDB abstraction layer
// ============================================================

const DB_NAME = 'TodoProductivityApp';
const DB_VERSION = 1;

let _db = null;

function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      const db = e.target.result;

      // --- Tasks ---
      if (!db.objectStoreNames.contains('tasks')) {
        const ts = db.createObjectStore('tasks', { keyPath: 'id' });
        ts.createIndex('status', 'status', { unique: false });
        ts.createIndex('priority', 'priority', { unique: false });
        ts.createIndex('dueDate', 'dueDate', { unique: false });
        ts.createIndex('createdAt', 'createdAt', { unique: false });
      }

      // --- Attachments ---
      if (!db.objectStoreNames.contains('attachments')) {
        const as = db.createObjectStore('attachments', { keyPath: 'id' });
        as.createIndex('taskId', 'taskId', { unique: false });
      }

      // --- History ---
      if (!db.objectStoreNames.contains('history')) {
        const hs = db.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
        hs.createIndex('taskId', 'taskId', { unique: false });
        hs.createIndex('timestamp', 'timestamp', { unique: false });
        hs.createIndex('action', 'action', { unique: false });
      }

      // --- Settings ---
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };

    request.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    request.onerror  = (e) => reject(e.target.error);
  });
}

function r(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror  = () => reject(req.error);
  });
}

// ============================================================
// Public DB API
// ============================================================
const DB = {
  async init() { await openDB(); },

  // ---- Tasks ----
  tasks: {
    async getAll(filters = {}) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('tasks', 'readonly').objectStore('tasks').getAll();
        req.onsuccess = () => {
          let tasks = req.result;
          if (filters.status)   tasks = tasks.filter(t => t.status === filters.status);
          if (filters.priority) tasks = tasks.filter(t => t.priority === filters.priority);
          if (filters.tag)      tasks = tasks.filter(t => Array.isArray(t.tags) && t.tags.includes(filters.tag));
          if (filters.search) {
            const q = filters.search.toLowerCase();
            tasks = tasks.filter(t =>
              t.title.toLowerCase().includes(q) ||
              (t.description || '').toLowerCase().includes(q)
            );
          }
          if (filters.due === 'overdue') {
            const today = new Date(); today.setHours(0,0,0,0);
            tasks = tasks.filter(t => t.dueDate && new Date(t.dueDate) < today && t.status !== 'done');
          }
          if (filters.due === 'today') {
            const today = new Date().toISOString().slice(0,10);
            tasks = tasks.filter(t => t.dueDate === today);
          }
          if (filters.due === 'week') {
            const now = new Date(); now.setHours(0,0,0,0);
            const week = new Date(now); week.setDate(now.getDate() + 7);
            tasks = tasks.filter(t => t.dueDate && new Date(t.dueDate) >= now && new Date(t.dueDate) <= week);
          }
          tasks.sort((a, b) => a.columnOrder - b.columnOrder);
          resolve(tasks);
        };
        req.onerror = () => reject(req.error);
      });
    },

    async getByStatus(status) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('tasks', 'readonly').objectStore('tasks').index('status').getAll(status);
        req.onsuccess = () => {
          const tasks = req.result;
          tasks.sort((a, b) => a.columnOrder - b.columnOrder);
          resolve(tasks);
        };
        req.onerror = () => reject(req.error);
      });
    },

    async get(id) {
      const db = await openDB();
      return r(db.transaction('tasks', 'readonly').objectStore('tasks').get(id));
    },

    async put(task) {
      const db = await openDB();
      return r(db.transaction('tasks', 'readwrite').objectStore('tasks').put(task));
    },

    async delete(id) {
      const db = await openDB();
      return r(db.transaction('tasks', 'readwrite').objectStore('tasks').delete(id));
    },

    async getAllTags() {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('tasks', 'readonly').objectStore('tasks').getAll();
        req.onsuccess = () => {
          const tags = new Set();
          req.result.forEach(t => (t.tags || []).forEach(tag => tags.add(tag)));
          resolve([...tags].sort());
        };
        req.onerror = () => reject(req.error);
      });
    }
  },

  // ---- Attachments ----
  attachments: {
    async getByTask(taskId) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('attachments', 'readonly').objectStore('attachments').index('taskId').getAll(taskId);
        req.onsuccess = () => resolve(req.result);
        req.onerror  = () => reject(req.error);
      });
    },

    async get(id) {
      const db = await openDB();
      return r(db.transaction('attachments', 'readonly').objectStore('attachments').get(id));
    },

    async put(attachment) {
      const db = await openDB();
      return r(db.transaction('attachments', 'readwrite').objectStore('attachments').put(attachment));
    },

    async delete(id) {
      const db = await openDB();
      return r(db.transaction('attachments', 'readwrite').objectStore('attachments').delete(id));
    },

    async deleteByTask(taskId) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('attachments', 'readwrite');
        const idx = tx.objectStore('attachments').index('taskId');
        const req = idx.getAllKeys(taskId);
        req.onsuccess = () => {
          const keys = req.result;
          let pending = keys.length;
          if (pending === 0) { resolve(); return; }
          keys.forEach(key => {
            const delReq = tx.objectStore('attachments').delete(key);
            delReq.onsuccess = () => { if (--pending === 0) resolve(); };
            delReq.onerror = () => reject(delReq.error);
          });
        };
        req.onerror = () => reject(req.error);
      });
    }
  },

  // ---- History ----
  history: {
    async add(entry) {
      const db = await openDB();
      const record = { ...entry, timestamp: entry.timestamp || new Date().toISOString() };
      return r(db.transaction('history', 'readwrite').objectStore('history').add(record));
    },

    async getAll(actionFilter = '', limit = 300) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('history', 'readonly').objectStore('history').getAll();
        req.onsuccess = () => {
          let items = req.result;
          if (actionFilter) items = items.filter(h => h.action === actionFilter);
          items.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
          resolve(items.slice(0, limit));
        };
        req.onerror = () => reject(req.error);
      });
    },

    async getByTask(taskId) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('history', 'readonly').objectStore('history').index('taskId').getAll(taskId);
        req.onsuccess = () => {
          const items = req.result;
          items.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
          resolve(items);
        };
        req.onerror = () => reject(req.error);
      });
    },

    async getCompletedBetween(start, end) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('history', 'readonly').objectStore('history').getAll();
        req.onsuccess = () => {
          const items = req.result.filter(h =>
            h.action === 'completed' &&
            new Date(h.timestamp) >= start &&
            new Date(h.timestamp) <= end
          );
          resolve(items);
        };
        req.onerror = () => reject(req.error);
      });
    },

    async deleteByTask(taskId) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('history', 'readonly').objectStore('history').index('taskId').getAllKeys(taskId);
        req.onsuccess = () => {
          const keys = req.result;
          if (keys.length === 0) { resolve(); return; }
          const tx2 = db.transaction('history', 'readwrite');
          let pending = keys.length;
          keys.forEach(key => {
            const d = tx2.objectStore('history').delete(key);
            d.onsuccess = () => { if (--pending === 0) resolve(); };
            d.onerror = () => reject(d.error);
          });
        };
        req.onerror = () => reject(req.error);
      });
    }
  },

  // ---- Settings ----
  settings: {
    async get(key) {
      const db = await openDB();
      return new Promise((resolve, reject) => {
        const req = db.transaction('settings', 'readonly').objectStore('settings').get(key);
        req.onsuccess = () => resolve(req.result ? req.result.value : null);
        req.onerror  = () => reject(req.error);
      });
    },

    async put(key, value) {
      const db = await openDB();
      return r(db.transaction('settings', 'readwrite').objectStore('settings').put({ key, value }));
    }
  }
};
