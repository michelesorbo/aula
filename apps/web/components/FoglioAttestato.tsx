// Il foglio di un attestato disegnato con un layout. Nessuno stato: si usa nella
// pagina dell'attestato, nelle miniature e nell'editor. Le misure sono relative
// alla larghezza del foglio (cqw): miniatura, schermo e stampa sono uguali.
import type { CSSProperties, ReactNode } from "react";
import { componiTesto, type Carattere, type Disegno, type Elemento } from "@/lib/didattica";

/** Larghezza di un A4 in punti tipografici. */
const LARGHEZZA_PT = { orizzontale: 841.89, verticale: 595.28 };
const FAMIGLIE: Record<Carattere, string> = { testo: "var(--testi)", titoli: "var(--titoli)", graziato: 'Georgia, "Times New Roman", serif' };
const ALLINEA = { sinistra: "left", centro: "center", destra: "right" } as const;

export function posizione(e: Elemento, orientamento: Disegno["orientamento"]): CSSProperties {
  const punti = (n: number) => `${(n / LARGHEZZA_PT[orientamento]) * 100}cqw`;
  const base: CSSProperties = { left: `${e.x}%`, top: `${e.y}%`, width: `${e.larghezza}%` };
  if (e.tipo === "immagine") return { ...base, height: `${e.altezza}%` };
  if (e.tipo === "linea") return { ...base, height: punti(e.spessore), background: e.colore };
  return {
    ...base, fontFamily: FAMIGLIE[e.carattere], fontSize: punti(e.dimensione), fontWeight: e.grassetto ? 700 : 400,
    fontStyle: e.corsivo ? "italic" : "normal", color: e.colore, textAlign: ALLINEA[e.allineamento],
  };
}

export function ContenutoElemento({ elemento: e, valori }: { elemento: Elemento; valori: Readonly<Record<string, string>> }) {
  if (e.tipo === "testo") return componiTesto(e.testo, valori).join("\n");
  // eslint-disable-next-line @next/next/no-img-element
  if (e.tipo === "immagine" && e.fileId) return <img src={`/file/${e.fileId}`} alt={e.descrizione} draggable={false} />;
  return null;
}

/** Foglio vuoto con sfondo e bordo: gli elementi sono i figli. */
export function Foglio({ disegno, children, ...altro }: { disegno: Disegno; children: ReactNode } & React.ComponentProps<"div">) {
  return (
    <div {...altro} className={`foglio-attestato ${disegno.orientamento}`} style={{ background: disegno.sfondo }}>
      {disegno.bordo !== "nessuno" && <div className={`bordo-${disegno.bordo}`} style={{ borderColor: disegno.coloreBordo }} />}
      {children}
    </div>
  );
}

/** `miniatura`: è una figura decorativa, il nome del layout è scritto accanto. */
export default function FoglioAttestato({ disegno, valori, revocato, miniatura }: { disegno: Disegno; valori: Readonly<Record<string, string>>; revocato?: boolean; miniatura?: boolean }) {
  return (
    <Foglio disegno={disegno} aria-hidden={miniatura || undefined}>
      {disegno.elementi.map((e) => (
        <div key={e.id} className={`elemento ${e.tipo}`} style={posizione(e, disegno.orientamento)}>
          <ContenutoElemento elemento={e} valori={valori} />
        </div>
      ))}
      {revocato && <div className="revocato">REVOCATO</div>}
    </Foglio>
  );
}
