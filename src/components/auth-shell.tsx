export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2.5 mb-8 justify-center">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-500 text-white font-bold">M</div>
          <span className="text-lg font-semibold">MediaOps AI</span>
        </div>
        <div className="card p-7">
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-sm text-ink-soft mt-1 mb-6">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
