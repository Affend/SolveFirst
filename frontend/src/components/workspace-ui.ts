/* Class strings for the building blocks that the workspace screens share. The strings are
   plain constants so Tailwind can read them. Where a screen needs a change, it passes the
   constant and the change to cn(), for example cn(sampleCard, "min-h-[150px]"). */

// The small uppercase label in IBM Plex Mono: "NEW STUDY GUIDE", "SAMPLE", "DOCUMENT".
export const monoLabel = "font-plex text-[11px] font-medium tracking-[0.118em] text-db-accent";
export const monoLabelMuted = "font-plex text-[11px] font-medium tracking-[0.118em] text-db-muted";
export const monoLabelHead = "font-plex text-[11px] font-medium tracking-[0.09em] text-db-muted";

// A rounded square that holds an icon. Pass a size and a radius to change the 32px default.
export const iconTile = "grid size-8 flex-none place-items-center rounded-[7px] bg-db-tile text-db-accent";

export const primaryButton =
  "inline-flex h-[42px] items-center gap-[9px] rounded-lg bg-db-primary px-[15px] text-[13px] font-semibold text-db-text hover:bg-db-primary-hover";

// The quiet button: "Open guide" in a table row, "Sign in", "Try again".
const quietButton =
  "inline-flex items-center border border-[#46365d] bg-[#211830] font-semibold whitespace-nowrap text-[#e3d7ff] hover:border-db-line-hover hover:bg-db-tile [&>svg]:text-db-accent";
export const rowButton = `${quietButton} h-[34px] gap-[7px] rounded-[7px] px-2.5 text-[12px] min-[900px]:h-9 min-[900px]:px-3 min-[900px]:text-[13px]`;
export const secondaryButton = `${quietButton} h-[38px] gap-[7px] rounded-[7px] px-3.5 text-[13px]`;

export const textLink =
  "inline-flex items-center gap-[7px] text-[13px] font-semibold text-db-accent hover:text-db-text";

// A sample deck or study guide card. It names the group "sample" so the arrow can react to hover.
export const sampleCard =
  "group/sample flex h-full min-h-[150px] flex-col gap-2.5 rounded-xl border border-db-border bg-db-surface p-4 transition-[border-color] duration-150 ease-[ease] hover:border-db-line motion-reduce:transition-none min-[900px]:min-h-[184px] min-[900px]:gap-3 min-[900px]:p-5";
export const sampleTitle = "text-[15px] leading-[1.35] font-[650] min-[900px]:text-[17px]";
// The arrow icon inside a sample card moves 2px to the right when the card is hovered.
export const sampleArrow =
  "transition-transform duration-150 ease-[ease] group-hover/sample:translate-x-0.5 motion-reduce:transition-none";

// A grid of cards: one column on phones, three from 720px.
export const cardGrid = "grid grid-cols-[minmax(0,1fr)] gap-3 min-[720px]:grid-cols-3 min-[900px]:gap-4 min-[1200px]:gap-5";

export const sectionTitle =
  "text-[21px] leading-[1.3] font-[650] tracking-[-0.017em] text-db-text min-[900px]:text-[24px]";

// The heading of a block: a title with a short line of text under it.
export const sectionHeading = "flex flex-col gap-[5px]";

// The info notice: an icon and a line of text on a tinted box, above a list or a solution.
export const notice =
  "flex items-start gap-2.5 rounded-lg border border-db-notice-line bg-db-notice px-4 py-3 text-[14px] leading-[1.6] text-db-body";
