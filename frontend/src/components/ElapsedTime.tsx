import { useEffect, useState } from "react";
import { cn } from "cn";
import { formatDuration } from "../processingJobs";

/** Shows minutes:seconds since `startedAt`, updated every second. */
export function ElapsedTime({ startedAt, className = "font-bold text-app-text" }: { startedAt: number; className?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className={cn("tabular-nums", className)}>{formatDuration(startedAt, now)}</span>;
}
