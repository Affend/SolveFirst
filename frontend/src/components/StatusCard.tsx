import { useEffect, useState, type ReactNode } from "react";
import { cn } from "cn";

/** A card with a moving progress bar, shown while the backend is working. */
export function StatusCard({
  title,
  children,
  className,
}: {
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("app-card p-[22px] backdrop-blur-[10px]", className)} role="status">
      <p className="mb-1.5">
        <strong>{title}</strong>
      </p>
      {children && <p className="mb-1.5 text-app-muted">{children}</p>}
      {/* An endless progress bar: we cannot know how long Gemini will take. */}
      <div
        className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08] after:block after:h-full after:w-[40%] after:animate-app-progress-slide after:rounded-[inherit] after:bg-brand-gradient motion-reduce:after:animate-none"
        aria-hidden="true"
      />
    </div>
  );
}

/** A small spinning ring, for "loading" lines. */
export function Spinner() {
  return (
    <span
      className="size-[22px] flex-none animate-app-spin rounded-full border-[3px] border-white/[0.12] border-t-app-accent"
      aria-hidden="true"
    />
  );
}

/** Shows minutes:seconds since `startedAt`, updated every second. */
export function ElapsedTime({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <span className="font-bold text-app-text tabular-nums">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>
  );
}
