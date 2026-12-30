import type { Metadata } from "next";
import Link from "next/link";
import Modulo from "@/components/Modulo";
import { Campo, Stato, Vuoto } from "@/components/Pagina";
import Tabella from "@/components/Tabella";
import { getDb, layoutDelCorso, requisitiAttestato, risultatiGradimento, verbaleVerifica } from "@/lib/dominio";
import { data } from "@/lib/formato";
import { richiediEdizione } from "@/lib/permessi";
import { emetti, revoca } from "../../azioni";
import Intestazione from "../Intestazione";

export const metadata: Metadata = { title: "Attestati e gradimento" };

type Riga = { id: string; nome: string; attestato: string | null; emesso_il: Date | null };

export default async function AttestatiEdizione({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione } = await richiediEdizione((await params).edizioneId);
  const admin = sessione.ruolo === "amministratore";
  const db = await getDb();
  const [iscritti, revocati, gradimento, layout, verbale] = await Promise.all([
    db.query<Riga>(
      `SELECT a.id, a.nome, t.id AS attestato, t.emesso_il FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id
         LEFT JOIN attestati t ON t.edizione_id = i.edizione_id AND t.allievo_id = a.id AND t.revocato_il IS NULL WHERE i.edizione_id = $1 ORDER BY a.nome`,
      [edizione.id],
    ),
    db.query<{ id: string; nome: string; revocato_il: Date; motivo_revoca: string }>(
      "SELECT t.id, a.nome, t.revocato_il, t.motivo_revoca FROM attestati t JOIN allievi a ON a.id = t.allievo_id WHERE t.edizione_id = $1 AND t.revocato_il IS NOT NULL ORDER BY t.revocato_il DESC",
      [edizione.id],
    ),
    risultatiGradimento(edizione.id, db),
    layoutDelCorso(edizione.corso_id, db),
    verbaleVerifica(edizione.id, db),
  ]);
  const daCompilare = layout?.disegno.campi.filter((c) => c.compilazione === "emissione") ?? [];
  const righe = await Promise.all(iscritti.map(async (i) => ({ ...i, requisiti: i.attestato ? [] : await requisitiAttestato(edizione.id, i.id, db) })));

  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo}>
        <Link className="pulsante secondario" href={`/edizioni/${edizione.id}/scheda`}>
          Scheda del corso
        </Link>
        {verbale && (
          <a className="pulsante secondario" href={`/edizioni/${edizione.id}/verbale`}>
            Verbale della verifica finale
          </a>
        )}
      </Intestazione>
      <h2 style={{ marginTop: 0 }}>Attestati</h2>
      {!admin && sessione.ruolo === "docente" && <p className="nota">Gli attestati li emette la segreteria, quando ci sono tutti i requisiti.</p>}
      {sessione.ruolo !== "ispettore" && (
        <p className="nota">
          I prossimi attestati useranno {layout ? `il layout "${layout.nome}"` : "l'aspetto classico di Aula"}. <Link href={`/progettazione/${edizione.corso_id}/attestato`}>Cambia layout</Link>
        </p>
      )}
      {righe.length === 0 ? (
        <Vuoto titolo="Nessun iscritto" />
      ) : (
        <ul className="elenco">
          {righe.map((r) => {
            const mancanti = r.requisiti.filter((q) => q.bloccante && !q.soddisfatto);
            return (
              <li key={r.id}>
                <span className="principale">
                  <Link href={`/edizioni/${edizione.id}/allievi/${r.id}`}>{r.nome}</Link>
                  <small>
                    {r.attestato
                      ? `${r.attestato}, emesso il ${data(r.emesso_il!)}`
                      : mancanti.length === 0
                        ? "Ha tutti i requisiti"
                        : `Manca: ${mancanti.map((m) => `${m.nome.toLowerCase()} (${m.dettaglio})`).join("; ")}`}
                  </small>
                </span>
                {r.attestato ? (
                  <>
                    <Stato stato="completata" testo="Emesso" />
                    <Link className="pulsante secondario piccolo" href={`/attestati/${r.attestato}`}>
                      Apri
                    </Link>
                    {admin && (
                      <details>
                        <summary style={{ cursor: "pointer" }}>Revoca</summary>
                        <div style={{ marginTop: ".5rem" }}>
                          <Modulo azione={revoca} invio="Revoca attestato" stile="pericolo piccolo" valori={{ attestatoId: r.attestato }} conferma={`Revocare l'attestato di ${r.nome}? Chi lo verifica lo vedrà non valido.`}>
                            <Campo nome="Motivo">
                              <input name="motivo" minLength={5} maxLength={500} required />
                            </Campo>
                          </Modulo>
                        </div>
                      </details>
                    )}
                  </>
                ) : mancanti.length === 0 ? (
                  admin && daCompilare.length > 0 ? (
                    <details>
                      <summary style={{ cursor: "pointer" }}>Emetti attestato</summary>
                      <div style={{ marginTop: ".5rem" }}>
                        <Modulo azione={emetti} stile="piccolo" invio="Emetti attestato" valori={{ edizioneId: edizione.id, allievoId: r.id }}>
                          {daCompilare.map((c) => (
                            <Campo key={c.chiave} nome={c.obbligatorio ? c.etichetta : `${c.etichetta} (facoltativo)`}>
                              <input name={`campo-${c.chiave}`} defaultValue={c.valore} maxLength={300} required={c.obbligatorio} />
                            </Campo>
                          ))}
                        </Modulo>
                      </div>
                    </details>
                  ) : admin ? (
                    <Modulo azione={emetti} compatto stile="piccolo" invio="Emetti attestato" valori={{ edizioneId: edizione.id, allievoId: r.id }} />
                  ) : (
                    <Stato stato="attiva" testo="Pronto" />
                  )
                ) : (
                  <Stato stato="da_iniziare" testo="Non ancora" />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {revocati.length > 0 && (
        <details className="apribile" style={{ marginTop: "1rem" }}>
          <summary>Attestati revocati ({revocati.length})</summary>
          <ul>
            {revocati.map((r) => (
              <li key={r.id}>
                <Link href={`/attestati/${r.id}`}>{r.id}</Link>, {r.nome}: revocato il {data(r.revocato_il)}, {r.motivo_revoca}
              </li>
            ))}
          </ul>
        </details>
      )}

      <h2>Gradimento</h2>
      {gradimento.medie === null ? (
        <p>
          Questionari compilati: {gradimento.risposte}. I risultati compaiono da 3 in su, per non far riconoscere chi ha risposto.
        </p>
      ) : (
        <>
          <p className="nota">Media da 1 a 5 su {gradimento.risposte} questionari anonimi.</p>
          <Tabella nome="Risultati del gradimento">
            <thead>
              <tr>
                <th>Area</th>
                <th>Domanda</th>
                <th className="numero">Media</th>
              </tr>
            </thead>
            <tbody>
              {gradimento.medie.map((m) => (
                <tr key={m.id}>
                  <td>{m.area}</td>
                  <td>{m.testo}</td>
                  <td className="numero">{m.media.toLocaleString("it-IT", { minimumFractionDigits: 1 })}</td>
                </tr>
              ))}
            </tbody>
          </Tabella>
          {gradimento.commenti.length > 0 && (
            <details className="apribile" style={{ marginTop: "1rem" }}>
              <summary>Commenti ({gradimento.commenti.length})</summary>
              <ul>
                {gradimento.commenti.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
