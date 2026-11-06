import { useState } from "react";

/**
 * LOGO de l'application Docmadi
 * Fichier image : public/logo.jpeg (dossier public/ à la racine du projet Vite)
 * Si l'image est introuvable, le cadre "LOGO" en pointillés s'affiche à la place.
 */
const LOGO_SRC = "/logo.jpeg";

/** Logo seul (grand) : utilisé sur la carte de connexion / inscription / mot de passe. */
export function LogoSlot({ size = 72 }) {
  const [missing, setMissing] = useState(false);

  if (missing) {
    return (
      <div className="logo-slot" style={{ width: size, height: size }} aria-label="Emplacement du logo">
        <span>LOGO</span>
      </div>
    );
  }

  return (
    <img
      src={LOGO_SRC}
      alt="Docmadi"
      width={size}
      height={size}
      onError={() => setMissing(true)}
      style={{ objectFit: "contain", display: "block", margin: "0 auto 20px", borderRadius: 12 }}
    />
  );
}

/** Logo + nom "Docmadi" : utilisé dans le menu latéral, la barre mobile et le panneau bleu. */
export default function Logo({ withName = true, size = 40 }) {
  const [missing, setMissing] = useState(false);

  return (
    <div className="logo-row">
      {missing ? (
        <div className="logo-slot" style={{ width: size, height: size }} aria-label="Emplacement du logo">
          <span>LOGO</span>
        </div>
      ) : (
        <img
          src={LOGO_SRC}
          alt="Docmadi"
          width={size}
          height={size}
          onError={() => setMissing(true)}
          style={{ objectFit: "contain", borderRadius: 10 }}
        />
      )}
      {withName && <span className="name">Docmadi</span>}
    </div>
  );
}