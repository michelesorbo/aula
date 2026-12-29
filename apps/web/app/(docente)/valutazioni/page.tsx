import type { Metadata } from "next";
import Link from "next/link";
import Icona, { ICONE_LEZIONE } from "@/components/Icona";
import { Linguette } from "@/components/Linguette";
import { Stato, Titolo, Vuoto } from "@/components/Pagina";
import { getDb } from "@/lib/dominio";
import { dataOra } from "@/lib/formato";
import { EDIZIONI_VISIBILI, parametriVisibilita } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Valutazioni" };

type Prova = { id: string; tipo: "quiz" | "compito"; titolo: string; corso: string; edizione_id: string; allievo: string; quando: Date; stato: string; voto: number | null };
const ESITI: Record<string, string> = { da_correggere: "Da correggere", superato: "Superato", non_superato: "Non superato", da_valutare: "Da valutare", approvata: "Approvato", da_rifare: "Da rifare" };
const MASSIMO = 200;

export default async function Valutazioni({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const sessione = await richiediRuolo("docente", "amministratore");
  const fatte = (await searchParams).vista === "fatte";
  const db = await getDb();
  // Prima le più vecchie tra quelle in attesa, le più recenti tra quelle già valutate.
  const prove = await db.query<Prova>(
    `WITH prove AS (
       SELECT t.id, 'quiz' AS tipo, l.titolo, t.edizione_id, t.allievo_id, t.inviato_il AS quando, t.stato, t.punteggio::float8 AS voto, t.stato = 'da_correggere' AS attesa
         FROM tentativi_quiz t JOIN lezioni l ON l.quiz_id = t.quiz_id WHERE t.stato <> 'in_corso'
       UNION ALL
       SELECT k.id, 'compito', l.titolo, k.edizione_id, k.allievo_id, k.inviata_il, k.esito, k.voto::float8, k.esito = 'da_valutare'
         FROM consegne k JOIN lezioni l ON l.id = k.lezione_id)
     SELECT p.id, p.tipo, p.titolo, c.titolo AS corso, e.id AS edizione_id, a.nome AS allievo, p.quando, p.stato, p.voto
       FROM prove p JOIN edizioni e ON e.id = p.edizione_id JOIN corsi c ON c.id = e.corso_id JOIN allievi a ON a.id = p.allievo_id
      WHERE p.attesa = NOT $4::boolean AND ${EDIZIONI_VISIBILI}
      ORDER BY CASE WHEN $4 THEN NULL ELSE p.quando END, p.quando DESC LIMIT ${MASSIMO}`,
    [...parametriVisibilita(sessione), fatte],
  );
  return (
    <>
      <Titolo titolo="Valutazioni" sotto="Le risposte aperte e i compiti che aspettano un tuo giudizio. Le domande a scelta si correggono da sole." />
      <Linguette
        nome="Valutazioni"
        scelta={fatte ? "/valutazioni?vista=fatte" : "/valutazioni"}
        voci={[
          ["Da valutare", "/valutazioni"],
          ["Già valutate", "/valutazioni?vista=fatte"],
        ]}
      />
      {prove.length === 0 ? (
        <Vuoto titolo={fatte ? "Ancora nessuna prova valutata" : "Nessuna prova da valutare"}>{!fatte && "Quando un allievo consegna, ricevi una notifica."}</Vuoto>
      ) : (
        <ul className="elenco">
          {prove.map((p) => (
            <li key={p.id}>
              <span className="tipo">
                <Icona nome={ICONE_LEZIONE[p.tipo]!} />
              </span>
              <span className="principale">
                <Link href={`/valutazioni/${p.tipo === "quiz" ? "quiz" : "consegne"}/${p.id}`}>
                  {p.allievo}: {p.titolo}
                </Link>
                <small>
                  {p.corso} ({p.edizione_id}) · {dataOra(p.quando)}
                  {p.voto !== null && ` · ${p.voto.toLocaleString("it-IT")}/100`}
                </small>
              </span>
              <Stato stato={p.stato} testo={ESITI[p.stato] ?? p.stato} />
            </li>
          ))}
        </ul>
      )}
      {prove.length === MASSIMO && <p className="nota">Sono mostrate le prime {MASSIMO}.</p>}
    </>
  );
}
