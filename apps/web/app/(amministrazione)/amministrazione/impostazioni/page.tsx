import type { Metadata } from "next";
import Modulo from "@/components/Modulo";
import { Campo, Spunta, Titolo } from "@/components/Pagina";
import { getDb, leggiConfigPosta, leggiImpostazioni, riepilogoPosta, statoBackup } from "@/lib/dominio";
import { dataOra } from "@/lib/formato";
import { leggiOrigineScorm } from "@/lib/origine-scorm";
import { richiediRuolo } from "@/lib/sessione";
import { statoStripe } from "@/lib/vendite";
import { avvisoPerTutti, salvaCatalogo, salvaEnte } from "../azioni";

export const metadata: Metadata = { title: "Impostazioni" };

const TIPI_POSTA = { invito: "link di accesso", conferma_email: "conferma dell'indirizzo", notifica: "notifica", sollecito: "promemoria" };

export default async function Impostazioni() {
  await richiediRuolo("amministratore");
  const db = await getDb();
  const [{ ente, privacy, condizioni, vendite, condizioniVendita }, posta, backup] = await Promise.all([leggiImpostazioni(db), riepilogoPosta(db), statoBackup(db)]);
  const configPosta = leggiConfigPosta();
  return (
    <>
      <Titolo titolo="Impostazioni" sotto="I dati dell'ente compaiono sugli attestati e nei fascicoli." />
      <div className="pila">
        <Modulo azione={salvaEnte} invio="Salva impostazioni">
          <section className="scheda">
            <h2>Ente di formazione</h2>
            <div className="campi">
              <Campo nome="Nome">
                <input name="nome" defaultValue={ente.nome} required />
              </Campo>
              <Campo nome="Codice fiscale o partita IVA">
                <input name="codiceFiscale" defaultValue={ente.codiceFiscale} />
              </Campo>
              <Campo nome="Sede" aiuto="È anche il luogo di rilascio degli attestati.">
                <input name="sede" defaultValue={ente.sede} />
              </Campo>
              <Campo nome="Legale rappresentante" aiuto="Firma gli attestati.">
                <input name="legaleRappresentante" defaultValue={ente.legaleRappresentante} />
              </Campo>
              <Campo nome="Email">
                <input type="email" name="email" defaultValue={ente.email} />
              </Campo>
              <Campo nome="Telefono">
                <input name="telefono" defaultValue={ente.telefono} />
              </Campo>
            </div>
          </section>
          <section className="scheda">
            <h2>Documenti per gli allievi</h2>
            <p className="messaggio avviso">Cambiare un testo crea una nuova versione: al prossimo accesso ogni allievo dovrà accettarla. Falli controllare a chi segue la privacy dell&apos;ente.</p>
            <br />
            <div className="pila">
              <Campo nome={`Informativa sulla privacy (versione ${privacy.versione})`}>
                <textarea name="privacy" rows={10} defaultValue={privacy.testo} required />
              </Campo>
              <Campo nome={`Condizioni d'uso (versione ${condizioni.versione})`}>
                <textarea name="condizioni" rows={8} defaultValue={condizioni.testo} required />
              </Campo>
            </div>
          </section>
        </Modulo>
        <section className="scheda">
          <h2>Catalogo e vendite</h2>
          <p className="nota">Prezzo e posti si scelgono in ogni edizione, sotto Impostazioni → Iscrizioni online.</p>
          <p className="nota">Pagamento con carta: {statoStripe()}</p>
          <br />
          <Modulo azione={salvaCatalogo} invio="Salva catalogo e vendite">
            <Spunta nome="registrazioneAperta" testo="Chiunque può crearsi un account da allievo" aiuto="Se è spenta, gli account li crea la segreteria." attiva={vendite.registrazioneAperta} />
            <div className="campi">
              <Campo nome="Intestatario del conto">
                <input name="intestatarioConto" defaultValue={vendite.intestatarioConto} maxLength={200} />
              </Campo>
              <Campo nome="IBAN" aiuto="Vuoto = il bonifico non viene proposto.">
                <input name="iban" defaultValue={vendite.iban} maxLength={50} autoComplete="off" />
              </Campo>
              <Campo nome="Giorni per pagare" aiuto="Fino ad allora il posto resta riservato.">
                <input type="number" name="giorniPagamento" min={1} max={60} defaultValue={vendite.giorniPagamento} required />
              </Campo>
              <Campo nome="Nota sui prezzi" aiuto="Ad esempio il regime IVA.">
                <input name="notaPrezzi" defaultValue={vendite.notaPrezzi} maxLength={300} />
              </Campo>
            </div>
            <Campo nome={`Condizioni di vendita (versione ${condizioniVendita.versione})`} aiuto="Ogni ordine conserva il testo accettato. Falle controllare a un legale: con i consumatori valgono obblighi precisi, come il recesso.">
              <textarea name="condizioniVendita" rows={8} defaultValue={condizioniVendita.testo} required />
            </Campo>
          </Modulo>
        </section>
        <section className="scheda">
          <h2>Pacchetti SCORM</h2>
          <p>Il contenuto dei pacchetti gira {leggiOrigineScorm().stato}</p>
        </section>
        <section className="scheda">
          <h2>Email</h2>
          <p>Invio di email: {configPosta.stato}</p>
          {configPosta.config && (
            <>
              <p className="nota">
                Negli ultimi 7 giorni {posta.inviate} spedite; in coda {posta.inCoda}. Le spedisce ogni minuto il servizio in background: se la coda non si svuota, controlla che sia acceso e che abbia
                AULA_SMTP_URL.
              </p>
              {posta.scartate.length > 0 && (
                <>
                  <h3>Non consegnate</h3>
                  <ul>
                    {posta.scartate.map((s) => (
                      <li key={s.id}>
                        {dataOra(s.quando)} · {s.utenteId} · {TIPI_POSTA[s.tipo]}: {s.motivo}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </section>
        <section className="scheda">
          <h2>Backup</h2>
          {backup.ultimo ? (
            <>
              <p>
                Ultimo backup: {dataOra(backup.ultimo.quando)}, {backup.ultimo.esito}
                {backup.ultimo.mancanti > 0 && `. Mancano ${backup.ultimo.mancanti} file citati dal database: i nomi sono nel Registro attività, cercando «backup»`}
                {backup.ultimo.errore && `. Errore: ${backup.ultimo.errore}`}
              </p>
              <p className="nota">Ultimo completo: {backup.riuscitoIl ? dataOra(backup.riuscitoIl) : "mai"}.</p>
            </>
          ) : (
            <p>Non risulta nessun backup.</p>
          )}
          {backup.inRitardo && <p className="messaggio avviso">Da più di un giorno manca un backup completo: controlla che il servizio in background sia acceso.</p>}
        </section>
        <section className="scheda">
          <h2>Avviso per tutti</h2>
          <Modulo azione={avvisoPerTutti} invio="Pubblica avviso" stile="secondario" svuota>
            <Campo nome="Titolo">
              <input name="titolo" maxLength={200} required />
            </Campo>
            <Campo nome="Testo">
              <textarea name="testo" maxLength={5000} required />
            </Campo>
          </Modulo>
        </section>
      </div>
    </>
  );
}
