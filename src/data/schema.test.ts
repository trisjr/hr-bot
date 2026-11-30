import { expect, test } from 'vitest';
import { LIST_NAMES, SCHEMA, type ListName } from './schema.js';

// Bảng cột → trường của P0, đã đổi `createdAt`/`updatedAt` theo D10. Viết cứng để bắt lệch.
const EXPECTED_FIELDS: Record<ListName, string[]> = {
  HR_Employees: [
    'personnelId',
    'fullName',
    'email',
    'unit',
    'role',
    'clickUpUserId',
    'attendanceRequired',
    'logworkRequired',
    'active',
    'startDate',
    'endDate',
    'unitHistory',
  ],
  HR_Leaves: ['personnelId', 'date', 'type', 'half'],
  HR_Holidays: ['date', 'name'],
  HR_Attendance_Records: [
    'recordId',
    'workDate',
    'personnelId',
    'fullName',
    'unit',
    'inMorning',
    'outMorning',
    'inAfternoon',
    'outAfternoon',
    'shift1Status',
    'shift2Status',
    'dailyCode',
    'lateMinutes',
    'earlyMinutes',
    'shortfallMinutes',
    'otMinutes',
    'isCompensated',
    'logworkStatus',
    'clickUpTasks',
    'sourceAudit',
    'flags',
  ],
  HR_Requests: [
    'requestId',
    'type',
    'personnelId',
    'workDate',
    'shift',
    'reason',
    'note',
    'preNotified',
    'status',
    'approver',
    'decidedBy',
    'decidedAt',
    'submitDeadline',
    'otStart',
    'otEnd',
    'createdAt',
  ],
  HR_Adjustment_Logs: [
    'at',
    'actor',
    'subject',
    'source',
    'recordId',
    'field',
    'oldValue',
    'newValue',
    'reason',
  ],
  // Gộp trường của ConversationEntry và CardLogEntry; `payload` chứa `reference` hoặc `{ target, intent }`.
  HR_Bot_State: [
    'aadObjectId',
    'upn',
    'personnelId',
    'conversationId',
    'payload',
    'workDate',
    'cardKind',
    'status',
    'activityId',
    'error',
    'updatedAt',
  ],
  HR_Notifications: ['key', 'recipient', 'kind', 'workDate', 'card', 'status', 'error', 'createdAt', 'updatedAt'],
  HR_Exports: [],
};

function fieldsOf(name: ListName): string[] {
  const spec = SCHEMA[name];
  const fields = spec.columns.map((c) => c.field).filter((f): f is string => f !== null);
  if (spec.title.field) fields.push(spec.title.field);
  return fields;
}

test('mỗi trường của P0 ánh xạ vào đúng một cột', () => {
  for (const name of LIST_NAMES) {
    const fields = fieldsOf(name);
    expect(new Set(fields).size, name).toBe(fields.length);
    expect(fields.sort(), name).toEqual([...EXPECTED_FIELDS[name]].sort());
  }
});

function indexed(name: ListName): string[] {
  const spec = SCHEMA[name];
  const cols = spec.columns.filter((c) => c.indexed).map((c) => c.name);
  if (spec.title.indexed) cols.push('Title');
  return cols.sort();
}

function unique(name: ListName): string[] {
  const spec = SCHEMA[name];
  const cols = spec.columns.filter((c) => c.unique).map((c) => c.name);
  if (spec.title.unique) cols.push('Title');
  return cols.sort();
}

test('index và unique khớp design mục 6', () => {
  expect(indexed('HR_Attendance_Records')).toEqual(['PersonnelID', 'Title', 'WorkDate']);
  expect(indexed('HR_Requests')).toEqual(['PersonnelID', 'Title', 'WorkDate']);
  expect(indexed('HR_Adjustment_Logs')).toEqual(['At']);
  expect(indexed('HR_Leaves')).toEqual(['Date', 'PersonnelID']);
  expect(indexed('HR_Holidays')).toEqual(['Date']);
  expect(indexed('HR_Bot_State')).toEqual(['Kind', 'Title', 'WorkDate']);
  expect(indexed('HR_Employees')).toEqual(['Email', 'PersonnelID']);
  expect(indexed('HR_Notifications')).toEqual(['Title', 'WorkDate']);

  expect(unique('HR_Attendance_Records')).toEqual(['Title']);
  expect(unique('HR_Requests')).toEqual(['Title']);
  expect(unique('HR_Bot_State')).toEqual(['Title']);
  expect(unique('HR_Employees')).toEqual(['Email', 'PersonnelID']);
  expect(SCHEMA.HR_Notifications.title).toMatchObject({ unique: true, indexed: true });
  expect(SCHEMA.HR_Notifications.columns.find((c) => c.name === 'WorkDate')).toMatchObject({ indexed: true });
  expect(SCHEMA.HR_Notifications.columns.find((c) => c.name === 'Card')!.type).toBe('json');
  expect(SCHEMA.HR_Notifications.columns.find((c) => c.name === 'Kind')!.type).toBe('text');
  for (const name of ['HR_Leaves', 'HR_Holidays', 'HR_Adjustment_Logs'] as const) {
    expect(unique(name), name).toEqual([]);
  }

  for (const name of ['HR_Employees', 'HR_Leaves', 'HR_Holidays'] as const) {
    expect(SCHEMA[name].title.required, name).toBe(false);
  }
  expect(SCHEMA.HR_Employees.columns.find((c) => c.name === 'Unit')!.type).toBe('text');
  expect(SCHEMA.HR_Attendance_Records.columns.find((c) => c.name === 'SourceAudit')!.type).toBe('multiChoice');
  expect(SCHEMA.HR_Attendance_Records.columns.find((c) => c.name === 'Flags')!.type).toBe('multiChoice');
  expect(SCHEMA.HR_Bot_State.columns.find((c) => c.name === 'Payload')!.type).toBe('json');
});

test('cột unique nào cũng có index', () => {
  for (const name of LIST_NAMES) {
    const spec = SCHEMA[name];
    for (const col of spec.columns) {
      if (col.unique) expect(col.indexed, `${name}.${col.name}`).toBe(true);
    }
    if (spec.title.unique) expect(spec.title.indexed, `${name}.Title`).toBe(true);
  }
});

test('list do bot ghi có CreatedAt và UpdatedAt', () => {
  for (const name of ['HR_Attendance_Records', 'HR_Requests', 'HR_Adjustment_Logs', 'HR_Bot_State', 'HR_Notifications'] as const) {
    const cols = SCHEMA[name].columns.map((c) => c.name);
    expect(cols, name).toContain('CreatedAt');
    expect(cols, name).toContain('UpdatedAt');
  }
});
