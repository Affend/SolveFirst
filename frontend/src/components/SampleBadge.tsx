/** The visible label on every stored sample result. */
export function SampleBadge() {
  return (
    <span className="inline-block cursor-help rounded-full border border-app-sample-border bg-app-sample-soft px-2.5 py-0.5 text-[0.8rem] font-bold text-app-sample" title="Processed earlier and saved. Opening it doesn't call the AI.">
      Stored sample result
    </span>
  );
}
