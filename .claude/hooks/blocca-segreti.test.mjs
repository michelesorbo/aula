import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { valuta } from "./blocca-segreti.mjs";

const contesto = { home: "/home/allievo", cwd: "/home/allievo/aula" };
const decidi = (tool_name, tool_input) => valuta({ tool_name, tool_input }, contesto);

test("blocca la lettura di .env e varianti, non dei modelli", () => {
  for (const file of [".env", "./.env", ".env.local", ".env.production", "/home/allievo/aula/apps/web/.env", "apps/web/.env.development.local"]) {
    assert.ok(decidi("Read", { file_path: file }), file);
  }
  for (const file of [".env.example", "apps/web/.env.sample", ".env.template", "src/env.ts", "packages/db/src/client.ts"]) {
    assert.equal(decidi("Read", { file_path: file }), null, file);
  }
});

test("blocca chiavi e cartelle di credenziali, anche scritte con ~ o $HOME", () => {
  for (const file of ["~/.ssh/id_ed25519", "$HOME/.aws/credentials", "/home/allievo/.gnupg/pubring.kbx", "certs/server.key", "chiave.pem", "~/.npmrc", "~/.netrc"]) {
    assert.ok(decidi("Read", { file_path: file }), file);
  }
  assert.equal(decidi("Read", { file_path: ".npmrc" }), null, "il .npmrc del progetto è ammesso");
});

test("vale anche per Edit, Write, NotebookEdit, Grep e Glob", () => {
  assert.ok(decidi("Edit", { file_path: ".env", old_string: "a", new_string: "b" }));
  assert.ok(decidi("Write", { file_path: ".env.local", content: "X=1" }));
  assert.ok(decidi("NotebookEdit", { notebook_path: "~/.ssh/config" }));
  assert.ok(decidi("Grep", { pattern: "API_KEY", path: ".env" }));
  assert.ok(decidi("Grep", { pattern: "API_KEY", glob: ".env*" }));
  assert.ok(decidi("Glob", { pattern: "**/.env" }));
  assert.ok(decidi("Glob", { pattern: "**/*.pem" }));
  assert.equal(decidi("Grep", { pattern: "process.env", glob: "*.ts" }), null);
  assert.equal(decidi("Glob", { pattern: "**/*.ts" }), null);
});

test("Bash: blocca comandi che leggono o stampano segreti", () => {
  for (const comando of [
    "cat .env",
    "less ./apps/web/.env.local",
    "cp .env /tmp/x",
    "grep KEY .env",
    "node --env-file=.env script.js",
    "tar czf backup.tgz ~/.ssh",
    "printenv",
    "env | grep KEY",
    "echo $ANTHROPIC_API_KEY",
    "echo ${BBB_SECRET}",
    "cat /proc/self/environ",
    "cat .env*",
  ]) {
    assert.ok(decidi("Bash", { command: comando }), comando);
  }
});

test("Bash: lascia passare i comandi normali del progetto", () => {
  for (const comando of [
    "npm test",
    "npm run typecheck",
    "cat .env.example",
    "git status --short",
    "node -e \"console.log(process.env.NODE_ENV)\"",
    "BBB_SECRET=solo-demo-locale node scripts/simula-webhook-bbb.ts",
    "env NODE_ENV=test node --test",
    "ls -la",
  ]) {
    assert.equal(decidi("Bash", { command: comando }), null, comando);
  }
});

test("processo reale: deny in JSON, input illeggibile bloccato con exit 2", () => {
  const hook = fileURLToPath(new URL("./blocca-segreti.mjs", import.meta.url));
  const esegui = (input) => spawnSync(process.execPath, [hook], { input, encoding: "utf8" });

  const bloccato = esegui(JSON.stringify({ tool_name: "Read", tool_input: { file_path: ".env" }, cwd: "/tmp/aula" }));
  assert.equal(bloccato.status, 0);
  const risposta = JSON.parse(bloccato.stdout);
  assert.equal(risposta.hookSpecificOutput.permissionDecision, "deny");
  assert.match(risposta.hookSpecificOutput.permissionDecisionReason, /\.env/);

  const ammesso = esegui(JSON.stringify({ tool_name: "Read", tool_input: { file_path: "README.md" }, cwd: "/tmp/aula" }));
  assert.equal(ammesso.status, 0);
  assert.equal(ammesso.stdout, "");

  const rotto = esegui("non è json");
  assert.equal(rotto.status, 2);
  assert.match(rotto.stderr, /bloccata/);
});
