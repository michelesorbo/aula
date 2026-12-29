// Permette di caricare nei test i moduli .ts dell'app web (route e Server Action):
// risolve "@/…" e sostituisce i moduli di Next con quelli finti. Va importato per
// primo; il resto con `await import(...)`. Il database è sempre quello demo.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

delete process.env.DATABASE_URL;
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FINTI = new Set(["next/headers", "next/navigation", "next/cache"]);

registerHooks({
  resolve(nome, contesto, prossimo) {
    if (FINTI.has(nome)) return { url: pathToFileURL(path.join(app, "test", "finti", "next.ts")).href, shortCircuit: true };
    if (nome.startsWith("@/")) {
      const file = path.join(app, `${nome.slice(2)}.ts`);
      if (!existsSync(file)) throw new Error(`Nei test si caricano solo moduli .ts: ${nome}`);
      return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    return prossimo(nome, contesto);
  },
});
