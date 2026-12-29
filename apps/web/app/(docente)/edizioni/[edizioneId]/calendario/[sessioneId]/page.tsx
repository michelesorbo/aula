import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Stato, Titolo } from "@/components/Pagina";
import { getDb } from "@/lib/dominio";
import { dataIso, giornoEsteso, ora, oraIso } from "@/lib/formato";
import { ingressoAperto, trovaSessioneLive } from "@/lib/letture";
import { richiediEdizione } from "@/lib/permessi";
import { appello, chiudiSessione, eliminaSessione, modificaSessione } from "../../../azioni";
import CampiSessione from "../CampiSessione";

export const metadata: Metadata = { title: "Lezione e presenze" };

const ORIGINI: Record<string, string> = { bbb: "rilevato da BigBlueButton", registro: "appello del docente", "chiusura-sessione": "chiusura della lezione" };

export default async function GestioneLezione({ params }: { params: Promise<{ edizioneId: string; sessioneId: string }> }) {
  const { edizioneId, sessioneId } = await params;
  const { sessione, edizione, gestisce } = await richiediEdizione(edizioneId);
  const s = await trovaSessioneLive(sessione, sessioneId);
  if (!s || s.edizione_id !== edizione.id) notFound();
  const db = await getDb();
  const [iscritti, presenze] = await Promise.all([
    db.query<{ id: string; nome: string }>("SELECT a.id, a.nome FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id WHERE i.edizione_id = $1 ORDER BY a.nome", [edizione.id]),
    db.query<{ utente_esterno_id: string; nome: string | null; tipo: string; avvenuto_il: Date; origine: string }>(
      `SELECT p.utente_esterno_id, coalesce(a.nome, d.nome) AS nome, p.tipo, p.avvenuto_il, p.origine FROM presenze_live p
         LEFT JOIN allievi a ON a.id = p.utente_esterno_id LEFT JOIN docenti d ON d.id = p.utente_esterno_id
        WHERE p.sessione_live_id = $1 ORDER BY p.avvenuto_il, p.id`,
      [s.id],
    ),
  ]);
  const adesso = new Date();
  const iniziata = s.inizio_previsto <= adesso;
  const finita = s.fine_prevista <= adesso || s.chiusa_il !== null;
  const senzaPresenze = iscritti.filter((a) => !presenze.some((p) => p.utente_esterno_id === a.id));
  const fine = s.chiusa_il && s.chiusa_il < s.fine_prevista ? s.chiusa_il : s.fine_prevista;

  return (
    <>
      <Titolo
        titolo={s.titolo}
        sotto={`${giornoEsteso(s.inizio_previsto)}, ${ora(s.inizio_previsto)}–${ora(s.fine_prevista)} · ${s.modalita === "presenza" ? `in presenza${s.luogo ? `, ${s.luogo}` : ""}` : `in videoconferenza su ${s.piattaforma}`}`}
        briciole={[
          ["Edizioni", "/edizioni"],
          [edizione.corso, `/edizioni/${edizione.id}`],
          ["Calendario", `/edizioni/${edizione.id}/calendario`],
        ]}
      >
        {s.chiusa_il && <Stato stato="conclusa" testo="Conclusa" />}
        {ingressoAperto(s) && (
          <Link className="pulsante" href={`/live/${s.id}`} prefetch={false} target="_blank">
            Entra in aula
          </Link>
        )}
      </Titolo>

      <div className="pila">
        {gestisce && iniziata && !s.chiusa_il && (
          <section className="scheda">
            <h2>Chiudi la lezione</h2>
            <p>Chi risulta ancora collegato riceve l&apos;uscita all&apos;ora di chiusura. Senza chiusura, la frequenza resta incompleta.</p>
            <Modulo azione={chiudiSessione} invio="Chiudi la lezione" valori={{ sessioneId: s.id }} conferma="Chiudere la lezione? Non si può riaprire." />
          </section>
        )}

        {gestisce && finita && senzaPresenze.length > 0 && (
          <section className="scheda">
            <h2>Appello</h2>
            <p>
              Segna chi c&apos;era, se la piattaforma non l&apos;ha già rilevato. Nel registro resta scritto che le presenze le hai inserite tu.{" "}
              <strong>Dopo l&apos;invio non si possono modificare.</strong>
            </p>
            <Modulo azione={appello} invio="Registra le presenze" valori={{ sessioneId: s.id, data: dataIso(s.inizio_previsto) }} conferma="Registrare le presenze? Non si potranno modificare.">
              <div className="tabella">
                <table>
                  <thead>
                    <tr>
                      <th>Presente</th>
                      <th>Entrata</th>
                      <th>Uscita</th>
                    </tr>
                  </thead>
                  <tbody>
                    {senzaPresenze.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <label className="spunta">
                            <input type="checkbox" name={`presente-${a.id}`} />
                            <span>{a.nome}</span>
                          </label>
                        </td>
                        <td>
                          <input type="time" name={`ingresso-${a.id}`} aria-label={`Entrata di ${a.nome}`} defaultValue={oraIso(s.inizio_previsto)} />
                        </td>
                        <td>
                          <input type="time" name={`uscita-${a.id}`} aria-label={`Uscita di ${a.nome}`} defaultValue={oraIso(fine)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Modulo>
          </section>
        )}

        <section>
          <h2>Presenze registrate</h2>
          {presenze.length === 0 ? (
            <p>Nessuna presenza registrata.</p>
          ) : (
            <div className="tabella">
              <table>
                <thead>
                  <tr>
                    <th>Persona</th>
                    <th>Evento</th>
                    <th>Ora</th>
                    <th>Origine</th>
                  </tr>
                </thead>
                <tbody>
                  {presenze.map((p, i) => (
                    <tr key={i}>
                      <td>{p.nome ?? p.utente_esterno_id}</td>
                      <td>{p.tipo === "ingresso" ? "Entrata" : "Uscita"}</td>
                      <td>{ora(p.avvenuto_il)}</td>
                      <td className="nota">{ORIGINI[p.origine] ?? p.origine}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {gestisce && !s.chiusa_il && presenze.length === 0 && (
          <section className="scheda">
            <h2>Modifica</h2>
            <Modulo azione={modificaSessione} invio="Salva" valori={{ sessioneId: s.id }}>
              <CampiSessione s={s} />
            </Modulo>
            <br />
            <Modulo azione={eliminaSessione} compatto stile="pericolo piccolo" invio="Elimina la lezione" valori={{ sessioneId: s.id }} conferma={`Eliminare "${s.titolo}" dal calendario?`} />
          </section>
        )}
      </div>
    </>
  );
}
