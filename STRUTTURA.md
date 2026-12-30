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
| `AULA_DATA_RIFERIMENTO` | data "di oggi" per i dati demo (predefinita `2026-12-09`; `oggi` per la data reale, predefinita con `NODE_ENV=production`) |
| `AULA_RADICE` | radice del repository, se non si avvia dalla cartella del progetto |
| `BBB_WEBHOOK_URL` | URL registrato su BBB, se diverso da quello visto dall'app (proxy) |
| `CARTELLA_SCORM` | dove estrarre i pacchetti (predefinita `.aula/scorm`) |

Senza `DATABASE_URL` app web, server MCP e `accoda --subito` usano PostgreSQL in
memoria (PGlite) con i dati demo, uno per processo. Il worker richiede
`DATABASE_URL`.

## Aggiunte (15 dicembre 2026, da approvare)

Nomi introdotti per completare l'LMS secondo [docs/PIANO-LMS.md](docs/PIANO-LMS.md).

### Ruoli

`allievo`, `docente`, `amministratore`, `ispettore`. Codici `AMM-...` e `ISP-...`
accanto a quelli esistenti; utenti demo `AMM-DEMO` e `ISP-DEMO`.

### Tabelle (`0002_lms.sql`)

| Ambito | Tabelle |
| --- | --- |
| Accesso | `utenti`, `inviti`, `tentativi_accesso`, `consensi`, `impostazioni` |
| Didattica | `moduli`, `lezioni`, `quiz`, `domande`, `file_caricati` |
| Svolgimento | `progressi_lezioni`, `tentativi_quiz`, `consegne` |
| Fine corso | `attestati`, `gradimento_compilato`, `risposte_gradimento` |
| Comunicazione | `avvisi`, `notifiche`, `discussioni`, `messaggi` |

`eventi_fruizione` accetta anche le lezioni interne; `presenze_live` accetta
l'origine `registro` (appello), sempre con `registrato_da`.

### `packages/core/src`

| File | Cosa contiene |
| --- | --- |
| `identita/utenti.ts`, `password.ts` | account, inviti, accesso, importazione CSV; password con scrypt |
| `identita/crea-amministratore.ts` | comando `npm run admin:crea` |
| `registro.ts` | `audit_log`, impostazioni, notifiche, CSV, consensi |
| `didattica/blocchi.ts`, `domande.ts` | contenuti e domande: validazione, HTML, correzione (anche nel browser) |
| `didattica/corsi.ts`, `quiz.ts`, `progressi.ts`, `edizioni.ts` | progettazione; tentativi; avanzamento e compiti; edizioni, calendario, appello |
| `attestati/attestati.ts` | requisiti, emissione, revoca, verifica, gradimento |
| `scorm/importa.ts`, `zip.ts`, `genera.ts`, `modello/` | importazione; scrittura di zip; generatore SCORM 1.2 e 2004 |
| `bbb/api.ts` | creazione e ingresso nelle riunioni BigBlueButton |

### `apps/web`

| Percorso | Cosa contiene |
| --- | --- |
| `app/(amministrazione)/amministrazione/` | utenti, importazione, nuove edizioni, impostazioni |
| `app/(docente)/progettazione/` | corsi, editor di lezioni ed esercizi, pacchetti SCORM |
| `app/(docente)/edizioni/[edizioneId]/` | classe, calendario, comunicazioni, attestati, registro, impostazioni |
| `app/(docente)/valutazioni/` | correzione di esercizi e compiti |
| `app/(allievo)/` | corsi, lezioni, tentativi, gradimento |
| `app/{pannello,agenda,attestati,discussioni,assistenza,notifiche,profilo}/` | pagine comuni |
| `app/{report,attivita}/` | amministratore e ispettore |
| `app/{accesso,invito,consensi,verifica}/` | ingresso; verifica pubblica degli attestati |
| `app/live/[sessioneId]/`, `app/file/[fileId]/`, `app/anteprima-scorm/` | ingresso alle dirette; download; anteprima isolata |
| `app/api/{file,lezioni,tentativi,esporta}/`, `app/api/scorm/{genera,importa}/` | caricamenti, segnale di studio, risposte, CSV, pacchetti |
| `lib/permessi.ts` | chi può vedere o modificare cosa: unico punto di controllo |

