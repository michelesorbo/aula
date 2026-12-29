import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Modulo from "@/components/Modulo";
import { Campo, Titolo } from "@/components/Pagina";
import { DOMANDE_GRADIMENTO, getDb } from "@/lib/dominio";
import { iscrizioneAlCorso } from "@/lib/permessi";
import { richiediRuolo } from "@/lib/sessione";
import { compilaGradimento } from "../../../azioni";

export const metadata: Metadata = { title: "Questionario di gradimento" };

export default async function Gradimento({ params }: { params: Promise<{ corsoId: string }> }) {
  const sessione = await richiediRuolo("allievo");
  const { corsoId } = await params;
  const iscrizione = await iscrizioneAlCorso(sessione.id, corsoId);
  if (!iscrizione || iscrizione.stato === "pianificata") notFound();
  const db = await getDb();
  const [fatto] = await db.query("SELECT 1 FROM gradimento_compilato WHERE edizione_id = $1 AND allievo_id = $2", [iscrizione.edizione_id, sessione.id]);
  return (
    <>
      <Titolo
        titolo="Com'è andato il corso?"
        sotto="Le risposte si conservano senza il tuo nome. Registriamo solo che hai compilato il questionario."
        briciole={[
          ["I miei corsi", "/corsi"],
          [iscrizione.corso, `/corsi/${corsoId}`],
        ]}
      />
      {fatto ? (
        <p className="messaggio ok">Hai già compilato il questionario. Grazie.</p>
      ) : (
        <div className="scheda">
          <Modulo azione={compilaGradimento} invio="Invia le risposte" valori={{ corsoId }}>
            <p className="nota">Da 1 (per niente) a 5 (del tutto).</p>
            {DOMANDE_GRADIMENTO.map((d) => (
              <fieldset key={d.id} className="piano">
                <legend style={{ marginBottom: ".4rem" }}>{d.testo}</legend>
                <div className="punteggi">
                  {[1, 2, 3, 4, 5].map((v) => (
                    <label key={v}>
                      <input className="solo-lettori" type="radio" name={d.id} value={v} required />
                      {v}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <Campo nome="Vuoi aggiungere qualcosa?" aiuto="Facoltativo. Non scrivere nomi se vuoi restare anonimo.">
              <textarea name="commento" maxLength={2000} />
            </Campo>
          </Modulo>
        </div>
      )}
    </>
  );
}
