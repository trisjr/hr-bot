import type { UnitDto } from '@hr-portal/contract';
import type { CatalogUnit } from '../shared/model/unit.js';
import type { SiteDeps } from '../site/deps.js';

const MAX_UNIT_NAME = 100;
const NAME_REQUIRED = 'Enter a Unit name.';
const NAME_TOO_LONG = `Unit name must be at most ${MAX_UNIT_NAME} characters.`;
const duplicate = (name: string) => `Unit "${name}" already exists.`;

export type UnitWrite = { kind: 'ok'; value: UnitDto } | { kind: 'invalid'; error: string };

const toDto = (u: CatalogUnit): UnitDto => ({ id: u.id, name: u.name, active: u.active });

/** Danh mục Unit (ADR 0004) theo tên, kể cả Unit ngừng dùng. */
export async function unitList(deps: Pick<SiteDeps, 'units'>): Promise<UnitDto[]> {
  return (await deps.units.list()).map(toDto);
}

/** Thêm Unit đang dùng. Tên cắt khoảng trắng, không trống, không trùng Unit đã có (không phân biệt hoa thường). */
export async function addUnit(deps: Pick<SiteDeps, 'units'>, body: Record<string, unknown>): Promise<UnitWrite> {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name === '') return { kind: 'invalid', error: NAME_REQUIRED };
  if (name.length > MAX_UNIT_NAME) return { kind: 'invalid', error: NAME_TOO_LONG };
  const created = await deps.units.add(name);
  return created === null ? { kind: 'invalid', error: duplicate(name) } : { kind: 'ok', value: toDto(created) };
}
