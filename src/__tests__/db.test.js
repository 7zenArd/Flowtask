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