### Comandi e variabili

`npm run admin:crea`, `npm run db:prepara -- --senza-demo`. Variabili nuove:
`AULA_URL` (indirizzo pubblico) e `CARTELLA_FILE` (predefinita `.aula/file`).

### Catalogo e iscrizioni online (`0003_iscrizioni_online.sql`)

Prezzo, posti e periodo d'iscrizione stanno sull'**edizione**. Se è gratuita
l'allievo entra subito; se è a pagamento nasce un **ordine** e l'iscrizione
arriva solo con `confermaPagamento`.

| Tabella | Novità |
| --- | --- |
| `edizioni` | `iscrizione` (`segreteria` o `autonoma`), `prezzo_centesimi`, `iscrizioni_dal`, `iscrizioni_al`, `posti_massimi` |
| `iscrizioni` | `origine`: `segreteria`, `autonoma`, `pagamento` |
| `ordini` | id `ORD-AAAA-NNNNNN`; stati `in_attesa`, `pagato`, `annullato`, `rimborsato`. "Scaduto" si calcola da `scade_il`. Le righe non si cancellano |
| `impostazioni` | chiavi `vendite` e `condizioniVendita` |

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/vendite/catalogo.ts` | `catalogo`, `leggiOfferta`, `iscrivitiDaSolo`, `leggiIscrizioneOnline`, `salvaIscrizioneOnline` |
| `packages/core/src/vendite/ordini.ts` | `creaOrdine`, `confermaPagamento`, `annullaOrdine`, `rimborsaOrdine`, `leggiOrdine`, `elencoOrdini` |
| `packages/core/src/identita/utenti.ts` | `registraAllievo` |
| `packages/core/src/registro.ts` | `salvaVendite` |
| `apps/web/app/catalogo/`, `app/registrazione/` | pagine pubbliche |
| `apps/web/app/(allievo)/iscrizione/[edizioneId]/` | conferma dell'ordine |
| `apps/web/app/ordini/` | ordini dell'allievo e gestione della segreteria |
| `apps/web/lib/vendite.ts` | metodi di pagamento attivi, ritorno dopo l'accesso |
| `apps/web/components/CornicePubblica.tsx` | cornice delle pagine senza accesso |
| `packages/db/seed/dati-demo-iscrizioni.sql` | edizioni demo `EDZ-DEMO-001-B`, `-002-B`, `-003-B` e un ordine in attesa |

### Pagamento con Stripe (`0004_pagamenti_stripe.sql`)

`ordini` ha due colonne in più: `sessione_stripe` (la pagina di pagamento, una per
ordine) e `problema_pagamento` (somma incassata su un ordine che non si può
confermare). Nessuna dipendenza nuova: si chiama l'API con `fetch`, a versione fissata.

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/vendite/stripe.ts` | `leggiConfigStripe`, `apriPagamento`, `controllaPagamento`, `chiudiPagamento`, `chiudiProblema`, `firmaStripeValida`, `gestisciEventoStripe` |
| `packages/core/test/stripe.test.ts` | test con uno Stripe finto |
| `apps/web/app/api/stripe/webhook/route.ts` | conferme e rimborsi firmati da Stripe |
| `apps/web/app/ordini/[ordineId]/ritorno/route.ts` | ritorno dalla pagina di pagamento: chiede l'esito a Stripe |

| Variabile | Uso |
| --- | --- |
| `STRIPE_SECRET_KEY` | chiave segreta o limitata. Di prova solo con l'accesso demo; reale solo con `DATABASE_URL` e senza accesso demo |
| `STRIPE_WEBHOOK_SECRET` | segreto della firma dei webhook (`whsec_...`) |

