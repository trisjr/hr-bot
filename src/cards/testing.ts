// Chỉ test dùng: duyệt cây thẻ để tìm nút, chữ và ô nhập.
import type { IExecuteAction } from '@microsoft/teams.cards';
import type { Card } from './common.js';

type Node = Record<string, unknown>;

function walk(node: unknown, visit: (n: Node) => void): void {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (typeof node !== 'object' || node === null) return;
  const n = node as Node;
  visit(n);
  for (const key of ['body', 'actions', 'items', 'columns', 'rows', 'cells', 'card', 'facts', 'choices']) {
    if (key in n) walk(n[key], visit);
  }
}

export function allActions(card: Card): Node[] {
  const out: Node[] = [];
  walk(card, (n) => {
    if (typeof n.type === 'string' && n.type.startsWith('Action.')) out.push(n);
  });
  return out;
}

export function findAction(
  card: Card,
  verb: string,
  match: Record<string, unknown> = {},
): IExecuteAction | undefined {
  return allActions(card).find((a) => {
    if (a.type !== 'Action.Execute' || a.verb !== verb) return false;
    const data = (a.data ?? {}) as Node;
    return Object.entries(match).every(([k, v]) => data[k] === v);
  }) as IExecuteAction | undefined;
}

export function allText(card: Card): string {
  const parts: string[] = [];
  walk(card, (n) => {
    for (const key of ['text', 'title', 'value', 'label', 'placeholder']) {
      const v = n[key];
      if (typeof v === 'string') parts.push(v);
    }
  });
  return parts.join('\n');
}

export function inputIds(card: Card): string[] {
  const ids: string[] = [];
  walk(card, (n) => {
    if (typeof n.type === 'string' && n.type.startsWith('Input.') && typeof n.id === 'string') ids.push(n.id);
  });
  return ids;
}
