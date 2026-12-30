// Aiuti per catalogo e ordini.
import { headers } from "next/headers";
import { leggiConfigStripe, mancanzeVendita, type ConfigStripe, type Impostazioni, type MetodoPagamento } from "@/lib/dominio";
import { accessoDemoAbilitato } from "@/lib/sessione";

/** Chiavi di Stripe, se presenti e adatte a questa installazione. */
export const configStripe = (): ConfigStripe | null => leggiConfigStripe(process.env, accessoDemoAbilitato()).config;
export const statoStripe = (): string => leggiConfigStripe(process.env, accessoDemoAbilitato()).stato;

/** Senza Stripe la demo propone un pagamento simulato. In produzione non compare. */
export const pagamentoSimulato = (): boolean => accessoDemoAbilitato() && configStripe() === null;

/**
 * Metodi proposti a chi compra. Fuori dalla demo non se ne propone nessuno finché
 * mancano i dati di chi vende o le condizioni sono quelle di esempio.
 */
export function metodiPagamento(impostazioni: Pick<Impostazioni, "ente" | "vendite" | "condizioniVendita" | "recesso">): MetodoPagamento[] {
  if (!accessoDemoAbilitato() && mancanzeVendita(impostazioni).length > 0) return [];
  const { vendite } = impostazioni;
  return [...(configStripe() || pagamentoSimulato() ? (["online"] as const) : []), ...(vendite.iban ? (["bonifico"] as const) : [])];
}

/** Indirizzo a cui Stripe riporta l'allievo. */
export async function indirizzoPubblico(): Promise<string> {
  return process.env.AULA_URL || (await headers()).get("origin") || "http://localhost:3000";
}

/** Pagina a cui tornare dopo l'accesso: solo catalogo e iscrizione, mai un indirizzo esterno. Vuoto se non ammessa. */
export function ritornoSicuro(valore: unknown): string {
  return typeof valore === "string" && /^\/(catalogo|iscrizione)(\/[A-Za-z0-9-]{1,60})?$/.test(valore) ? valore : "";
}
