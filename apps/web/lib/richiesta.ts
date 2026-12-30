// Da dove arriva una richiesta e con quale indirizzo Aula si presenta fuori.
import { headers } from "next/headers";

/**
 * Ultimo indirizzo di X-Forwarded-For aggiunto da un proxy nostro. I valori più a
 * sinistra li può scrivere chi chiama, quindi non si usano. Con più proxy davanti
 * ad Aula (per esempio una CDN) AULA_PROXY_FIDATI dice quanti sono.
 */
export function indirizzoDa(catena: string | null, proxy: string | undefined = process.env.AULA_PROXY_FIDATI): string {
  const indirizzi = (catena ?? "").split(",").map((i) => i.trim()).filter(Boolean);
  const quanti = Math.max(1, Number.parseInt(proxy ?? "", 10) || 1);
  return indirizzi.at(-quanti) ?? indirizzi[0] ?? "locale";
}

export const indirizzoClient = async (): Promise<string> => indirizzoDa((await headers()).get("x-forwarded-for"));

/**
 * Indirizzo completo di una pagina di Aula, da dare ad altri servizi. Dietro il proxy
 * `request.url` è quello interno (localhost:3000): vale solo se manca AULA_URL.
 */
export const indirizzoPubblico = (percorso: string, request: Request, base: string | undefined = process.env.AULA_URL): string =>
  new URL(percorso, base || request.url).toString();
