import * as React from "react"
import { ChevronDownIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Select gốc của trình duyệt (không dùng Radix Select): trên điện thoại hiện bộ chọn của hệ điều hành,
 * gửi được trong form thường, và test không cần polyfill pointer.
 */
function NativeSelect({ className, ...props }: Omit<React.ComponentProps<"select">, "size">) {
  return (
    <div className="relative w-full has-[select:disabled]:opacity-60" data-slot="native-select-wrapper">
      <select
        data-slot="native-select"
        className={cn(
          "h-12 w-full min-w-0 appearance-none rounded-lg border-[1.5px] border-input bg-card px-3 pr-10 text-base transition-[color,border-color] outline-none hover:border-foreground/60 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:cursor-not-allowed aria-invalid:border-2 aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive",
          className
        )}
        {...props}
      />
      <ChevronDownIcon
        className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted-foreground select-none"
        aria-hidden="true"
        data-slot="native-select-icon"
      />
    </div>
  )
}

function NativeSelectOption({ ...props }: React.ComponentProps<"option">) {
  return <option data-slot="native-select-option" {...props} />
}

export { NativeSelect, NativeSelectOption }
