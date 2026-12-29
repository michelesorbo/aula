import type { Metadata } from "next";
import Link from "next/link";
import Icona from "@/components/Icona";
import { Campo, Stato, Titolo, Vuoto } from "@/components/Pagina";
import { getDb, RUOLI } from "@/lib/dominio";
import { dataOra, NOMI_RUOLO } from "@/lib/formato";
import { richiediRuolo, type Ruolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Utenti" };

const MASSIMO = 200;

export default async function Utenti({ searchParams }: { searchParams: Promise<{ ruolo?: string; cerca?: string }> }) {
  await richiediRuolo("amministratore");
  const { ruolo, cerca } = await searchParams;
  const filtroRuolo = RUOLI.includes(ruolo as Ruolo) ? ruolo! : null;
  const filtroTesto = typeof cerca === "string" ? cerca.trim().slice(0, 100) : "";
  const db = await getDb();
  const utenti = await db.query<{ id: string; nome: string; email: string; ruolo: Ruolo; stato: string; accede: boolean; ultimo_accesso: Date | null }>(
    `SELECT id, nome, email, ruolo, stato, password_hash IS NOT NULL AS accede, ultimo_accesso FROM utenti
      WHERE ($1::text IS NULL OR ruolo = $1) AND ($2 = '' OR strpos(lower(nome || ' ' || email || ' ' || id), lower($2)) > 0)
      ORDER BY nome LIMIT $3`,
    [filtroRuolo, filtroTesto, MASSIMO],
  );
  return (
    <>
      <Titolo titolo="Utenti" sotto="Allievi, docenti, amministratori e ispettori.">
        <Link className="pulsante" href={`/amministrazione/utenti/nuovo${filtroRuolo ? `?ruolo=${filtroRuolo}` : ""}`}>
          <Icona nome="piu" /> Nuovo utente
        </Link>
        <Link className="pulsante secondario" href="/amministrazione/importa">
          Importa da CSV
        </Link>
      </Titolo>
      <form className="filtri" role="search">
        <div className="cerca">
          <Campo nome="Cerca">
            <input type="search" name="cerca" defaultValue={filtroTesto} placeholder="Nome, email o codice" />
          </Campo>
        </div>
        <Campo nome="Ruolo">
          <select name="ruolo" defaultValue={filtroRuolo ?? ""}>
            <option value="">Tutti</option>
            {RUOLI.map((r) => (
              <option key={r} value={r}>
                {NOMI_RUOLO[r]}
              </option>
            ))}
          </select>
        </Campo>
        <button type="submit" className="secondario">
          Filtra
        </button>
      </form>
      {utenti.length === 0 ? (
        <Vuoto titolo="Nessun utente trovato">Prova con un altro nome o un altro ruolo.</Vuoto>
      ) : (
        <div className="tabella">
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Email</th>
                <th>Ruolo</th>
                <th>Stato</th>
                <th>Ultimo accesso</th>
              </tr>
            </thead>
            <tbody>
              {utenti.map((u) => (
                <tr key={u.id}>
                  <th scope="row">
                    <Link href={`/amministrazione/utenti/${u.id}`}>{u.nome}</Link> <span className="nota">{u.id}</span>
                  </th>
                  <td>{u.email}</td>
                  <td>{NOMI_RUOLO[u.ruolo]}</td>
                  <td>
                    {u.stato === "sospeso" ? (
                      <Stato stato="sospeso" testo="Sospeso" />
                    ) : u.accede ? (
                      <Stato stato="attivo" testo="Attivo" />
                    ) : (
                      <Stato stato="da_iniziare" testo="Senza password" />
                    )}
                  </td>
                  <td>{u.ultimo_accesso ? dataOra(u.ultimo_accesso) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {utenti.length === MASSIMO && <p className="nota">Sono mostrati i primi {MASSIMO}: usa la ricerca per trovare gli altri.</p>}
    </>
  );
}
