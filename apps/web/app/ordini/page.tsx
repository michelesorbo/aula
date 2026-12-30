import type { Metadata } from "next";
import Link from "next/link";
import { Campo, Stato, Titolo, Vuoto } from "@/components/Pagina";
import Tabella from "@/components/Tabella";
import { DA_FARE_ORDINI, elencoOrdini, getDb, recessoValido, STATI_ORDINE_AMMESSI, type DaFareOrdine, type StatoOrdine } from "@/lib/dominio";
import { DA_FARE_ORDINE, data, euro, METODI_PAGAMENTO, STATI_ORDINE } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Ordini" };

const MASSIMO = 300;

/** Allievo: i propri ordini. Amministratore: tutti. */
export default async function Ordini({ searchParams }: { searchParams: Promise<{ stato?: string; cerca?: string }> }) {
  const sessione = await richiediRuolo("allievo", "amministratore");
  const admin = sessione.ruolo === "amministratore";
  const p = await searchParams;
  const stato = STATI_ORDINE_AMMESSI.includes(p.stato as StatoOrdine) ? (p.stato as StatoOrdine) : undefined;
  // "Da fare" sta nello stesso menu degli stati: per chi lavora è un filtro come gli altri.
  const daFare = admin && typeof p.stato === "string" && Object.hasOwn(DA_FARE_ORDINI, p.stato) ? (p.stato as DaFareOrdine) : undefined;
  const filtro = stato ?? daFare;
  const cerca = typeof p.cerca === "string" ? p.cerca.trim().slice(0, 100) : "";
  const ordini = await elencoOrdini({ ...(!admin && { allievoId: sessione.id }), ...(stato && { stato }), ...(daFare && { daFare }), cerca, limite: MASSIMO }, await getDb());

  if (!admin) {
    return (
      <>
        <Titolo titolo="I miei ordini" sotto="I corsi a pagamento che hai ordinato." />
        {ordini.length === 0 ? (
          <Vuoto titolo="Nessun ordine" azione={<Link href="/catalogo">Sfoglia il catalogo</Link>} />
        ) : (
          <ul className="elenco">
            {ordini.map((o) => (
              <li key={o.id}>
                <span className="principale">
                  <Link href={`/ordini/${o.id}`}>{o.dati.corso}</Link>
                  <small>
                    {o.id} · {data(o.creato_il)} · {METODI_PAGAMENTO[o.metodo]}
                  </small>
                </span>
                <strong>{euro(o.importo_centesimi)}</strong>
                <Stato stato={o.stato} testo={STATI_ORDINE[o.stato]!} />
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <>
      <Titolo titolo="Ordini" sotto="I corsi a pagamento ordinati dagli allievi. Quando vedi un bonifico sul conto, registralo qui; i pagamenti con carta si registrano da soli.">
        <a className="pulsante secondario" href={`/api/esporta/ordini?${new URLSearchParams({ ...(filtro && { stato: filtro }), ...(cerca && { cerca }) })}`} download>
          Scarica CSV
        </a>
      </Titolo>
      <form className="filtri" role="search">
        <div className="cerca">
          <Campo nome="Cerca">
            <input type="search" name="cerca" defaultValue={cerca} placeholder="Numero, persona, corso o riferimento" />
          </Campo>
        </div>
        <Campo nome="Stato">
          <select name="stato" defaultValue={filtro ?? ""}>
            <option value="">Tutti</option>
            {STATI_ORDINE_AMMESSI.map((s) => (
              <option key={s} value={s}>
                {STATI_ORDINE[s]}
              </option>
            ))}
            <optgroup label="Da fare">
              {Object.entries(DA_FARE_ORDINE).map(([valore, testo]) => (
                <option key={valore} value={valore}>
                  {testo}
                </option>
              ))}
            </optgroup>
          </select>
        </Campo>
        <button type="submit" className="secondario">
          Filtra
        </button>
      </form>
      {ordini.length === 0 ? (
        <Vuoto titolo="Nessun ordine trovato">{!filtro && !cerca && "Per vendere un corso apri un'edizione, poi Impostazioni → Iscrizioni online."}</Vuoto>
      ) : (
        <Tabella nome="Ordini">
          <thead>
            <tr>
              <th>Ordine</th>
              <th>Allievo</th>
              <th>Corso</th>
              <th>Pagamento</th>
              <th className="numero">Importo</th>
              <th>Stato</th>
            </tr>
          </thead>
          <tbody>
            {ordini.map((o) => (
              <tr key={o.id}>
                <th scope="row">
                  <Link href={`/ordini/${o.id}`}>{o.id}</Link>
                  <br />
                  <span className="nota">{data(o.creato_il)}</span>
                </th>
                <td>{o.allievo}</td>
                <td>{o.dati.corso}</td>
                <td>{METODI_PAGAMENTO[o.metodo]}</td>
                <td className="numero">{euro(o.importo_centesimi)}</td>
                <td>
                  <Stato stato={o.stato} testo={STATI_ORDINE[o.stato]!} />
                  {o.problema_pagamento && <span className="etichetta errore">Da controllare</span>}
                  {o.stato === "pagato" && recessoValido(o) && <span className="etichetta errore">Recesso: da rimborsare</span>}
                  {o.pagato_il && !o.fattura && <span className="etichetta avviso">Fattura da registrare</span>}
                  {o.stato === "rimborsato" && o.fattura && "numero" in o.fattura && !o.nota_credito && <span className="etichetta avviso">Nota di credito da registrare</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </Tabella>
      )}
      {ordini.length === MASSIMO && <p className="nota">Sono mostrati gli ultimi {MASSIMO}: usa la ricerca per trovare gli altri.</p>}
    </>
  );
}
