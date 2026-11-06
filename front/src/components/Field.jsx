import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Champ de formulaire avec icône. */
export function Field({ label, icon: Icon, hint, as = "input", ...props }) {
  const Tag = as;
  return (
    <div className="field">
      <label>{label}</label>
      <div className="input-wrap">
        {Icon && <Icon size={20} className="icon" />}
        <Tag className="input" {...props} />
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

/** Champ mot de passe avec bouton afficher / masquer. */
export function PasswordField({ label, icon: Icon, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label>{label}</label>
      <div className="input-wrap">
        {Icon && <Icon size={20} className="icon" />}
        <input className="input" type={visible ? "text" : "password"} {...props} />
        <button
          type="button"
          className="icon-btn"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        >
          {visible ? <EyeOff size={20} className="icon" /> : <Eye size={20} className="icon" />}
        </button>
      </div>
    </div>
  );
}
