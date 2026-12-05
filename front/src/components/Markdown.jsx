/**
 * Rendu d'un Markdown SIMPLE, sans jamais interpréter de HTML (pas de dangerouslySetInnerHTML) :
 * titres « ## » et « ### », listes « - » et « 1. », paragraphes, gras « **texte** ».
 * Tout le reste est affiché tel quel, comme du texte.
 */
function enLigne(texte, cle) {
  return texte.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4
      ? <strong key={`${cle}-${i}`}>{part.slice(2, -2)}</strong>
      : part);
}

export function blocs(source) {
  const lignes = String(source || "").replace(/\r\n/g, "\n").split("\n");
  const resultat = [];
  let courant = null; // { type: "p" | "ul" | "ol", items: [] }
  const fermer = () => { if (courant) resultat.push(courant); courant = null; };

  for (const brute of lignes) {
    const ligne = brute.trim();
    if (!ligne) { fermer(); continue; }
    const titre = ligne.match(/^(#{2,3})\s+(.*)$/);
    const puce = ligne.match(/^[-*]\s+(.*)$/);
    const numero = ligne.match(/^\d{1,3}[.)]\s+(.*)$/);
    if (titre) { fermer(); resultat.push({ type: titre[1].length === 2 ? "h2" : "h3", items: [titre[2]] }); }
    else if (puce || numero) {
      const type = puce ? "ul" : "ol";
      if (courant?.type !== type) { fermer(); courant = { type, items: [] }; }
      courant.items.push((puce || numero)[1]);
    } else {
      if (courant?.type !== "p") { fermer(); courant = { type: "p", items: [] }; }
      courant.items.push(ligne);
    }
  }
  fermer();
  return resultat;
}

export default function Markdown({ source }) {
  return (
    <div className="prose">
      {blocs(source).map((b, i) => {
        if (b.type === "h2") return <h3 key={i}>{enLigne(b.items[0], i)}</h3>;
        if (b.type === "h3") return <h4 key={i}>{enLigne(b.items[0], i)}</h4>;
        if (b.type === "p") return <p key={i}>{enLigne(b.items.join(" "), i)}</p>;
        const Liste = b.type;
        return <Liste key={i}>{b.items.map((t, k) => <li key={k}>{enLigne(t, `${i}-${k}`)}</li>)}</Liste>;
      })}
    </div>
  );
}
