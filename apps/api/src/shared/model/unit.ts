/** Unit mà nhân viên và bản ghi chấm công tham chiếu (ADR 0004): so sánh theo `id`, hiển thị `name`. */
export interface Unit {
  id: string;
  name: string;
}

/** Một Unit trong danh mục do Admin và owner quản lý. `active = false`: Unit ngừng dùng. */
export interface CatalogUnit extends Unit {
  active: boolean;
}

/** Cùng một Unit (theo id); `null` chỉ bằng `null`. */
export const sameUnit = (a: Unit | null, b: Unit | null): boolean =>
  a === null || b === null ? a === b : a.id === b.id;
