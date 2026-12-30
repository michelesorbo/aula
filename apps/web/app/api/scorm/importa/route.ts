// Carica un pacchetto SCORM (zip) in un corso. Il contenuto è input non fidato:
// i controlli sono in packages/core/src/scorm/importa.ts.
import { randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { ErroreUtente, getDb, importaPacchettoScorm } from "@/lib/dominio";
import { MASSIMO_SCORM, rispondi, scaricaCorpo } from "@/lib/archivio";
import { pacchettiEsterniAmmessi } from "@/lib/origine-scorm";
import { puoModificareCorso } from "@/lib/permessi";
import { leggiSessione } from "@/lib/sessione";

export async function POST(request: Request): Promise<Response> {
  return rispondi(async () => {
    const sessione = await leggiSessione();
    if (!sessione) return Response.json({ errore: "Sessione scaduta: accedi di nuovo." }, { status: 401 });
    const corsoId = new URL(request.url).searchParams.get("corso") ?? "";
    if (!(await puoModificareCorso(sessione, corsoId))) return Response.json({ errore: "Non puoi modificare questo corso." }, { status: 403 });

    if (!pacchettiEsterniAmmessi()) throw new ErroreUtente("Per caricare pacchetti fatti da altri serve un indirizzo separato per gli SCORM: lo imposta chi gestisce il server.");

    const { percorso } = await scaricaCorpo(request, MASSIMO_SCORM);
    try {
      const pacchettoId = `PKG-${randomBytes(4).toString("hex").toUpperCase()}`;
      const esito = await importaPacchettoScorm({ pacchettoId, corsoId, percorsoZip: percorso, attore: sessione.id }, await getDb());
      return Response.json(esito);
    } catch (errore) {
      // Un errore del disco o del database non riguarda il pacchetto, e può dire troppo del server.
      if (errore instanceof Error && "code" in errore) throw errore;
      const motivo = errore instanceof Error ? errore.message : "errore sconosciuto";
      throw new ErroreUtente(`Pacchetto non valido: ${/central directory/i.test(motivo) ? "il file non è uno zip, oppure è incompleto." : motivo}`);
    } finally {
      await rm(percorso, { force: true });
    }
  });
}
