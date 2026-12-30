import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Titolo, Vuoto } from "@/components/Pagina";
import { calcolaIva, compilaTesto, getDb, iniziaPrimaDelTermine, leggiCorso, leggiImpostazioni, leggiOfferta, ordineAperto } from "@/lib/dominio";
import { data, euro, MODALITA_CORSO } from "@/lib/formato";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { leggiSessione, richiediRuolo } from "@/lib/sessione";
import { configStripe, metodiPagamento, ritornoSicuro } from "@/lib/vendite";
import { ordina } from "../../../ordini/azioni";
import DatiAcquisto from "./DatiAcquisto";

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
  const [iscrizione, aperto, impostazioni, [anagrafica], corso] = await Promise.all([
    iscrizioneAlCorso(sessione.id, offerta.corso_id),
    ordineAperto(sessione.id, offerta.corso_id, db),
    leggiImpostazioni(db),
    db.query<{ codice_fiscale: string | null }>("SELECT codice_fiscale FROM allievi WHERE id = $1", [sessione.id]),
    leggiCorso(offerta.corso_id, db),
  ]);
  const { ente, vendite, condizioniVendita, recesso } = impostazioni;
  if (aperto) redirect(`/ordini/${aperto.id}`);
  // Gratis, già iscritto, posti finiti o iscrizioni non ancora aperte: lo spiega la scheda del corso.
  if ((iscrizione && iscrizione.stato !== "conclusa") || offerta.prezzo_centesimi === 0 || offerta.posti_liberi === 0 || !offerta.aperta) redirect(`/catalogo/${offerta.corso_id}`);
  // Senza il trattamento IVA il prezzo non è completo: la segreteria lo vede nelle impostazioni dell'edizione.
  const metodi = offerta.iva === "da_decidere" ? [] : metodiPagamento(impostazioni);
  const iva = offerta.iva === "da_decidere" ? null : calcolaIva(offerta.prezzo_centesimi, offerta.iva);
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
          valori={{ edizioneId: offerta.id, importoVisto: String(offerta.prezzo_centesimi), condizioniViste: String(condizioniVendita.versione), recessoVisto: String(recesso.versione) }}
        >
          <section className="scheda">
            <h2>{offerta.corso}</h2>
            <dl>
              <dt>Quando</dt>
              <dd>
                {offerta.stato === "attiva" ? "Subito" : `Dal ${data(offerta.data_inizio)}`}, fino al {data(offerta.data_fine)}
              </dd>
              <dt>Cosa comprende</dt>
              <dd>
                {corso!.ore_totali} ore, {MODALITA_CORSO[corso!.modalita]!.toLowerCase()} (<Link href={`/catalogo/${offerta.corso_id}`}>programma</Link>)
              </dd>
              <dt>Vende</dt>
              <dd>
                {ente.nome}
                <small style={{ display: "block" }}>{[ente.sede, ente.codiceFiscale && `CF/P. IVA ${ente.codiceFiscale}`, ente.telefono && `tel. ${ente.telefono}`, ente.email].filter(Boolean).join(" · ")}</small>
              </dd>
              <dt>Totale</dt>
              <dd>
                <strong className="prezzo">{euro(offerta.prezzo_centesimi)}</strong>
                <small style={{ display: "block" }}>
                  {iva!.regime === "ordinaria" ? `IVA ${iva!.aliquota}% compresa: ${euro(iva!.imposta_centesimi)}` : "Esente IVA. Nessun altro costo."}
                </small>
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

          <DatiAcquisto
            nome={sessione.nome}
            codiceFiscale={anagrafica?.codice_fiscale ?? ""}
            condizioni={condizioniVendita.testo}
            recesso={compilaTesto(recesso.testo, ente)}
            iniziaSubito={iniziaPrimaDelTermine(offerta, new Date())}
          />
        </Modulo>
      )}
    </>
  );
}
