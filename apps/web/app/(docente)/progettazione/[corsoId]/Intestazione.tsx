import { Linguette } from "@/components/Linguette";
import { Stato, Titolo } from "@/components/Pagina";
import type { Corso } from "@/lib/dominio";
import { STATI_CORSO } from "@/lib/formato";

export default function Intestazione({ corso, children }: { corso: Corso; children?: React.ReactNode }) {
  const base = `/progettazione/${corso.id}`;
  return (
    <>
      <Titolo
        titolo={corso.titolo}
        sotto={
          <>
            <Stato stato={corso.stato} testo={STATI_CORSO[corso.stato]!} /> {corso.id} · {corso.ore_totali} ore · {corso.regione}
          </>
        }
        briciole={[["Corsi", "/progettazione"]]}
      >
        {children}
      </Titolo>
      <Linguette
        nome="Sezioni del corso"
        voci={[
          ["Lezioni ed esercizi", base],
          ["Pacchetti SCORM", `${base}/scorm`],
          ["Attestato", `${base}/attestato`],
          ["Impostazioni", `${base}/impostazioni`],
        ]}
      />
    </>
  );
}
