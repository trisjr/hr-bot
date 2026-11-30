// So schema khai báo với schema đọc được trên site, ra danh sách hành động. Không bao giờ xóa gì.
import type { GraphClient } from '../../src/data/graph/graph-client.js';
import type { ColumnSpec, ColumnType, ListName, ListSpec, SCHEMA } from '../../src/data/schema.js';

export type ActualKind = 'text' | 'note' | 'number' | 'boolean' | 'dateOnly' | 'dateTime' | 'choice' | 'none' | 'other';

export interface ActualColumn {
  id: string;
  name: string;
  indexed: boolean;
  enforceUniqueValues: boolean;
  required: boolean;
  /** `none`: không có facet kiểu nào (cột multi-choice đọc qua Graph trông như vậy). */
  kind: ActualKind;
  choices: string[] | null;
}

export interface ActualList {
  id: string;
  columns: ActualColumn[];
}

export type ActualSchema = Partial<Record<ListName, ActualList>>;

export interface ColumnPatch {
  indexed?: boolean;
  enforceUniqueValues?: boolean;
  required?: boolean;
  choices?: string[];
}

export type ProvisionAction =
  | { kind: 'createList'; list: ListName }
  | { kind: 'createColumn'; list: ListName; column: ColumnSpec }
  | { kind: 'patchColumn'; list: ListName; column: string; patch: ColumnPatch }
  | { kind: 'manual'; list: ListName; column: string; instruction: string }
  | { kind: 'typeMismatch'; list: ListName; column: string; expected: ColumnType; actual: string };

const TYPE_FACETS = [
  'text',
  'number',
  'boolean',
  'dateTime',
  'choice',
  'lookup',
  'personOrGroup',
  'currency',
  'calculated',
  'hyperlinkOrPicture',
  'term',
  'geolocation',
  'thumbnail',
] as const;

export function classifyColumn(raw: Record<string, unknown>): ActualColumn {
  const facet = TYPE_FACETS.find((k) => typeof raw[k] === 'object' && raw[k] !== null);
  const f = facet ? (raw[facet] as Record<string, unknown>) : {};
  let kind: ActualKind;
  switch (facet) {
    case undefined:
      kind = 'none';
      break;
    case 'text':
      kind = f.allowMultipleLines === true ? 'note' : 'text';
      break;
    case 'dateTime':
      kind = f.format === 'dateOnly' ? 'dateOnly' : 'dateTime';
      break;
    case 'number':
    case 'boolean':
    case 'choice':
      kind = facet;
      break;
    default:
      kind = 'other';
  }
  return {
    id: raw.id as string,
    name: raw.name as string,
    indexed: raw.indexed === true,
    enforceUniqueValues: raw.enforceUniqueValues === true,
    required: raw.required === true,
    kind,
    choices: facet === 'choice' && Array.isArray(f.choices) ? f.choices.map(String) : null,
  };
}

export async function readActualSchema(graph: GraphClient, siteId: string, specs: typeof SCHEMA): Promise<ActualSchema> {
  const lists = (await graph.listAll(`sites/${siteId}/lists?$select=id,displayName`)) as {
    id: string;
    displayName: string;
  }[];
  const actual: ActualSchema = {};
  for (const name of Object.keys(specs) as ListName[]) {
    const found = lists.find((l) => l.displayName === name);
    if (!found) continue;
    const columns = (await graph.listAll(`sites/${siteId}/lists/${found.id}/columns`)) as Record<string, unknown>[];
    actual[name] = { id: found.id, columns: columns.map(classifyColumn) };
  }
  return actual;
}