Senza queste variabili la demo propone un pagamento simulato, che in produzione non
compare. I rimborsi si fanno su Stripe e Aula li registra.

### Immagine di copertina (`0005_copertine.sql`)

`corsi.copertina_id` indica un file di `file_caricati` con uso `copertina`. Se è vuoto
si vede il colore del corso. Un corso duplicato usa lo stesso file, che si cancella
quando nessun corso lo usa più.

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/didattica/copertine.ts` | `tipoImmagine`, `impostaCopertina`, `leggiCopertina` |
| `packages/core/test/copertine.test.ts` | test |
| `apps/web/app/api/file/route.ts` | caricamento con `?copertina=<corsoId>` |
| `apps/web/app/copertina/[fileId]/route.ts` | immagine pubblica; se il corso è in bozza la vede solo chi può modificarlo |
| `apps/web/app/(docente)/progettazione/[corsoId]/impostazioni/CaricaCopertina.tsx` | scelta dell'immagine, ridotta nel browser a 1600 pixel |
| `apps/web/components/Copertina.tsx` | attributi dell'elemento di copertina, usati da tutte le pagine |
| `apps/web/components/Navigazione.tsx` | menu dell'app: testata in alto, barra in basso e pannello "Menu" sui telefoni |

## Aggiunte (29 dicembre 2026, da approvare)

### Layout degli attestati (`0006_layout_attestati.sql`)

La tabella `layout_attestati` contiene i layout della piattaforma (`corso_id` vuoto) e
quelli di un corso. I primi li gestisce l'amministratore e sono in bozza, di default
(`predefinito`, quanti se ne vuole) o `principale` (al massimo uno, usato dai corsi che
non hanno scelto). `corsi.layout_id` è la scelta del corso. `attestati.layout` è la copia
del layout, con i valori dei campi, fatta all'emissione: se è vuota si vede l'aspetto
classico. I loghi sono in `file_caricati` con uso `logo` e si cancellano quando nessun
layout e nessun attestato li usa più.

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/attestati/layout.ts` | `Disegno`, `CAMPI_ATTESTATO`, `MODELLI_LAYOUT`, `validaDisegno`, `contenutiMancanti`, `componiTesto` (anche nel browser) |
| `packages/core/src/attestati/gestione-layout.ts` | `creaLayout`, `salvaLayout`, `eliminaLayout`, `dichiaraLayout`, `scegliLayoutCorso`, `copiaLayoutCorso`, `layoutDelCorso`, `layoutDaEmettere` |
| `packages/core/test/layout-attestati.test.ts` | test |
| `apps/web/app/attestati/azioni.ts` | azioni: `nuovoLayout`, `salvaDisegno`, `togliLayout`, `dichiara`, `usaLayout` |
| `apps/web/app/(amministrazione)/amministrazione/layout-attestati/` | layout della piattaforma ed editor |
| `apps/web/app/(docente)/progettazione/[corsoId]/attestato/` | scelta del layout e layout personalizzati del corso |
| `apps/web/app/api/file/route.ts` | caricamento dei loghi con `?logo=<corsoId>` oppure `?logo=piattaforma` |
| `apps/web/components/EditorLayout.tsx` | editor: trascinamento, frecce, loghi, campi personalizzati |
| `apps/web/components/FoglioAttestato.tsx`, `SchedaLayout.tsx` | foglio, uguale in miniatura, a schermo e in stampa; scheda con i comandi |
| `apps/web/lib/attestati.ts` | `valoriAttestato`: i dati dell'attestato da scrivere sul foglio |

### Avvisi regionali, quote FAD e conservazione (`0007`, `0010`)

Restano **avvisi**, mai giudizi di conformità: le regole sono in bozza.

