// Password: scrypt con i parametri minimi indicati da OWASP (N=2^17, r=8, p=1).
// Formato salvato: scrypt$<log2 N>$<r>$<p>$<sale>$<chiave>, base64url.
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const LOG_N = 17;
const R = 8;
const P = 1;
const LUNGHEZZA = 32;

export const LUNGHEZZA_MINIMA_PASSWORD = 12;
const LUNGHEZZA_MASSIMA_PASSWORD = 200;

function deriva(password: string, sale: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const N = 2 ** logN;
  return new Promise((risolvi, rifiuta) => {
    scrypt(password.normalize("NFKC"), sale, LUNGHEZZA, { N, r, p, maxmem: 256 * N * r }, (errore, chiave) =>
      errore ? rifiuta(errore) : risolvi(chiave),
    );
  });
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
let fittizio: Promise<string> | undefined;

export async function verificaPassword(password: string, salvato: string | null): Promise<boolean> {
  const daUsare = salvato ?? (await (fittizio ??= cifraPassword(randomBytes(16).toString("hex"))));
  const [schema, logN, r, p, sale, chiave] = daUsare.split("$");
  // Limite su N: un valore manomesso non deve esaurire la memoria.
  if (schema !== "scrypt" || !sale || !chiave || Number(logN) > 18 || password.length > LUNGHEZZA_MASSIMA_PASSWORD) return false;
  const attesa = Buffer.from(chiave, "base64url");
  const ottenuta = await deriva(password, Buffer.from(sale, "base64url"), Number(logN), Number(r), Number(p));
  return salvato !== null && attesa.length === ottenuta.length && timingSafeEqual(attesa, ottenuta);
}
