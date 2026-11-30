import { cloneElement, useId, type ReactElement, type ReactNode } from "react"

import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

export interface FieldProps {
  label: string
  /** Gợi ý dưới ô nhập. */
  hint?: ReactNode
  /** Lỗi của ô: ô được đánh dấu `aria-invalid` và lỗi được đọc kèm ô. */
  error?: ReactNode
  /** Đúng một ô nhập (`Input`, `Textarea`, `NativeSelect`...). Field gắn `id`, `aria-describedby`, `aria-invalid` vào đó. */
  children: ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>
}

/** Nhãn + ô nhập + gợi ý + lỗi, ghép sẵn từ `Label` của shadcn. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint !== undefined ? hintId : "", error !== undefined ? errorId : ""].filter(Boolean).join(" ")
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {cloneElement(children, {
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error !== undefined ? true : undefined,
      })}
      {hint !== undefined && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error !== undefined && (
        <p id={errorId} className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * Một lựa chọn radio/checkbox: cả dòng là vùng chạm (>= 48px), dòng được chọn đổi màu.
 * Đặt `RadioGroupItem` hoặc `Checkbox` làm children.
 */
export function ChoiceRow({ label, className, children }: { label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Label
      className={cn(
        "min-h-12 cursor-pointer gap-3 rounded-lg border-[1.5px] bg-card px-3 py-2 text-base font-medium has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-soft has-[[data-state=checked]]:text-primary-ink",
        className,
      )}
    >
      {children}
      <span>{label}</span>
    </Label>
  )
}
