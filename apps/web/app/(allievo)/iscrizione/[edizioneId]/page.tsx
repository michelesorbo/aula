import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo, Spunta, Titolo, Vuoto } from "@/components/Pagina";
import { getDb, leggiImpostazioni, leggiOfferta, ordineAperto } from "@/lib/dominio";
import { data, euro } from "@/lib/formato";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { leggiSessione, richiediRuolo } from "@/lib/sessione";
import { configStripe, metodiPagamento, ritornoSicuro } from "@/lib/vendite";
import { ordina } from "../../../ordini/azioni";

export const metadata: Metadata = { title: "Iscrizione al corso" };

export default async function Iscrizione({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { edizioneId } = await params;
  // Chi arriva da un link senza essere entrato torna qui dopo l'accesso.
  if (!(await leggiSessione())) redirect(`/accesso?torna=${encodeURIComponent(ritornoSicuro(`/iscrizione/${edizioneId}`))}`);
  const sessione = await richiediRuolo("allievo");
  const db = await getDb();
  const offerta = await leggiOfferta(edizioneId, db);
  if (!offerta) {
    return (
      <Vuoto titolo="Iscrizioni chiuse" azione={<Link href="/catalogo">Torna al catalogo</Link>}>
        A questa edizione non ci si può più iscrivere.
      </Vuoto>
    );
  }
  const [iscrizione, aperto, { vendite, condizioniVendita }, [anagrafica]] = await Promise.all([
    iscrizioneAlCorso(sessione.id, offerta.corso_id),
    ordineAperto(sessione.id, offerta.corso_id, db),
    leggiImpostazioni(db),
    db.query<{ codice_fiscale: string | null }>("SELECT codice_fiscale FROM allievi WHERE id = $1", [sessione.id]),
  ]);
  if (aperto) redirect(`/ordini/${aperto.id}`);
  // Gratis, già iscritto, posti finiti o iscrizioni non ancora aperte: lo spiega la scheda del corso.
  if ((iscrizione && iscrizione.stato !== "conclusa") || offerta.prezzo_centesimi === 0 || offerta.posti_liberi === 0 || !offerta.aperta) redirect(`/catalogo/${offerta.corso_id}`);
  const metodi = metodiPagamento(vendite);
  const stripe = configStripe();

  return (
    <>
      <Titolo titolo="Iscrizione al corso" briciole={[["Catalogo", "/catalogo"], [offerta.corso, `/catalogo/${offerta.corso_id}`]]} />
      {metodi.length === 0 ? (
        <Vuoto titolo="Pagamenti non ancora attivi">Scrivi alla segreteria per iscriverti a questo corso.</Vuoto>
      ) : (
        <Modulo
          azione={ordina}
          invio="Ordina con obbligo di pagare"
          valori={{ edizioneId: offerta.id, importoVisto: String(offerta.prezzo_centesimi), condizioniViste: String(condizioniVendita.versione) }}
        >
          <section className="scheda">
            <h2>{offerta.corso}</h2>
            <dl>
              <dt>Quando</dt>
              <dd>
                {offerta.stato === "attiva" ? "Subito" : `Dal ${data(offerta.data_inizio)}`}, fino al {data(offerta.data_fine)}
              </dd>
              <dt>Totale</dt>
              <dd>
                <strong className="prezzo">{euro(offerta.prezzo_centesimi)}</strong>
              </dd>
            </dl>
            {vendite.notaPrezzi && <p className="nota">{vendite.notaPrezzi}</p>}
          </section>

          <section className="scheda">
            <h2>Come vuoi pagare</h2>
            <fieldset className="piano opzioni">
              <legend className="solo-lettori">Metodo di pagamento</legend>
              {metodi.map((m, i) => (
                <label key={m} className="opzione">
                  <input type="radio" name="metodo" value={m} defaultChecked={i === 0} required />
                  <span className="principale">
                    <strong>{m === "bonifico" ? "Bonifico bancario" : stripe ? "Carta, con Stripe" : "Pagamento online (simulato)"}</strong>
                    <small>
                      {m === "online"
                        ? stripe
                          ? `Paghi sulla pagina sicura di Stripe e sei iscritto subito.${stripe.prova ? " Ambiente di prova: nessun addebito." : ""}`
                          : "Solo per la demo: nessuna carta, nessun addebito. Sei iscritto subito."
                        : `Hai ${vendite.giorniPagamento} giorni: il posto resta tuo. Il corso si apre quando la segreteria registra l'incasso.`}
                    </small>
                  </span>
                </label>
              ))}
            </fieldset>
          </section>

          <section className="scheda">
            <h2>Dati per la fattura</h2>
            <div className="campi">
              <Campo nome="Intestatario" aiuto="Tu o la tua azienda.">
                <input name="intestatario" defaultValue={sessione.nome} autoComplete="billing name" maxLength={200} required />
              </Campo>
              <Campo nome="Codice fiscale o partita IVA">
                <input name="codiceFiscale" defaultValue={anagrafica?.codice_fiscale ?? ""} autoComplete="off" maxLength={20} required />
              </Campo>
              <Campo nome="Indirizzo" aiuto="Via, numero, CAP e città.">
                <input name="indirizzo" autoComplete="billing street-address" maxLength={300} required />
              </Campo>
              <Campo nome="PEC o codice destinatario" aiuto="Facoltativo: serve alle aziende.">
                <input name="recapito" autoComplete="off" maxLength={200} />
              </Campo>
            </div>
          </section>

          <details className="apribile">
            <summary>Condizioni di vendita</summary>
            <p style={{ whiteSpace: "pre-wrap" }}>{condizioniVendita.testo}</p>
          </details>
          <Spunta nome="accetto" testo="Ho letto e accetto le condizioni di vendita" />
        </Modulo>
      )}
    </>
  );
}
