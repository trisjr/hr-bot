import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2Icon } from "lucide-react"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

/*
 * Biến thể: default (chính), secondary (viền), destructive (nguy hiểm), ghost, link.
 * Cỡ: default 48px, sm 44px, lg 56px, punch 64px (nút chấm công: tràn ngang, bóng cứng như con dấu, bấm thì lún).
 * Mọi cỡ >= 44px để chạm một tay.
 */
const buttonVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border-2 border-transparent text-base font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover disabled:border-border disabled:bg-muted disabled:text-muted-foreground",
        secondary:
          "border-input bg-secondary text-secondary-foreground hover:bg-accent disabled:border-border disabled:bg-muted disabled:text-muted-foreground",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive-hover disabled:border-border disabled:bg-muted disabled:text-muted-foreground",
        ghost: "text-foreground hover:bg-accent disabled:text-muted-foreground",
        link: "h-auto min-h-11 rounded-sm px-1 text-primary underline underline-offset-4 hover:text-primary-hover",
      },
      size: {
        default: "h-12 px-5",
        sm: "h-11 px-4 text-sm",
        lg: "h-14 px-6",
        punch:
          "h-16 w-full rounded-xl px-6 font-display text-xl font-bold active:translate-y-[3px] disabled:shadow-none",
        icon: "size-11",
      },
    },
    compoundVariants: [
      {
        variant: "default",
        size: "punch",
        class: "shadow-[0_4px_0_var(--stamp-primary)] active:shadow-[0_1px_0_var(--stamp-primary)]",
      },
      {
        variant: "secondary",
        size: "punch",
        class: "shadow-[0_4px_0_var(--stamp-secondary)] active:shadow-[0_1px_0_var(--stamp-secondary)]",
      },
      {
        variant: "destructive",
        size: "punch",
        class: "shadow-[0_4px_0_var(--stamp-destructive)] active:shadow-[0_1px_0_var(--stamp-destructive)]",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    /** Đang gửi: khóa nút, hiện vòng quay, giữ nguyên bề rộng. Không dùng với `asChild`. */
    loading?: boolean
  }

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  loading = false,
  disabled,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot.Root
        data-slot="button"
        data-variant={variant}
        data-size={size}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {children}
      </Slot.Root>
    )
  }
  return (
    <button
      data-slot="button"
      data-variant={variant}
      data-size={size}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        buttonVariants({ variant, size, className }),
        loading && "disabled:cursor-progress disabled:border-transparent disabled:bg-primary disabled:text-primary-foreground",
        loading && variant === "secondary" && "disabled:border-input disabled:bg-secondary disabled:text-secondary-foreground",
        loading && variant === "destructive" && "disabled:bg-destructive disabled:text-destructive-foreground"
      )}
      {...props}
    >
      <span className={cn("inline-flex items-center justify-center gap-2", loading && "invisible")}>{children}</span>
      {loading && <Loader2Icon aria-hidden="true" className="absolute inset-0 m-auto animate-spin" />}
    </button>
  )
}

export { Button, buttonVariants }
