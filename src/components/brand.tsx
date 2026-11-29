/** Marca MediaOps AI — monograma "M" em fita dobrada (arquivos em /public/brand). */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <path d="M8 40V8h7.5L24 21.5 19.6 28.6 15.5 22v18z" fill="#A98BFF" />
      <path d="M40 40V8h-7.5L19.6 28.6l4.4 7 8.5-13.6V40z" fill="#7444F0" />
      <path d="M19.6 28.6L24 21.5l4.3 7-4.3 7z" fill="#5A2FD6" />
    </svg>
  );
}

/** Símbolo + nome + slogan. */
export function LogoLockup({ size = 32, stacked = false }: { size?: number; stacked?: boolean }) {
  return (
    <div className={stacked ? "flex flex-col items-center gap-3 text-center" : "flex items-center gap-2.5"}>
      <LogoMark size={size} className="shrink-0" />
      <div className="leading-tight">
        <p className={(stacked ? "text-[26px]" : "text-[17px]") + " font-display font-medium tracking-[-0.02em] text-white"}>
          MediaOps<span className="text-[#A98BFF]"> AI</span>
        </p>
        <p className={(stacked ? "mt-1 text-xs" : "text-[11px]") + " tracking-[0.12em] text-ink-mute"}>central de mídia paga</p>
      </div>
    </div>
  );
}
