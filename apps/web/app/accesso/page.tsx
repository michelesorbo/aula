import type { Metadata } from "next";
import { getDb } from "@/lib/dominio";
import { accessoDemoAbilitato, ISPETTORE_DEMO } from "@/lib/sessione";
import { entra } from "./azioni";

export const metadata: Metadata = { title: "Accesso" };

function Utente({ id, nome }: { id: string; nome: string }) {
  return (
    <button type="submit" name="utente" value={id}>
      {nome}
      <small>{id}</small>
    </button>
  );
}

export default async function Accesso({ searchParams }: { searchParams: Promise<{ errore?: string }> }) {
  if (!accessoDemoAbilitato()) {
    return (
      <>
        <h1>Accesso</h1>
        <p>L&apos;accesso dimostrativo è disattivato in questo ambiente.</p>
      </>
    );
  }
  const { errore } = await searchParams;
  const db = await getDb();
  const allievi = await db.query<{ id: string; nome: string }>("SELECT id, nome FROM allievi ORDER BY id");
  const docenti = await db.query<{ id: string; nome: string }>("SELECT id, nome FROM docenti ORDER BY id");

  return (
    <>
      <h1>Accesso dimostrativo</h1>
      <p className="sottotitolo">
        Scegli un utente inventato. In produzione qui c&apos;è l&apos;autenticazione vera con verifica dell&apos;identità
        (CAL-07).
      </p>
      {errore && <p className="errore">Utente non trovato.</p>}
      <form action={entra}>
        <h2>Allievi</h2>
        <div className="utenti">
          {allievi.map((a) => (
            <Utente key={a.id} {...a} />
          ))}
        </div>
        <h2>Docenti</h2>
        <div className="utenti">
          {docenti.map((d) => (
            <Utente key={d.id} {...d} />
          ))}
        </div>
        <h2>Amministrazione</h2>
        <div className="utenti">
          <Utente {...ISPETTORE_DEMO} />
        </div>
        <p className="nota">L&apos;ispettore vede registri e report in sola visione (CAL-05, CAM-03).</p>
      </form>
    </>
  );
}
