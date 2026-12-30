import type { Metadata } from "next";
import Link from "next/link";
import { dichiara, togliLayout } from "@/app/attestati/azioni";
import Modulo from "@/components/Modulo";
import { Stato, Titolo, Vuoto } from "@/components/Pagina";
import { NuovoLayout, SchedaLayout } from "@/components/SchedaLayout";
import { contenutiMancanti } from "@/lib/didattica";
import { getDb, layoutPiattaforma } from "@/lib/dominio";
import { richiediRuolo } from "@/lib/sessione";

export const metadata: Metadata = { title: "Layout degli attestati" };

export default async function LayoutAttestati() {
  await richiediRuolo("amministratore");
  const layout = await layoutPiattaforma(await getDb());
  return (
    <>
      <Titolo
        titolo="Layout degli attestati"
        sotto="Quelli di default si possono scegliere in ogni corso. Il principale vale per i corsi che non hanno scelto. Gli attestati già emessi non cambiano."
      />
      <div className="pila">
        {layout.length === 0 ? (
          <Vuoto titolo="Ancora nessun layout">Finché non ne dichiari uno principale, gli attestati hanno l&apos;aspetto classico di Aula.</Vuoto>
        ) : (
          <section>
            <h2 className="solo-lettori">Layout creati</h2>
            <ul className="griglia griglia-layout">
              {layout.map((l) => {
                const mancanti = contenutiMancanti(l.disegno);
                return (
                  <SchedaLayout
                    key={l.id}
                    nome={l.nome}
                    disegno={l.disegno}
                    etichette={
                      <>
                        {l.principale ? <Stato stato="attiva" testo="Principale" /> : l.predefinito ? <Stato stato="in_corso" testo="Di default" /> : <Stato stato="bozza" testo="Bozza" />}
                        {l.corsi > 0 && <span className="nota">{l.corsi === 1 ? "scelto da 1 corso" : `scelto da ${l.corsi} corsi`}</span>}
                      </>
                    }
                    nota={mancanti.length > 0 && `Per dichiararlo di default aggiungi: ${mancanti.join(", ")}.`}
                  >
                    <Link className="pulsante secondario piccolo" href={`/amministrazione/layout-attestati/${l.id}`}>
                      Modifica
                    </Link>
                    {!l.predefinito && mancanti.length === 0 && (
                      <Modulo azione={dichiara} compatto stile="piccolo" invio="Dichiara di default" valori={{ layoutId: l.id, ruolo: "predefinito" }} />
                    )}
                    {l.predefinito && !l.principale && (
                      <Modulo azione={dichiara} compatto stile="secondario piccolo" invio="Rendi principale" valori={{ layoutId: l.id, ruolo: "principale" }} />
                    )}
                    {l.predefinito && (
                      <Modulo
                        azione={dichiara}
                        compatto
                        stile="sottile piccolo"
                        invio="Togli dai default"
                        valori={{ layoutId: l.id, ruolo: "bozza" }}
                        conferma={`Togliere "${l.nome}" dai default? ${l.principale ? "I corsi che non hanno scelto torneranno all'aspetto classico di Aula. " : ""}I corsi che lo hanno scelto continuano a usarlo.`}
                      />
                    )}
                    {!l.predefinito && l.corsi === 0 && (
                      <Modulo azione={togliLayout} compatto stile="sottile piccolo" invio="Elimina" valori={{ layoutId: l.id }} conferma={`Eliminare il layout "${l.nome}"?`} />
                    )}
                  </SchedaLayout>
                );
              })}
            </ul>
          </section>
        )}
        <NuovoLayout esistenti={layout} />
      </div>
    </>
  );
}
