// Elementi ricorrenti delle pagine. Nessuno stato: si usano sul server e nel browser.
import Link from "next/link";
import { Fragment, type ReactNode } from "react";

type Briciola = [testo: string, indirizzo: string];

export function Titolo({ titolo, sotto, briciole = [], children }: { titolo: ReactNode; sotto?: ReactNode; briciole?: Briciola[]; children?: ReactNode }) {
  return (
    <>
      {briciole.length > 0 && (
        <nav className="briciole" aria-label="Percorso">
          {briciole.map(([testo, indirizzo], i) => (
            <Fragment key={indirizzo}>
              {i > 0 && " / "}
              <Link href={indirizzo}>{testo}</Link>
            </Fragment>
          ))}
        </nav>
      )}
      <div className="titolo-pagina">
        <div>
          <h1>{titolo}</h1>
          {sotto && <p className="sottotitolo">{sotto}</p>}
        </div>
        {children && <div className="azioni non-stampare">{children}</div>}
      </div>
    </>
  );
}

export function Progresso({ valore, nome }: { valore: number; nome: string }) {
  return (
    <div className="progresso" role="progressbar" aria-valuenow={valore} aria-valuemin={0} aria-valuemax={100} aria-label={nome}>
      <span style={{ width: `${valore}%` }} />
    </div>
  );
}

/** Avanzamento a segmenti, uno per attività. Con troppi segmenti torna la barra continua. */
export function Segmenti({ fatte, totale, nome }: { fatte: number; totale: number; nome: string }) {
  if (totale < 1 || totale > 24) return <Progresso valore={totale > 0 ? Math.round((fatte / totale) * 100) : 0} nome={nome} />;
  return (
    <div className="segmenti" role="progressbar" aria-valuenow={fatte} aria-valuemin={0} aria-valuemax={totale} aria-valuetext={`${fatte} di ${totale}`} aria-label={nome}>
      {Array.from({ length: totale }, (_, i) => (
        <span key={i} className={i < fatte ? "fatto" : undefined} />
      ))}
    </div>
  );
}

export function Vuoto({ titolo, children, azione }: { titolo: string; children?: ReactNode; azione?: ReactNode }) {
  return (
    <div className="vuoto">
      <strong>{titolo}</strong>
      {children}
      {azione && <div className="azioni">{azione}</div>}
    </div>
  );
}

const TONI: Record<string, string> = {
  completata: "ok", completato: "ok", superato: "ok", approvata: "ok", pubblicato: "ok", attiva: "ok", attivo: "ok", pagato: "ok",
  in_valutazione: "avviso", da_correggere: "avviso", da_valutare: "avviso", da_rifare: "avviso", bozza: "avviso", in_attesa: "avviso",
  non_superato: "errore", sospeso: "errore", revocato: "errore",
  in_corso: "", bloccata: "neutra", da_iniziare: "neutra", non_iniziato: "neutra", archiviato: "neutra", conclusa: "neutra", pianificata: "neutra",
  scaduto: "neutra", annullato: "neutra", rimborsato: "neutra",
};
export const Stato = ({ stato, testo }: { stato: string; testo: string }) => <span className={`etichetta ${TONI[stato] ?? ""}`}>{testo}</span>;

export function Campo({ nome, aiuto, largo, children }: { nome: string; aiuto?: ReactNode; largo?: boolean; children: ReactNode }) {
  return (
    <label className={`campo ${largo ? "largo" : ""}`}>
      <span>{nome}</span>
      {children}
      {aiuto && <small>{aiuto}</small>}
    </label>
  );
}

/** `fissa`: accesa e non modificabile, perché la impone un'altra scelta. Cambiandola serve una `key` diversa. */
export function Spunta({ nome, testo, aiuto, attiva = false, fissa = false }: { nome: string; testo: ReactNode; aiuto?: ReactNode; attiva?: boolean; fissa?: boolean }) {
  return (
    <label className="spunta">
      <input type="checkbox" name={nome} defaultChecked={attiva || fissa} disabled={fissa} />
      <span>
        {testo}
        {aiuto && <small>{aiuto}</small>}
      </span>
    </label>
  );
}
