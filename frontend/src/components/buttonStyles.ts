import { cn } from "cn";

interface ButtonOptions {
  primary?: boolean; // the gradient call-to-action
  small?: boolean;
}

/** Classes for the app's buttons: quiet glass by default, a glowing gradient when primary. */
export function buttonClass({ primary = false, small = false }: ButtonOptions = {}): string {
  return cn(
    "cursor-pointer rounded-[10px] font-semibold transition-[background-color] duration-150",
    primary
      ? "border-0 bg-brand-gradient text-white shadow-glow hover:brightness-110"
      : "border border-app-border bg-app-surface text-app-text hover:bg-app-surface-hover",
    small ? "px-3 py-1.5 text-[0.9rem]" : "px-[18px] py-2.5",
  );
}
