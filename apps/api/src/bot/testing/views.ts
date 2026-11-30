// Chỉ test dùng.
import type { ActionResult, View } from '../view.js';

/**
 * Thu hẹp kết quả về `View` loại `kind`; ném lỗi nếu kết quả là message hoặc là view loại khác.
 * Nhận cả `ActionResult` (từ handler) lẫn `View` (từ `viewOfIntent`).
 */
export function expectView<K extends View['kind']>(result: ActionResult | View, kind: K): Extract<View, { kind: K }> {
  if (result.kind === 'message') throw new Error(`Kết quả là message: ${result.text}`);
  const view = result.kind === 'view' ? result.view : result;
  if (view.kind !== kind) throw new Error(`Kết quả là view ${view.kind}, cần ${kind}`);
  return view as Extract<View, { kind: K }>;
}