/** Facet kiểu để tạo cột qua Graph. */
export function columnBody(col: ColumnSpec): Record<string, unknown> {
  const base = {
    name: col.name,
    displayName: col.name,
    indexed: col.indexed ?? false,
    enforceUniqueValues: col.unique ?? false,
    required: col.required ?? false,
  };
  switch (col.type) {
    case 'text':
      return { ...base, text: { allowMultipleLines: false, maxLength: 255 } };
    case 'note':
    case 'json':
      return { ...base, text: { allowMultipleLines: true, textType: 'plain', linesForEditing: 6 } };
    case 'number':
      return { ...base, number: {} };
    case 'boolean':
      // SharePoint lưu mặc định của cột Yes/No là '1' hoặc '0' (chưa xác minh qua Graph, kiểm tay trên site thật).
      return col.defaultValue === undefined
        ? { ...base, boolean: {} }
        : { ...base, boolean: {}, defaultValue: { value: col.defaultValue ? '1' : '0' } };
    case 'dateOnly':
      return { ...base, dateTime: { format: 'dateOnly', displayAs: 'standard' } };
    case 'dateTime':
      return { ...base, dateTime: { format: 'dateTime', displayAs: 'standard' } };
    case 'choice':
      return { ...base, choice: { choices: [...(col.choices ?? [])], displayAs: 'dropDownMenu', allowTextEntry: false } };
    case 'multiChoice':
      return { ...base, choice: { choices: [...(col.choices ?? [])], displayAs: 'checkBoxes', allowTextEntry: false } };
  }
}

function compatible(expected: ColumnType, actual: ActualKind): boolean {
  switch (expected) {
    case 'note':
    case 'json':
      return actual === 'note';
    // Cột multi-choice: facet `choice` (có thể chỉ là single-choice) hoặc không có facet (làm tay). Probe quyết.
    case 'multiChoice':
      return actual === 'choice' || actual === 'none';
    default:
      return actual === expected;
  }
}

interface Desired {
  indexed: boolean;
  unique: boolean;
  required: boolean;
  choices: readonly string[] | undefined;
}

function patchFor(desired: Desired, actual: ActualColumn): ColumnPatch {
  const patch: ColumnPatch = {};
  // Chỉ bật thêm index và unique, không bao giờ tắt.
  if ((desired.indexed || desired.unique) && !actual.indexed) patch.indexed = true;
  if (desired.unique && !actual.enforceUniqueValues) patch.enforceUniqueValues = true;
  if (desired.required !== actual.required) patch.required = desired.required;
  // Chỉ thêm lựa chọn còn thiếu, giữ lựa chọn thừa.
  if (desired.choices && actual.choices) {
    const missing = desired.choices.filter((c) => !actual.choices!.includes(c));
    if (missing.length > 0) patch.choices = [...actual.choices, ...missing];
  }
  return patch;
}

export function planSchema(desired: typeof SCHEMA, actual: ActualSchema): ProvisionAction[] {
  const actions: ProvisionAction[] = [];
  for (const spec of Object.values<ListSpec>(desired)) {
    const list = actual[spec.name];
    if (!list) {
      actions.push({ kind: 'createList', list: spec.name });
      for (const column of spec.columns) actions.push({ kind: 'createColumn', list: spec.name, column });
      continue;
    }
    if (spec.template === 'genericList') {
      const title = list.columns.find((c) => c.name === 'Title');
      if (title) {
        const patch = patchFor({ ...spec.title, choices: undefined }, title);
        if (Object.keys(patch).length > 0) actions.push({ kind: 'patchColumn', list: spec.name, column: 'Title', patch });
      }
    }
    for (const column of spec.columns) {
      const a = list.columns.find((c) => c.name === column.name);
      if (!a) {
        actions.push({ kind: 'createColumn', list: spec.name, column });
        continue;
      }
      if (!compatible(column.type, a.kind)) {
        actions.push({ kind: 'typeMismatch', list: spec.name, column: column.name, expected: column.type, actual: a.kind });
        continue;
      }
      const patch = patchFor(
        {
          indexed: column.indexed ?? false,
          unique: column.unique ?? false,
          required: column.required ?? false,
          choices: column.choices,
        },
        a,
      );
      if (Object.keys(patch).length > 0) actions.push({ kind: 'patchColumn', list: spec.name, column: column.name, patch });
    }
  }
  return actions;
}

export function describeAction(a: ProvisionAction): string {
  switch (a.kind) {
    case 'createList':
      return `Tạo list ${a.list}`;
    case 'createColumn':
      return `Tạo cột ${a.list}.${a.column.name} (${a.column.type})`;
    case 'patchColumn':
      return `Sửa cột ${a.list}.${a.column}: ${JSON.stringify(a.patch)}`;
    case 'manual':
      return `LÀM TAY ${a.list}.${a.column}: ${a.instruction}`;
    case 'typeMismatch':
      return `SAI KIỂU ${a.list}.${a.column}: cần ${a.expected}, trên site là ${a.actual}. Script không tự sửa.`;
  }
}
