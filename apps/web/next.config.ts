import path from "node:path";
import type { NextConfig } from "next";

// L'app importa il codice di packages/* con percorsi relativi: la radice di
// Turbopack deve essere quella del monorepo. `next` si avvia da apps/web.
const radice = path.resolve(process.cwd(), "../..");

const config: NextConfig = {
  turbopack: { root: radice },
  outputFileTracingRoot: radice,
  // PGlite carica i suoi file WebAssembly dal pacchetto: non va impacchettato.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Il lettore SCORM carica il contenuto in un iframe della stessa origine.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