| Tabella | Novità |
| --- | --- |
| `calendario_asincrono` | data di un'attività online per edizione (CAM-06) |
| `corsi` | `ore_teoria`: base delle quote FAD di Calabria e Piemonte. Vuota = controllo non fatto |
| `report_frequenza` | sola aggiunta, imposta dal database (CAM-02) |

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/regioni/index.ts` | `avvisiFrequenza` (anche pausa CAL-03 e settimo giorno CAM-06), `conservazioneMinima` |
| `packages/core/src/regioni/quote.ts` | `quotaFadEdizione`, `avvisiQuotaFad` (COM-01, PIE-03, PIE-04, CAM-07) |
| `packages/core/src/formazione/consultazioni.ts` | `calendarioAsincrono` |
| `packages/core/src/didattica/edizioni.ts` | `salvaCalendarioAsincrono` |
| `apps/web/components/QuoteFad.tsx` | ore previste e avvisi sulle quote, in calendario e registro |
| `apps/web/app/api/esporta/[tipo]/route.ts` | tipo `archivio`: report giornalieri in CSV |
| `packages/core/test/avvisi.test.ts` | test |

### Conferma di presenza negli SCORM (`0008_verifica_presenza_scorm.sql`)

`eventi_fruizione` accetta `verifica_presenza_mostrata`, `_confermata` e `_mancata`.
Finché manca la conferma il tempo non si conta: lo decide il server, non il browser.

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/scorm/verifica-presenza.ts` | `impostazioniVerifica`, `verificaAperta`, `registraVerificaPresenza`, `secondiSenzaConferma` |
| `packages/core/src/frequenza/report.ts` | toglie il tempo in attesa di conferma, lo ferma se la richiesta non arriva mai; `minutiContati` e `minutiSovrapposti` per le attività aperte insieme |
| `apps/web/app/api/scorm/[tentativoId]/presenza/route.ts` | riceve richieste e conferme |
| `apps/web/components/ConfermaPresenza.tsx`, `VerificaPresenza.tsx` | finestra "Sei ancora qui?", comune a lezioni e SCORM |
| `fixtures/scorm/demo-contabilita/`, `demo-vendita/` | pacchetti dimostrativi per Calabria e Campania |

### Registro in PDF, verbale e scheda del corso (`0009_verifica_finale_e_scheda.sql`)

