# STRUTTURA.md — repository "Aula" (proposta, v0.1 del 7 dicembre 2026)

> Stato: **proposta da approvare**. È la fonte unica dei nomi di file, funzioni,
> tabelle e dati usati nei manuali del corso. Se un nome cambia qui, va cambiato nei manuali.

## Scelte

- Monorepo con npm workspaces: `apps/*` e `packages/*`.
- TypeScript ovunque. Node.js LTS.
- `apps/web`: Next.js (App Router) con React, installabile come PWA.
- `apps/worker`: processo che esegue i job in background. Coda su PostgreSQL con
  pg-boss (https://github.com/timgit/pg-boss): nessun servizio in più da gestire.
  Scelta da confermare.
- `apps/mcp-formazione`: server MCP "formazione" con l'SDK TypeScript ufficiale
  (https://github.com/modelcontextprotocol/typescript-sdk).
- `packages/core`: logica di dominio senza dipendenze dal framework.
- `packages/db`: schema PostgreSQL, migrazioni SQL, dati di prova.

## Albero

```text
aula/
├── .claude/
│   ├── settings.json              # permessi e sandbox condivisi (Lezione 1)
│   ├── hooks/
│   │   └── blocca-segreti.mjs     # hook PreToolUse (Lezione 1)
│   └── skills/                    # skill del progetto
├── .github/
│   └── workflows/ci.yml
├── .mcp.json                      # server MCP del progetto (Lezione 2)
├── .npmrc                         # ignore-scripts, min-release-age (Lezione 1)
├── .env.example                   # nomi delle variabili, mai i valori
├── CLAUDE.md
├── STRUTTURA.md
├── REQUISITI-NORMATIVI.md
├── package.json                   # workspaces e script: lint, typecheck, test
├── apps/
│   ├── web/
│   │   ├── app/
│   │   │   ├── manifest.ts                              # manifest PWA
│   │   │   ├── (allievo)/corsi/page.tsx
│   │   │   ├── (allievo)/corsi/[corsoId]/page.tsx
│   │   │   ├── (allievo)/scorm/[pacchettoId]/page.tsx
│   │   │   ├── (docente)/edizioni/[edizioneId]/registro/page.tsx
│   │   │   └── api/
│   │   │       ├── bbb/webhook/route.ts                 # riceve i webhook BigBlueButton
│   │   │       ├── scorm/[tentativoId]/commit/route.ts  # riceve i commit di scorm-again
│   │   │       └── tutor/route.ts                       # tutor AI
│   │   └── components/
│   │       └── ScormPlayer.tsx
│   ├── worker/
│   │   └── src/
│   │       ├── index.ts
│   │       └── jobs/
│   │           ├── importa-pacchetto-scorm.ts
│   │           ├── chiudi-sessione-live.ts
│   │           ├── genera-report-frequenza.ts
│   │           └── sollecita-inattivi.ts
│   └── mcp-formazione/
│       └── src/
│           ├── index.ts
│           └── tools/
│               ├── elenca-corsi.ts
│               ├── stato-allievo.ts
│               ├── report-frequenza.ts
│               └── allievi-inattivi.ts
├── packages/
│   ├── core/
│   │   └── src/
│   │       ├── bbb/checksum.ts
│   │       ├── bbb/eventi.ts
│   │       ├── scorm/manifest.ts
│   │       ├── scorm/commit.ts
│   │       ├── frequenza/calcolo.ts
│   │       ├── frequenza/report.ts
│   │       ├── moodle/client.ts
│   │       ├── tutor/prompt.ts
│   │       └── regioni/{calabria,campania,piemonte}.ts
│   └── db/
│       ├── migrations/
│       │   └── 0001_iniziale.sql
│       ├── seed/dati-demo.sql
│       └── src/client.ts
├── fixtures/
│   ├── scorm/demo-injection/imsmanifest.xml
│   └── terze-parti/skill-report-frequenza/
└── docs/
```

## Funzioni di `packages/core`

| File | Funzione | Cosa fa |
| --- | --- | --- |
| `bbb/checksum.ts` | `verificaChecksumWebhook(callbackUrl, corpo, checksum, segreto)` | Verifica la firma di un webhook BigBlueButton |
| `bbb/eventi.ts` | `normalizzaEventoBbb(eventoGrezzo)` | Converte un evento BBB in una riga di `presenze_live` |
| `scorm/manifest.ts` | `leggiManifest(percorsoZip)` | Legge `imsmanifest.xml` e riconosce SCORM 1.2 o 2004 |
| `scorm/commit.ts` | `salvaCommitScorm(tentativoId, cmi)` | Salva i dati CMI inviati da scorm-again |
| `frequenza/calcolo.ts` | `calcolaMinutiPresenza(presenze)` | Somma gli intervalli di collegamento senza doppi conteggi |
| `frequenza/report.ts` | `generaReportFrequenza(edizioneId, allievoId)` | Produce il report per allievo: giorno, fascia oraria, durata |
| `moodle/client.ts` | `chiamaMoodle(funzione, parametri)` | Chiama i web service dell'ambiente di prova, in sola lettura |
| `tutor/prompt.ts` | `costruisciPromptTutor(contesto)` | Costruisce il prompt di sistema del tutor AI |
| `regioni/*.ts` | `regoleRegione(regione)` | Restituisce soglie e formati richiesti dalla regione |

## Tool del server MCP "formazione"

| Tool | Tipo | Cosa restituisce |
| --- | --- | --- |
| `elenca_corsi` | lettura | Corsi ed edizioni attive |
| `stato_allievo` | lettura | Avanzamento, ultimo accesso, test svolti |
| `report_frequenza` | lettura | Report di frequenza di un allievo in un'edizione |
| `allievi_inattivi` | lettura | Allievi senza accessi da N giorni o con test non svolti |

## Tabelle PostgreSQL

`allievi`, `docenti`, `corsi`, `edizioni`, `iscrizioni`, `sessioni_live`,
`presenze_live`, `pacchetti_scorm`, `tentativi_scorm`, `eventi_fruizione`,
`report_frequenza`, `audit_log`.

`presenze_live`, `eventi_fruizione` e `audit_log` sono in sola aggiunta: nessun
UPDATE né DELETE dall'applicazione. Sono le prove di frequenza e fruizione.

## Dati demo (tutti inventati)

| Tipo | Codice | Nome | Note |
| --- | --- | --- | --- |
| Corso | `CRS-DEMO-001` | Sicurezza informatica di base | Piemonte, riconosciuto |
| Corso | `CRS-DEMO-002` | Tecniche di vendita | Campania, autofinanziato |
| Corso | `CRS-DEMO-003` | Contabilità per piccole imprese | Calabria, finanziato |
| Allievo | `ALL-0001` | Ada Finta | ada.finta@example.test |
| Allievo | `ALL-0002` | Bruno Prova | bruno.prova@example.test |
| Allievo | `ALL-0003` | Carla Esempio | carla.esempio@example.test |
| Allievo | `ALL-0004` | Dario Campione | dario.campione@example.test |
| Docente | `DOC-0001` | Elena Modello | elena.modello@example.test |
| Docente | `DOC-0002` | Franco Saggio | franco.saggio@example.test |

## Variabili d'ambiente (`.env.example`)

`DATABASE_URL`, `BBB_URL`, `BBB_SECRET`, `MOODLE_TEST_URL`, `MOODLE_TEST_TOKEN`,
`ANTHROPIC_API_KEY`.

`MOODLE_TEST_TOKEN` è un token in sola lettura dell'ambiente di prova. Nessuna
variabile punta alla piattaforma in produzione.

## Aggiunte (14 dicembre 2026, da approvare)

Nomi introdotti completando gli sviluppi per le lezioni in presenza. Le
sezioni precedenti non sono cambiate.

### File

| File | Cosa contiene |
| --- | --- |
| `.claude/hooks/blocca-segreti.test.mjs` | test dell'hook |
| `.claude/skills/report-frequenza/SKILL.md` | skill sicura del progetto (Lezione 1) |
| `.claude/launch.json` | avvio dell'app nell'anteprima di Claude Code |
| `eslint.config.mjs`, `tsconfig.json` | lint e controllo dei tipi |
| `docker-compose.yml` | PostgreSQL locale su `127.0.0.1:5435` |
| `docs/lezione-in-aula.md` | guida operativa per le lezioni |
| `scripts/simula-webhook-bbb.ts` | invia un webhook BBB firmato a localhost |
| `fixtures/scorm/demo-sicurezza/` | pacchetto SCORM 1.2 dimostrativo con quiz |
| `apps/web/lib/sessione.ts` | sessione firmata; ruoli `allievo`, `docente`, `ispettore` |
| `apps/web/lib/dominio.ts` | unico punto di import da `packages/*` |
| `apps/web/app/accesso/` | accesso dimostrativo |
| `apps/web/app/(docente)/edizioni/page.tsx` | elenco delle edizioni |
| `apps/web/app/api/scorm/[tentativoId]/avvio/route.ts` | registra l'avvio di uno SCO |
| `apps/web/app/contenuti-scorm/[pacchettoId]/[...percorso]/route.ts` | serve i file dei pacchetti |
| `apps/web/components/Tutor.tsx`, `PulsanteStampa.tsx` | componenti client |
| `apps/worker/src/code.ts`, `accoda.ts` | elenco dei job; accodamento o esecuzione immediata |
| `apps/mcp-formazione/src/server.ts`, `tools/risultati.ts` | creazione del server; formato delle risposte |
| `packages/core/src/scorm/archivio.ts` | estrazione sicura degli zip |
| `packages/core/src/formazione/consultazioni.ts` | interrogazioni usate da MCP e app |
| `packages/core/src/regioni/{index,tipi}.ts` | regole per regione e avvisi |
| `packages/db/src/{percorsi,prepara}.ts` | radice del progetto; migrazioni su `DATABASE_URL` |

### Funzioni

| File | Funzione | Cosa fa |
| --- | --- | --- |
| `bbb/eventi.ts` | `leggiEventiWebhook(corpo, contentType)` | Legge il corpo form-urlencoded (o JSON) dei webhook BBB |
| `bbb/eventi.ts` | `fineRiunioneBbb(evento)` | Riconosce `meeting-ended` |
| `scorm/manifest.ts` | `analizzaManifest(xml)`, `percorsoSicuro(base, relativo)` | Analisi del manifest; percorsi dentro la cartella |
| `scorm/archivio.ts` | `estraiZip(percorsoZip, cartella)`, `leggiFileDaZip(...)` | Estrazione con limiti, senza zip slip né link simbolici |
| `scorm/commit.ts` | `estraiCmi(corpo)`, `statoDaCmi(cmi)` | Valida i dati CMI; stato e punteggio del tentativo |
| `frequenza/calcolo.ts` | `intervalliPresenza(presenze, opzioni)` | Intervalli di collegamento, più dispositivi uniti |
| `frequenza/report.ts` | `totaliReport(righe)` | Minuti sincroni, asincroni e totali |
| `regioni/index.ts` | `avvisiFrequenza(righe, regole, sessioni)` | Casi da controllare (CAL-03, CAM-05) |
| `formazione/consultazioni.ts` | `elencaCorsi`, `statoAllievo`, `allieviInattivi` | Dati per i tool MCP e per l'app |
| `db/src/client.ts` | `getDb()`, `creaDbDemo()`, `verificaDestinazione(url)` | Database; modalità demo; solo host locali o elencati |

### Variabili d'ambiente

| Variabile | Uso |
| --- | --- |
| `AULA_SESSIONE_SEGRETO` | chiave della firma dei cookie (almeno 32 caratteri; obbligatoria in produzione) |
| `AULA_ACCESSO_DEMO` | `1` abilita l'accesso dimostrativo anche con `NODE_ENV=production` |
| `AULA_DB_HOST_CONSENTITI` | host del database ammessi oltre a quelli locali, separati da virgola |
| `AULA_DATA_RIFERIMENTO` | data "di oggi" per i dati demo (predefinita `2026-12-09`; `oggi` per la data reale) |
| `AULA_RADICE` | radice del repository, se non si avvia dalla cartella del progetto |
| `BBB_WEBHOOK_URL` | URL registrato su BBB, se diverso da quello visto dall'app (proxy) |
| `CARTELLA_SCORM` | dove estrarre i pacchetti (predefinita `.aula/scorm`) |

Senza `DATABASE_URL` app web, server MCP e `accoda --subito` usano PostgreSQL in
memoria (PGlite) con i dati demo, uno per processo. Il worker richiede
`DATABASE_URL`.
