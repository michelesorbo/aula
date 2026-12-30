import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo, Stato, Titolo } from "@/components/Pagina";
import PulsanteStampa from "@/components/PulsanteStampa";
import {
  consumatore, getDb, indirizzoCompleto, leggiImpostazioni, leggiOrdine, NOME_FUNZIONE_RECESSO, normaEsenzione, puoRecedere, recessoRegistrabile, recessoValido, serveBollo, termineFattura,
  termineRecesso, termineRimborso, type EstremiDocumento, type Ordine, type Vendite,
} from "@/lib/dominio";
import { data, dataIso, dataOra, euro, ibanLeggibile, METODI_PAGAMENTO, STATI_ORDINE } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";
import { configStripe, pagamentoSimulato } from "@/lib/vendite";
import {
  annotaDocumento, annulla, annullaMio, controllaStripe, paga, pagaSimulato, registraIncasso, registraRecesso, respingi, rimborsa, segnalaBonifico, segnaRestituito,
} from "../azioni";

export async function generateMetadata({ params }: { params: Promise<{ ordineId: string }> }): Promise<Metadata> {
  return { title: `Ordine ${(await params).ordineId}` };
}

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

/** Ricevuta del recesso: contenuto, data e ora di trasmissione (art. 54-bis). La vedono allievo e segreteria. */
function RicevutaRecesso({ ordine }: { ordine: Ordine }) {
  const r = ordine.recesso!;
  return (
    <section className="scheda">
      <h2>Ricevuta del recesso</h2>
      <dl>
        <dt>Dichiarazione</dt>
        <dd>
          {r.nome} recede dal contratto per il corso {ordine.dati.corso}, ordine {ordine.id}
        </dd>
        <dt>{r.canale === "online" ? "Trasmessa il" : "Ricevuta il"}</dt>
        <dd>
          {r.canale === "online" ? dataOra(ordine.recesso_il!) : data(ordine.recesso_il!)}
          {r.fuori_termine && " (dopo i 14 giorni)"}
        </dd>
        <dt>Email</dt>
        <dd>{r.email}</dd>
        {ordine.stato === "pagato" && !r.respinto && (
          <>
            <dt>Rimborso</dt>
            <dd>entro il {data(termineRimborso(ordine.recesso_il!))}</dd>
          </>
        )}
      </dl>
      {r.respinto && (
        <p className="messaggio avviso">
          Non accolto il {data(r.respinto.il)}: {r.respinto.motivo}
        </p>
      )}
    </section>
  );
}

const TESTI_DOCUMENTO = {
  fattura: { titolo: "Fattura", numero: "Numero della fattura", esempio: "Non dovuta: motivo indicato dal commercialista" },
  nota_credito: { titolo: "Nota di credito", numero: "Numero della nota di credito", esempio: "Non dovuta: motivo indicato dal commercialista" },
} as const;

function Documento({ ordine, tipo, estremi, aiuto }: { ordine: Ordine; tipo: "fattura" | "nota_credito"; estremi: EstremiDocumento | null; aiuto: string }) {
  const testi = TESTI_DOCUMENTO[tipo];
  const modulo = (
    <Modulo azione={annotaDocumento} invio="Salva" valori={{ ordineId: ordine.id, tipo }}>
      <div className="campi">
        <Campo nome={testi.numero}>
          <input name="numero" defaultValue={estremi && "numero" in estremi ? estremi.numero : ""} maxLength={50} />
        </Campo>
        <Campo nome="Data">
          <input type="date" name="data" defaultValue={estremi && "numero" in estremi ? estremi.data : ""} max={dataIso(new Date())} />
        </Campo>
      </div>
      <Campo nome="Oppure, perché non serve">
        <input name="esclusa" defaultValue={estremi && "esclusa" in estremi ? estremi.esclusa : ""} placeholder={testi.esempio} maxLength={300} />
      </Campo>
    </Modulo>
  );
  return estremi ? (
    <details className="apribile">
      <summary>
        {testi.titolo}: {"numero" in estremi ? `n. ${estremi.numero} del ${data(estremi.data)}` : "non serve"}
      </summary>
      {modulo}
    </details>
  ) : (
    <section className="scheda">
      <h2>{testi.titolo} da registrare</h2>
      <p>{aiuto}</p>
      {modulo}
    </section>
  );
}

