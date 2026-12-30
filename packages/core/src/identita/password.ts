// Password: scrypt con i parametri minimi indicati da OWASP (N=2^17, r=8, p=1).
// Formato salvato: scrypt$<log2 N>$<r>$<p>$<sale>$<chiave>, base64url.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { ErroreUtente } from "../errori.ts";

const LOG_N = 17;
const R = 8;
const P = 1;
const LUNGHEZZA = 32;

export const LUNGHEZZA_MINIMA_PASSWORD = 12;
const LUNGHEZZA_MASSIMA_PASSWORD = 200;

// Ogni calcolo occupa un processore e 128 MB. Se ne fanno pochi alla volta e gli altri
// aspettano: così una raffica di accessi non ferma le pagine di chi sta studiando.
const INSIEME = 2;
const IN_ATTESA = 80;
type Fila = { attivi: number; attesa: Array<() => void> };
// Su globalThis: Next.js compila ogni route separatamente, ma il server è uno solo.
const FILA = Symbol.for("aula.password.fila");

async function conTurno<T>(calcolo: () => Promise<T>): Promise<T> {
  const fila = ((globalThis as { [FILA]?: Fila })[FILA] ??= { attivi: 0, attesa: [] });
  if (fila.attivi < INSIEME) fila.attivi++;
  else {
    if (fila.attesa.length >= IN_ATTESA) throw new ErroreUtente("In questo momento stanno entrando molte persone: riprova tra qualche secondo.");
    // Chi finisce cede il suo posto: `attivi` non cambia.
    await new Promise<void>((avanti) => fila.attesa.push(avanti));
  }
  try {
    return await calcolo();
  } finally {
    const prossimo = fila.attesa.shift();
    if (prossimo) prossimo();
    else fila.attivi--;
  }
}

function deriva(password: string, sale: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const N = 2 ** logN;
  return conTurno(
    () =>
      new Promise((risolvi, rifiuta) => {
        scrypt(password.normalize("NFKC"), sale, LUNGHEZZA, { N, r, p, maxmem: 256 * N * r }, (errore, chiave) =>
          errore ? rifiuta(errore) : risolvi(chiave),
        );
      }),
  );
}

/** Motivo per cui la password non va bene, o null. */
export function problemaPassword(password: string): string | null {
  if (password.length < LUNGHEZZA_MINIMA_PASSWORD) return `Servono almeno ${LUNGHEZZA_MINIMA_PASSWORD} caratteri.`;
  if (password.length > LUNGHEZZA_MASSIMA_PASSWORD) return "Password troppo lunga.";
  if (new Set(password).size < 5) return "Password troppo semplice: usa più caratteri diversi.";
  return null;
}

export async function cifraPassword(password: string): Promise<string> {
  const sale = randomBytes(16);
  const chiave = await deriva(password, sale, LOG_N, R, P);
  return ["scrypt", LOG_N, R, P, sale.toString("base64url"), chiave.toString("base64url")].join("$");
}

// Hash di confronto per gli utenti inesistenti: la risposta impiega lo stesso
// tempo e non rivela quali email sono registrate.
// Non è la chiave di nessuna password: sono byte a caso nel formato giusto.
const FITTIZIO = ["scrypt", LOG_N, R, P, randomBytes(16).toString("base64url"), randomBytes(LUNGHEZZA).toString("base64url")].join("$");

export async function verificaPassword(password: string, salvato: string | null): Promise<boolean> {
  const [schema, logN, r, p, sale, chiave] = (salvato ?? FITTIZIO).split("$");
  // Limite su N: un valore manomesso non deve esaurire la memoria.
  if (schema !== "scrypt" || !sale || !chiave || Number(logN) > 18 || password.length > LUNGHEZZA_MASSIMA_PASSWORD) return false;
  const attesa = Buffer.from(chiave, "base64url");
  const ottenuta = await deriva(password, Buffer.from(sale, "base64url"), Number(logN), Number(r), Number(p));
  return salvato !== null && attesa.length === ottenuta.length && timingSafeEqual(attesa, ottenuta);
}
