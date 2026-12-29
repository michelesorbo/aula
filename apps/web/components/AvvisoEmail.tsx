import { rimandaConferma } from "@/app/profilo/azioni";
import Modulo from "@/components/Modulo";
import { getDb, postaAttiva } from "@/lib/dominio";

/** Invito a confermare l'indirizzo. Non compare se la posta non è attiva o l'indirizzo è già confermato. */
export default async function AvvisoEmail({ utenteId }: { utenteId: string }) {
  if (!postaAttiva()) return null;
  const [utente] = await (await getDb()).query<{ email: string; verificata: boolean }>(
    "SELECT email, email_verificata_il IS NOT NULL AS verificata FROM utenti WHERE id = $1",
    [utenteId],
  );
  if (!utente || utente.verificata) return null;
  return (
    <section className="messaggio avviso" aria-label="Conferma dell'indirizzo email" style={{ marginBottom: "1.5rem" }}>
      <p style={{ marginTop: 0 }}>
        Il tuo indirizzo <strong>{utente.email}</strong> non è ancora confermato: finché non lo confermi non ricevi le notifiche per email.
      </p>
      <Modulo azione={rimandaConferma} invio="Mandami il link di conferma" stile="secondario piccolo" compatto />
    </section>
  );
}
