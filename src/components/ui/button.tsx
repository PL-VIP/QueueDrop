import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "solid" | "outline" | "plain";
};

export function Button({ variant = "solid", className, type = "button", ...props }: Props) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded px-4 text-sm font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-40",
        variant === "solid" && "bg-fg text-bg hover:bg-accent hover:text-accent-ink",
        variant === "outline" &&
          "border border-fg/80 bg-transparent text-fg hover:bg-fg hover:text-bg",
        variant === "plain" && "px-2 text-muted underline-offset-4 hover:text-fg hover:underline",
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded text-muted transition-colors duration-150 hover:bg-fg/8 hover:text-fg disabled:pointer-events-none disabled:opacity-30",
        className,
      )}
      {...props}
    />
  );
}
