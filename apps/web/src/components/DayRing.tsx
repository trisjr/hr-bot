import type { ShiftName, TodayDto, TodayPunchDto } from '@hr-bot/contract';

import type { PunchTone } from '@/components/view-cards/shared';
import { formatTime, formatTimeSeconds, vnMinutes } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Một mốc chấm công đặt trên vòng ngày. */
export interface DaySlot {
  key: string;
  shift: ShiftName;
  /** Tên callout, ví dụ "Morning in". */
  name: string;
  tone: PunchTone;
  /** Phút trong ngày (giờ VN) của điểm track: giờ đã ghi, chưa ghi thì giờ danh nghĩa của mốc. */
  minute: number;
  /** Giá trị callout: giờ đã ghi, "Open now", "Opens 17:30", "Expired". */
  value: string;
  late: boolean;
  /** Giờ đã ghi (ISO). */
  at: string | null;
}

const hm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Các mốc của ngày từ dữ liệu trang Hôm nay, cùng trạng thái với thẻ chấm công. */
export function daySlots(punches: TodayPunchDto[], shifts: TodayDto['shifts']): DaySlot[] {
  const slots: DaySlot[] = [];
  for (const { view, opensAt } of punches) {
    if (view.kind !== 'checkIn' && view.kind !== 'checkOut') continue;
    const { shift } = view.view;
    const isIn = view.kind === 'checkIn';
    let at: string | null = null;
    let late = false;
    if (view.kind === 'checkIn' && view.view.state.kind === 'done') {
      at = view.view.state.inAt;
      late = view.view.state.late.kind !== 'none';
    } else if (view.kind === 'checkOut' && view.view.state.kind === 'done') {
      at = view.view.state.outAt;
    }
    const kind = view.view.state.kind;
    const tone: PunchTone =
      opensAt !== null ? 'upcoming' : kind === 'done' ? 'recorded' : kind === 'expired' ? 'expired' : 'open';
    const hours = shift === 'Sáng' ? shifts.morning : shifts.afternoon;
    slots.push({
      key: `${view.kind}-${shift}`,
      shift,
      name: `${shift === 'Sáng' ? 'Morning' : 'Afternoon'} ${isIn ? 'in' : 'out'}`,
      tone,
      minute: vnMinutes(at) ?? hm(isIn ? hours.start : hours.end),
      value:
        tone === 'upcoming'
          ? `Opens ${formatTime(opensAt)}`
          : tone === 'recorded'
            ? formatTime(at)
            : tone === 'expired'
              ? 'Expired'
              : kind === 'choices'
                ? 'Confirm now'
                : 'Open now',
      late,
      at,
    });
  }
  return slots;
}

// Mặt 12 giờ: 12 giờ ở đỉnh, ca sáng là cung bên trái, ca chiều là cung bên phải.
const W = 356;
const CX = 178;
const PAD = 16;

interface Geometry {
  H: number;
  CY: number;
  R: number;
  SHELL: number;
  CORE: number;
  /** Đoạn leader đi thẳng ra ngoài vỏ trước khi gấp. */
  stub: number;
  /** Khoảng từ vỏ ra làn dọc của leader khi điểm track nằm khác nửa với callout. */
  gutter: number;
  rows: Record<'top' | 'bottom', { name: number; value: number; lead: number; edge: number }>;
  /** Bề dày cung và bán kính điểm track, quầng của điểm đang mở. */
  band: number;
  dot: number;
  halo: number;
  /** Vạch giờ tính từ lõi; kim tính lùi vào và vươn ra từ cung. */
  ticks: readonly [number, number];
  hand: readonly [number, number];
  clock: string;
  clockY: number;
  zone: string;
  zoneY: number;
}

/**
 * Hai cỡ vòng cùng bề rộng: `compact` thấp để trên điện thoại nút chấm công vẫn nằm trong tầm ngón cái, `roomy` khi
 * vòng có cột riêng trên desktop.
 */
const GEOMETRY: Record<'compact' | 'roomy', Geometry> = {
  compact: {
    H: 166,
    CY: 86,
    R: 60,
    SHELL: 71,
    CORE: 38,
    stub: 2,
    gutter: 8,
    rows: {
      top: { name: 18, value: 35, lead: 14, edge: 43 },
      bottom: { name: 142, value: 159, lead: 138, edge: 129 },
    },
    band: 7,
    dot: 5.5,
    halo: 9,
    ticks: [4, 8],
    hand: [16, 9],
    clock: 'text-[15px]',
    clockY: 5,
    zone: 'text-[8px]',
    zoneY: 18,
  },
  // Vuông, vòng gần kín cột; callout vẫn ở bốn góc, ngoài vỏ.
  roomy: {
    H: 356,
    CY: 178,
    R: 130,
    SHELL: 144,
    CORE: 86,
    stub: 5,
    gutter: 10,
    rows: {
      top: { name: 18, value: 35, lead: 14, edge: 43 },
      bottom: { name: 332, value: 349, lead: 328, edge: 319 },
    },
    band: 10,
    dot: 7,
    halo: 12,
    ticks: [8, 16],
    hand: [26, 12],
    clock: 'text-[26px]',
    clockY: 9,
    zone: 'text-[10px]',
    zoneY: 27,
  },
};

/** Callout của mỗi mốc nằm cố định ở một góc: sáng bên trái, chiều bên phải. */
const CORNER: Record<string, { left: boolean; top: boolean }> = {
  'checkIn-Sáng': { left: true, top: false },
  'checkOut-Sáng': { left: true, top: true },
  'checkIn-Chiều': { left: false, top: true },
  'checkOut-Chiều': { left: false, top: false },
};

const deg = (minute: number) => ((((minute % 720) + 720) % 720) / 720) * 360;
const polar = (g: Geometry, r: number, d: number) => ({
  x: CX + r * Math.sin((d * Math.PI) / 180),
  y: g.CY - r * Math.cos((d * Math.PI) / 180),
});
const f = (n: number) => n.toFixed(1);

function arc(g: Geometry, from: number, to: number) {
  const span = (to - from) / 2;
  const a = polar(g, g.R, deg(from));
  const b = polar(g, g.R, deg(from) + span);
  return `M${f(a.x)} ${f(a.y)}A${g.R} ${g.R} 0 ${span > 180 ? 1 : 0} 1 ${f(b.x)} ${f(b.y)}`;
}

/** Module đã làm (từ giờ vào tới giờ ra, hoặc tới giờ hiện tại) và module đi muộn của một ca. */
function track(g: Geometry, shift: ShiftName, start: number, end: number, slots: DaySlot[], now: number) {
  const inSlot = slots.find((s) => s.key === `checkIn-${shift}`);
  if (inSlot === undefined || inSlot.tone !== 'recorded' || inSlot.at === null) return null;
  const outSlot = slots.find((s) => s.key === `checkOut-${shift}`);
  const from = Math.max(start, Math.min(end, inSlot.minute));
  const to = Math.min(end, outSlot?.tone === 'recorded' && outSlot.at !== null ? outSlot.minute : now);
  const floor = (m: number) => start + Math.floor((m - start) / 15) * 15;
  const ceil = (m: number) => Math.min(end, start + Math.ceil((m - start) / 15) * 15);
  return {
    late: inSlot.late && floor(from) > start ? arc(g, start, floor(from)) : null,
    worked: to > from ? arc(g, floor(from), ceil(to)) : null,
  };
}

const TONE = {
  recorded: { fill: 'fill-info', stroke: 'stroke-info' },
  open: { fill: 'fill-primary-ink', stroke: 'stroke-primary-ink' },
  upcoming: { fill: 'fill-muted-foreground', stroke: 'stroke-muted-foreground' },
  expired: { fill: 'fill-destructive', stroke: 'stroke-destructive' },
} satisfies Record<PunchTone, { fill: string; stroke: string }>;

/** Bề rộng ước tính của callout (JetBrains Mono: mỗi ký tự 0.6em). */
const calloutWidth = (s: DaySlot) =>
  Math.max(s.name.length * 11 * 0.72, (s.value.length + (s.late ? 5 : 0)) * 13 * 0.6);

