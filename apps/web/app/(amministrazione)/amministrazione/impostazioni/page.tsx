import type { Metadata } from "next";
import Modulo from "@/components/Modulo";
import { Campo, Spunta, Titolo } from "@/components/Pagina";
import { getDb, leggiImpostazioni } from "@/lib/dominio";
import { richiediRuolo } from "@/lib/sessione";
import { statoStripe } from "@/lib/vendite";
import { avvisoPerTutti, salvaCatalogo, salvaEnte } from "../azioni";

export const metadata: Metadata = { title: "Impostazioni" };

export default async function Impostazioni() {
  await richiediRuolo("amministratore");
  const { ente, privacy, condizioni, vendite, condizioniVendita } = await leggiImpostazioni(await getDb());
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
