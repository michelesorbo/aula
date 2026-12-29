import type { Metadata } from "next";
import { getDb, verificaAttestato } from "@/lib/dominio";
import { data } from "@/lib/formato";
import { Campo } from "@/components/Pagina";

export const metadata: Metadata = { title: "Verifica un attestato" };

/** Pagina pubblica: conferma l'attestato senza mostrare il codice fiscale intero. */
export default async function Verifica({ searchParams }: { searchParams: Promise<{ codice?: string }> }) {
  const { codice } = await searchParams;
  const richiesto = typeof codice === "string" ? codice.slice(0, 40) : "";
  const attestato = richiesto ? await verificaAttestato(richiesto, await getDb()) : null;
  return (
    <div className="pubblica">
      <p className="marchio">
        <span aria-hidden="true">A</span>Aula
      </p>
      <h1>Verifica un attestato</h1>
      <p className="sottotitolo">Scrivi il codice stampato in fondo all&apos;attestato.</p>
      <br />
      <div className="pila stretta">
        <form className="modulo scheda">
          <Campo nome="Codice di verifica">
            <input name="codice" defaultValue={richiesto} placeholder="XXXX-XXXX-XXXX" autoComplete="off" required />
          </Campo>
          <div>
            <button type="submit">Verifica</button>
          </div>
        </form>
        {richiesto && !attestato && <p className="messaggio errore">Nessun attestato con questo codice. Controlla di averlo copiato per intero.</p>}
        {attestato && (
          <section className="scheda">
            <p className={`messaggio ${attestato.revocato_il ? "errore" : "ok"}`}>
              {attestato.revocato_il ? `Attestato revocato il ${data(attestato.revocato_il)}: non è più valido.` : "Attestato autentico e valido."}
            </p>
            <dl>
              <dt>Numero</dt>
              <dd>{attestato.id}</dd>
              <dt>Rilasciato a</dt>
              <dd>
                {attestato.dati.allievo.nome} (codice fiscale che termina con {attestato.dati.allievo.codiceFiscale.slice(-4)})
              </dd>
              <dt>Corso</dt>
              <dd>
                {attestato.dati.corso.titolo}, {attestato.dati.corso.ore} ore
              </dd>
              <dt>Ente</dt>
              <dd>{attestato.dati.ente.nome}</dd>
              <dt>Data</dt>
              <dd>{data(attestato.emesso_il)}</dd>
            </dl>
          </section>
        )}
      </div>
    </div>
  );
}
