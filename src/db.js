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
    solution:       task.solution || '',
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
    solution:      row.solution || '',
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
