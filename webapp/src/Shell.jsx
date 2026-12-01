import { IconActivity, IconEye, IconMessage, IconMoon, IconSliders } from "./icons.jsx";

export const TABS = [
  { id: "voice", label: "Voice", Icon: IconMessage },
  { id: "inner", label: "Inner", Icon: IconEye },
  { id: "dreams", label: "Dreams", Icon: IconMoon },
  { id: "trace", label: "Trace", Icon: IconActivity },
  { id: "tune", label: "Tune", Icon: IconSliders },
];

function TabButton({ item, active, onSelect, layout }) {
  const Icon = item.Icon;
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={[
        "flex items-center rounded-lg text-sm transition-colors duration-150",
        layout === "side" ? "gap-3 px-3 py-2.5" : "min-h-14 flex-1 flex-col justify-center gap-1 px-1 py-2 text-[0.65rem]",
        active ? "text-fg" : "text-muted hover:text-fg",
        active && layout === "side" ? "bg-elevated" : "",
      ].join(" ")}
    >
      <Icon className={layout === "bottom" ? "size-[1.15rem]" : "size-4"} strokeWidth={active ? 2.2 : 1.7} />
      <span>{item.label}</span>
    </button>
  );
}

export function Shell({ email, tab, onTab, onSignOut, banner, offer, onImport, onSkip, children }) {
  return (
    <div className="flex h-dvh bg-bg text-fg">
      <aside className="hidden w-[13.5rem] shrink-0 flex-col border-r border-border bg-surface md:flex">
        <div className="px-5 pt-7 pb-6">
          <p className="font-display text-2xl italic tracking-tight">Oneura</p>
          <p className="mt-1 text-xs text-muted">Synthetic mind</p>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3" aria-label="Sections">
          {TABS.map((item) => (
            <TabButton key={item.id} item={item} active={tab === item.id} onSelect={onTab} layout="side" />
          ))}
        </nav>
        <div className="px-5 py-4">
          {email ? <p className="truncate text-[0.7rem] text-subtle" title={email}>{email}</p> : <p className="text-[0.7rem] text-subtle">Preview</p>}
          {onSignOut ? (
            <button type="button" onClick={onSignOut} className="mt-2 text-xs text-muted hover:text-fg">
              Sign out
            </button>
          ) : null}
        </div>
      </aside>
      <div className="flex h-dvh min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-border px-4 py-3 md:hidden">
          <p className="font-display text-lg italic">Oneura</p>
          {onSignOut ? (
            <button type="button" onClick={onSignOut} className="text-[0.65rem] tracking-[0.16em] text-muted uppercase">
              Sign out
            </button>
          ) : (
            <span className="text-[0.65rem] tracking-[0.16em] text-muted uppercase">Mind</span>
          )}
        </div>
        {banner ? <p className="border-b border-border bg-surface px-4 py-2 text-sm text-danger sm:px-6">{banner}</p> : null}
        {offer ? (
          <div className="border-b border-border bg-surface px-4 py-3 sm:px-6">
            <p className="text-sm text-fg">This browser still has a Oneura diary from before sign-in.</p>
            <p className="mt-1 text-sm text-muted">Import it into your account? You can keep the copy in this browser either way.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={onImport} className="inline-flex h-9 items-center rounded-md bg-accent px-3 text-sm font-medium text-accent-fg">
                Import
              </button>
              <button type="button" onClick={onSkip} className="inline-flex h-9 items-center rounded-md bg-elevated px-3 text-sm text-fg shadow-[var(--shadow-border)]">
                Not now
              </button>
            </div>
          </div>
        ) : null}
        <main className="min-h-0 flex-1 overflow-hidden pb-[4.25rem] md:pb-0">
          <div key={tab} className="view-enter h-full">
            {children}
          </div>
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden" aria-label="Sections">
          {TABS.map((item) => (
            <TabButton key={item.id} item={item} active={tab === item.id} onSelect={onTab} layout="bottom" />
          ))}
        </nav>
      </div>
    </div>
  );
}
