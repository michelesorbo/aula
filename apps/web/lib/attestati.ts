// Valori dei campi di un attestato emesso, pronti per il layout.
import { valoriCampi } from "@/lib/didattica";
import type { Attestato } from "@/lib/dominio";
import { data } from "@/lib/formato";

export const MODALITA_ATTESTATO: Record<string, string> = {
  presenza: "in presenza", videoconferenza: "in videoconferenza", "e-learning": "in e-learning", mista: "in modalità mista",
};

export function valoriAttestato(a: Attestato, indirizzoVerifica: string): Record<string, string> {
  const { ente, allievo, corso, luogo } = a.dati;
  const unisci = (parti: Array<string | false | null>, separatore: string) => parti.filter(Boolean).join(separatore);
  return {
    ...(a.layout ? valoriCampi(a.layout.disegno) : {}),
    nome_allievo: allievo.nome,
    codice_fiscale: allievo.codiceFiscale,
    nascita: unisci([allievo.dataNascita && `data di nascita ${data(allievo.dataNascita)}`, allievo.luogoNascita && `luogo di nascita ${allievo.luogoNascita}`], ", "),
    data_nascita: allievo.dataNascita ? data(allievo.dataNascita) : "",
    luogo_nascita: allievo.luogoNascita ?? "",
    titolo_corso: corso.titolo,
    ore: String(corso.ore),
    modalita: MODALITA_ATTESTATO[corso.modalita] ?? corso.modalita,
    data_inizio: data(corso.dal),
    data_fine: data(corso.al),
    riferimento_normativo: corso.riferimentoNormativo,
    nome_ente: ente.nome,
    dati_ente: unisci([ente.sede, ente.codiceFiscale && `C.F. / P. IVA ${ente.codiceFiscale}`], " · "),
    legale_rappresentante: ente.legaleRappresentante || "Il legale rappresentante",
    luogo_data: unisci([luogo, data(a.emesso_il)], ", "),
    luogo,
    data_rilascio: data(a.emesso_il),
    numero_attestato: a.id,
    codice_verifica: a.codice_verifica,
    indirizzo_verifica: indirizzoVerifica,
  };
}
