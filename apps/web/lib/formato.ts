const formatoData = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", dateStyle: "medium" });
const formatoDataOra = new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", dateStyle: "medium", timeStyle: "short" });

export const data = (valore: string | Date) => formatoData.format(new Date(valore));
export const dataOra = (valore: string | Date) => formatoDataOra.format(new Date(valore));

export function minuti(totale: number): string {
  const ore = Math.floor(totale / 60);
  const resto = totale % 60;
  return ore > 0 ? `${ore} h ${String(resto).padStart(2, "0")} min` : `${resto} min`;
}

export const STATI_TENTATIVO: Record<string, string> = {
  non_iniziato: "Da iniziare",
  in_corso: "In corso",
  completato: "Completato",
  superato: "Superato",
  non_superato: "Non superato",
};
