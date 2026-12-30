import path from "node:path";
import type { NextConfig } from "next";

// L'app importa il codice di packages/* con percorsi relativi: la radice di
// Turbopack deve essere quella del monorepo. `next` si avvia da apps/web.
const radice = path.resolve(process.cwd(), "../..");

const config: NextConfig = {
  turbopack: { root: radice },
  outputFileTracingRoot: radice,
  // PGlite carica i suoi file WebAssembly dal pacchetto, pdfkit le metriche dei
  // font standard: non vanno impacchettati.
  serverExternalPackages: ["@electric-sql/pglite", "pdfkit"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // Tutto tranne i contenuti sull'origine separata: quelli stanno in una pagina
        // di Aula e dicono da soli in quale (CSP frame-ancestors).
        source: "/((?!scorm-esterno/).*)",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
    ];
  },
};

export default config;
