/** Inline SVG icons (no emoji, no icon font): 24×24 viewBox, currentColor, decorative unless labelled by the parent. */
type P = { size?: number; className?: string };
const svg = (size: number, className: string | undefined, children: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>{children}</svg>
);

export const Shield = ({ size = 22, className }: P) => svg(size, className,
  <path d="M12 2.5 4 5.5v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10v-6z" fill="currentColor" fillOpacity={0.25} />);
export const Coin = ({ size = 20, className }: P) => svg(size, className, <>
  <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity={0.3} />
  <path d="M12 7.5v9M9.5 9.5h4a1.75 1.75 0 0 1 0 3.5h-3a1.75 1.75 0 0 0 0 3.5h4" />
</>);
export const Banner = ({ size = 18, className }: P) => svg(size, className, <>
  <path d="M6 21V3" /><path d="M6 4h11l-2.5 4L17 12H6" fill="currentColor" fillOpacity={0.3} />
</>);
export const Crossed = ({ size = 18, className }: P) => svg(size, className, <>
  <path d="M4 4l10 10M14 14l2.5 2.5M17.5 13.5l-4 4M20 4 10 14M10 14l-2.5 2.5M6.5 13.5l4 4" />
</>);
export const Hourglass = ({ size = 18, className }: P) => svg(size, className, <>
  <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" />
</>);
export const Lock = ({ size = 14, className }: P) => svg(size, className, <>
  <rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor" fillOpacity={0.3} /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
</>);
export const Play = ({ size = 18, className }: P) => svg(size, className, <path d="M7 4.5v15l12-7.5z" fill="currentColor" />);
export const Pause = ({ size = 18, className }: P) => svg(size, className, <><path d="M8 5v14M16 5v14" strokeWidth={3.2} /></>);
export const Minus = ({ size = 18, className }: P) => svg(size, className, <path d="M5 12h14" />);
export const Plus = ({ size = 18, className }: P) => svg(size, className, <path d="M12 5v14M5 12h14" />);

/** Stance glyphs: charge (forward chevrons), hold (shield wall), fall back (rearward arrow to the gate). */
export const Advance = ({ size = 26, className }: P) => svg(size, className, <>
  <path d="M5 6l6 6-6 6M12 6l6 6-6 6" strokeWidth={2.4} />
</>);
export const Hold = ({ size = 26, className }: P) => svg(size, className, <>
  <path d="M4 5h4v14H4zM10 5h4v14h-4zM16 5h4v14h-4z" fill="currentColor" fillOpacity={0.3} />
</>);
export const Fallback = ({ size = 26, className }: P) => svg(size, className, <>
  <path d="M19 12H6M11 6l-6 6 6 6" strokeWidth={2.4} /><path d="M3 4v16" />
</>);
