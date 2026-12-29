import "./WorkspaceBanner.css";

const themes = {
  dashboard: { background: "#42271f", accent: "#f0be45", stripe: "linear-gradient(90deg,#b7412e,#f0be45,#1f9d99)" },
  stock: { background: "#702f28", accent: "#f7b7a5", stripe: "#b7412e" },
  sales: { background: "#82401e", accent: "#ffd1aa", stripe: "#e06b2c" },
  finance: { background: "#6b4c16", accent: "#ffe39b", stripe: "#f0be45" },
  business: { background: "#36566f", accent: "#c5e0f3", stripe: "#567998" },
  tools: { background: "#20585c", accent: "#b8eee7", stripe: "#1f9d99" },
};

export function BannerAction({ children, icon: Icon, primary = false, onClick, title }) {
  return <button type="button" className={"resellit-banner-action"+(primary?" resellit-banner-primary":"")} onClick={onClick} title={title}>
    {Icon && <Icon size={16} aria-hidden="true"/>}
    <span>{children}</span>
  </button>;
}

export function WorkspaceBanner({ section, eyebrow, title, description, children }) {
  const theme = themes[section] || themes.dashboard;
  return <header data-workspace-banner={section} className="resellit-workspace-banner rounded-2xl border border-black/15 text-[#fff7e6] shadow-md" style={{ backgroundColor: theme.background }}>
    <div aria-hidden="true" className="h-1.5" style={{background: theme.stripe}}/>
    <div className="resellit-banner-body">
      <div className="resellit-banner-text">
        <p className="resellit-banner-eyebrow" style={{color:theme.accent}}>ResellIt · {eyebrow}</p>
        <h1 className="resellit-banner-title">{title}</h1>
        {description && <p className="resellit-banner-description">{description}</p>}
      </div>
      {children && <div className="resellit-banner-actions">{children}</div>}
    </div>
  </header>;
}
