import { cn } from '@/lib/utils';

/** Dấu nhận diện: vòng detector đứt đoạn quanh một lõi, nét steel; không dùng amber vì không phải thứ để bấm. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={cn('size-8 shrink-0 text-steel', className)}>
      <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 2.4" />
      <circle cx="16" cy="16" r="8.5" stroke="currentColor" strokeWidth="1.25" opacity="0.7" />
      <circle cx="16" cy="16" r="2.25" fill="currentColor" />
    </svg>
  );
}
