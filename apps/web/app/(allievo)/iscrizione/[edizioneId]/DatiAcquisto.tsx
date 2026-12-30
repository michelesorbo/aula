"use client";

// Dati per la fattura e consensi dell'ordine. Cambiano se si compra per sé o per
// un'azienda: il diritto di recesso vale solo per chi compra come persona.
import { useState } from "react";
import { Campo, Spunta } from "@/components/Pagina";

type Props = { nome: string; codiceFiscale: string; condizioni: string; recesso: string; iniziaSubito: boolean };

export default function DatiAcquisto({ nome, codiceFiscale, condizioni, recesso, iniziaSubito }: Props) {
  const [azienda, setAzienda] = useState(false);
  return (
    <>
      <section className="scheda">
        <h2>Dati per la fattura</h2>
        <fieldset className="piano opzioni" style={{ marginBottom: "1rem" }}>
          <legend className="solo-lettori">Chi compra</legend>
          <label className="opzione">
            <input type="radio" name="tipoCliente" value="persona" checked={!azienda} onChange={() => setAzienda(false)} />
            <span className="principale">
              <strong>Compro per me</strong>
              <small>La fattura è intestata a una persona.</small>
            </span>
          </label>
          <label className="opzione">
            <input type="radio" name="tipoCliente" value="azienda" checked={azienda} onChange={() => setAzienda(true)} />
            <span className="principale">
              <strong>Compra un&apos;azienda, un professionista o un ente</strong>
              <small>Serve la partita IVA o il codice fiscale dell&apos;ente.</small>
            </span>
          </label>
        </fieldset>
        <div className="campi">
          <Campo nome={azienda ? "Ragione sociale" : "Nome e cognome"} largo>
            <input key={String(azienda)} name="intestatario" defaultValue={azienda ? "" : nome} autoComplete={azienda ? "billing organization" : "billing name"} maxLength={200} required />
          </Campo>
          {azienda && (
            <Campo nome="Partita IVA" aiuto="11 cifre. Se l'ente non ce l'ha, lascia vuoto.">
              <input name="partitaIva" inputMode="numeric" autoComplete="off" maxLength={20} />
            </Campo>
          )}
          <Campo nome="Codice fiscale" aiuto={azienda ? "Se è diverso dalla partita IVA." : "16 caratteri."}>
            <input key={String(azienda)} name="codiceFiscale" defaultValue={azienda ? "" : codiceFiscale} autoComplete="off" maxLength={20} required={!azienda} />
          </Campo>
          <Campo nome="Via e numero civico" largo>
            <input name="indirizzo" autoComplete="billing street-address" maxLength={200} required />
          </Campo>
          <Campo nome="CAP">
            <input name="cap" inputMode="numeric" autoComplete="billing postal-code" pattern="[0-9]{5}" title="5 cifre" maxLength={5} required />
          </Campo>
          <Campo nome="Comune">
            <input name="comune" autoComplete="billing address-level2" maxLength={100} required />
          </Campo>
          <Campo nome="Provincia" aiuto="La sigla, ad esempio TO.">
            <input name="provincia" autoComplete="billing address-level1" pattern="[A-Za-z]{2}" title="2 lettere" maxLength={2} required />
          </Campo>
          <Campo nome="PEC o codice destinatario" aiuto={azienda ? "Dove ricevere la fattura elettronica." : "Facoltativo. Trovi comunque la fattura elettronica nella tua area riservata dell'Agenzia delle Entrate."} largo>
            <input name="recapito" autoComplete="off" maxLength={200} />
          </Campo>
        </div>
      </section>

      {!azienda && (
        <section className="scheda">
          <h2>Se cambi idea</h2>
          <p>Hai 14 giorni dall&apos;ordine per recedere, senza dare spiegazioni: apri l&apos;ordine e premi &quot;Recedere dal contratto qui&quot;.</p>
          {iniziaSubito && <p>Se inizi il corso e poi recedi, l&apos;ente può trattenere una somma proporzionata a quello che ti ha già fornito.</p>}
          <details className="apribile" style={{ marginTop: "1rem" }}>
            <summary>Informazioni complete sul recesso e modulo</summary>
            <p style={{ whiteSpace: "pre-wrap" }}>{recesso}</p>
          </details>
          {iniziaSubito && (
            <div style={{ marginTop: "1rem" }}>
              <Spunta
                nome="avvioAnticipato"
                testo="Chiedo di iniziare il corso subito, prima che finiscano i 14 giorni per recedere"
                aiuto="Prendo atto che, quando il corso è stato completamente svolto, perdo il diritto di recesso."
              />
            </div>
          )}
        </section>
      )}

      <details className="apribile">
        <summary>Condizioni di vendita</summary>
        <p style={{ whiteSpace: "pre-wrap" }}>{condizioni}</p>
      </details>
      <Spunta nome="accetto" testo="Ho letto e accetto le condizioni di vendita" />
    </>
  );
}