/** Đường dẫn gấp khúc từ điểm track ra callout ở góc, không cắt qua vòng. */
function leader(g: Geometry, s: DaySlot, minute: number) {
  const { left, top } = CORNER[s.key] ?? { left: true, top: true };
  const row = top ? g.rows.top : g.rows.bottom;
  const d = deg(minute);
  const m = polar(g, g.R, d);
  const p = polar(g, g.SHELL + g.stub, d);
  const ax = left ? PAD + calloutWidth(s) + 6 : W - PAD - calloutWidth(s) - 6;
  const sameHalf = top ? p.y < g.CY : p.y > g.CY;
  const sameSide = left ? p.x <= CX : p.x >= CX;
  let tail: { x: number; y: number }[];
  if (sameHalf && !sameSide) {
    // Điểm track nằm nửa bên kia: ra ngoài vỏ rồi chạy ngang sang callout.
    const y = top ? Math.min(p.y, g.CY - g.SHELL - 2) : Math.max(p.y, g.CY + g.SHELL + 2);
    tail = [
      { x: p.x, y },
      { x: ax, y },
    ];
  } else {
    // Khác nửa trên/dưới thì dạt ra mép trước khi đi dọc, để không cắt qua vòng.
    const x = sameHalf ? p.x : CX + (left ? -1 : 1) * (g.SHELL + g.gutter);
    const beyond = sameHalf && (top ? p.y <= row.lead : p.y >= row.lead);
    const inside = left ? x < ax : x > ax;
    tail = [
      ...(sameHalf ? [] : [{ x, y: p.y }]),
      ...(beyond
        ? inside
          ? []
          : [{ x: ax, y: p.y }]
        : inside
          ? [{ x, y: row.edge }]
          : [
              { x, y: row.lead },
              { x: ax, y: row.lead },
            ]),
    ];
  }
  const points = [m, p, ...tail];
  return { d: points.map((q, i) => `${i === 0 ? 'M' : 'L'}${f(q.x)} ${f(q.y)}`).join(''), end: points[points.length - 1]!, left, row };
}

/**
 * Vòng ngày: mặt đồng hồ 12 giờ, hai cung là ca sáng và ca chiều (mỗi module 15 phút), bốn mốc là điểm track
 * có callout ở bốn góc. Module sáng Track Cyan khi đã làm, cam khi đi muộn; vạch đen là giờ hiện tại.
 */
