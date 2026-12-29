import type { Metadata } from "next";
import { ElencoDiscussioni, NuovaDiscussione } from "@/components/Discussioni";
import Modulo from "@/components/Modulo";
import { Campo, Vuoto } from "@/components/Pagina";
import { dataOra } from "@/lib/formato";
import { avvisiVisibili, discussioniVisibili } from "@/lib/letture";
import { richiediEdizione } from "@/lib/permessi";
import { eliminaAvviso, pubblicaAvviso } from "../../azioni";
import Intestazione from "../Intestazione";

export const metadata: Metadata = { title: "Comunicazioni" };

export default async function Comunicazioni({ params }: { params: Promise<{ edizioneId: string }> }) {
  const { sessione, edizione, gestisce } = await richiediEdizione((await params).edizioneId);
  const [avvisi, forum] = await Promise.all([avvisiVisibili(sessione, { edizioneId: edizione.id }), discussioniVisibili(sessione, "forum", edizione.id)]);
  return (
    <>
      <Intestazione edizione={edizione} ruolo={sessione.ruolo} />
      <div className="griglia" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 22rem), 1fr))", alignItems: "start" }}>
        <section className="pila">
          <h2 style={{ margin: 0 }}>Avvisi</h2>
          {gestisce && (
            <div className="scheda">
              <Modulo azione={pubblicaAvviso} invio="Pubblica avviso" valori={{ edizioneId: edizione.id }} svuota>
                <Campo nome="Titolo">
                  <input name="titolo" maxLength={200} required />
                </Campo>
                <Campo nome="Testo" aiuto="Arriva una notifica a tutti gli iscritti.">
                  <textarea name="testo" maxLength={5000} required />
                </Campo>
              </Modulo>
            </div>
          )}
          {avvisi.length === 0 && !gestisce && <Vuoto titolo="Nessun avviso" />}
          {avvisi.map((a) => (
            <article key={a.id} className="scheda">
              <h3>{a.titolo}</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{a.testo}</p>
              <p className="nota">
                {a.autore}, {dataOra(a.pubblicato_il)}
              </p>
              {gestisce && (
                <Modulo azione={eliminaAvviso} compatto stile="sottile piccolo" invio="Elimina" valori={{ edizioneId: edizione.id, avvisoId: a.id }} conferma={`Eliminare l'avviso "${a.titolo}"?`} />
              )}
            </article>
          ))}
        </section>
        <section className="pila">
          <h2 style={{ margin: 0 }}>Discussioni della classe</h2>
          {gestisce && <NuovaDiscussione tipo="forum" edizioni={[{ id: edizione.id, corso: edizione.corso }]} />}
          {forum.length === 0 ? <Vuoto titolo="Nessuna discussione" /> : <ElencoDiscussioni discussioni={forum} />}
        </section>
      </div>
    </>
  );
}
