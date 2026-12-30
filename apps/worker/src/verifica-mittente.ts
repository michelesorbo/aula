// Controlla nel DNS se il dominio del mittente autorizza la spedizione: SPF, DKIM
// e DMARC. Senza, le caselle vere rifiutano i messaggi o li mettono nello spam.
import { resolveTxt } from "node:dns/promises";

export type Voce = { cosa: string; stato: "ok" | "attenzione" | "problema"; dettagli: string };
/** Record TXT di un nome; elenco vuoto se non ce ne sono. */
export type LeggiTxt = (nome: string) => Promise<string[]>;

const leggiDns: LeggiTxt = async (nome) => {
  try {
    return (await resolveTxt(nome)).map((pezzi) => pezzi.join(""));
  } catch (errore) {
    if (["ENOTFOUND", "ENODATA"].includes((errore as NodeJS.ErrnoException).code ?? "")) return [];
    throw errore;
  }
};

async function spf(dominio: string, leggi: LeggiTxt): Promise<Omit<Voce, "cosa">> {
  const record = (await leggi(dominio)).filter((r) => /^v=spf1(\s|$)/i.test(r));
  if (record.length === 0) return { stato: "problema", dettagli: `${dominio} non ha un record SPF: pubblica quello indicato dal fornitore del servizio email.` };
  if (record.length > 1) return { stato: "problema", dettagli: `${dominio} ha ${record.length} record SPF: ne vale uno solo, vanno uniti.` };
  const testo = record[0]!;
  const finale = /(?:^|\s)([+?~-]?)all(?:\s|$)/i.exec(testo)?.[1];
  if (finale === "" || finale === "+") return { stato: "problema", dettagli: `il record autorizza chiunque a spedire: deve finire con ~all o -all. Ora è: ${testo}` };
  if (finale === "?" || (finale === undefined && !/\sredirect=/i.test(testo))) return { stato: "attenzione", dettagli: `il record non esclude nessuno: di solito finisce con ~all o -all. Ora è: ${testo}` };
  return { stato: "ok", dettagli: `${testo} (controlla che comprenda il tuo fornitore)` };
}

async function dkim(dominio: string, selettore: string, leggi: LeggiTxt): Promise<Omit<Voce, "cosa">> {
  const nome = `${selettore}._domainkey.${dominio}`;
  const chiave = (await leggi(nome)).map((r) => /(?:^|;)\s*p\s*=([^;]*)/i.exec(r)?.[1]?.replace(/\s/g, "")).find((p) => p !== undefined);
  if (chiave === undefined) return { stato: "problema", dettagli: `${nome} non contiene una chiave: pubblica il record indicato dal fornitore.` };
  if (!chiave) return { stato: "problema", dettagli: `la chiave di ${nome} è stata revocata: chiedine una nuova al fornitore.` };
  return { stato: "ok", dettagli: `chiave pubblicata in ${nome}` };
}

async function dmarc(dominio: string, leggi: LeggiTxt): Promise<Omit<Voce, "cosa">> {
  // Se il sottodominio non ha una regola propria vale quella del dominio sopra.
  for (let parti = dominio.split("."); parti.length >= 2; parti = parti.slice(1)) {
    const nome = `_dmarc.${parti.join(".")}`;
    const record = (await leggi(nome)).filter((r) => /^v=DMARC1\s*(;|$)/i.test(r));
    if (record.length > 1) return { stato: "problema", dettagli: `${nome} ha ${record.length} record DMARC: ne vale uno solo.` };
    if (record[0]) return { stato: "ok", dettagli: `${record[0]} (in ${nome})` };
  }
  return { stato: "attenzione", dettagli: `manca _dmarc.${dominio}: per iniziare basta "v=DMARC1; p=none". Alcune caselle lo pretendono da chi spedisce molto.` };
}

/** Controlla il dominio del mittente. I `selettori` DKIM li indica il fornitore: dal DNS non si possono elencare. */
export async function verificaMittente(mittente: string, selettori: readonly string[], leggi: LeggiTxt = leggiDns): Promise<Voce[]> {
  const dominio = mittente.slice(mittente.lastIndexOf("@") + 1).toLowerCase();
  const prova = async (cosa: string, controllo: () => Promise<Omit<Voce, "cosa">>): Promise<Voce> => {
    try {
      return { cosa, ...(await controllo()) };
    } catch (errore) {
      return { cosa, stato: "problema", dettagli: `il DNS non risponde (${(errore as NodeJS.ErrnoException).code ?? "errore"}): riprova.` };
    }
  };
  return Promise.all([
    prova("SPF", () => spf(dominio, leggi)),
    ...(selettori.length > 0
      ? selettori.map((s) => prova("DKIM", () => dkim(dominio, s, leggi)))
      : [prova("DKIM", async () => ({ stato: "attenzione", dettagli: "non controllato: aggiungi --dkim=<selettore>, il nome che il fornitore mette prima di ._domainkey." }))]),
    prova("DMARC", () => dmarc(dominio, leggi)),
  ]);
}
