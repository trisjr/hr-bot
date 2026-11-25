export type TaskNameMatch = { kind: 'match'; project: string; person: string } | { kind: 'near' } | { kind: 'none' };

const STRICT_RE = /^(\S+) - (.+) - W(\d{1,2}) - Report$/;

/**
 * `match`: đúng mẫu `<Mã project> - <Tên> - W<số tuần> - Report` và đúng số tuần.
 * `near`: không đúng mẫu chặt nhưng có `report` và `w<số tuần>` (task có thể đọc sai).
 * `none`: còn lại.
 */
export function classifyTaskName(name: string, weekNumber: number): TaskNameMatch {
  const trimmed = name.trim();
  const strict = STRICT_RE.exec(trimmed);
  if (strict) {
    if (Number(strict[3]) !== weekNumber) return { kind: 'none' };
    return { kind: 'match', project: strict[1]!, person: strict[2]! };
  }
  const lower = trimmed.toLowerCase();
  const weekRe = new RegExp(`\\bw0*${weekNumber}\\b`);
  if (lower.includes('report') && weekRe.test(lower)) return { kind: 'near' };
  return { kind: 'none' };
}
