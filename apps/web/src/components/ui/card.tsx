import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/*
 * Thẻ gần như phẳng (viền gánh việc phân tầng). `tone` tô dải lề trái để mã hóa trạng thái, như lề phiếu chấm công.
 */
const cardVariants = cva(
  "flex flex-col gap-3 rounded-lg border bg-card py-4 text-card-foreground shadow-[inset_4px_0_0_var(--tone,transparent)] sm:py-5",
  {
    variants: {
      tone: {
        none: "",
        neutral: "[--tone:var(--input)]",
        primary: "[--tone:var(--primary)]",
        success: "[--tone:var(--success)]",
        warning: "[--tone:var(--warning)]",
        destructive: "[--tone:var(--destructive)]",
        info: "[--tone:var(--info)]",
      },
    },
    defaultVariants: { tone: "none" },
  }
)

function Card({ className, tone, ...props }: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return <div data-slot="card" className={cn(cardVariants({ tone }), className)} {...props} />
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "grid auto-rows-min grid-rows-[auto_auto] items-start gap-1 px-4 has-data-[slot=card-action]:grid-cols-[1fr_auto] sm:px-5",
        className
      )}
      {...props}
    />
  )
}

/** Tiêu đề thẻ là heading thật (mặc định h2); thẻ lồng trong mục h2 thì truyền `as="h3"`. */
function CardTitle({
  className,
  as: Heading = "h2",
  ...props
}: React.ComponentProps<"h2"> & { as?: "h2" | "h3" }) {
  return <Heading data-slot="card-title" className={cn("font-display text-lg font-bold", className)} {...props} />
}

function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("flex flex-col gap-3 px-4 sm:px-5", className)} {...props} />
}

/** Hàng nút cuối thẻ: xếp dọc tràn ngang trên điện thoại, xếp ngang từ màn rộng. */
function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex flex-col gap-3 px-4 sm:flex-row sm:flex-wrap sm:px-5", className)}
      {...props}
    />
  )
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent }
