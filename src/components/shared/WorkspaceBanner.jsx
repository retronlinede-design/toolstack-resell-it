const themes = {
  dashboard: { background: "#42271f", accent: "#f0be45", stripe: "linear-gradient(90deg,#b7412e,#f0be45,#1f9d99)" },
  stock: { background: "#702f28", accent: "#f7b7a5", stripe: "#b7412e" },
  sales: { background: "#82401e", accent: "#ffd1aa", stripe: "#e06b2c" },
  finance: { background: "#6b4c16", accent: "#ffe39b", stripe: "#f0be45" },
  tools: { background: "#20585c", accent: "#b8eee7", stripe: "#1f9d99" },
};

export function WorkspaceBanner({ section, eyebrow, title, description, children }) {
  const theme = themes[section] || themes.dashboard;
  return <header data-workspace-banner={section} className="min-w-0 overflow-hidden rounded-2xl border border-black/15 text-[#fff7e6] shadow-md" style={{ backgroundColor: theme.background }}>
    <div aria-hidden="true" className="h-1.5" style={{background: theme.stripe}}/>
    <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[10px] font-bold uppercase tracking-[.2em]" style={{color:theme.accent}}>ResellIt · {eyebrow}</p>
        <h1 className="mt-1 text-2xl font-extrabold leading-tight">{title}</h1>
        {description && <p className="mt-1 max-w-xl text-xs leading-5 text-[#fff7e6]/90">{description}</p>}
      </div>
      {children && <div className="flex min-w-0 flex-wrap items-start gap-2">{children}</div>}
    </div>
  </header>;
}
