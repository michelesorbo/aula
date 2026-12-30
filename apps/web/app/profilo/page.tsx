import type { Metadata } from "next";
import AvvisoEmail from "@/components/AvvisoEmail";
import Modulo from "@/components/Modulo";
import { Campo, Spunta, Titolo } from "@/components/Pagina";
import { getDb, postaAttiva } from "@/lib/dominio";
import { data, dataOra, NOMI_RUOLO } from "@/lib/formato";
import { richiediRuolo } from "@/lib/sessione";
import { nuovaPassword, salvaNotificheEmail } from "./azioni";

export const metadata: Metadata = { title: "Profilo" };

const DOCUMENTI: Record<string, string> = { privacy: "Informativa sulla privacy", condizioni: "Condizioni d'uso" };

export default async function Profilo() {
  const sessione = await richiediRuolo("allievo", "docente", "amministratore", "ispettore");
  const db = await getDb();
  const [[utente], [anagrafica], consensi] = await Promise.all([
    db.query<{ password: boolean; valido_fino: string | null; email_notifiche: boolean }>("SELECT password_hash IS NOT NULL AS password, valido_fino::text, email_notifiche FROM utenti WHERE id = $1", [sessione.id]),
    db.query<{ codice_fiscale: string | null; data_nascita: string | null; luogo_nascita: string | null; telefono: string | null }>(
      "SELECT codice_fiscale, data_nascita::text, luogo_nascita, telefono FROM allievi WHERE id = $1",
      [sessione.id],
    ),
    db.query<{ documento: string; versione: number; accettato_il: Date }>(
      "SELECT documento, versione, accettato_il FROM consensi WHERE utente_id = $1 ORDER BY accettato_il DESC",
      [sessione.id],
    ),
  ]);

  return (
    <>
      <Titolo titolo="Profilo" sotto="I tuoi dati e la tua password." />
      <AvvisoEmail utenteId={sessione.id} />
      <div className="griglia">
        <section className="scheda">
          <h2>Dati personali</h2>
          <dl>
            <dt>Nome</dt>
            <dd>{sessione.nome}</dd>
            <dt>Email</dt>
            <dd>{sessione.email}</dd>
            <dt>Codice</dt>
            <dd>
              {sessione.id} · {NOMI_RUOLO[sessione.ruolo]}
            </dd>
            {anagrafica && (
              <>
                <dt>Codice fiscale</dt>
                <dd>{anagrafica.codice_fiscale ?? "da completare"}</dd>
                <dt>Nascita</dt>
                <dd>{[anagrafica.data_nascita && data(anagrafica.data_nascita), anagrafica.luogo_nascita].filter(Boolean).join(", ") || "da completare"}</dd>
                <dt>Telefono</dt>
                <dd>{anagrafica.telefono ?? "—"}</dd>
              </>
            )}
            {utente?.valido_fino && (
              <>
                <dt>Accesso fino al</dt>
                <dd>{data(utente.valido_fino)}</dd>
              </>
            )}
          </dl>
          <p className="nota">Per correggere un dato scrivi alla segreteria: compare sull&apos;attestato.</p>
        </section>
        <section className="scheda">
          <h2>Password</h2>
          {utente?.password ? (
            <Modulo azione={nuovaPassword} invio="Cambia password" svuota>
              <Campo nome="Password attuale">
                <input type="password" name="attuale" autoComplete="current-password" required />
              </Campo>
              <Campo nome="Nuova password" aiuto="Almeno 12 caratteri.">
                <input type="password" name="nuova" autoComplete="new-password" minLength={12} required />
              </Campo>
              <Campo nome="Ripeti la nuova password">
                <input type="password" name="ripetuta" autoComplete="new-password" required />
              </Campo>
            </Modulo>
          ) : (
            <p>Questo account non ha ancora una password: la segreteria può mandarti un link per sceglierla.</p>
          )}
        </section>
        {postaAttiva() && (
          <section className="scheda">
            <h2>Email</h2>
            <Modulo azione={salvaNotificheEmail} invio="Salva" stile="secondario">
              <Spunta nome="notifiche" testo="Ricevi le notifiche anche per email" aiuto="I messaggi sull'accesso al tuo account arrivano comunque." attiva={utente?.email_notifiche ?? true} />
            </Modulo>
          </section>
        )}
        {consensi.length > 0 && (
          <section className="scheda">
            <h2>Documenti accettati</h2>
            <dl>
              {consensi.map((c) => (
                <div key={`${c.documento}-${c.versione}`} style={{ display: "contents" }}>
                  <dt>
                    {DOCUMENTI[c.documento] ?? c.documento} v{c.versione}
                  </dt>
                  <dd>{dataOra(c.accettato_il)}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </>
  );
}
