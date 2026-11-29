export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen grid place-items-center overflow-hidden px-4">
      {/* fundo suave, estilo macOS */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-gradient-to-br from-brand-500/25 via-brand-200/20 to-transparent blur-3xl" />
        <div className="absolute bottom-[-200px] right-[-120px] h-[420px] w-[420px] rounded-full bg-brand-100/50 blur-3xl" />
      </div>
      <div className="relative w-full max-w-[380px]">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-[16px] bg-gradient-to-br from-brand-500 to-brand-700 text-xl font-bold text-white shadow-pop">M</div>
          <div>
            <p className="text-[22px] font-semibold tracking-tight">MediaOps AI</p>
            <p className="text-sm text-ink-soft">Central de Mídia Paga</p>
          </div>
        </div>
        <div className="rounded-2xl border border-surface-line bg-surface/90 p-7 shadow-pop backdrop-blur-xl">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-ink-soft">{subtitle}</p>
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-ink-mute">Acesso restrito à equipe.</p>
      </div>
    </div>
  );
}
