import type { Metadata } from "next";
import Link from "next/link";
import { Campo, Stato, Titolo, Vuoto } from "@/components/Pagina";
import { getDb, registraAudit } from "@/lib/dominio";
import { data, STATI_EDIZIONE } from "@/lib/formato";
import { riepilogoEdizioni } from "@/lib/report";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Report" };

const REGIONI = ["Calabria", "Campania", "Piemonte"];
const ESPORTAZIONI: Array<[tipo: string, nome: string, spiegazione: string]> = [
  ["edizioni", "Edizioni", "La tabella di questa pagina."],
  ["frequenza", "Frequenza", "Un collegamento per riga: giorno, orario, durata e modalità."],
  ["prove", "Prove", "Esercizi e compiti con voto ed esito."],
  ["attestati", "Attestati", "Numero, dati dell'allievo e del corso, eventuale revoca."],
];

export default async function Report({ searchParams }: { searchParams: Promise<{ stato?: string; regione?: string }> }) {
  const sessione = await richiediRuolo("amministratore", "ispettore");
  const p = await searchParams;
  const stato = p.stato && p.stato in STATI_EDIZIONE ? p.stato : "";
  const regione = REGIONI.includes(p.regione ?? "") ? p.regione! : "";
  const righe = await riepilogoEdizioni(sessione, { stato, regione });
  if (sessione.ruolo === "ispettore") await registraAudit(await getDb(), sessione.id, "consulta_report", {});
  const somma = (campo: "iscritti" | "attestati" | "prove" | "superate") => righe.reduce((s, r) => s + r[campo], 0);
  const filtri = new URLSearchParams({ ...(stato && { stato }), ...(regione && { regione }) }).toString();

  return (
    <>
      <Titolo titolo="Report" sotto="Andamento delle edizioni e dati da scaricare per Excel." />
      <form className="filtri">
        <Campo nome="Stato">
          <select name="stato" defaultValue={stato}>
            <option value="">Tutte</option>
            {Object.entries(STATI_EDIZIONE).map(([v, nome]) => (
              <option key={v} value={v}>
                {nome}
              </option>
            ))}
          </select>
        </Campo>
        {!sessione.ambitoRegione && (
          <Campo nome="Regione">
            <select name="regione" defaultValue={regione}>
              <option value="">Tutte</option>
              {REGIONI.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Campo>
        )}
        <button type="submit" className="secondario">
          Filtra
        </button>
      </form>
      <div className="numeri">
        <div>
          <strong>{righe.length}</strong>edizioni
        </div>
        <div>
          <strong>{somma("iscritti")}</strong>iscrizioni
        </div>
        <div>
          <strong>{somma("prove") > 0 ? `${Math.round((somma("superate") / somma("prove")) * 100)}%` : "–"}</strong>esercizi superati
        </div>
        <div>
          <strong>{somma("attestati")}</strong>attestati validi
        </div>
      </div>
      {righe.length === 0 ? (
        <Vuoto titolo="Nessuna edizione con questi filtri" />
      ) : (
        <div className="tabella">
          <table>
            <thead>
              <tr>
                <th>Edizione</th>
                <th>Stato</th>
                <th className="numero">Iscritti</th>
                <th className="numero">Lezioni obbligatorie completate</th>
                <th className="numero">Esercizi superati</th>
                <th className="numero">Attestati</th>
                <th className="numero">Gradimento</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    <Link href={`/edizioni/${r.id}`}>{r.corso}</Link>
                    <br />
                    <span className="nota">
                      {r.id} · {r.regione} · {data(r.data_inizio)} – {data(r.data_fine)} · {r.docente}
                    </span>
                  </th>
                  <td>
                    <Stato stato={r.stato} testo={STATI_EDIZIONE[r.stato]!} />
                  </td>
                  <td className="numero">{r.iscritti}</td>
                  <td className="numero">{r.avanzamento === null ? "–" : `${r.avanzamento}%`}</td>
                  <td className="numero">{r.prove === 0 ? "–" : `${r.superate} su ${r.prove}`}</td>
                  <td className="numero">{r.attestati}</td>
                  <td className="numero">{r.gradimento === null ? "–" : `${r.gradimento.toLocaleString("it-IT", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} su 5`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="nota">Il gradimento compare da 3 questionari in su, per non far riconoscere chi ha risposto.</p>

      <h2>Scarica i dati</h2>
      <p className="nota">File CSV con i filtri scelti sopra. Ogni scaricamento resta nel registro attività: i file contengono dati personali.</p>
      <ul className="elenco">
        {ESPORTAZIONI.map(([tipo, nome, spiegazione]) => (
          <li key={tipo}>
            <span className="principale">
              <strong>{nome}</strong>
              <small>{spiegazione}</small>
            </span>
            <a className="pulsante secondario piccolo" href={`/api/esporta/${tipo}${filtri && `?${filtri}`}`} download>
              Scarica<span className="solo-lettori"> {nome}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
