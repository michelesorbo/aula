// Icone disegnate a tratto, 24×24. Sempre decorative: il testo è accanto.
const TRATTI = {
  casa: "M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5",
  sole: "M12 16a4 4 0 100-8 4 4 0 000 8zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8",
  libro: "M4 5a2 2 0 012-2h14v15H6a2 2 0 00-2 2V5zm0 15a2 2 0 002 2h14",
  calendario: "M4 6h16v15H4zM4 10h16M8 3v4M16 3v4",
  attestato: "M12 14a5 5 0 100-10 5 5 0 000 10zM9 13.5L8 22l4-2.5L16 22l-1-8.5",
  messaggio: "M4 5h16v11H9l-5 4z",
  persona: "M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 21a7.5 7.5 0 0115 0",
  persone: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 6.5M18 14a6 6 0 013.5 6",
  matita: "M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19zM14.5 6.5l3 3",
  spunta: "M4.5 12.5l5 5L20 7",
  cerchioSpunta: "M12 21a9 9 0 100-18 9 9 0 000 18zM8 12.2l2.8 2.8L16 9.5",
  cerchio: "M12 21a9 9 0 100-18 9 9 0 000 18z",
  orologio: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2",
  lucchetto: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 017 0V11",
  domanda: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 113.6 2.2c-.8.4-1.1.9-1.1 1.8M12 17h.01",
  pacchetto: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  consegna: "M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h4",
  grafico: "M4 20V4M4 20h16M8.5 16v-5M13 16V8M17.5 16v-3",
  ingranaggio: "M12 15.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zM12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9",
  elenco: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  scudo: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  campana: "M6 16V11a6 6 0 0112 0v5l1.5 2.5h-15zM10 21h4",
  menu: "M4 6h16M4 12h16M4 18h16",
  su: "M6 14.5l6-6 6 6",
  giu: "M6 9.5l6 6 6-6",
  cestino: "M5 7h14M10 7V4h4v3M7 7l1 14h8l1-14",
  piu: "M12 5v14M5 12h14",
  chiudi: "M6 6l12 12M18 6L6 18",
  copia: "M9 9h11v11H9zM5 15H4V4h11v1",
  titolo: "M5 5v14M15 5v14M5 12h10",
  testo: "M4 6h16M4 10h16M4 14h16M4 18h10",
  immagine: "M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5h.01",
  video: "M4 6h11v12H4zM15 10.5l5-3v9l-5-3z",
  audio: "M5 9.5v5h3.5L13 18V6L8.5 9.5zM16.5 9a4 4 0 010 6",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  lampadina: "M9 17.5h6M10 21h4M12 3a6 6 0 00-3.5 10.9V15h7v-1.1A6 6 0 0012 3z",
  freccia: "M5 12h14M13 6l6 6-6 6",
  aula: "M3 5h18v11H3zM12 16v3M8 21h8",
  catalogo: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  ricevuta: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
} as const;
export type NomeIcona = keyof typeof TRATTI;

export default function Icona({ nome }: { nome: NomeIcona }) {
  return (
    <svg className="icona" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRATTI[nome]} />
    </svg>
  );
}

export const ICONE_LEZIONE: Record<string, NomeIcona> = { contenuto: "libro", quiz: "domanda", scorm: "pacchetto", compito: "consegna" };