| Tabella | Novità |
| --- | --- |
| `corsi` | `verifica_con_frequenza` (ASR-03) e `presa_visione` (ASR-08), spente all'inizio; nei corsi sulla sicurezza le accende Aula |
| `prese_visione` | una per iscrizione, con la copia della scheda letta. Sola aggiunta |

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/didattica/registro-edizione.ts` | `registroEdizione`: dati comuni a pagina e PDF |
| `packages/core/src/didattica/scheda-corso.ts` | `schedaCorso`, `presaVisione`, `confermaPresaVisione` |
| `packages/core/src/didattica/verifica-finale.ts` | `percentualeFrequenza`, `accessoVerificaFinale`, `verbaleVerifica` |
| `apps/web/lib/pdf.ts` | impaginazione comune: titoli, tabelle, numeri di pagina |
| `apps/web/lib/pdf-registro.ts`, `pdf-verbale.ts` | report di fine corso (CAL-07) e verbale (ASR-06) |
| `apps/web/app/(docente)/edizioni/[edizioneId]/registro/pdf/route.ts` | report dell'edizione, o di un allievo con `?allievo=` |
| `apps/web/app/(docente)/edizioni/[edizioneId]/verbale/route.ts` | verbale della verifica finale |
| `apps/web/app/(allievo)/corsi/[corsoId]/scheda/` | scheda del corso e presa visione |
| `packages/core/test/requisiti-corso.test.ts`, `apps/web/test/verbale.test.ts` | test |

### Backup notturno

| File | Cosa contiene |
| --- | --- |
| `apps/worker/src/jobs/backup-notturno.ts` | job delle 3:30: `backupNotturno`, `verificaCartellaBackup`, `leggiBackup`, `ripristinaBackup`, `riallineaPacchetti`. Formato `aula-backup/2`: una riga JSON per blocco di record |
| `packages/core/src/registro.ts` | `statoBackup`: ultimo esito, mostrato in Impostazioni |
| `apps/worker/src/ripristina.ts` | comando `npm run ripristina -w @aula/worker -- <file o cartella>` |
| `apps/worker/src/jobs/copia-fuori-sede.ts` | job delle 4:30: `copiaFuoriSede` manda l'ultimo backup in un archivio restic cifrato; `ultimoBackup` |
| `apps/worker/src/verifica-ripristino.ts` | `verificaRipristino`: ripristina in un database vuoto e confronta righe, numeratori e file |
| `apps/worker/src/prova-ripristino.ts` | comando `npm run prova-ripristino -w @aula/worker -- [--fuori-sede]`, in un database provvisorio |
| `apps/worker/test/copia-fuori-sede.test.ts` | test, con un restic finto |
| `packages/core/src/file-caricati.ts` | `cartellaFile`: dove stanno i file caricati |
| `apps/worker/test/backup-notturno.test.ts` | test di backup e ripristino |

### Installazione su un server (fase 7, passo 1)

| File | Cosa contiene |
| --- | --- |
| `docs/INSTALLAZIONE.md` | istruzioni: installare, copiare, provare il ripristino, ripartire su un server nuovo |
| `Dockerfile`, `.dockerignore` | immagine unica per app web, worker e migrazioni |
| `docker-compose.produzione.yml` | `caddy`, `web`, `worker`, `postgres` e `prepara` (migrazioni prima dell'avvio) |
| `installazione/Caddyfile` | HTTPS con certificato automatico, per Aula e per il dominio dei contenuti SCORM |
| `installazione/variabili.example` | modello delle variabili, da compilare fuori dal repository |
| `scripts/prova-installazione.ts` | `npm run prova-installazione`: prova tutto in container provvisori, compresa la perdita del server |

### Privacy (fase 7, passo 4)

Bozze ricavate dal codice, da validare. Una nuova tabella con dati personali o un nuovo
servizio esterno vanno aggiunti al registro e, se serve, alle informative.

| File | Cosa contiene |
| --- | --- |
| `docs/privacy/LEGGIMI.md` | ordine delle cose da fare, fornitori, tempi di conservazione, cosa manca in Aula, domande per il DPO |
| `docs/privacy/informativa-allievi.txt` | testo semplice da incollare in Impostazioni |
| `docs/privacy/informativa-personale.txt` | per docenti, amministratori e ispettori |
| `docs/privacy/registro-trattamenti.md` | registro del titolare, con le tabelle del database per ogni trattamento |
| `docs/privacy/nomina-responsabile.md` | modello di accordo con i fornitori e allegati |

### Regole regionali (fase 7, passo 5)

| File | Cosa contiene |
| --- | --- |
| `docs/VALIDAZIONE-REGIONI.md` | fascicolo per l'ufficio accreditamento: domande D1-D26, conferme rapide, foglio di validazione, cosa cambia nel codice |
| `REQUISITI-NORMATIVI.md` | requisiti con ID e atti; ogni ID nuovo rimanda alla sua domanda |

### Accessibilità (fase 7, passo 6)

| File | Cosa contiene |
| --- | --- |
| `docs/ACCESSIBILITA.md` | controlli fatti, limiti noti, prova con le persone, regole per chi prepara i corsi, norme |
| `scripts/accessibilita.ts` | `npm run accessibilita`: axe-core su ogni tipo di pagina, per ruolo, a 1280 e 320 pixel |
| `apps/web/components/Tabella.tsx` | tabella larga che si scorre anche con la tastiera |
| `apps/web/components/useFuoco.ts` | `useFuoco`, `useFuocoPerso`: dove va il fuoco quando un elemento compare o sparisce |

Regole per le pagine nuove: un titolo di pagina che dica di quale corso o lezione si tratta (codici, non nomi
di persone); `aria-disabled` e non `disabled` sul pulsante che si è appena premuto; i messaggi che
compaiono da soli in una zona `aria-live` già presente nella pagina.

### Carico e sicurezza (`0012_sicurezza_e_carico.sql`, fase 7, passo 7)

| File | Cosa contiene |
| --- | --- |
| `docs/CARICO-E-SICUREZZA.md` | risultati della prova di carico, difetti corretti, limiti noti, incarico per il test indipendente |
| `scripts/prova-carico.ts` | `npm run prova-carico`: tre anni di dati inventati, allievi finti, tempi e controllo che non si perda nulla |
| `packages/core/src/errori.ts` | `ErroreUtente`: errore da mostrare così com'è |
| `packages/core/src/identita/limiti.ts` | `inFila` (una richiesta alla volta per chiave), `entroIlLimite` (conta prima di agire) |
| `apps/web/lib/csp.ts` | `cspPagina`, `haCspPropria`: Content-Security-Policy, messa da `proxy.ts` |
| `apps/web/lib/flusso.ts` | `flussoFile`: file inviato a pezzi, aperto solo quando qualcuno legge |
| `apps/worker/src/jobs/pulizia.ts` | job dell'1:00: toglie file mai consegnati, caricamenti interrotti e conteggi vecchi di un giorno |
| `packages/core/test/difese.test.ts`, `apps/web/test/difese.test.ts` | test delle difese |

| Tabella | Novità |
| --- | --- |
| `utenti` | `origine` (`segreteria` o `registrazione`): un account registrato da solo e mai confermato passa alla segreteria se lo importa |
| `tentativi_accesso` | conta anche i limiti d'uso, con l'azione tra parentesi al posto dell'email: `(registrazione)`, `(caricamento)`, `(tutor in 60 minuti)` |
| `allievi`, `docenti`, `utenti`, `presenze_live` | codici da 4 a 8 cifre: dopo `ALL-9999` viene `ALL-10000` |
| `audit_log`, `consegne` | indici per le ricerche frequenti |

Regole per il codice nuovo: ogni azione che un allievo può ripetere a volontà passa da `entroIlLimite`; chi
legge e poi scrive in base a ciò che ha letto prende prima `inFila`; una pagina nuova non può caricare
script, dati o riquadri da altri siti senza aggiungerli a `cspPagina`.

### Corsi sulla sicurezza (`0013_corsi_sicurezza.sql`, fase 7, passo 8)

| Tabella | Novità |
| --- | --- |
| `corsi` | `sicurezza_lavoro`, con il vincolo `corsi_regole_sicurezza` (almeno 90%, blocco della verifica, presa visione se c'è e-learning); `progetto`, i nomi per la scheda progettuale |

| File | Cosa contiene |
| --- | --- |
| `docs/CORSI-SICUREZZA.md` | confronto di verbale, scheda e fascicolo con l'Accordo 59/CSR; limiti; cosa resta all'ente |
| `packages/core/src/didattica/corsi.ts` | `Progetto`, `haElearning`, `regoleSicurezza`: accende le regole quando il corso si salva |
| `packages/core/src/didattica/scheda-corso.ts` | `progettuale` (elementi 2-10 della parte IV, 3.3.4) e `mancanzeProgetto` |
| `packages/core/src/didattica/verifica-finale.ts` | `verificheFinali`, `QUOTA_RISPOSTE_ESATTE`; nel verbale ammessi, risposte esatte e prove fuori da Aula |
| `packages/core/src/didattica/progressi.ts` | `Percorso.schedaDaConfermare`: lezioni bloccate fino alla conferma |
| `apps/web/components/SchedaCorso.tsx` | contenuto della scheda, comune ad allievo e personale |
| `apps/web/components/RegoleCorso.tsx` | le tre spunte collegate |
| `apps/web/app/(docente)/edizioni/[edizioneId]/scheda/` | scheda dell'edizione, da stampare per il fascicolo |

### Recesso, IVA e fatture (`0014_vendite.sql`, fase 7, passo 9)

| Tabella | Novità |
| --- | --- |
| `edizioni` | `iva`: `da_decidere`, `ordinaria`, `esente` |
| `iscrizioni` | `chiusa_il`: accesso chiuso dopo un recesso, il registro resta |
| `ordini` | `recesso_il`, `recesso`, `rimborso_centesimi`, `fattura`, `nota_credito`; in `dati` anche `iva`, `recesso` (testo letto) e `avvioAnticipato` |
| `posta_in_uscita` | tipi `conferma_ordine` e `ricevuta_recesso` |
| `impostazioni` | chiave `recesso`: informazioni e modulo, con versione |

| File | Cosa contiene |
| --- | --- |
| `docs/VENDITE.md` | confronto con le norme, scelte da validare, domande per legale e commercialista |
| `docs/vendite/condizioni-di-vendita.txt` | bozza delle condizioni di vendita |
| `packages/core/src/vendite/termini.ts` | `termineRecesso`, `termineRimborso`, `termineFattura`, `iniziaPrimaDelTermine` |
| `packages/core/src/vendite/fattura.ts` | `Intestazione`, `consumatore`, `calcolaIva`, `serveBollo`, `normaEsenzione` |
| `packages/core/src/vendite/testi.ts` | `INFORMAZIONI_RECESSO`, `compilaTesto`, `mancanzeVendita` |
| `packages/core/src/vendite/recesso.ts` | `puoRecedere`, `recediOrdine`, `respingiRecesso` |
| `packages/core/src/vendite/ordini.ts` | `registraDocumento`, `DA_FARE_ORDINI` |
| `packages/core/test/recesso.test.ts` | termini, IVA, recesso, rimborsi, documenti |
| `apps/web/app/ordini/[ordineId]/recesso/` | funzione online di recesso |
| `apps/web/app/(allievo)/iscrizione/[edizioneId]/DatiAcquisto.tsx` | dati per la fattura e recesso prima dell'ordine |

### Email (`0011_posta.sql`)

L'app mette i messaggi in coda, il worker li spedisce ogni minuto. I link monouso
nascono alla spedizione e non restano nel database.

| Tabella | Novità |
| --- | --- |
| `utenti` | `email_verificata_il` (si azzera se l'indirizzo cambia), `email_notifiche` |
| `inviti` | `scopo` (`password` o `email`) ed `email` a cui il link è stato spedito |
| `posta_in_uscita` | tipi `invito`, `conferma_email`, `notifica`, `sollecito`; stati `da_inviare`, `inviata`, `scartata` |

| File | Cosa contiene |
| --- | --- |
| `packages/core/src/posta/coda.ts` | `leggiConfigPosta`, `postaAttiva`, `indirizzoDimostrativo`, `accodaPosta`, `accodaNotifiche`, `riepilogoPosta` |
| `packages/core/src/posta/messaggi.ts` | `componiMessaggio`: testi, solo testo semplice |
| `packages/core/src/posta/solleciti.ts` | `sollecitaAllievo`: al massimo uno ogni 72 ore |
| `packages/core/src/identita/utenti.ts` | `mandaInvito`, `mandaConfermaEmail`, `confermaEmail`, `chiediNuovaPassword`. Un link vale solo per l'indirizzo a cui è partito |
| `apps/worker/src/jobs/invia-posta.ts` | spedizione, nuovi tentativi, scarto dopo 48 ore; `destinatarioRifiutato` distingue un indirizzo inesistente da un server configurato male |
| `apps/web/lib/richiesta.ts` | `indirizzoClient`: da dove arriva la richiesta, per i limiti ai tentativi; `indirizzoPubblico`: indirizzo di una pagina da dare ad altri servizi |
| `apps/web/app/password-dimenticata/`, `app/conferma-email/[token]/` | pagine pubbliche |
| `apps/web/components/AvvisoEmail.tsx` | invito a confermare l'indirizzo |
| `apps/worker/src/verifica-mittente.ts` | `verificaMittente`: SPF, DKIM e DMARC del dominio del mittente |
| `apps/worker/src/prova-posta.ts` | comando `npm run prova-posta -w @aula/worker -- [--dkim=<selettore>] [indirizzo]`: controlla servizio e DNS, spedisce una prova |
| `apps/worker/test/posta.test.ts`, `verifica-mittente.test.ts` | test |

### Origine separata per gli SCORM

Con `AULA_SCORM_URL` il contenuto dei pacchetti gira su un secondo nome host che porta
alla stessa app, senza sessione: un permesso firmato vale 8 ore e un solo tentativo, e
decade se l'allievo cambia password, viene sospeso o il corso si chiude.
Senza la variabile resta tutto sull'indirizzo di Aula.

| File | Cosa contiene |
| --- | --- |
| `apps/web/proxy.ts` | il secondo host serve solo `/scorm-esterno/`, Aula mai; rifiuta le modifiche chieste da altri siti |
| `apps/web/lib/origine-scorm.ts` | `leggiOrigineScorm`, `percorsoAmmesso`, `origineAmmessa` |
| `apps/web/lib/permessi-firmati.ts` | permessi firmati per anteprime e tentativi (prima in `sessione.ts`) |
| `apps/web/lib/scorm-tentativo.ts`, `scorm-esterno.ts` | avvio e commit, comuni alle due modalità |
| `apps/web/app/scorm-esterno/[gettone]/` | `lettore`, `libreria`, `avvio`, `commit`, `file/[...percorso]` |
| `packages/core/src/scorm/avvio.ts` | `cmiPerAvvio` |
| `packages/core/src/scorm/lettore-esterno.js` | lettore che gira nel browser sul secondo host. Manda ad Aula `aula:pronto` e `aula:avviato`: senza il primo, dopo 20 secondi la lezione avvisa che il contenuto non si apre |
| `apps/web/test/origine-scorm.test.ts`, `rotte.test.ts`, `finti/` | test di rotte e azioni, con Next simulato |

### Variabili e dipendenze nuove

| Variabile | Uso |
| --- | --- |
| `AULA_VERIFICA_PRESENZA_SECONDI` | accorcia l'intervallo della conferma di presenza negli SCORM, per provarla |
| `AULA_CARTELLA_BACKUP` | dove scrivere i backup (predefinita `.aula/backup`) |
| `AULA_POSTA_MITTENTE` | mittente delle email: serve ad app web e worker, con `AULA_URL` |
| `AULA_SMTP_URL` | server di posta: solo per il worker |
| `AULA_SCORM_URL` | indirizzo separato per il contenuto dei pacchetti SCORM |
| `RESTIC_REPOSITORY`, `RESTIC_PASSWORD`, `AWS_*` | copia fuori sede dei backup: solo per il worker |
| `AULA_DOMINIO`, `AULA_SCORM_DOMINIO`, `POSTGRES_PASSWORD`, `AULA_MEMORIA_WEB`, `AULA_MEMORIA_WORKER` | solo per `docker-compose.produzione.yml` |
| `AULA_PROXY_FIDATI` | quanti proxy ci sono davanti ad Aula (predefinito 1): serve a riconoscere da dove arrivano i tentativi di accesso |

| Pacchetto | Dove | Perché |
| --- | --- | --- |
| `pdfkit` 0.21.0 (tipi: `@types/pdfkit` 0.17.7) | `apps/web` | PDF creati dal server |
| `nodemailer` 11.4.1 | `apps/worker` | spedizione SMTP |
