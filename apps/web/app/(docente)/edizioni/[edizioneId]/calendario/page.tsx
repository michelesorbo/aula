import type { Metadata } from "next";
import Link from "next/link";
import Calendario from "@/components/Calendario";
import Modulo from "@/components/Modulo";
import { Campo, Vuoto } from "@/components/Pagina";
import QuoteFad from "@/components/QuoteFad";
import { calendarioAsincrono, getDb, quotaFadEdizione, regoleRegione, scadenzaFruizione, strutturaCorso } from "@/lib/dominio";
import { data } from "@/lib/formato";
import { sessioniInCalendario } from "@/lib/letture";
import { richiediEdizione, type Edizione } from "@/lib/permessi";
import { nuovaSessione, salvaAttivitaOnline } from "../../azioni";
import Intestazione from "../Intestazione";
import CampiSessione from "./CampiSessione";

export const metadata: Metadata = { title: "Calendario" };

export default async function CalendarioEdizione({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione, gestisce } = await richiediEdizione((await params).edizioneId);
  const sessioni = await sessioniInCalendario(sessione, { edizioneId: edizione.id });
  const regole = regoleRegione(edizione.regione);
  const fad = await quotaFadEdizione(edizione.id, await getDb());
  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo} />
      <div className="pila">
        {sessioni.length === 0 && <Vuoto titolo="Nessuna lezione in calendario" />}
        {sessioni.length > 0 && (
          <Calendario
            sessioni={sessioni}
            azioni={(s) => (
              <Link className="pulsante secondario piccolo" href={`/edizioni/${edizione.id}/calendario/${s.id}`}>
                {gestisce ? "Gestisci" : "Presenze"}
                <span className="solo-lettori">: {s.titolo}</span>
              </Link>
            )}
          />
        )}
        {gestisce && edizione.stato !== "conclusa" && (
          <details className="apribile" open={sessioni.length === 0}>
            <summary>Aggiungi una lezione in calendario</summary>
            <div>
              <Modulo azione={nuovaSessione} invio="Aggiungi lezione" valori={{ edizioneId: edizione.id }} svuota>
                <CampiSessione />
              </Modulo>
            </div>
          </details>
        )}
        {fad && (
          <section>
            <h2>Ore previste</h2>
            <QuoteFad {...fad} />
          </section>
        )}
        {regole.giorniFruizioneAsincrona !== null && <AttivitaOnline edizione={edizione} giorni={regole.giorniFruizioneAsincrona} modificabile={gestisce && edizione.stato !== "conclusa"} />}
      </div>
    </>
  );
}

/** Dove la Regione fissa un termine (CAM-06): il giorno in cui ogni attività online è messa a calendario. */
async function AttivitaOnline({ edizione, giorni, modificabile }: { edizione: Edizione; giorni: number; modificabile: boolean }) {
  const db = await getDb();
  const [moduli, calendario] = await Promise.all([strutturaCorso(edizione.corso_id, db, { soloPubblicate: true }), calendarioAsincrono(edizione.id, db)]);
  const lezioni = moduli.flatMap((m) => m.lezioni);
  const giornoDi = new Map(calendario.map((c) => [c.lezioneId, c.calendarizzatoIl]));
  const termine = (lezioneId: string) => {
    const giorno = giornoDi.get(lezioneId);
    return giorno ? `Entro le 24:00 del ${data(scadenzaFruizione(giorno, regoleRegione(edizione.regione))!)}.` : "Nessuna data: nessun controllo.";
  };
  return (
    <section>
      <h2>Attività online</h2>
      <p className="nota">
        In {edizione.regione} ogni attività online va seguita entro {giorni} giorni dalla data in calendario (CAM-06, regola in bozza). Chi non lo fa compare negli avvisi del registro.
      </p>
      {lezioni.length === 0 ? (
        <p>Il corso non ha ancora lezioni pubblicate.</p>
      ) : modificabile ? (
        <Modulo azione={salvaAttivitaOnline} invio="Salva le date" valori={{ edizioneId: edizione.id }}>
          <div className="campi">
            {lezioni.map((l) => (
              <Campo key={l.id} nome={l.titolo} aiuto={termine(l.id)}>
                <input type="date" name={`giorno-${l.id}`} defaultValue={giornoDi.get(l.id) ?? ""} min={edizione.data_inizio} max={edizione.data_fine} />
              </Campo>
            ))}
          </div>
        </Modulo>
      ) : (
        <ul>
          {lezioni.map((l) => (
            <li key={l.id}>
              {l.titolo} <span className="nota">{termine(l.id)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
