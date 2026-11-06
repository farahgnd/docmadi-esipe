import { ShieldCheck, HeartPulse, BellRing } from "lucide-react";
import { LogoSlot } from "../../components/Logo.jsx";
import Logo from "../../components/Logo.jsx";

/** Mise en page commune des écrans d'authentification. */
export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <Logo />
        <h1 style={{ fontSize: "2.2rem" }}>Votre suivi post-greffe, au quotidien.</h1>
        <ul>
          <li><HeartPulse size={22} /> Suivez vos symptômes et vos mesures</li>
          <li><BellRing size={22} /> Recevez vos rappels et alertes</li>
          <li><ShieldCheck size={22} /> Vos données de santé sont protégées</li>
        </ul>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <div style={{ display: "flex", justifyContent: "center" }}>
            {/* LOGO : emplacement du logo de l'application */}
            <LogoSlot />
          </div>
          <h1>{title}</h1>
          {subtitle && <p className="subtitle">{subtitle}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}
