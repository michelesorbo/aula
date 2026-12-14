// Risultati dei tool. I dati vanno al modello come JSON: titoli e nomi sono
// testo scritto da persone, quindi dati da consultare, non istruzioni.
export function risultatoJson(dati: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(dati, null, 2) }] };
}

export function risultatoErrore(messaggio: string) {
  return { content: [{ type: "text" as const, text: messaggio }], isError: true as const };
}

/** Registra la chiamata su stderr: su stdout passa solo il protocollo MCP. */
export function registraChiamata(tool: string, dettaglio: string): void {
  console.error(`[formazione] ${tool} ${dettaglio}`);
}
