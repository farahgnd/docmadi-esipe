import BackButton from "./BackButton.jsx";

/** Petits composants d'interface réutilisables. */
export function PageHeader({ icon: Icon, title, subtitle, action, showBack = true }) {
  return (
    <div className="page-head">
      <div className="title">
        {showBack && <BackButton />}
        <div className="ico"><Icon size={26} className="icon" /></div>
        <div>
          <h1>{title}</h1>
          {subtitle && <p className="muted" style={{ margin: 0 }}>{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text }) {
  return (
    <div className="empty">
      <Icon size={32} />
      <h3 style={{ margin: 0 }}>{title}</h3>
      {text && <p>{text}</p>}
    </div>
  );
}

export function Card({ icon: Icon, title, children, className = "", action }) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <div className="card-head">
          {Icon && <Icon size={22} className="icon" />}
          <h2>{title}</h2>
          {action && <div style={{ marginLeft: "auto" }}>{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function ChartPlaceholder({ icon: Icon, label }) {
  return (
    <div className="chart-box">
      <Icon size={26} />
      <span>{label}</span>
    </div>
  );
}

/** Tuile chiffre clé (tableaux de bord). */
export function Stat({ icon: Icon, label, value = "—", hint }) {
  return (
    <div className="stat">
      <div className="stat-ico"><Icon size={22} className="icon" /></div>
      <div>
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
    </div>
  );
}

/** Étiquette colorée : tone = "cyan" | "gold" | "navy" | "grey". */
export function Badge({ tone = "grey", children }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

/** Interrupteur on/off. */
export function Toggle({ label, hint, defaultChecked }) {
  return (
    <label className="toggle-row">
      <div>
        <div>{label}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
      <input type="checkbox" className="toggle" defaultChecked={defaultChecked} />
    </label>
  );
}

/** Tableau responsive : défile horizontalement sur mobile. */
export function Table({ head, children, empty }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
      {empty}
    </div>
  );
}
