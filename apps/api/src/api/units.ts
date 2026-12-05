import type { UnitDto } from '@hr-portal/contract';
import type { CatalogUnit } from '../shared/model/unit.js';
import type { SiteDeps } from '../site/deps.js';

const MAX_UNIT_NAME = 100;
const NAME_REQUIRED = 'Enter a Unit name.';
const NAME_TOO_LONG = `Unit name must be at most ${MAX_UNIT_NAME} characters.`;
const duplicate = (name: string) => `Unit "${name}" already exists.`;

export type UnitWrite = { kind: 'ok'; value: UnitDto } | { kind: 'invalid'; error: string } | { kind: 'not-found' };

const toDto = (u: CatalogUnit): UnitDto => ({ id: u.id, name: u.name, active: u.active });

/** Tên đã cắt khoảng trắng, hoặc câu lỗi. */
function nameOf(value: unknown): { name: string } | { error: string } {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name === '') return { error: NAME_REQUIRED };
  if (name.length > MAX_UNIT_NAME) return { error: NAME_TOO_LONG };
  return { name };
}

/** Danh mục Unit (ADR 0004) theo tên, kể cả Unit ngừng dùng. */
export async function unitList(deps: Pick<SiteDeps, 'units'>): Promise<UnitDto[]> {
  return (await deps.units.list()).map(toDto);
}

/** Thêm Unit đang dùng. Tên cắt khoảng trắng, không trống, không trùng Unit đã có (không phân biệt hoa thường). */
export async function addUnit(deps: Pick<SiteDeps, 'units'>, body: Record<string, unknown>): Promise<UnitWrite> {
  const parsed = nameOf(body.name);
  if ('error' in parsed) return { kind: 'invalid', error: parsed.error };
  const created = await deps.units.add(parsed.name);
  return created === null ? { kind: 'invalid', error: duplicate(parsed.name) } : { kind: 'ok', value: toDto(created) };
}

/** Đổi tên Unit, cùng luật tên như khi thêm; tên trùng Unit khác thì từ chối (không gộp). Ghi chú `UnitHistory` giữ nguyên. */
export async function renameUnit(
  deps: Pick<SiteDeps, 'units' | 'refreshCache'>,
  id: string,
  body: Record<string, unknown>,
): Promise<UnitWrite> {
  const parsed = nameOf(body.name);
  if ('error' in parsed) return { kind: 'invalid', error: parsed.error };
  const result = await deps.units.rename(id, parsed.name);
  if (result === 'not-found') return { kind: 'not-found' };
  if (result === 'duplicate') return { kind: 'invalid', error: duplicate(parsed.name) };
  // Cache nhân viên giữ tên Unit cũ; nạp lại để danh sách, báo cáo, bảng công thấy tên mới ngay.
  await deps.refreshCache();
  return { kind: 'ok', value: toDto(result) };
}
