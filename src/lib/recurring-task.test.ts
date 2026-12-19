import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDueDate, nextOccurrence } from '@/lib/recurring-task';

test('next due date moves past today, keeps the day of month', () => {
  assert.equal(nextDueDate('2026-12-19', 'daily', '2026-12-19'), '2026-12-20');
  assert.equal(nextDueDate('2026-12-14', 'weekly', '2026-12-19'), '2026-12-21', 'late completion skips to the next future slot');
  assert.equal(nextDueDate('2026-01-31', 'monthly', '2026-01-31'), '2026-02-28');
  assert.equal(nextDueDate('2026-01-31', 'monthly', '2026-02-28'), '2026-03-31');
  assert.equal(nextDueDate('2026-12-31', 'monthly', '2026-12-31'), '2027-01-31');
  assert.equal(nextDueDate('ASAP', 'daily', '2026-12-19'), '2026-12-20');
  assert.equal(nextDueDate('2026-12-19', 'none', '2026-12-19'), null);
});

test('next occurrence is a fresh pending copy with a stable series id', () => {
  const task = { id: 't1', title: 'Clean shop', dueDate: '2026-12-19', repeat: 'daily', status: 'completed', timeSpent: 90,
    subtasks: [{ id: 's', text: 'Floor', isCompleted: true }], businessId: 'b' };
  const a = nextOccurrence(task, '2026-12-19', 'Admin')!;
  assert.equal(a.id, 't1_2026-12-20');
  assert.equal(a.data.status, 'pending');
  assert.equal(a.data.timeSpent, 0);
  assert.equal(a.data.subtasks[0].isCompleted, false);
  const b = nextOccurrence({ ...a.data, id: a.id }, '2026-12-20', 'Admin')!;
  assert.equal(b.id, 't1_2026-12-21', 'later copies keep the first task as series id');
  assert.equal(nextOccurrence({ ...task, repeat: 'none' }, '2026-12-19', 'Admin'), null);
});
