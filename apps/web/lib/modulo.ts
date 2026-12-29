// Aiuti per le Server Action: lettura dei campi e messaggi di errore.
import { refresh } from "next/cache";
import { ErroreUtente } from "@/lib/dominio";
import { FORMATO_UUID } from "@/lib/permessi";

/** Risposta di un'azione, mostrata da components/Modulo.tsx. */
export type Esito = { errore?: string; ok?: string; link?: string } | null;

/** Esegue l'azione e trasforma gli errori previsti in un messaggio. Gli altri proseguono. */
export async function tenta(azione: () => Promise<Esito | void>): Promise<Esito> {
  try {
    const esito = (await azione()) ?? { ok: "Salvato." };
    refresh();
    return esito;
  } catch (errore) {
    if (errore instanceof ErroreUtente) return { errore: errore.message };
    throw errore;
  }
}

export const campo = (dati: FormData, nome: string, massimo = 5000): string => {
  const v = dati.get(nome);
  return typeof v === "string" ? v.trim().slice(0, massimo) : "";
};
export const spunta = (dati: FormData, nome: string): boolean => dati.get(nome) !== null;

export function obbligatorio(dati: FormData, nome: string, etichetta: string, massimo = 5000): string {
  const v = campo(dati, nome, massimo);
  if (!v) throw new ErroreUtente(`Compila il campo "${etichetta}".`);
  return v;
}

export function scelta<T extends string>(dati: FormData, nome: string, ammessi: readonly T[]): T {
  const v = campo(dati, nome, 100) as T;
  if (!ammessi.includes(v)) throw new ErroreUtente("Scelta non valida.");
  return v;
}

export function numero(dati: FormData, nome: string, etichetta: string, minimo: number, massimo: number): number {
  const v = campo(dati, nome, 20);
  const n = Number(v);
  if (v === "" || !Number.isInteger(n) || n < minimo || n > massimo) throw new ErroreUtente(`${etichetta}: un numero intero tra ${minimo} e ${massimo}.`);
  return n;
}

export function giorno(dati: FormData, nome: string, etichetta: string): string {
  const v = campo(dati, nome, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new ErroreUtente(`${etichetta}: data non valida.`);
  return v;
}

export function uuid(valore: unknown): string {
  if (typeof valore !== "string" || !FORMATO_UUID.test(valore)) throw new ErroreUtente("Elemento non trovato.");
  return valore;
}
