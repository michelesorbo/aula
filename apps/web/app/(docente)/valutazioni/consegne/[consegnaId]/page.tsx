import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Contenuto from "@/components/Contenuto";
import Modulo from "@/components/Modulo";
import { Campo, Stato, Titolo } from "@/components/Pagina";
import { getDb, leggiLezione } from "@/lib/dominio";
import { dataOra, peso } from "@/lib/formato";
import { FORMATO_UUID, richiediEdizione } from "@/lib/permessi";
import { valuta } from "../../azioni";

export const metadata: Metadata = { title: "Compito consegnato" };

type Consegna = {
  id: string; lezione_id: string; edizione_id: string; allievo_id: string; allievo: string; testo: string; file_id: string | null; file: string | null; dimensione: number | null;
  inviata_il: Date; esito: string; voto: number | null; commento: string;
};
const ESITI: Record<string, string> = { da_valutare: "Da valutare", approvata: "Approvato", da_rifare: "Da rifare" };

export default async function CompitoConsegnato({ params }: { params: Promise<{ consegnaId: string }> }) {
  const { consegnaId } = await params;
  if (!FORMATO_UUID.test(consegnaId)) notFound();
  const db = await getDb();
  const [c] = await db.query<Consegna>(
    `SELECT k.id, k.lezione_id, k.edizione_id, k.allievo_id, a.nome AS allievo, k.testo, k.file_id, f.nome AS file, f.dimensione, k.inviata_il, k.esito, k.voto, k.commento
       FROM consegne k JOIN allievi a ON a.id = k.allievo_id LEFT JOIN file_caricati f ON f.id = k.file_id WHERE k.id = $1`,
    [consegnaId],
  );
  if (!c) notFound();
  const { edizione, gestisce } = await richiediEdizione(c.edizione_id);
  const [lezione, precedenti] = await Promise.all([
    leggiLezione(c.lezione_id, db),
    db.query<{ id: string; inviata_il: Date; esito: string }>(
      "SELECT id, inviata_il, esito FROM consegne WHERE lezione_id = $1 AND allievo_id = $2 AND edizione_id = $3 AND id <> $4 ORDER BY inviata_il DESC",
      [c.lezione_id, c.allievo_id, c.edizione_id, c.id],
    ),
  ]);
  return (
    <>
      <Titolo
        titolo={lezione!.titolo}
        sotto={
          <>
            {c.allievo} · consegnato il {dataOra(c.inviata_il)} · <Stato stato={c.esito} testo={ESITI[c.esito]!} />
          </>
        }
        briciole={[
          ...(gestisce ? [["Valutazioni", "/valutazioni"] as [string, string]] : []),
          [`${edizione.corso} (${edizione.id})`, `/edizioni/${edizione.id}`],
          [c.allievo, `/edizioni/${edizione.id}/allievi/${c.allievo_id}`],
        ]}
      />
      <div className="colonne">
        <div className="pila">
          <section className="scheda">
            <h2>Cosa ha consegnato</h2>
            {c.testo && <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{c.testo}</div>}
            {c.file_id && (
              <p>
                <a className="pulsante secondario" href={`/file/${c.file_id}`} target="_blank" rel="noreferrer">
                  {c.file} <span className="nota">({peso(c.dimensione!)})</span>
                </a>
              </p>
            )}
          </section>
          <details className="apribile">
            <summary>Testo del compito</summary>
            <Contenuto blocchi={lezione!.blocchi} />
          </details>
          {precedenti.length > 0 && (
            <details className="apribile">
              <summary>Altre consegne ({precedenti.length})</summary>
              <ul>
                {precedenti.map((p) => (
                  <li key={p.id}>
                    <Link href={`/valutazioni/consegne/${p.id}`}>{dataOra(p.inviata_il)}</Link>: {ESITI[p.esito]!.toLowerCase()}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <section className="scheda">
          <h2>Valutazione</h2>
          {gestisce ? (
            <Modulo azione={valuta} invio="Salva la valutazione" valori={{ consegnaId: c.id }}>
              <fieldset className="pila" style={{ gap: ".6rem" }}>
                <legend>Esito</legend>
                <label className="spunta">
                  <input type="radio" name="esito" value="approvata" defaultChecked={c.esito === "approvata"} required />
                  <span>
                    Approvato<small>La lezione risulta completata.</small>
                  </span>
                </label>
                <label className="spunta">
                  <input type="radio" name="esito" value="da_rifare" defaultChecked={c.esito === "da_rifare"} disabled={c.esito === "approvata"} />
                  <span>
                    Da rifare<small>L&apos;allievo può consegnare di nuovo.</small>
                  </span>
                </label>
              </fieldset>
              <Campo nome="Voto da 0 a 100" aiuto="Facoltativo.">
                <input type="number" name="voto" min={0} max={100} step={1} defaultValue={c.voto ?? undefined} />
              </Campo>
              <Campo nome="Commento per l'allievo">
                <textarea name="commento" maxLength={5000} defaultValue={c.commento} />
              </Campo>
            </Modulo>
          ) : (
            <>
              <p>
                {ESITI[c.esito]}
                {c.voto !== null && `, ${c.voto}/100`}
              </p>
              {c.commento && <p style={{ whiteSpace: "pre-wrap" }}>{c.commento}</p>}
            </>
          )}
        </section>
      </div>
    </>
  );
}
