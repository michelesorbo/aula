// Caricamento di un file. ?corso=<id>: materiale di un corso che si può
// modificare. ?copertina=<id>: immagine di copertina dello stesso corso.
// ?logo=<id>: immagine per i layout degli attestati del corso; ?logo=piattaforma
// per quelli di tutti, solo l'amministratore.
// ?lezione=<id>: consegna di un allievo per un compito.
import { getDb, impostaCopertina } from "@/lib/dominio";
import { cancellaFile, rispondi, salvaFile } from "@/lib/archivio";
import { iscrizioneAlCorso, puoModificareCorso } from "@/lib/permessi";
import { uuid } from "@/lib/modulo";
import { leggiSessione } from "@/lib/sessione";

const vietato = (messaggio: string, status = 403) => Response.json({ errore: messaggio }, { status });

export async function POST(request: Request): Promise<Response> {
  return rispondi(async () => {
    const sessione = await leggiSessione();
    if (!sessione) return vietato("Sessione scaduta: accedi di nuovo.", 401);
    const parametri = new URL(request.url).searchParams;

    const corsoId = parametri.get("corso");
    if (corsoId) {
      if (!(await puoModificareCorso(sessione, corsoId))) return vietato("Non puoi modificare questo corso.");
      return Response.json(await salvaFile(request, { uso: "materiale", corsoId, utenteId: sessione.id }));
    }

    const copertinaDi = parametri.get("copertina");
    if (copertinaDi) {
      if (!(await puoModificareCorso(sessione, copertinaDi))) return vietato("Non puoi modificare questo corso.");
      const file = await salvaFile(request, { uso: "copertina", corsoId: copertinaDi, utenteId: sessione.id });
      const vecchio = await impostaCopertina(copertinaDi, file.id, sessione.id, await getDb());
      if (vecchio) await cancellaFile(vecchio);
      return Response.json({ id: file.id });
    }

    const logoDi = parametri.get("logo");
    if (logoDi) {
      const corso = logoDi === "piattaforma" ? null : logoDi;
      if (!(corso === null ? sessione.ruolo === "amministratore" : await puoModificareCorso(sessione, corso))) return vietato("Non puoi modificare questo layout.");
      return Response.json(await salvaFile(request, { uso: "logo", corsoId: corso, utenteId: sessione.id }));
    }

    const lezioneId = uuid(parametri.get("lezione"));
    const db = await getDb();
    const [lezione] = await db.query<{ corso_id: string }>(
      "SELECT m.corso_id FROM lezioni l JOIN moduli m ON m.id = l.modulo_id WHERE l.id = $1 AND l.tipo = 'compito' AND l.pubblicata",
      [lezioneId],
    );
    if (sessione.ruolo !== "allievo" || !lezione || !(await iscrizioneAlCorso(sessione.id, lezione.corso_id))) return vietato("Compito non trovato.", 404);
    return Response.json(await salvaFile(request, { uso: "consegna", corsoId: null, utenteId: sessione.id }));
  });
}
