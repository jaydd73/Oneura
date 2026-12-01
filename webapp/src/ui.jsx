const VARIANTS = {
  primary:
    "bg-accent text-accent-fg shadow-[0_0_0_1px_color-mix(in_oklab,var(--color-accent)_50%,transparent)] hover:brightness-110",
  secondary: "bg-elevated text-fg shadow-[var(--shadow-border)] hover:shadow-[var(--shadow-border-hover)]",
  ghost: "bg-transparent text-muted hover:text-fg hover:bg-elevated",
  danger: "bg-danger/15 text-danger hover:bg-danger/25",
};

const SIZES = {
  sm: "h-9 rounded-md px-3 text-sm",
  md: "h-11 rounded-lg px-4 text-sm",
  lg: "h-12 rounded-xl px-5 text-base",
  icon: "size-11 rounded-lg",
};

export function Button({ variant = "primary", size = "md", className = "", ...props }) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap transition-[background-color,box-shadow,opacity,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:pointer-events-none disabled:opacity-40 active:enabled:scale-[0.96] ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    />
  );
}

const ORB = { sm: "size-16", md: "size-28", lg: "size-40" };

export function Orb({ size = "md", active = true }) {
  return (
    <div className={`relative grid place-items-center ${ORB[size]}`} aria-hidden="true">
      <div
        className={`absolute inset-0 rounded-full bg-[radial-gradient(circle_at_40%_35%,color-mix(in_oklab,var(--color-accent)_55%,white),color-mix(in_oklab,var(--color-accent)_35%,transparent)_42%,transparent_70%)] ${active ? "orb-core" : ""}`}
      />
      <div className="absolute inset-[28%] rounded-full bg-accent/25 blur-[6px]" />
      <div className="absolute inset-[38%] rounded-full bg-fg/80" />
    </div>
  );
}

export function ScreenHeader({ kicker, title, aside }) {
  return (
    <header className="flex items-center justify-between px-4 py-3 sm:px-6">
      <div>
        <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">{kicker}</p>
        <h1 className="font-display text-xl font-medium tracking-tight text-fg">{title}</h1>
      </div>
      {aside}
    </header>
  );
}
