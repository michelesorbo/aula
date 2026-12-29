import type { Metadata } from "next";
import { Campo, Titolo, Vuoto } from "@/components/Pagina";
import { getDb, registraAudit } from "@/lib/dominio";
import { dataOra } from "@/lib/formato";
import { EDIZIONI_VISIBILI, parametriVisibilita } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Registro attività" };

const MASSIMO = 300;

// L'ispettore vede le operazioni sulle edizioni di sua competenza, non quelle sugli account.
export default async function Attivita({ searchParams }: { searchParams: Promise<{ cerca?: string }> }) {
  const sessione = await richiediRuolo("amministratore", "ispettore");
  const { cerca } = await searchParams;
  const testo = typeof cerca === "string" ? cerca.trim().slice(0, 100) : "";
  const db = await getDb();
  const righe = await db.query<{ id: string; creato_il: Date; attore: string; nome: string | null; azione: string; dettagli: Record<string, unknown> }>(
    `SELECT l.id::text, l.creato_il, l.attore, u.nome, l.azione, l.dettagli FROM audit_log l LEFT JOIN utenti u ON u.id = l.attore
      WHERE ($1 = 'amministratore' OR l.dettagli->>'edizioneId' IN (SELECT e.id FROM edizioni e JOIN corsi c ON c.id = e.corso_id WHERE ${EDIZIONI_VISIBILI}))
        AND ($4 = '' OR strpos(lower(l.attore || ' ' || coalesce(u.nome, '') || ' ' || l.azione || ' ' || l.dettagli::text), lower($4)) > 0)
      ORDER BY l.id DESC LIMIT $5`,
    [...parametriVisibilita(sessione), testo, MASSIMO],
  );
  if (sessione.ruolo === "ispettore") await registraAudit(db, sessione.id, "consulta_registro_attivita", {});
  return (
    <>
      <Titolo titolo="Registro attività" sotto="Chi ha fatto cosa e quando. Le righe si possono solo aggiungere: nessuno può modificarle dalla piattaforma." />
      <form className="filtri" role="search">
        <div className="cerca">
          <Campo nome="Cerca">
            <input type="search" name="cerca" defaultValue={testo} placeholder="Persona, operazione o codice" />
          </Campo>
        </div>
        <button type="submit" className="secondario">
          Filtra
        </button>
      </form>
      {righe.length === 0 ? (
        <Vuoto titolo="Nessuna operazione trovata" />
      ) : (
        <div className="tabella">
          <table>
            <thead>
              <tr>
                <th>Quando</th>
                <th>Chi</th>
                <th>Operazione</th>
                <th>Dettagli</th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{dataOra(r.creato_il)}</td>
                  <td>
                    {r.nome ?? r.attore} {r.nome && <span className="nota">{r.attore}</span>}
                  </td>
                  <td>{r.azione.replaceAll("_", " ")}</td>
                  <td className="nota" style={{ overflowWrap: "anywhere" }}>
                    {Object.entries(r.dettagli)
                      .filter(([, v]) => v !== null && v !== "")
                      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                      .join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {righe.length === MASSIMO && <p className="nota">Sono mostrate le ultime {MASSIMO} operazioni: usa la ricerca per restringere.</p>}
    </>
  );
}
