// Limiti d'uso: quante volte la stessa persona, o lo stesso indirizzo, può ripetere
// un'azione in un certo tempo. Le righe stanno in `tentativi_accesso`: `email` è il
// nome dell'azione tra parentesi, `indirizzo` dice chi la ripete.
import type { Db } from "../../../db/src/client.ts";

/** Una richiesta alla volta per chiave: chi arriva dopo vede già contata quella di prima. */
export async function inFila(chiave: string, tx: Db): Promise<void> {
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`aula.limite.${chiave}`]);
}

/**
 * Conta l'azione PRIMA di eseguirla, nella stessa transazione in cui controlla il
 * limite: molte richieste insieme non lo superano. Falso se il limite è raggiunto.
 */
export async function entroIlLimite(azione: `(${string})`, chi: string, limite: { massimo: number; minuti: number }, db: Db): Promise<boolean> {
  return db.transazione(async (tx) => {
    await inFila(`${azione}.${chi}`, tx);
    const [recenti] = await tx.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM tentativi_accesso WHERE email = $1 AND indirizzo = $2 AND avvenuto_il > now() - make_interval(mins => $3)",
      [azione, chi, limite.minuti],
    );
    if (recenti!.n >= limite.massimo) return false;
    await tx.query("INSERT INTO tentativi_accesso (email, indirizzo, riuscito) VALUES ($1, $2, true)", [azione, chi]);
    return true;
  });
}
