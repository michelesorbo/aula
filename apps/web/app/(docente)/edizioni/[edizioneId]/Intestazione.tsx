import type { ReactNode } from "react";
import { Linguette } from "@/components/Linguette";
import { Stato, Titolo } from "@/components/Pagina";
import { data, STATI_EDIZIONE } from "@/lib/formato";
import type { Edizione } from "@/lib/permessi";
import type { Ruolo } from "@/lib/sessione";

export default function Intestazione({ edizione, ruolo, children }: { edizione: Edizione; ruolo: Ruolo; children?: ReactNode }) {
  const base = `/edizioni/${edizione.id}`;
  return (
    <>
      <Titolo
        titolo={edizione.corso}
        sotto={
          <>
            <Stato stato={edizione.stato} testo={STATI_EDIZIONE[edizione.stato]!} /> {edizione.id} · {data(edizione.data_inizio)} – {data(edizione.data_fine)} · {edizione.ore_totali} ore ·{" "}
            {edizione.regione} · docente {edizione.docente}
          </>
        }
        briciole={[["Edizioni", "/edizioni"]]}
      >
        {children}
      </Titolo>
      <Linguette
        nome="Sezioni dell'edizione"
        voci={[
          ["Classe", base],
          ["Calendario", `${base}/calendario`],
          ["Comunicazioni", `${base}/comunicazioni`],
          ["Attestati", `${base}/attestati`],
          ["Registro", `${base}/registro`],
          ...(ruolo === "amministratore" ? [["Impostazioni", `${base}/impostazioni`] as [string, string]] : []),
        ]}
      />
    </>
  );
}
