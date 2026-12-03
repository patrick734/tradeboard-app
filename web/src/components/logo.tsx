import { SITE } from "@/config/site";

/** The Tradeboard mark: a podium (emerald) with an up arrow (violet). Drawn on a 64 grid. */
export const PODIUM = "M6 36h16v22H6zM24 22h16v36H24zM42 44h16v14H42z";
export const TICK = "M32 3l11 12h-7v4h-8v-4h-7z";

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(52,211,153,0.45))" } : undefined}>
      <path d={PODIUM} fill="#34D399" />
      <path d={TICK} fill="#A78BFA" />
    </svg>
  );
}

/** The brand name as a logo, in emerald. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
