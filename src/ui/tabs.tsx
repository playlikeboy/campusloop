"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

function Tabs({ className, orientation = "horizontal", ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      className={cn(
        "group/tabs flex min-w-0 flex-col gap-3 data-[orientation=vertical]:flex-row",
        className
      )}
      {...props}
    />
  );
}

/** `default` = pill track (switching views). `line` = caption tabs (page sections), the same look as `captionTabClass`. */
const tabsListVariants = cva(
  "group/tabs-list inline-flex w-fit items-center text-fg-muted group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col",
  {
    variants: {
      variant: {
        default: "gap-1 rounded-full bg-surface-muted p-1",
        line: "gap-5",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), className)}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 px-4 text-sm font-semibold whitespace-nowrap text-fg-muted select-none",
        "transition-ui outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-ring",
        "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
        "group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        // pill track
        "group-data-[variant=default]/tabs-list:rounded-full group-data-[variant=default]/tabs-list:data-active:bg-surface group-data-[variant=default]/tabs-list:data-active:text-fg group-data-[variant=default]/tabs-list:data-active:shadow-sm",
        // caption
        "group-data-[variant=line]/tabs-list:sticker-caption group-data-[variant=line]/tabs-list:min-h-12 group-data-[variant=line]/tabs-list:flex-none group-data-[variant=line]/tabs-list:rounded-sm group-data-[variant=line]/tabs-list:px-0 group-data-[variant=line]/tabs-list:text-xl group-data-[variant=line]/tabs-list:text-fg-subtle group-data-[variant=line]/tabs-list:hover:text-fg group-data-[variant=line]/tabs-list:data-active:text-fg group-data-[variant=line]/tabs-list:focus-visible:ring-inset",
        "group-data-[variant=line]/tabs-list:data-active:after:absolute group-data-[variant=line]/tabs-list:data-active:after:inset-x-0 group-data-[variant=line]/tabs-list:data-active:after:bottom-0.5 group-data-[variant=line]/tabs-list:data-active:after:h-1 group-data-[variant=line]/tabs-list:data-active:after:rounded-full group-data-[variant=line]/tabs-list:data-active:after:bg-brand",
        className
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 text-sm outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants };
