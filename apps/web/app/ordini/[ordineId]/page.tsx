import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo, Stato, Titolo } from "@/components/Pagina";
import PulsanteStampa from "@/components/PulsanteStampa";
import { getDb, leggiImpostazioni, leggiOrdine, type Ordine, type Vendite } from "@/lib/dominio";
import { data, dataOra, euro, ibanLeggibile, METODI_PAGAMENTO, STATI_ORDINE } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";
import { configStripe, pagamentoSimulato } from "@/lib/vendite";
import { annulla, annullaMio, controllaStripe, paga, pagaSimulato, registraIncasso, rimborsa, segnalaBonifico, segnaRestituito } from "../azioni";

export const metadata: Metadata = { title: "Ordine" };

function DaPagare({ ordine, vendite, ritorno }: { ordine: Ordine; vendite: Vendite; ritorno: boolean }) {
  const valori = { ordineId: ordine.id };
  const stripe = configStripe();
  return (
    <section className="scheda">
      {ordine.metodo === "bonifico" ? (
        <>
          <h2>Fai il bonifico entro il {data(ordine.scade_il)}</h2>
          <dl>
            <dt>Importo</dt>
            <dd>
              <strong>{euro(ordine.importo_centesimi)}</strong>
            </dd>
            <dt>Intestato a</dt>
            <dd>{vendite.intestatarioConto}</dd>
            <dt>IBAN</dt>
            <dd>{vendite.iban ? ibanLeggibile(vendite.iban) : "Chiedilo alla segreteria"}</dd>
            <dt>Causale</dt>
            <dd>
              <strong>{ordine.id}</strong>
            </dd>
          </dl>
          <p>Scrivi la causale esatta: serve a riconoscere il pagamento. Il corso si apre quando la segreteria registra l&apos;incasso.</p>
          <Modulo azione={segnalaBonifico} invio="Ho fatto il bonifico" valori={valori} />
        </>
      ) : stripe ? (
        <>
          <h2>Paga con carta</h2>
          {ritorno && <p className="messaggio avviso">Stripe non ha ancora confermato il pagamento. Se hai già pagato, ricarica la pagina tra un minuto.</p>}
          <p>
            Si apre la pagina sicura di Stripe: Aula non vede i dati della carta. Totale <strong>{euro(ordine.importo_centesimi)}</strong>, entro il {dataOra(ordine.scade_il)}. L&apos;iscrizione è immediata.
          </p>
          {stripe.prova && <p className="nota">Ambiente di prova: usa una carta di test di Stripe, nessun addebito.</p>}
          <Modulo azione={paga} invio={`Paga ${euro(ordine.importo_centesimi)}`} valori={valori} />
        </>
      ) : pagamentoSimulato() ? (
        <>
          <h2>Pagamento simulato</h2>
          <p>
            In un&apos;installazione vera qui si apre la pagina del servizio di pagamento. Questa è una prova: nessuna carta, nessun addebito. Totale{" "}
            <strong>{euro(ordine.importo_centesimi)}</strong>, entro il {dataOra(ordine.scade_il)}.
          </p>
          <div className="pila">
            <Modulo azione={pagaSimulato} compatto invio="Simula pagamento riuscito" valori={{ ...valori, esito: "riuscito" }} />
            <Modulo azione={pagaSimulato} compatto stile="secondario" invio="Simula pagamento rifiutato" valori={{ ...valori, esito: "rifiutato" }} />
          </div>
        </>
      ) : (
        <p className="messaggio avviso">Il pagamento online non è attivo. Annulla l&apos;ordine e scegli un altro metodo.</p>
      )}
    </section>
  );
}

function Segreteria({ ordine }: { ordine: Ordine }) {
  const valori = { ordineId: ordine.id };
  const daPagare = ordine.stato === "in_attesa" || ordine.stato === "scaduto";
  return (
    <>
      {ordine.problema_pagamento && (
        <section className="scheda">
          <h2>Pagamento da controllare</h2>
          <p className="messaggio errore">
            Stripe ha incassato {euro(ordine.importo_centesimi)}, ma l&apos;allievo non è iscritto. {ordine.problema_pagamento}
          </p>
          <p>
            Per restituire la somma cerca {ordine.riferimento} su Stripe e fai il rimborso: Aula lo registra da sola.
            {ordine.stato === "scaduto" && " Se invece fai posto nell'edizione, usa \"Controlla su Stripe\" per iscriverlo."}
          </p>
          <Modulo azione={segnaRestituito} compatto stile="secondario" invio="Ho già restituito la somma" valori={valori} conferma={`Hai già restituito ${euro(ordine.importo_centesimi)} a ${ordine.allievo}?`} />
        </section>
      )}
      {daPagare && ordine.sessione_stripe && (
        <section className="scheda">
          <h2>Pagamento con Stripe</h2>
          <p>L&apos;incasso si registra da solo. Se l&apos;allievo dice di aver pagato e qui non risulta, chiedi l&apos;esito a Stripe.</p>
          <Modulo azione={controllaStripe} invio="Controlla su Stripe" valori={valori} />
        </section>
      )}
      {daPagare && !ordine.sessione_stripe && (
        <section className="scheda">
          <h2>Registra l&apos;incasso</h2>
          <p>
            Fallo solo quando {euro(ordine.importo_centesimi)} sono sul conto: l&apos;allievo entra subito nel corso.
            {ordine.stato === "scaduto" && " L'ordine è scaduto: puoi ancora registrarlo se c'è posto."}
          </p>
          <Modulo azione={registraIncasso} invio="Registra incasso e iscrivi" valori={valori} conferma={`Confermi di aver ricevuto ${euro(ordine.importo_centesimi)} da ${ordine.allievo}?`}>
            <Campo nome="Riferimento del pagamento" aiuto="CRO o TRN del bonifico. Facoltativo.">
              <input name="riferimento" maxLength={200} />
            </Campo>
          </Modulo>
        </section>
      )}
      {daPagare && (
        <details className="apribile">
          <summary>Annulla l&apos;ordine</summary>
          <Modulo azione={annulla} invio="Annulla ordine" stile="pericolo" valori={valori}>
            <Campo nome="Motivo" aiuto="Lo vede anche l'allievo.">
              <input name="motivo" maxLength={500} />
            </Campo>
          </Modulo>
        </details>
      )}
      {ordine.stato === "pagato" && (
        <details className="apribile">
          <summary>Registra un rimborso</summary>
          <Modulo azione={rimborsa} invio="Registra rimborso" stile="pericolo" valori={valori} conferma={`Hai già restituito ${euro(ordine.importo_centesimi)} a ${ordine.allievo}?`}>
            <p>
              {ordine.sessione_stripe
                ? `Fai il rimborso su Stripe, cercando ${ordine.riferimento}: se è totale, Aula lo registra da sola. Usa questo modulo solo se non succede.`
                : "Aula non muove denaro: restituisci prima la somma, poi registrala qui."}{" "}
              Se l&apos;allievo non ha ancora frequentato, l&apos;iscrizione si annulla.
            </p>
            <Campo nome="Motivo" aiuto="Lo vede anche l'allievo.">
              <input name="motivo" maxLength={500} required />
            </Campo>
          </Modulo>
        </details>
      )}
    </>
  );
}

export default async function PaginaOrdine({ params, searchParams }: { params: Promise<{ ordineId: string }>; searchParams: Promise<{ ritorno?: string }> }) {
  const sessione = await richiediRuolo("allievo", "amministratore");
  const admin = sessione.ruolo === "amministratore";
  const db = await getDb();
  const ordine = await leggiOrdine((await params).ordineId, db);
  // Un numero d'ordine si indovina facilmente: ognuno vede solo i suoi.
  if (!ordine || (!admin && ordine.allievo_id !== sessione.id)) notFound();
  const { vendite } = await leggiImpostazioni(db);
  const { intestazione, condizioni } = ordine.dati;

  return (
    <>
      <Titolo titolo={ordine.id} sotto={<><Stato stato={ordine.stato} testo={STATI_ORDINE[ordine.stato]!} /> {ordine.dati.corso}</>} briciole={[[admin ? "Ordini" : "I miei ordini", "/ordini"]]}>
        <PulsanteStampa />
      </Titolo>
      <div className="colonne">
        <div className="pila">
          {!admin && ordine.stato === "pagato" && (
            <section className="scheda">
              <p className="messaggio ok">Pagamento ricevuto: sei iscritto.</p>
              <br />
              <Link className="pulsante non-stampare" href={`/corsi/${ordine.corso_id}`}>
                Vai al corso
              </Link>
            </section>
          )}
          {!admin && ordine.stato === "in_attesa" && <DaPagare ordine={ordine} vendite={vendite} ritorno={(await searchParams).ritorno !== undefined} />}
          {!admin && ordine.problema_pagamento && <p className="messaggio avviso">Abbiamo ricevuto il pagamento, ma non possiamo iscriverti. La segreteria è stata avvisata e ti contatta.</p>}
          {!admin && ordine.stato === "scaduto" && !ordine.problema_pagamento && (
            <p className="messaggio avviso">
              Il termine per pagare è passato e il posto non è più riservato. Se hai già pagato scrivi alla segreteria, altrimenti <Link href={`/catalogo/${ordine.corso_id}`}>fai un nuovo ordine</Link>.
            </p>
          )}
          {(ordine.stato === "annullato" || ordine.stato === "rimborsato") && (
            <p className="messaggio info">
              {STATI_ORDINE[ordine.stato]} il {data(ordine.chiuso_il!)}
              {ordine.motivo_chiusura && `: ${ordine.motivo_chiusura}`}
            </p>
          )}
          {admin && <Segreteria ordine={ordine} />}
          {!admin && ordine.stato === "in_attesa" && (
            <Modulo azione={annullaMio} compatto stile="sottile" invio="Annulla l'ordine" valori={{ ordineId: ordine.id }} conferma="Annullare l'ordine? Il posto torna libero." />
          )}
        </div>
        <aside className="pila">
          <section className="scheda">
            <h2>Riepilogo</h2>
            <dl>
              <dt>Totale</dt>
              <dd>
                <strong>{euro(ordine.importo_centesimi)}</strong>
              </dd>
              <dt>Ordinato il</dt>
              <dd>{dataOra(ordine.creato_il)}</dd>
              {admin && (
                <>
                  <dt>Allievo</dt>
                  <dd>
                    <Link href={`/amministrazione/utenti/${ordine.allievo_id}`}>{ordine.allievo}</Link>
                    <br />
                    {ordine.email}
                  </dd>
                  <dt>Edizione</dt>
                  <dd>
                    <Link href={`/edizioni/${ordine.edizione_id}`}>{ordine.edizione_id}</Link>
                  </dd>
                </>
              )}
              <dt>Corso</dt>
              <dd>
                {ordine.dati.corso}, {data(ordine.dati.dataInizio)} – {data(ordine.dati.dataFine)}
              </dd>
              <dt>Metodo</dt>
              <dd>{METODI_PAGAMENTO[ordine.metodo]}</dd>
              {ordine.pagato_il && (
                <>
                  <dt>Pagato il</dt>
                  <dd>{dataOra(ordine.pagato_il)}</dd>
                </>
              )}
              {ordine.riferimento && (
                <>
                  <dt>Riferimento</dt>
                  <dd>{ordine.riferimento}</dd>
                </>
              )}
            </dl>
          </section>
          <section className="scheda">
            <h2>Dati per la fattura</h2>
            <dl>
              <dt>Intestatario</dt>
              <dd>{intestazione.nome}</dd>
              <dt>CF o P. IVA</dt>
              <dd>{intestazione.codiceFiscale}</dd>
              <dt>Indirizzo</dt>
              <dd>{intestazione.indirizzo}</dd>
              {intestazione.recapito && (
                <>
                  <dt>PEC o codice</dt>
                  <dd>{intestazione.recapito}</dd>
                </>
              )}
            </dl>
            <p className="nota">Questo riepilogo non è una fattura.</p>
          </section>
          <details className="apribile non-stampare">
            <summary>Condizioni di vendita accettate</summary>
            <p className="nota" style={{ whiteSpace: "pre-wrap" }}>
              Versione {condizioni.versione}
              {"\n\n"}
              {condizioni.testo}
            </p>
          </details>
        </aside>
      </div>
    </>
  );
}
