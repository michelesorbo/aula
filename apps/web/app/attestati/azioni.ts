"use server";

// Layout degli attestati: della piattaforma (amministratore) e dei corsi (chi li può modificare).
import { redirect } from "next/navigation";
import {
  creaLayout, dichiaraLayout, eliminaLayout, ErroreUtente, getDb, layoutPerCorso, layoutPiattaforma, salvaLayout, scegliLayoutCorso, type Layout,
} from "@/lib/dominio";
import { cancellaFile } from "@/lib/archivio";
import { MODELLI_LAYOUT } from "@/lib/didattica";
import { campo, obbligatorio, scelta, tenta, uuid, type Esito } from "@/lib/modulo";
import { richiediCorsoModificabile, richiediLayoutModificabile } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";

const indirizzoEditor = (corsoId: string | null, id: string) => (corsoId ? `/progettazione/${corsoId}/attestato/${id}` : `/amministrazione/layout-attestati/${id}`);

/** Nuovo layout, da un modello o dalla copia di un altro. Senza `corsoId` è della piattaforma. */
export async function nuovoLayout(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const db = await getDb();
    const corso = campo(dati, "corsoId", 60);
    const { sessione, corsoId } = corso
      ? await richiediCorsoModificabile(corso).then((r) => ({ sessione: r.sessione, corsoId: r.corso.id }))
      : { sessione: await richiediRuolo("amministratore"), corsoId: null };
    const base = obbligatorio(dati, "base", "Parti da", 60);
    const modello = MODELLI_LAYOUT.find((m) => m.id === base);
    let origine: Layout | null = null;
    if (!modello) {
      origine = (corsoId ? await layoutPerCorso(corsoId, db) : await layoutPiattaforma(db)).find((l) => l.id === base) ?? null;
      if (!origine) throw new ErroreUtente("Il layout di partenza non c'è più: ricarica la pagina.");
    }
    const id = await creaLayout({ corsoId, nome: obbligatorio(dati, "nome", "Nome", 120), disegno: (modello ?? origine)!.disegno, origine }, sessione.id, db);
    redirect(indirizzoEditor(corsoId, id));
  });
}

export async function salvaDisegno(layoutId: string, dati: { nome: string; disegno: unknown }): Promise<Esito> {
  return tenta(async () => {
    const { sessione, layout } = await richiediLayoutModificabile(uuid(layoutId));
    for (const file of await salvaLayout(layout.id, { nome: String(dati.nome ?? ""), disegno: dati.disegno }, sessione.id, await getDb())) await cancellaFile(file);
    return { ok: "Layout salvato." };
  });
}

export async function togliLayout(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, layout } = await richiediLayoutModificabile(uuid(campo(dati, "layoutId", 40)));
    for (const file of await eliminaLayout(layout.id, sessione.id, await getDb())) await cancellaFile(file);
    return { ok: "Layout eliminato." };
  });
}

export async function dichiara(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const sessione = await richiediRuolo("amministratore");
    const ruolo = scelta(dati, "ruolo", ["bozza", "predefinito", "principale"]);
    await dichiaraLayout(uuid(campo(dati, "layoutId", 40)), ruolo, sessione.id, await getDb());
    return {};
  });
}

export async function usaLayout(_precedente: Esito, dati: FormData): Promise<Esito> {
  return tenta(async () => {
    const { sessione, corso } = await richiediCorsoModificabile(campo(dati, "corsoId", 60));
    const layoutId = campo(dati, "layoutId", 40);
    await scegliLayoutCorso(corso.id, layoutId ? uuid(layoutId) : null, sessione.id, await getDb());
    return { ok: "Fatto: vale per gli attestati emessi da ora in poi." };
  });
}
