import { useState } from "react";

const LOGO_SRC = "/nefralia-mark.png";
const WORDMARK_SRC = "/nefralia-logo.jpg";

/** Logo complet : utilisé sur la carte de connexion / inscription / mot de passe. */
export function LogoSlot({ size = 160 }) {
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
      src={WORDMARK_SRC}
      alt="Néfralia"
      width={size}
      height={size}
      onError={() => setMissing(true)}
      style={{ objectFit: "contain", display: "block", margin: "0 auto 20px" }}
    />
  );
}

/** Emblème + nom Néfralia : utilisé dans les menus et les panneaux de marque. */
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
          alt="Néfralia"
          width={size}
          height={size}
          onError={() => setMissing(true)}
          style={{ objectFit: "contain" }}
        />
      )}
      {withName && <span className="name">Néfralia</span>}
    </div>
  );
}