export function DayRing({
  slots,
  shifts,
  now,
  roomy = false,
}: {
  slots: DaySlot[];
  shifts: TodayDto['shifts'];
  now: Date;
  /** Bản cao hơn, cho cột riêng trên desktop. */
  roomy?: boolean;
}) {
  const g = GEOMETRY[roomy ? 'roomy' : 'compact'];
  const nowMin = vnMinutes(now.toISOString()) ?? 0;
  const first = hm(shifts.morning.start);
  // Sau giờ này kim sẽ quay lại trùng cung ca sáng, nên điểm track muộn hơn dừng ở đây (callout vẫn ghi giờ thật).
  const last = first + 720 - 30;
  const place = (minute: number) => Math.min(minute, last);
  const showHand = nowMin >= first - 90 && nowMin <= last;
  const hand = [polar(g, g.R - g.hand[0], deg(nowMin)), polar(g, g.R + g.hand[1], deg(nowMin))] as const;
  // Mỗi module của cung là 15 phút.
  const dash = `${((Math.PI * g.R) / 24 - 2).toFixed(2)} 2`;

  const present = (['Sáng', 'Chiều'] as const)
    .filter((shift) => slots.some((s) => s.shift === shift))
    .map((shift) => {
      const hours = shift === 'Sáng' ? shifts.morning : shifts.afternoon;
      const start = hm(hours.start);
      const end = hm(hours.end);
      return { shift, base: arc(g, start, end), track: track(g, shift, start, end, slots, nowMin) };
    });

  const summary = slots.map((s) => `${s.name} ${s.value}${s.late ? ' late' : ''}`).join(', ');

  return (
    <svg
      viewBox={`0 0 ${W} ${g.H}`}
      role="img"
      aria-label={`Shift clock: ${summary}`}
      className="block h-auto w-full font-mono uppercase select-none"
    >
      <circle cx={CX} cy={g.CY} r={g.SHELL} className="fill-none stroke-border" strokeDasharray="2 3" />
      <circle cx={CX} cy={g.CY} r={g.CORE} className="fill-none stroke-border" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = polar(g, g.CORE + g.ticks[0], i * 30);
        const b = polar(g, g.CORE + g.ticks[1], i * 30);
        return <line key={i} x1={f(a.x)} y1={f(a.y)} x2={f(b.x)} y2={f(b.y)} className="stroke-input" />;
      })}

      {present.map(({ shift, base, track: t }) => (
        <g key={shift} fill="none" strokeWidth={g.band} strokeDasharray={dash}>
          <path d={base} className="stroke-steel/30" />
          {t?.late && <path d={t.late} className="stroke-warning" />}
          {t?.worked && <path d={t.worked} className="stroke-info" />}
        </g>
      ))}

      {showHand && (
        <g className="fill-foreground stroke-foreground">
          <line x1={f(hand[0].x)} y1={f(hand[0].y)} x2={f(hand[1].x)} y2={f(hand[1].y)} strokeWidth={1.5} />
          <circle cx={f(hand[0].x)} cy={f(hand[0].y)} r={2} className="stroke-none" />
        </g>
      )}

      {slots.map((s) => {
        const minute = place(s.minute);
        const { d, end, left, row } = leader(g, s, minute);
        const m = polar(g, g.R, deg(minute));
        const tone = TONE[s.tone];
        const fresh = s.at !== null && now.getTime() - Date.parse(s.at) < 90_000;
        const x = left ? PAD : W - PAD;
        const anchor = left ? 'start' : 'end';
        return (
          <g key={s.key}>
            <path d={d} className={cn('fill-none opacity-70', tone.stroke)} />
            <circle cx={f(end.x)} cy={f(end.y)} r={2} className={tone.fill} />
            {s.tone === 'open' && (
              <>
                <circle cx={f(m.x)} cy={f(m.y)} r={g.halo} className="fill-none stroke-primary-ink/40" strokeWidth={1.5} />
                <circle
                  cx={f(m.x)}
                  cy={f(m.y)}
                  r={g.dot}
                  className="origin-center fill-primary-ink opacity-0 [transform-box:fill-box] motion-safe:animate-track-pulse"
                />
              </>
            )}
            {fresh && (
              <circle
                cx={f(m.x)}
                cy={f(m.y)}
                r={g.dot}
                className="origin-center fill-info opacity-0 [transform-box:fill-box] motion-safe:animate-track-hit"
              />
            )}
            {s.tone === 'upcoming' ? (
              <circle cx={f(m.x)} cy={f(m.y)} r={g.dot - 0.5} className="fill-card stroke-muted-foreground" strokeWidth={1.5} />
            ) : (
              <circle cx={f(m.x)} cy={f(m.y)} r={g.dot} className={cn('stroke-card', tone.fill)} strokeWidth={1.5} />
            )}
            <text
              x={x}
              y={row.name}
              textAnchor={anchor}
              // Amber chỉ ở điểm track, viền panel và nút; nhãn của mốc đang mở dùng màu chữ.
              className={cn('text-[11px] font-semibold tracking-[0.12em]', s.tone === 'open' ? 'fill-foreground' : tone.fill)}
            >
              {s.name}
            </text>
            <text
              x={x}
              y={row.value}
              textAnchor={anchor}
              className={cn('text-[13px] font-semibold', s.tone === 'expired' ? 'fill-destructive' : 'fill-foreground')}
            >
              {s.value}
              {s.late && <tspan className="fill-warning"> late</tspan>}
            </text>
          </g>
        );
      })}

      <text x={CX} y={g.CY + g.clockY} textAnchor="middle" className={cn('fill-foreground font-semibold', g.clock)}>
        {formatTimeSeconds(now)}
      </text>
      <text x={CX} y={g.CY + g.zoneY} textAnchor="middle" className={cn('fill-muted-foreground tracking-[0.14em]', g.zone)}>
        GMT+7
      </text>
    </svg>
  );
}
