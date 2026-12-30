import type { Metadata } from "next";
import Link from "next/link";
import Calendario from "@/components/Calendario";
import { Progresso, Vuoto } from "@/components/Pagina";
import Tabella from "@/components/Tabella";
import { leggiClasse } from "@/lib/classe";
import { dataOra, minuti } from "@/lib/formato";
import { sessioniInCalendario } from "@/lib/letture";
import { richiediEdizione } from "@/lib/permessi";
import Intestazione from "./Intestazione";

export async function generateMetadata({ params }: { params: Promise<{ edizioneId: string }> }): Promise<Metadata> {
  const { edizione } = await richiediEdizione((await params).edizioneId);
  return { title: `Classe · ${edizione.corso} ${edizione.id}` };
}

export default async function Classe({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione, gestisce } = await richiediEdizione((await params).edizioneId);
  const [classe, prossime] = await Promise.all([leggiClasse(edizione), sessioniInCalendario(sessione, { edizioneId: edizione.id, soloProssime: true, limite: 2 })]);
  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo}>
        {gestisce && (
          <Link className="pulsante secondario" href={`/progettazione/${edizione.corso_id}`}>
            Modifica il corso
          </Link>
        )}
      </Intestazione>
      {prossime.length > 0 && (
        <section style={{ marginBottom: "1.5rem" }}>
          <h2 style={{ marginTop: 0 }}>Prossime lezioni</h2>
          <Calendario sessioni={prossime} />
        </section>
      )}
      <h2 style={{ marginTop: 0 }}>Allievi ({classe.length})</h2>
      {classe.length === 0 ? (
        <Vuoto titolo="Nessun iscritto">
          {sessione.ruolo === "amministratore" ? <Link href={`/edizioni/${edizione.id}/impostazioni`}>Iscrivi gli allievi</Link> : "Alle iscrizioni pensa la segreteria."}
        </Vuoto>
      ) : (
        <Tabella nome="Allievi della classe">
          <thead>
            <tr>
              <th>Allievo</th>
              <th>Attività online</th>
              <th className="numero">Frequenza</th>
              <th>Ultimo accesso</th>
            </tr>
          </thead>
          <tbody>
            {classe.map((a) => (
              <tr key={a.id}>
                <th scope="row">
                  <Link href={`/edizioni/${edizione.id}/allievi/${a.id}`}>{a.nome}</Link> <span className="nota">{a.id}</span>
                  {a.chiusaIl && <span className="etichetta neutra">Recesso</span>}
                </th>
                <td style={{ minWidth: "10rem" }}>
                  {a.percorso.totale === 0 ? (
                    <span className="nota">nessuna prevista</span>
                  ) : (
                    <>
                      <Progresso valore={a.percorso.percentuale} nome={`Avanzamento di ${a.nome}`} />
                      <span className="nota">
                        {a.percorso.completate} di {a.percorso.totale}
                      </span>
                    </>
                  )}
                </td>
                <td className="numero">
                  {minuti(a.totali.totale)}
                  <br />
                  <span className="nota">{a.frequenza}% delle ore</span>
                </td>
                <td>{a.ultimoAccesso ? dataOra(a.ultimoAccesso) : "mai"}</td>
              </tr>
            ))}
          </tbody>
        </Tabella>
      )}
    </>
  );
}