function RecessoDaGestire({ ordine }: { ordine: Ordine }) {
  const valori = { ordineId: ordine.id };
  const parziale = ordine.dati.avvioAnticipato === true;
  return (
    <section className="scheda">
      <h2>Rimborsa entro il {data(termineRimborso(ordine.recesso_il!))}</h2>
      <p>
        Il corso è già chiuso per l&apos;allievo. {ordine.recesso!.frequentato ? "Aveva iniziato a frequentare: quello che ha fatto resta nel registro." : "Non aveva ancora frequentato: l'iscrizione è annullata."}
      </p>
      <p>
        {parziale
          ? "Aveva chiesto di iniziare subito: puoi trattenere solo la parte proporzionata a quello che ha già ricevuto. Il calcolo va concordato con il legale."
          : "Non risulta la richiesta di iniziare prima dei 14 giorni: va restituito il totale."}{" "}
        Usa lo stesso mezzo con cui ha pagato
        {ordine.sessione_stripe ? `: su Stripe cerca ${ordine.riferimento}. Se restituisci il totale Aula lo registra da sola, se restituisci una parte registrala qui.` : ". Aula non muove denaro: restituisci prima la somma, poi registrala qui."}
      </p>
      <Modulo azione={rimborsa} invio="Registra rimborso" valori={valori} conferma={`Hai già restituito la somma a ${ordine.allievo}?`}>
        {parziale && (
          <Campo nome="Somma restituita in euro" aiuto={`Al massimo ${euro(ordine.importo_centesimi)}.`}>
            <input name="somma" inputMode="decimal" defaultValue={(ordine.importo_centesimi / 100).toFixed(2).replace(".", ",")} required />
          </Campo>
        )}
        <Campo nome="Motivo" aiuto="Lo vede anche l'allievo.">
          <input name="motivo" defaultValue="Recesso" maxLength={500} required />
        </Campo>
      </Modulo>
      <details className="apribile" style={{ marginTop: "1rem" }}>
        <summary>Il recesso non spetta, o l&apos;allievo ci ha ripensato</summary>
        <Modulo azione={respingi} invio="Riapri il corso" stile="secondario" valori={valori} conferma={`Riaprire il corso a ${ordine.allievo}?`}>
          <p>Respingi un recesso solo dopo averlo valutato con il legale: ad esempio se il corso era già stato completato.</p>
          <Campo nome="Motivo" aiuto="Lo riceve anche l'allievo.">
            <input name="motivo" maxLength={500} required />
          </Campo>
        </Modulo>
      </details>
    </section>
  );
}

