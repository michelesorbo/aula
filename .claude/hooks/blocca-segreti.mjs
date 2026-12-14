#!/usr/bin/env node
// Hook PreToolUse (Lezione 1): impedisce a Claude Code di leggere, cercare,
// modificare o stampare file e variabili con segreti.
//
// Riceve su stdin il JSON della chiamata ({ tool_name, tool_input, cwd, ... }).
// Per bloccare risponde con permissionDecision "deny" e un motivo, che Claude
// vede. Se l'input non si legge, blocca (fail closed): un controllo di
// sicurezza che "lascia passare quando non capisce" non è un controllo.
//
// Le regole deny di settings.json restano: l'hook è un secondo livello che
// copre anche Bash, Grep e Glob e i percorsi scritti in modi diversi.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// File .env* ammessi: modelli senza valori.
const ENV_AMMESSI = /^\.env\.(example|sample|template)$/;
const CARTELLE_SEGRETE = [".ssh", ".aws", ".gnupg", ".azure", ".kube", ".docker", path.join(".config", "gcloud")];
const NOMI_SEGRETI = /^(\.netrc|\.pgpass|\.git-credentials|credentials(\.json)?|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|.*\.(pem|key|p12|pfx|jks|keystore))$/i;
const VARIABILI_SEGRETE = /\$\{?[A-Z0-9_]*(KEY|SECRET|TOKEN|PASSWORD|PASSWD|DATABASE_URL)[A-Z0-9_]*\b/i;

function espandi(percorso, { home, cwd }) {
  let p = String(percorso).trim().replace(/^["']|["']$/g, "");
  if (p === "~" || p.startsWith("~/")) p = path.join(home, p.slice(1));
  p = p.replace(/^\$HOME\b|^\$\{HOME\}/, home);
  return path.resolve(cwd, p);
}

/** Motivo del blocco se il percorso è un file di segreti, altrimenti null. */
export function percorsoSegreto(percorso, contesto) {
  const assoluto = espandi(percorso, contesto);
  const nome = path.basename(assoluto);
  if ((nome === ".env" || nome.startsWith(".env.")) && !ENV_AMMESSI.test(nome)) {
    return `${nome} contiene segreti: usare .env.example per conoscere i nomi delle variabili`;
  }
  if (NOMI_SEGRETI.test(nome)) return `${nome} è un file di credenziali o una chiave`;
  for (const cartella of CARTELLE_SEGRETE) {
    const base = path.join(contesto.home, cartella);
    if (assoluto === base || assoluto.startsWith(base + path.sep)) return `~/${cartella} contiene credenziali`;
  }
  // ~/.npmrc può contenere il token del registro; il .npmrc del progetto no.
  if (assoluto === path.join(contesto.home, ".npmrc")) return "~/.npmrc può contenere il token del registro npm";
  return null;
}

/** Pattern glob (Glob, Grep) che puntano a file di segreti. Prudente: blocca anche `.env*`. */
function globSegreto(glob) {
  const g = String(glob);
  if (/(^|[/{,])\.env(?!\.(example|sample|template)\b)/.test(g)) return `il pattern "${g}" include file .env`;
  if (/(^|[/{,])(\.ssh|\.aws|\.gnupg)(\/|$|[},])/.test(g)) return `il pattern "${g}" include cartelle di credenziali`;
  if (/\*\.(pem|key|p12|pfx)\b|id_(rsa|ed25519|ecdsa)/i.test(g)) return `il pattern "${g}" include chiavi private`;
  return null;
}

/** Comandi Bash che leggono, copiano o stampano segreti. */
export function comandoSegreto(comando, contesto) {
  const c = String(comando);
  // Ogni parola che somiglia a un percorso viene controllata come percorso.
  for (const parola of c.split(/[\s;|&<>()`]+/)) {
    const pulita = parola.replace(/^[^\w~$./-]+|[^\w./-]+$/g, "").replace(/^--?[\w-]+=/, "");
    if (!pulita) continue;
    if (/(^|\/)\.env([.\w-]*)$/.test(pulita) || /(^|\/)(\.ssh|\.aws|\.gnupg)(\/|$)/.test(pulita) || NOMI_SEGRETI.test(path.basename(pulita))) {
      const motivo = percorsoSegreto(pulita, contesto);
      if (motivo) return motivo;
    }
    const daGlob = /[*?{]/.test(pulita) ? globSegreto(pulita) : null;
    if (daGlob) return daGlob;
  }
  if (/(^|[;&|(]\s*)(printenv|env|export\s+-p|declare\s+-x|set)\s*($|[;&|>)])/.test(c)) {
    return "il comando stampa tutte le variabili d'ambiente, segreti compresi";
  }
  if (/\/proc\/[\w-]+\/environ/.test(c)) return "il comando legge le variabili d'ambiente di un processo";
  if (VARIABILI_SEGRETE.test(c)) return "il comando usa il valore di una variabile segreta";
  return null;
}

/** Decide su una chiamata. Restituisce il motivo del blocco o null. */
export function valuta(chiamata, contesto = { home: homedir(), cwd: process.cwd() }) {
  const nome = chiamata?.tool_name;
  const input = chiamata?.tool_input ?? {};
  if (typeof nome !== "string") return "chiamata senza nome dello strumento";
  const ctx = { home: contesto.home, cwd: chiamata.cwd ?? contesto.cwd };

  if (nome === "Bash") return comandoSegreto(input.command ?? "", ctx);
  for (const campo of ["file_path", "notebook_path", "path"]) {
    if (typeof input[campo] === "string" && input[campo]) {
      const motivo = percorsoSegreto(input[campo], ctx);
      if (motivo) return motivo;
    }
  }
  // Glob: `pattern` è un glob. Grep: `pattern` è il testo cercato, `glob` il filtro sui file.
  const glob = nome === "Glob" ? input.pattern : input.glob;
  if (typeof glob === "string" && glob) return globSegreto(glob);
  return null;
}

function rispondi(motivo) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `Bloccato da blocca-segreti: ${motivo}.`,
      },
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let chiamata;
  try {
    chiamata = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    // Exit 2: Claude Code blocca la chiamata e mostra stderr.
    process.stderr.write("blocca-segreti: input non leggibile, chiamata bloccata per prudenza\n");
    process.exit(2);
  }
  const motivo = valuta(chiamata);
  if (motivo) rispondi(motivo);
  process.exit(0);
}
