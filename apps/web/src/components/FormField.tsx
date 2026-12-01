import { cloneElement, useId, type ReactElement, type ReactNode } from "react"

import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field"

// Wrapper mỏng trên `field` của shadcn. Nằm ngoài `components/ui/` để `shadcn add` không ghi đè.

type ControlProps = { id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }

export interface FormFieldProps {
  label: string
  /** Gợi ý dưới ô nhập. */
  hint?: ReactNode
  /** Lỗi của ô: ô được đánh dấu `aria-invalid` và lỗi được đọc kèm ô. */
  error?: ReactNode
  /** Đúng một ô nhập (`Input`, `Textarea`, `NativeSelect`...). `id` và `aria-describedby` của ô, nếu có, được giữ lại. */
  children: ReactElement<ControlProps>
}

/** Nhãn + ô nhập + gợi ý + lỗi, ghép từ `Field`, `FieldLabel`, `FieldDescription`, `FieldError` của shadcn và nối aria. */
export function FormField({ label, hint, error, children }: FormFieldProps) {
  const generatedId = useId()
  const id = children.props.id ?? generatedId
  const hasHint = hint !== undefined && hint !== null && hint !== false && hint !== ""
  const hasError = error !== undefined && error !== null && error !== false && error !== ""
  const describedBy = [children.props["aria-describedby"], hasHint ? `${id}-hint` : "", hasError ? `${id}-error` : ""]
    .filter(Boolean)
    .join(" ")
  return (
    <Field className="gap-1.5" data-invalid={hasError || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {cloneElement(children, {
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": hasError ? true : children.props["aria-invalid"],
      })}
      {hasHint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      {hasError && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  )
}

/**
 * Một lựa chọn radio/checkbox: cả dòng là vùng chạm (>= 48px), dòng được chọn đổi màu.
 * Đặt `RadioGroupItem` hoặc `Checkbox` làm children.
 */
export function ChoiceRow({ label, className, children }: { label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <FieldLabel className={className}>
      <Field orientation="horizontal">
        {children}
        <FieldTitle>{label}</FieldTitle>
      </Field>
    </FieldLabel>
  )
}
