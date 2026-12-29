import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo } from "@/components/Pagina";
import { getDb, leggiImpostazioni, postaAttiva } from "@/lib/dominio";
import { accessoDemoAbilitato, leggiSessione, type Ruolo } from "@/lib/sessione";
import { ritornoSicuro } from "@/lib/vendite";
import { accedi, entra } from "./azioni";

export const metadata: Metadata = { title: "Accesso" };

const GRUPPI: Array<[Ruolo, string]> = [
  ["amministratore", "Amministrazione"],
  ["docente", "Docenti"],
  ["allievo", "Allievi"],
  ["ispettore", "Ispettori (sola lettura)"],
];

async function AccessoDemo({ errore, torna }: { errore: boolean; torna: string }) {
  const db = await getDb();
  const utenti = await db.query<{ id: string; nome: string; ruolo: Ruolo }>(
    "SELECT id, nome, ruolo FROM utenti WHERE stato = 'attivo' AND email LIKE '%@example.test' ORDER BY id LIMIT 60",
  );
  if (utenti.length === 0) return null;
  return (
    <form action={entra} className="scheda">
      <input type="hidden" name="torna" value={torna} />
      <h2>Prova con un utente demo</h2>
      <p className="nota">Persone inventate, senza password. In produzione questo riquadro non compare.</p>
      {errore && <p className="messaggio errore">Utente non trovato.</p>}
      {GRUPPI.map(([ruolo, nome]) => (
        <div className="utenti" key={ruolo}>
          <h3>{nome}</h3>
          {utenti
            .filter((u) => u.ruolo === ruolo)
            .map((u) => (
              <button key={u.id} type="submit" name="utente" value={u.id}>
                {u.nome}
                <small>{u.id}</small>
              </button>
            ))}
        </div>
      ))}
    </form>
  );
}

export default async function Accesso({ searchParams }: { searchParams: Promise<{ errore?: string; torna?: string }> }) {
  const { errore, torna: richiesto } = await searchParams;
  const torna = ritornoSicuro(richiesto);
  if (await leggiSessione()) redirect(torna || "/pannello");
  const { vendite } = await leggiImpostazioni(await getDb());
  return (
    <div className="accesso">
      <div className="copertina">
        <p className="marchio">
          <span aria-hidden="true">A</span>Aula
        </p>
        <div>
          <h1>Il corso, dalla prima lezione all&apos;attestato.</h1>
          <p>Lezioni, esercizi, dirette e registro presenze in un solo posto.</p>
        </div>
        <p>
          <Link href="/catalogo" style={{ color: "inherit" }}>
            Catalogo dei corsi
          </Link>
          {" · "}
          <Link href="/verifica" style={{ color: "inherit" }}>
            Verifica un attestato
          </Link>
        </p>
      </div>
      <section>
        <h2 style={{ margin: 0, fontSize: "1.5rem" }}>Accedi</h2>
        <Modulo azione={accedi} invio="Accedi" valori={{ torna }}>
          <Campo nome="Email">
            <input type="email" name="email" autoComplete="username" required />
          </Campo>
          <Campo nome="Password" aiuto={postaAttiva() ? undefined : "Primo accesso o password dimenticata? Chiedi un link alla segreteria."}>
            <input type="password" name="password" autoComplete="current-password" required />
          </Campo>
        </Modulo>
        {postaAttiva() && (
          <p style={{ margin: 0 }}>
            <Link href="/password-dimenticata">Primo accesso o password dimenticata?</Link>
          </p>
        )}
        {vendite.registrazioneAperta && (
          <p style={{ margin: 0 }}>
            Prima volta qui? <Link href={`/registrazione${torna && `?torna=${encodeURIComponent(torna)}`}`}>Crea un account</Link>
          </p>
        )}
        {accessoDemoAbilitato() && <AccessoDemo errore={errore !== undefined} torna={torna} />}
      </section>
    </div>
  );
}
