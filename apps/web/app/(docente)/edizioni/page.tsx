import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/dominio";
import { data } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Edizioni" };

export default async function Edizioni() {
  const sessione = await richiediRuolo("docente", "ispettore");
  const db = await getDb();
  // Il docente vede le sue edizioni; l'ispettore tutte, in sola visione.
  const edizioni = await db.query<{
    id: string; corso: string; regione: string; tipo: string; docente: string;
    data_inizio: string; data_fine: string; stato: string; iscritti: number;
  }>(
    `SELECT e.id, c.titolo AS corso, c.regione, c.tipo, d.nome AS docente, e.data_inizio::text, e.data_fine::text, e.stato,
            (SELECT count(*)::int FROM iscrizioni i WHERE i.edizione_id = e.id) AS iscritti
       FROM edizioni e JOIN corsi c ON c.id = e.corso_id JOIN docenti d ON d.id = e.docente_id
      WHERE $1::text IS NULL OR e.docente_id = $1
      ORDER BY e.data_inizio`,
    [sessione.ruolo === "docente" ? sessione.id : null],
  );

  return (
    <>
      <h1>Edizioni</h1>
      <p className="sottotitolo">
        {sessione.ruolo === "ispettore" ? "Accesso in sola visione a tutte le edizioni." : "Le edizioni in cui insegni."}
      </p>
      <table>
        <thead>
          <tr>
            <th>Edizione</th>
            <th>Corso</th>
            <th>Regione</th>
            <th>Periodo</th>
            <th className="numero">Iscritti</th>
            <th>Registro</th>
          </tr>
        </thead>
        <tbody>
          {edizioni.map((e) => (
            <tr key={e.id}>
              <td>{e.id}</td>
              <td>
                {e.corso} <span className="nota">({e.tipo})</span>
              </td>
              <td>{e.regione}</td>
              <td>
                {data(e.data_inizio)} – {data(e.data_fine)}
              </td>
              <td className="numero">{e.iscritti}</td>
              <td>
                <Link href={`/edizioni/${e.id}/registro`}>Apri</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
