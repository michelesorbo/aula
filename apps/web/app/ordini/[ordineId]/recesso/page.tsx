import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo, Titolo } from "@/components/Pagina";
import { getDb, leggiImpostazioni, leggiOrdine, NOME_FUNZIONE_RECESSO, postaAttiva, puoRecedere, termineRecesso } from "@/lib/dominio";
import { data, dataOra, euro } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";
import { recedi } from "../../azioni";

export const metadata: Metadata = { title: "Recesso dal contratto" };

/** Funzione online di recesso (Codice del consumo, art. 54-bis): dichiarazione, conferma, ricevuta. */
export default async function Recesso({ params }: { params: Promise<{ ordineId: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const db = await getDb();
  const ordine = await leggiOrdine((await params).ordineId, db);
  if (!ordine || ordine.allievo_id !== sessione.id) notFound();
  if (!puoRecedere(ordine)) redirect(`/ordini/${ordine.id}`);
  const { ente } = await leggiImpostazioni(db);
  const pagato = ordine.stato === "pagato";
  return (
    <>
      <Titolo titolo={NOME_FUNZIONE_RECESSO} sotto={ordine.dati.corso} briciole={[["I miei ordini", "/ordini"], [ordine.id, `/ordini/${ordine.id}`]]} />
      <div className="pila stretta">
        <Modulo azione={recedi} invio="Conferma recesso" stile="pericolo" valori={{ ordineId: ordine.id }}>
          <section className="scheda">
            <h2>La tua dichiarazione</h2>
            <p>
              Comunico a {ente.nome} che recedo dal contratto per il corso <strong>{ordine.dati.corso}</strong>.
            </p>
            <dl>
              <dt>Ordine</dt>
              <dd>
                {ordine.id}, del {dataOra(ordine.creato_il)}
              </dd>
              <dt>Totale</dt>
              <dd>{euro(ordine.importo_centesimi)}</dd>
              <dt>Ricevuta</dt>
              <dd>{postaAttiva() ? `La mandiamo a ${ordine.email}` : `La trovi nella pagina dell'ordine. Email indicata: ${ordine.email}`}</dd>
            </dl>
            <br />
            <Campo nome="Nome e cognome">
              <input name="nome" defaultValue={ordine.dati.intestazione.nome} autoComplete="name" maxLength={200} required />
            </Campo>
          </section>
          <section className="scheda">
            <h2>Cosa succede dopo</h2>
            {pagato ? (
              <p>
                Il corso si chiude subito. {ente.nome} ti restituisce la somma entro 14 giorni, con lo stesso mezzo che hai usato per pagare.
                {ordine.dati.avvioAnticipato && " Avevi chiesto di iniziare subito: può trattenere solo la parte proporzionata a quello che ti ha già fornito."}
              </p>
            ) : (
              <p>L&apos;ordine non è ancora pagato: si annulla e non devi nulla.</p>
            )}
            <p className="nota">Non devi spiegare perché. Puoi recedere da qui fino al {data(termineRecesso(ordine.creato_il))} compreso.</p>
          </section>
        </Modulo>
        <p>
          <Link href={`/ordini/${ordine.id}`}>Torna all&apos;ordine senza recedere</Link>
        </p>
      </div>
    </>
  );
}
