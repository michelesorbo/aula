// Indirizzo di chi fa la richiesta: serve solo a limitare i tentativi ripetuti.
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
