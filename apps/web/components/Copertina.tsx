import type { CSSProperties } from "react";

/**
 * Attributi dell'elemento di copertina: l'immagine del corso, se c'è, altrimenti il
 * suo colore. L'immagine è decorativa: il titolo è scritto sopra, in testo vero.
 */
export function copertina(immagine: string | null, classi = ""): { className: string; style?: CSSProperties } {
  const className = ["copertina", classi, immagine && "con-foto"].filter(Boolean).join(" ");
  return immagine ? { className, style: { "--foto": `url("/copertina/${immagine}")` } as CSSProperties } : { className };
}
