import { useRef } from "react";

/** Saisie d'un code à 6 chiffres (double authentification). */
export default function OtpInput({ value, onChange, length = 6 }) {
  const refs = useRef([]);
  // Valeur la plus récente : une frappe rapide (ou un remplissage automatique) arrive avant le
  // nouveau rendu, il ne faut pas repartir de l'ancienne valeur sinon des chiffres sont perdus.
  const courant = useRef(value);
  courant.current = value;
  const digits = Array.from({ length }, (_, i) => value[i] || "");

  // Plusieurs chiffres d'un coup (remplissage automatique du code, saisie très rapide) :
  // ils sont répartis dans les cases suivantes.
  const setDigit = (i, v) => {
    const saisis = v.replace(/\D/g, "");
    const ancien = (courant.current[i] || "");
    const nouveaux = saisis.length > 1 && saisis.startsWith(ancien) && ancien ? saisis.slice(ancien.length) : saisis;
    const next = Array.from({ length }, (_, k) => courant.current[k] || "");
    if (!nouveaux) next[i] = "";
    [...nouveaux].slice(0, length - i).forEach((d, k) => { next[i + k] = d; });
    courant.current = next.join("");
    onChange(courant.current);
    const suivant = Math.min(i + Math.max(nouveaux.length, 1), length - 1);
    if (nouveaux && refs.current[suivant]) refs.current[suivant].focus();
  };

  const onKeyDown = (i, e) => {
    // Retaper le chiffre déjà présent ne déclenche pas onChange : on passe quand même à la case suivante.
    if (/^\d$/.test(e.key) && e.key === courant.current[i]) {
      e.preventDefault();
      if (refs.current[i + 1]) refs.current[i + 1].focus();
      return;
    }
    if (e.key === "Backspace" && !digits[i] && refs.current[i - 1]) refs.current[i - 1].focus();
  };

  const onPaste = (e) => {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (text) { e.preventDefault(); onChange(text); }
  };

  return (
    <div className="otp" onPaste={onPaste}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          inputMode="numeric"
          maxLength={length}
          autoComplete={i === 0 ? "one-time-code" : "off"}
          value={d}
          aria-label={`Chiffre ${i + 1}`}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}
