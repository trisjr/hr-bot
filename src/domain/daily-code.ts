/** Mã của một ca trong `DailyCode`. */
export type HalfCode = 'X' | 'P' | 'Ô' | 'KL' | 'L' | 'Ro';

/** Thứ tự ghép mã khi hai ca khác mã (design mục 6). */
const ORDER: HalfCode[] = ['X', 'P', 'Ô', 'KL', 'L', 'Ro'];

export function formatDailyCode(morning: HalfCode | null, afternoon: HalfCode | null): string | null {
  if (morning === null && afternoon === null) return null;
  if (morning === null || afternoon === null) return `0.5${morning ?? afternoon}`;
  if (morning === afternoon) return morning;
  const [a, b] = [morning, afternoon].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
  return `0.5${a}+0.5${b}`;
}
