import type { MetadataRoute } from "next";

// Manifest PWA: l'app si può installare (serve HTTPS, in locale localhost va bene).
// Nessun service worker: registri e presenze non devono essere mostrati da una
// copia offline che potrebbe essere vecchia.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Aula",
    short_name: "Aula",
    description: "Piattaforma di erogazione corsi",
    lang: "it",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5f7fa",
    theme_color: "#1d4ed8",
    icons: [
      { src: "/icone/icona-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icone/icona-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icone/icona-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
