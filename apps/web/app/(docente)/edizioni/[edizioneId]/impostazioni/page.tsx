import type { Metadata } from "next";
import Link from "next/link";
import Modulo from "@/components/Modulo";
import { Campo } from "@/components/Pagina";
import { getDb, leggiCorso, leggiImpostazioni, leggiIscrizioneOnline, mancanzeVendita, MASSIMO_PARTECIPANTI, normaEsenzione } from "@/lib/dominio";
import { dataIso } from "@/lib/formato";
import { richiediGestioneEdizione } from "@/lib/permessi";
import { metodiPagamento } from "@/lib/vendite";
import { iscriviAllievi, salvaEdizione, salvaIscrizioni, togliIscrizione } from "../../azioni";
import Intestazione from "../Intestazione";

export const metadata: Metadata = { title: "Impostazioni dell'edizione" };

const ORIGINI: Record<string, string> = { segreteria: "", autonoma: " · iscrizione dal catalogo", pagamento: " · iscrizione pagata" };

export default async function ImpostazioniEdizione({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione } = await richiediGestioneEdizione((await params).edizioneId, "amministratore");
  const db = await getDb();
  const [docenti, iscritti, liberi, online, corso, impostazioni] = await Promise.all([
    db.query<{ id: string; nome: string }>("SELECT d.id, d.nome FROM docenti d JOIN utenti u ON u.id = d.id WHERE u.stato = 'attivo' OR d.id = $1 ORDER BY d.nome", [edizione.docente_id]),
    db.query<{ id: string; nome: string; origine: string; chiusa: boolean }>("SELECT a.id, a.nome, i.origine, i.chiusa_il IS NOT NULL AS chiusa FROM iscrizioni i JOIN allievi a ON a.id = i.allievo_id WHERE i.edizione_id = $1 ORDER BY a.nome", [edizione.id]),
    db.query<{ id: string; nome: string; email: string }>(
      `SELECT a.id, a.nome, u.email FROM allievi a JOIN utenti u ON u.id = a.id
        WHERE u.stato = 'attivo' AND NOT EXISTS (SELECT 1 FROM iscrizioni i WHERE i.edizione_id = $1 AND i.allievo_id = a.id AND i.chiusa_il IS NULL) ORDER BY a.nome LIMIT 1000`,
      [edizione.id],
    ),
    leggiIscrizioneOnline(edizione.id, db),
    leggiCorso(edizione.corso_id, db),
    leggiImpostazioni(db),
  ]);
  const { iscrizione, prezzo_centesimi, iva, iscrizioni_dal, iscrizioni_al, posti_massimi } = online!;
  const autonoma = iscrizione === "autonoma";
  const avvisi = [
    autonoma && corso!.stato !== "pubblicato" && "Il corso non è pubblicato: nel catalogo non compare.",
    autonoma && edizione.stato === "conclusa" && "L'edizione è conclusa: nel catalogo non compare.",
    autonoma && prezzo_centesimi > 0 && iva === "da_decidere" && "Manca il trattamento IVA: finché non lo scegli non si può ordinare.",
    ...(autonoma && prezzo_centesimi > 0 ? mancanzeVendita(impostazioni).map((m) => `${m} Si sistema in Impostazioni.`) : []),
    autonoma && prezzo_centesimi > 0 && mancanzeVendita(impostazioni).length === 0 && metodiPagamento(impostazioni).length === 0 && "Nessun modo di pagare: aggiungi l'IBAN in Impostazioni.",
    prezzo_centesimi > 0 && edizione.tipo === "finanziato" && "Il corso è finanziato: controlla che si possa chiedere una quota a chi partecipa.",
  ].filter((a): a is string => typeof a === "string");
  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo} />
      {iscritti.length > MASSIMO_PARTECIPANTI && edizione.modalita !== "e-learning" && (
        <p className="messaggio avviso" style={{ marginBottom: "1rem" }}>
          Gli iscritti sono {iscritti.length}. Per i corsi sulla sicurezza in aula o in videoconferenza il massimo è {MASSIMO_PARTECIPANTI}.
        </p>
      )}
      <div className="griglia" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 21rem), 1fr))", alignItems: "start" }}>
        <section className="scheda">
          <h2>Date e docente</h2>
          <Modulo azione={salvaEdizione} invio="Salva" valori={{ edizioneId: edizione.id }}>
            <Campo nome="Docente">
              <select name="docenteId" defaultValue={edizione.docente_id}>
                {docenti.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <div className="campi">
              <Campo nome="Inizio">
                <input type="date" name="dataInizio" defaultValue={edizione.data_inizio} required />
              </Campo>
              <Campo nome="Fine">
                <input type="date" name="dataFine" defaultValue={edizione.data_fine} required />
              </Campo>
            </div>
            <Campo nome="Stato" aiuto="Gli allievi studiano solo nelle edizioni in corso. Nelle concluse possono rileggere.">
              <select name="stato" defaultValue={edizione.stato}>
                <option value="pianificata">Pianificata</option>
                <option value="attiva">In corso</option>
                <option value="conclusa">Conclusa</option>
              </select>
            </Campo>
          </Modulo>
        </section>

        <section className="scheda">
          <h2>Iscrizioni online</h2>
          {avvisi.length > 0 && (
            <ul className="avvisi">
              {avvisi.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <Modulo azione={salvaIscrizioni} invio="Salva" valori={{ edizioneId: edizione.id }}>
            <Campo nome="Chi iscrive">
              <select name="iscrizione" defaultValue={iscrizione}>
                <option value="segreteria">Solo la segreteria</option>
                <option value="autonoma">Anche gli allievi, dal catalogo</option>
              </select>
            </Campo>
            <div className="campi">
              <Campo nome="Prezzo finale in euro" aiuto="IVA compresa. 0 = gratuito. Vale per i prossimi ordini.">
                <input name="prezzo" inputMode="decimal" defaultValue={(prezzo_centesimi / 100).toFixed(prezzo_centesimi % 100 === 0 ? 0 : 2).replace(".", ",")} />
              </Campo>
              <Campo nome="IVA" aiuto="Si decide corso per corso con il commercialista.">
                <select name="iva" defaultValue={iva}>
                  <option value="da_decidere">Da decidere</option>
                  <option value="ordinaria">22%, compresa nel prezzo</option>
                  <option value="esente">Esente: {normaEsenzione(dataIso(new Date()))}</option>
                </select>
              </Campo>
              <Campo nome="Posti" aiuto="Vuoto = senza limite.">
                <input type="number" name="posti" min={1} defaultValue={posti_massimi ?? ""} />
              </Campo>
              <Campo nome="Apertura" aiuto="Vuoto = subito.">
                <input type="date" name="dal" defaultValue={iscrizioni_dal ?? ""} />
              </Campo>
              <Campo nome="Chiusura" aiuto="Vuoto = fino alla fine.">
                <input type="date" name="al" defaultValue={iscrizioni_al ?? ""} />
              </Campo>
            </div>
          </Modulo>
          {autonoma && corso!.stato === "pubblicato" && edizione.stato !== "conclusa" && (
            <p>
              <Link href={`/catalogo/${edizione.corso_id}`}>Vedi nel catalogo</Link>
            </p>
          )}
        </section>

        <section className="scheda">
          <h2>Iscrivi allievi</h2>
          {liberi.length === 0 ? (
            <p>
              Non ci sono altri allievi attivi. <Link href="/amministrazione/utenti/nuovo?ruolo=allievo">Creane uno</Link> o <Link href="/amministrazione/importa">importali da CSV</Link>.
            </p>
          ) : (
            <Modulo azione={iscriviAllievi} invio="Iscrivi" valori={{ edizioneId: edizione.id }}>
              <fieldset className="pila" style={{ gap: ".6rem", maxHeight: "18rem", overflowY: "auto" }}>
                <legend>Allievi</legend>
                {liberi.map((a) => (
                  <label key={a.id} className="spunta">
                    <input type="checkbox" name="allievi" value={a.id} />
                    <span>
                      {a.nome}
                      <small>{a.email}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
            </Modulo>
          )}
        </section>

        <section>
          <h2 style={{ marginTop: 0 }}>Iscritti ({iscritti.length})</h2>
          {iscritti.length > 0 && (
            <ul className="elenco">
              {iscritti.map((a) => (
                <li key={a.id}>
                  <span className="principale">
                    <Link href={`/edizioni/${edizione.id}/allievi/${a.id}`}>{a.nome}</Link>
                    <small>
                      {a.id}
                      {ORIGINI[a.origine]}
                      {a.chiusa && " · recesso, accesso chiuso"}
                    </small>
                  </span>
                  <Modulo
                    azione={togliIscrizione}
                    compatto
                    stile="sottile piccolo"
                    invio="Annulla iscrizione"
                    valori={{ edizioneId: edizione.id, allievoId: a.id }}
                    conferma={`Annullare l'iscrizione di ${a.nome}?`}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
