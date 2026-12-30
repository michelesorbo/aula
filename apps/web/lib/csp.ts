// Content-Security-Policy delle pagine di Aula. È una seconda difesa: se un testo
// scritto da qualcuno diventasse codice, il browser non lo eseguirebbe e non
// manderebbe dati ad altri siti. Nessun import: lo usa proxy.ts.

// Le mettono da sole le route che servono file o contenuti di altri.
const PROPRIA = ["/file/", "/copertina/", "/contenuti-scorm/", "/anteprima-scorm/", "/scorm-esterno/", "/api/"];
// I PDF li apre il lettore del browser, che con `object-src 'none'` può restare bianco.
const PDF = /^\/edizioni\/[^/]+\/(registro\/pdf|verbale)$/;
export const haCspPropria = (percorso: string): boolean => PROPRIA.some((p) => percorso.startsWith(p)) || PDF.test(percorso);

/** `nonce`: cambia a ogni richiesta; Next lo mette sui suoi script. `scorm`: l'indirizzo separato dei contenuti, se c'è. */
export function cspPagina(nonce: string, { scorm = null, sviluppo = false }: { scorm?: string | null; sviluppo?: boolean } = {}): string {
  return [
    "default-src 'self'",
    // In sviluppo React ricostruisce gli errori con eval e la pagina si aggiorna via websocket.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${sviluppo ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Nelle lezioni si possono usare immagini, audio e video di altri siti.
    "img-src 'self' data: blob: https:",
    "media-src 'self' https:",
    "font-src 'self'",
    `connect-src 'self'${sviluppo ? " ws: wss:" : ""}`,
    `frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com${scorm ? ` ${scorm}` : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    // Senza JavaScript il pagamento parte da un modulo che rimanda a Stripe.
    "form-action 'self' https://checkout.stripe.com",
    "frame-ancestors 'self'",
  ].join("; ");
}