function Segreteria({ ordine }: { ordine: Ordine }) {
  const valori = { ordineId: ordine.id };
  const receduto = ordine.stato === "pagato" && recessoValido(ordine);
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
      {receduto && <RecessoDaGestire ordine={ordine} />}
      {ordine.pagato_il && (
        <Documento
          ordine={ordine}
          tipo="fattura"
          estremi={ordine.fattura}
          aiuto={`Aula non emette fatture: falla con il programma di fatturazione entro il ${data(termineFattura(ordine.pagato_il))} (12 giorni dal pagamento), poi scrivi qui gli estremi.`}
        />
      )}
      {ordine.stato === "rimborsato" && ordine.fattura && "numero" in ordine.fattura && (
        <Documento
          ordine={ordine}
          tipo="nota_credito"
          estremi={ordine.nota_credito}
          aiuto={`L'ordine è stato rimborsato (${euro(ordine.rimborso_centesimi ?? ordine.importo_centesimi)}): emetti la nota di credito che richiama la fattura n. ${ordine.fattura.numero} del ${data(ordine.fattura.data)}.`}
        />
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
      {recessoRegistrabile(ordine) && (
        <details className="apribile">
          <summary>Registra un recesso arrivato per email o lettera</summary>
          <Modulo azione={registraRecesso} invio="Registra recesso" stile="pericolo" valori={valori} conferma={`Registrare il recesso di ${ordine.allievo}? L'accesso al corso si chiude.`}>
            <p>Vale come quello fatto da Aula. Il termine è il {data(termineRecesso(ordine.creato_il))}: conta quando l&apos;ha spedito.</p>
            <div className="campi">
              <Campo nome="Nome e cognome">
                <input name="nome" defaultValue={ordine.dati.intestazione.nome} maxLength={200} required />
              </Campo>
              <Campo nome="Spedito il">
                <input type="date" name="ricevutoIl" min={dataIso(ordine.creato_il)} max={dataIso(new Date())} defaultValue={dataIso(new Date())} required />
              </Campo>
            </div>
          </Modulo>
        </details>
      )}
      {ordine.stato === "pagato" && !receduto && (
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
  const { intestazione, condizioni, iva, recesso } = ordine.dati;
  const receduto = recessoValido(ordine);

  return (
    <>
      <Titolo titolo={ordine.id} sotto={<><Stato stato={ordine.stato} testo={STATI_ORDINE[ordine.stato]!} /> {ordine.dati.corso}</>} briciole={[[admin ? "Ordini" : "I miei ordini", "/ordini"]]}>
        <PulsanteStampa />
      </Titolo>
      <div className="colonne">
        <div className="pila">
          {!admin && ordine.stato === "pagato" && receduto && <p className="messaggio info">Hai esercitato il recesso: il corso è chiuso e la segreteria ti restituisce la somma.</p>}
          {!admin && ordine.stato === "pagato" && !receduto && (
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
          {ordine.recesso && <RicevutaRecesso ordine={ordine} />}
          {ordine.stato === "rimborsato" && ordine.rimborso_centesimi !== null && ordine.rimborso_centesimi < ordine.importo_centesimi && (
            <p className="messaggio info">
              Restituiti {euro(ordine.rimborso_centesimi)} su {euro(ordine.importo_centesimi)}: la differenza è la parte del corso già fornita.
            </p>
          )}
          {admin && <Segreteria ordine={ordine} />}
          {!admin && puoRecedere(ordine) && (
            <section className="scheda non-stampare">
              <h2>Diritto di recesso</h2>
              <p>Se cambi idea puoi recedere fino al {data(termineRecesso(ordine.creato_il))} compreso, senza dire perché.</p>
              <Link className="pulsante secondario" href={`/ordini/${ordine.id}/recesso`}>
                {NOME_FUNZIONE_RECESSO}
              </Link>
            </section>
          )}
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
              {iva && (
                <>
                  <dt>IVA</dt>
                  <dd>
                    {iva.regime === "ordinaria"
                      ? `${iva.aliquota}% compresa: imponibile ${euro(iva.imponibile_centesimi)}, IVA ${euro(iva.imposta_centesimi)}`
                      : `Esente, ${normaEsenzione(dataIso(ordine.pagato_il ?? ordine.creato_il))}`}
                    {admin && serveBollo(iva) && <small style={{ display: "block" }}>In fattura serve l&apos;imposta di bollo.</small>}
                  </dd>
                </>
              )}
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
              {intestazione.tipo && (
                <>
                  <dt>Cliente</dt>
                  <dd>{consumatore(intestazione) ? "Persona" : "Azienda, professionista o ente"}</dd>
                </>
              )}
              {intestazione.partitaIva && (
                <>
                  <dt>Partita IVA</dt>
                  <dd>{intestazione.partitaIva}</dd>
                </>
              )}
              {intestazione.codiceFiscale && (
                <>
                  <dt>{intestazione.tipo ? "Codice fiscale" : "CF o P. IVA"}</dt>
                  <dd>{intestazione.codiceFiscale}</dd>
                </>
              )}
              <dt>Indirizzo</dt>
              <dd>{indirizzoCompleto(intestazione)}</dd>
              {intestazione.recapito && (
                <>
                  <dt>PEC o codice</dt>
                  <dd>{intestazione.recapito}</dd>
                </>
              )}
            </dl>
            {!admin && ordine.fattura && "numero" in ordine.fattura && (
              <p>
                Fattura n. {ordine.fattura.numero} del {data(ordine.fattura.data)}. L&apos;originale è nella tua area riservata dell&apos;Agenzia delle Entrate.
              </p>
            )}
            <p className="nota">Questo riepilogo non è una fattura.</p>
          </section>
          {recesso && (
            <details className="apribile non-stampare">
              <summary>Informazioni sul recesso</summary>
              <p className="nota" style={{ whiteSpace: "pre-wrap" }}>
                {ordine.dati.avvioAnticipato && "Hai chiesto di iniziare prima dei 14 giorni.\n\n"}
                {recesso.testo}
              </p>
            </details>
          )}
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
