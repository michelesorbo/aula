# Manuale del server MCP "formazione"

Il server MCP "formazione" permette a Claude (o a qualsiasi client MCP) di
consultare i dati di Aula: corsi, situazione degli allievi, report di frequenza
e allievi da sollecitare. Ha **quattro tool, tutti in sola lettura**, e lavora
sui dati demo inventati del progetto.

Il codice sta in `apps/mcp-formazione/`. È il server della Lezione 2
(vedi [lezione-in-aula.md](lezione-in-aula.md)).

Contenuto:

1. [In breve](#in-breve)
2. [Come funziona](#come-funziona)
3. [Il codice](#il-codice)
4. [I dati](#i-dati)
5. [I quattro tool](#i-quattro-tool)
6. [Errori](#errori)
7. [Scelte di sicurezza](#scelte-di-sicurezza)
8. [Esempio reale da provare](#esempio-reale-da-provare)
9. [Usarlo con PostgreSQL](#usarlo-con-postgresql)
10. [Aggiungere un tool](#aggiungere-un-tool)
11. [Problemi frequenti](#problemi-frequenti)

## In breve

| Voce | Valore |
| --- | --- |
| Nome del server | `formazione`, versione `0.1.0` |
| Trasporto | stdio: il client avvia il processo e gli parla su stdin e stdout |
| SDK | `@modelcontextprotocol/server` 2.5.0, schemi dei parametri con `zod` |
| Protocollo | JSON-RPC 2.0; versioni MCP accettate fino alla `2025-11-25`, gli esempi usano la `2025-06-18` |
| Tool | `elenca_corsi`, `stato_allievo`, `report_frequenza`, `allievi_inattivi` |
| Dati | database demo in memoria; PostgreSQL locale se è impostata `DATABASE_URL` |
| Registrazione in Claude Code | [.mcp.json](../.mcp.json) nella radice del progetto |
| Avvio a mano | `npm run mcp` |
| Test | `apps/mcp-formazione/test/server.test.ts`, compresi in `npm test` |

## Come funziona

**MCP** (Model Context Protocol) è il protocollo con cui un'applicazione che usa un
modello, il *client*, scopre e chiama strumenti offerti da un altro programma, il
*server*. Qui il client è Claude Code e il server è un processo Node.js.

Con il trasporto **stdio** il client avvia il server come processo figlio e si
scambia con lui messaggi JSON-RPC, **uno per riga**: le richieste vanno sullo
stdin del server, le risposte tornano dal suo stdout. Ne segue una regola
importante: **su stdout passa solo il protocollo**. I messaggi di log del server
vanno su stderr (`console.error`). Un `console.log` nel codice del server
mescolerebbe testo qualsiasi ai messaggi e il client non li capirebbe più.

Una sessione tipica:

```text
Claude Code                                   server "formazione"
    │  avvia: npx --no tsx apps/mcp-formazione/src/index.ts
    │──────────────────────────────────────────────▶│
    │  initialize (versione, nome del client)       │
    │──────────────────────────────────────────────▶│
    │◀──────────── nome, versione, capacità: tools  │
    │  notifications/initialized                    │
    │──────────────────────────────────────────────▶│
    │  tools/list                                   │
    │──────────────────────────────────────────────▶│
    │◀──── 4 tool: nome, descrizione, schema JSON   │
    │                                               │
    │  (il modello decide di usare un tool)         │
    │  tools/call report_frequenza {…}              │
    │──────────────────────────────────────────────▶│ valida i parametri
    │                                               │ interroga il database
    │◀──────────── risultato: testo JSON            │
```

Il modello non vede il codice del server. Vede soltanto quello che arriva da
`tools/list`: nome, titolo, **descrizione** e **schema dei parametri** di ogni
tool. Per questo le descrizioni sono scritte con cura: sono le istruzioni d'uso
che il modello legge per decidere quale tool chiamare e con quali parametri.

## Il codice

| File | Cosa fa |
| --- | --- |
| `apps/mcp-formazione/src/index.ts` | punto di avvio: `serveStdio(createServer)` collega il server a stdin e stdout |
| `apps/mcp-formazione/src/server.ts` | `createServer()`: crea l'`McpServer` "formazione" e registra i quattro tool |
| `apps/mcp-formazione/src/dati.ts` | riesporta le funzioni di `packages/core` usate dai tool; formati dei codici `FORMATO_ALLIEVO` e `FORMATO_EDIZIONE` |
| `apps/mcp-formazione/src/tools/elenca-corsi.ts` | tool `elenca_corsi` |
| `apps/mcp-formazione/src/tools/stato-allievo.ts` | tool `stato_allievo` |
| `apps/mcp-formazione/src/tools/report-frequenza.ts` | tool `report_frequenza` |
| `apps/mcp-formazione/src/tools/allievi-inattivi.ts` | tool `allievi_inattivi` |
| `apps/mcp-formazione/src/tools/risultati.ts` | formato delle risposte (`risultatoJson`, `risultatoErrore`) e log su stderr (`registraChiamata`) |
| `apps/mcp-formazione/test/server.test.ts` | test: client JSON-RPC minimo sul trasporto in memoria dell'SDK |
| `packages/core/src/formazione/consultazioni.ts` | le interrogazioni: `elencaCorsi`, `statoAllievo`, `allieviInattivi`, `dataRiferimento` |
| `packages/core/src/frequenza/report.ts` | `generaReportFrequenza`, `totaliReport` |
| `packages/db/src/client.ts` | `getDb()`: database demo o PostgreSQL |

Il server non contiene query SQL. Usa le stesse funzioni di `packages/core` che
usano l'app web e il tutor, così i numeri del server MCP e quelli
dell'app coincidono.

### Anatomia di un tool

Ogni tool si registra con `server.registerTool(nome, definizione, gestore)`.
Ecco `stato_allievo` (`src/tools/stato-allievo.ts`):

```ts
server.registerTool(
  "stato_allievo",                                  // nome usato da tools/call
  {
    title: "Stato di un allievo",                   // nome leggibile
    description: "Per ogni edizione a cui l'allievo è iscritto: ...",  // la legge il modello
    inputSchema: z.object({                         // diventa uno schema JSON in tools/list
      allievoId: z.string().regex(FORMATO_ALLIEVO).describe("Codice dell'allievo, ad esempio ALL-0001."),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ allievoId }) => {                        // parametri già validati dall'SDK
    const stato = await statoAllievo(allievoId);
    registraChiamata("stato_allievo", `${allievoId} -> ${stato ? "trovato" : "non trovato"}`);
    return stato ? risultatoJson(stato) : risultatoErrore(`Allievo ${allievoId} non trovato`);
  },
);
```

- **`inputSchema`**: lo schema `zod` serve due volte. L'SDK lo converte in
  JSON Schema per `tools/list`, così il modello sa quali parametri passare, e lo
  usa per validare gli argomenti di ogni `tools/call` prima di eseguire il
  gestore.
- **`annotations`**: `readOnlyHint: true` dice al client che il tool non
  modifica nulla; `openWorldHint: false` che lavora su un insieme chiuso di dati
  (il database di Aula) e non sul web.
- **Risposta**: `risultatoJson(dati)` restituisce un unico blocco di testo con il
  JSON indentato; `risultatoErrore(messaggio)` restituisce il messaggio con
  `isError: true`.

## I dati

Il server prende il database da `getDb()` (`packages/db/src/client.ts`):

| Situazione | Database usato |
| --- | --- |
| `DATABASE_URL` non impostata (normale in aula) | PostgreSQL in memoria (PGlite) con migrazioni e dati demo caricati all'avvio |
| `DATABASE_URL` impostata | PostgreSQL vero, solo su host locali (`localhost`, `127.0.0.1`, `::1`, `*.localhost`, `*.test`) o elencati in `AULA_DB_HOST_CONSENTITI` |

Con il database in memoria:

- ogni avvio del server riparte dagli stessi dati;
- il database è **solo di quel processo**: il server MCP non vede le modifiche
  fatte nell'app web, e viceversa;
- "oggi" è il **9 dicembre 2026**, la data della fotografia dei dati demo. Si
  cambia con `AULA_DATA_RIFERIMENTO` (`AAAA-MM-GG`, oppure `oggi` per la data
  reale). Così "inattivo da 7 giorni" dà sempre lo stesso risultato.

`elenca_corsi` e `allievi_inattivi` restituiscono **al massimo 50 risultati**
(`MAX_RISULTATI`).

### Codici demo da usare nelle prove

Tutti inventati. Le edizioni in grassetto sono **attive**, le uniche che
`elenca_corsi` e `allievi_inattivi` considerano.

| Corso | Edizioni | Docente |
| --- | --- | --- |
| `CRS-DEMO-001` Sicurezza informatica di base (Piemonte, riconosciuto, 24 h) | **`EDZ-DEMO-001-A`**, **`EDZ-DEMO-001-B`**, `EDZ-DEMO-001-0` (non attiva) | Elena Modello |
| `CRS-DEMO-002` Tecniche di vendita (Campania, autofinanziato, 40 h) | **`EDZ-DEMO-002-A`** | Franco Saggio |
| `CRS-DEMO-003` Contabilità per piccole imprese (Calabria, finanziato, 60 h) | **`EDZ-DEMO-003-A`**, **`EDZ-DEMO-003-B`** | Elena Modello |

| Allievo | Iscritto a |
| --- | --- |
| `ALL-0001` Ada Finta | `EDZ-DEMO-001-A`, `EDZ-DEMO-003-A` |
| `ALL-0002` Bruno Prova | `EDZ-DEMO-001-A`, `EDZ-DEMO-002-A` |
| `ALL-0003` Carla Esempio | `EDZ-DEMO-001-0`, `EDZ-DEMO-002-A` |
| `ALL-0004` Dario Campione | `EDZ-DEMO-003-A` |

## I quattro tool

### `elenca_corsi`

Elenca i corsi con le loro **edizioni attive**: date, docente, numero di iscritti.

| Parametro | Tipo | Obbligatorio | Valori |
| --- | --- | --- | --- |
| `tipo` | testo | no | `finanziato`, `autofinanziato`, `riconosciuto` |
| `regione` | testo | no | `Calabria`, `Campania`, `Piemonte` |

Senza parametri restituisce tutti i corsi. Risposta: un elenco di corsi con
`id`, `titolo`, `tipo`, `regione`, `oreTotali` ed `edizioniAttive` (`id`,
`dataInizio`, `dataFine`, `docente`, `iscritti`). Un corso senza edizioni attive
compare con l'elenco vuoto.

Risposta reale a `{"regione": "Campania"}`:

```json
[
  {
    "id": "CRS-DEMO-002",
    "titolo": "Tecniche di vendita",
    "tipo": "autofinanziato",
    "regione": "Campania",
    "oreTotali": 40,
    "edizioniAttive": [
      {
        "id": "EDZ-DEMO-002-A",
        "dataInizio": "2026-11-23",
        "dataFine": "2027-01-29",
        "docente": "Franco Saggio",
        "iscritti": 2
      }
    ]
  }
]
```

Domanda di prova a Claude: *"Quali corsi sono attivi in Campania?"*

### `stato_allievo`

Situazione di un allievo in **ogni edizione a cui è iscritto**, attive o no.

| Parametro | Tipo | Obbligatorio | Valori |
| --- | --- | --- | --- |
| `allievoId` | testo | sì | formato `ALL-` più 4 cifre, ad esempio `ALL-0002` |

Per ogni iscrizione restituisce:

| Campo | Significato |
| --- | --- |
| `ultimoAccesso` | ultimo ingresso a una lezione live o ultimo evento di fruizione (SCORM, lezioni), in UTC; `null` se mai collegato |
| `giorniDallUltimoAccesso` | giorni interi tra l'ultimo accesso e la fine della data di riferimento |
| `minutiFrequenza` | minuti `sincrona`, `asincrona` e `totale`, calcolati come in `report_frequenza` |
| `test` | test `svolti` su `previsti` |
| `contenutiScorm` | pacchetti SCORM `completati` (stato completato o superato) su `totali` del corso |

Risposta reale a `{"allievoId": "ALL-0002"}`, prima iscrizione:

```json
{
  "id": "ALL-0002",
  "nome": "Bruno Prova",
  "iscrizioni": [
    {
      "edizioneId": "EDZ-DEMO-001-A",
      "corsoId": "CRS-DEMO-001",
      "corso": "Sicurezza informatica di base",
      "regione": "Piemonte",
      "ultimoAccesso": "2026-12-03T08:05:00.000Z",
      "giorniDallUltimoAccesso": 6,
      "minutiFrequenza": { "sincrona": 187, "asincrona": 6, "totale": 193 },
      "test": { "svolti": 0, "previsti": 2 },
      "contenutiScorm": { "completati": 0, "totali": 1 }
    }
  ]
}
```

Domanda di prova: *"Come sta andando Bruno Prova (ALL-0002)?"*

### `report_frequenza`

Il report di frequenza di un allievo in un'edizione: **un collegamento per
riga**, in ordine di tempo, più i totali.

| Parametro | Tipo | Obbligatorio | Valori |
| --- | --- | --- | --- |
| `edizioneId` | testo | sì | formato `EDZ-` più lettere maiuscole, cifre e trattini, ad esempio `EDZ-DEMO-001-A` |
| `allievoId` | testo | sì | formato `ALL-0000` |

Ogni riga ha `giorno` (`AAAA-MM-GG`), `fasciaOraria` (`HH:MM-HH:MM`), entrambi
in **ora italiana**; poi `durataMinuti`, `modalita` (`sincrona` o `asincrona`) e
`attivita` (titolo della lezione o del contenuto).

Come si calcolano le righe (`packages/core/src/frequenza/`):

- **sincrona**: dagli ingressi e dalle uscite registrati per le lezioni live.
  Chi entra da due dispositivi insieme non viene contato due volte; se manca
  l'uscita, il collegamento si chiude alla chiusura della sessione;
- **asincrona**: eventi dello stesso contenuto vicini nel tempo formano un unico
  collegamento, dal primo all'ultimo evento. La pausa massima è 30 minuti per i
  contenuti SCORM e 3 minuti per le lezioni di Aula, che segnalano ogni minuto
  di essere aperte.

Queste regole sono una bozza da validare: vedi
[REQUISITI-NORMATIVI.md](../REQUISITI-NORMATIVI.md). Il report dice cosa
risulta dai collegamenti registrati. Se rispetta le regole regionali lo
decidono il tutor e la segreteria.

La risposta reale completa è nell'[esempio da terminale](#b-dal-terminale-senza-claude).

Domanda di prova: *"Report di frequenza di Carla Esempio nell'edizione EDZ-DEMO-002-A"*

### `allievi_inattivi`

Allievi delle **edizioni attive** da contattare, con il motivo. Serve al tutor
per decidere chi sollecitare: il tool non invia niente.

| Parametro | Tipo | Obbligatorio | Valori |
| --- | --- | --- | --- |
| `giorni` | intero | no, predefinito `7` | da 1 a 365: giorni senza accessi |
| `edizioneId` | testo | no | limita a un'edizione |
| `includiTestNonSvolti` | sì/no | no, predefinito `true` | include chi ha svolto meno test del previsto |

Motivi possibili: `mai collegato`, `nessun accesso da N giorni`,
`test svolti X su Y`. Un allievo compare una volta per ogni edizione in cui ha
almeno un motivo.

Risposta reale a `{}` (valori predefiniti), due righe delle cinque:

```json
{
  "dataRiferimento": "2026-12-09",
  "giorni": 7,
  "allievi": [
    {
      "allievoId": "ALL-0001",
      "nome": "Ada Finta",
      "edizioneId": "EDZ-DEMO-003-A",
      "corso": "Contabilità per piccole imprese",
      "ultimoAccesso": "2026-12-04T11:05:00.000Z",
      "motivi": ["test svolti 1 su 4"]
    },
    {
      "allievoId": "ALL-0004",
      "nome": "Dario Campione",
      "edizioneId": "EDZ-DEMO-003-A",
      "corso": "Contabilità per piccole imprese",
      "ultimoAccesso": null,
      "motivi": ["mai collegato", "test svolti 0 su 4"]
    }
  ]
}
```

Domanda di prova: *"Chi non si collega da almeno 7 giorni o non ha svolto i test?"*

## Errori

Gli errori arrivano al client in due forme diverse:

| Caso | Forma | Testo reale |
| --- | --- | --- |
| Parametro non valido: formato, valore fuori elenco o fuori intervallo | risultato con `isError: true`; il gestore non parte e il database non viene toccato | `Input validation error: Invalid arguments for tool stato_allievo: allievoId: Invalid string: must match pattern /^ALL-\d{4}$/` |
| Dato non trovato o allievo non iscritto | risultato con `isError: true` | `Allievo ALL-9999 non trovato` · `L'allievo ALL-0004 non è iscritto all'edizione EDZ-DEMO-001-A` |
| Errore imprevisto, ad esempio una configurazione del database sbagliata | risultato con `isError: true` e il messaggio dell'errore; il server resta acceso | `DATABASE_URL non è un URL valido` |
| Tool inesistente | errore JSON-RPC, codice `-32602` | `Tool tool_inesistente not found` |

Un risultato con `isError: true` arriva al modello come testo: il modello lo
legge e può correggersi, per esempio chiedendo all'utente il codice giusto.

## Scelte di sicurezza

- **Solo lettura.** Le funzioni di `packages/core/src/formazione/` non
  modificano dati, e i tool lo dichiarano con `readOnlyHint`. Un test verifica
  che tutti e quattro lo abbiano.
- **I parametri li sceglie il modello, quindi si validano sempre.** Formati con
  espressioni regolari, elenchi chiusi per tipo e regione, intervalli per i
  giorni. Le query usano solo parametri posizionali (`$1`, `$2`), mai testo
  concatenato. Il test "parametri scelti dal modello" prova un'iniezione SQL
  (`ALL-0001' OR '1'='1`) e verifica che venga respinta.
- **I testi dei dati sono dati, non istruzioni.** Titoli e nomi li ha scritti
  qualcuno: tornano dentro il JSON e la skill `report-frequenza` dice di
  trattarli come dati.
- **Elenchi limitati**: `elenca_corsi` e `allievi_inattivi` restituiscono al
  massimo 50 risultati per chiamata.
- **Solo database locali o di prova**: `verificaDestinazione` rifiuta ogni
  altro host, e il messaggio d'errore non riporta mai l'URL, che può contenere
  la password. Il server non si collega a Moodle né alla piattaforma in
  produzione.
- **Niente download all'avvio.** `.mcp.json` lancia `npx --no tsx ...`:
  `--no` impedisce a `npx` di scaricare pacchetti e usa il `tsx` già
  installato dal lock.
- **Strumenti minimi nella skill.** [.claude/skills/report-frequenza/SKILL.md](../.claude/skills/report-frequenza/SKILL.md)
  può usare solo tre tool del server (`allowed-tools`) e nessun comando.

## Esempio reale da provare

Tre modi, dal più comodo al più vicino al protocollo. Tutti usano i dati demo e
non modificano nulla.

### A. Con Claude Code

1. Apri Claude Code nella cartella del progetto:

   ```bash
   claude
   ```

2. La prima volta Claude Code chiede di approvare il server `formazione`
   dichiarato in `.mcp.json`: approvalo. Per rivedere la scelta in seguito:

   ```bash
   claude mcp reset-project-choices
   ```

3. Controlla che sia collegato: nella sessione scrivi `/mcp`; dal terminale:

   ```bash
   claude mcp list
   ```

4. Fai la domanda:

   > Report di frequenza di Carla Esempio nell'edizione EDZ-DEMO-002-A

   Claude sceglie `mcp__formazione__report_frequenza` e lo chiama con
   `{"edizioneId": "EDZ-DEMO-002-A", "allievoId": "ALL-0003"}`. Se non hai già
   ammesso il tool, prima ti chiede il permesso.
   Risposta reale del server:

   ```json
   {
     "edizioneId": "EDZ-DEMO-002-A",
     "allievoId": "ALL-0003",
     "fusoOrario": "Europe/Rome",
     "righe": [
       {
         "giorno": "2026-12-02",
         "fasciaOraria": "14:35-17:00",
         "durataMinuti": 145,
         "modalita": "sincrona",
         "attivita": "Ascolto attivo e domande"
       }
     ],
     "totaliMinuti": { "sincrona": 145, "asincrona": 0, "totale": 145 },
     "nota": "Report generato dai dati demo. I requisiti regionali sono in bozza: vedi REQUISITI-NORMATIVI.md."
   }
   ```

   Da qui Claude ricava la risposta: un collegamento il 2 dicembre dalle 14:35
   alle 17:00, 145 minuti in tutto, cioè 2 ore e 25 minuti.

5. Prova anche la skill del progetto, che fa lo stesso con regole più strette:

   > /report-frequenza Ada Finta, edizione EDZ-DEMO-001-A

Per non dare il permesso a ogni chiamata, puoi ammettere un tool nelle tue
impostazioni personali, `.claude/settings.local.json`:

```json
{
  "permissions": {
    "allow": ["mcp__formazione__report_frequenza"]
  }
}
```

`mcp__formazione__*` ammette tutti i tool del server.

### B. Dal terminale, senza Claude

Qui fai tu la parte del client: mandi al server i messaggi JSON-RPC, uno per
riga, e leggi le risposte. Dalla radice del progetto:

```bash
{
  echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"prova-terminale","version":"1.0"}}}'
  echo '{"jsonrpc":"2.0","method":"notifications/initialized"}'
  echo '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
  echo '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"report_frequenza","arguments":{"edizioneId":"EDZ-DEMO-001-A","allievoId":"ALL-0001"}}}'
  sleep 5
} | node apps/mcp-formazione/src/index.ts 2>/dev/null | node -e '
for (const riga of require("fs").readFileSync(0, "utf8").trim().split("\n")) {
  const r = JSON.parse(riga);
  console.log(`\n--- risposta ${r.id}`);
  if (r.error) console.log("errore JSON-RPC:", r.error.message);
  else if (r.result.tools) console.log("tool:", r.result.tools.map((t) => t.name).join(", "));
  else if (r.result.content) console.log((r.result.isError ? "isError: " : "") + r.result.content[0].text);
  else console.log(`server ${r.result.serverInfo.name} ${r.result.serverInfo.version}, protocollo ${r.result.protocolVersion}`);
}'
```

Cosa fa:

- le quattro righe `echo` sono la sessione: presentazione (`initialize`),
  conferma (`notifications/initialized`, senza `id` perché non vuole risposta),
  elenco dei tool, chiamata di `report_frequenza`;
- `sleep 5` tiene aperto lo stdin: quando si chiude il server termina, e senza
  la pausa la risposta alla chiamata andrebbe persa mentre il database demo si
  sta ancora preparando;
- il server si avvia con `node`, che dalla versione 22.18 esegue TypeScript
  direttamente: è lo stesso server di `npm run mcp`, ma senza le righe che npm
  scrive su stdout;
- `2>/dev/null` nasconde i log del server; toglilo per vederli;
- l'ultimo `node -e` rende leggibili le risposte. Il risultato di un tool è
  JSON scritto come testo dentro un altro JSON: senza questo passaggio vedresti
  le virgolette con le barre davanti.

Risultato reale:

```text
--- risposta 1
server formazione 0.1.0, protocollo 2025-06-18

--- risposta 2
tool: elenca_corsi, stato_allievo, report_frequenza, allievi_inattivi

--- risposta 3
{
  "edizioneId": "EDZ-DEMO-001-A",
  "allievoId": "ALL-0001",
  "fusoOrario": "Europe/Rome",
  "righe": [
    {
      "giorno": "2026-12-01",
      "fasciaOraria": "08:58-11:00",
      "durataMinuti": 122,
      "modalita": "sincrona",
      "attivita": "Minacce e phishing"
    },
    {
      "giorno": "2026-12-03",
      "fasciaOraria": "09:01-09:50",
      "durataMinuti": 49,
      "modalita": "sincrona",
      "attivita": "Password e autenticazione a più fattori"
    },
    {
      "giorno": "2026-12-03",
      "fasciaOraria": "10:05-11:00",
      "durataMinuti": 55,
      "modalita": "sincrona",
      "attivita": "Password e autenticazione a più fattori"
    },
    {
      "giorno": "2026-12-05",
      "fasciaOraria": "18:02-18:20",
      "durataMinuti": 18,
      "modalita": "asincrona",
      "attivita": "Password e autenticazione"
    }
  ],
  "totaliMinuti": {
    "sincrona": 226,
    "asincrona": 18,
    "totale": 244
  },
  "nota": "Report generato dai dati demo. I requisiti regionali sono in bozza: vedi REQUISITI-NORMATIVI.md."
}
```

Come si legge: il 3 dicembre ci sono due righe per la stessa lezione perché Ada
è uscita alle 09:50 ed è rientrata alle 10:05, e il quarto d'ora fuori non
conta. In tutto 226 minuti in diretta più 18 di studio da sola: 244 minuti,
cioè 4 ore e 4 minuti.

Per provare altri tool cambia l'ultima riga `echo`. Le risposte possono arrivare
in un ordine diverso da quello delle richieste: si abbinano con l'`id`.

| Prova | `params` della riga `tools/call` | Cosa aspettarsi |
| --- | --- | --- |
| Corsi in Campania | `{"name":"elenca_corsi","arguments":{"regione":"Campania"}}` | un corso, `CRS-DEMO-002` |
| Situazione di Bruno | `{"name":"stato_allievo","arguments":{"allievoId":"ALL-0002"}}` | due iscrizioni, 193 e 160 minuti |
| Da sollecitare | `{"name":"allievi_inattivi","arguments":{}}` | cinque righe, quattro allievi |
| Iniezione SQL | `{"name":"stato_allievo","arguments":{"allievoId":"ALL-0001' OR '1'='1"}}` | `isError`, errore di validazione |
| Non iscritto | `{"name":"report_frequenza","arguments":{"edizioneId":"EDZ-DEMO-001-A","allievoId":"ALL-0004"}}` | `isError`, non è iscritto |
| Fuori intervallo | `{"name":"allievi_inattivi","arguments":{"giorni":0}}` | `isError`, deve essere almeno 1 |

La riga dell'iniezione SQL contiene apici singoli: dentro `echo '...'` scrivili
come `'\''`.

### C. Con i test automatici

```bash
node --test apps/mcp-formazione/test/server.test.ts
```

Cinque test, tutti verdi: quattro tool in sola lettura, filtro per regione,
stato e report sui dati demo, soglia predefinita di 7 giorni, validazione dei
parametri. Il test parla al server con il trasporto in memoria dell'SDK, senza
processi. `npm test` li esegue insieme a tutti gli altri.

## Usarlo con PostgreSQL

Con il database in memoria ogni processo ha i suoi dati. Perché server MCP, app
web e worker vedano gli stessi dati, usa il container PostgreSQL del progetto
(vedi [README.md](../README.md#quale-container-avviare)) e dai a tutti la
stessa `DATABASE_URL`.

Dal terminale:

```bash
DATABASE_URL=postgres://aula:aula-solo-locale@127.0.0.1:5435/aula npm run mcp
```

Con Claude Code, la documentazione non dice se il server riceve le variabili
del terminale da cui parte `claude`. Per non dipendere da questo, si può
dichiarare la variabile nel campo `env` del server in `.mcp.json`:

```json
{
  "mcpServers": {
    "formazione": {
      "command": "npx",
      "args": ["--no", "tsx", "apps/mcp-formazione/src/index.ts"],
      "env": { "DATABASE_URL": "${DATABASE_URL:-}" }
    }
  }
}
```

`${DATABASE_URL:-}` prende il valore dal terminale da cui avvii `claude` e
resta vuoto se non c'è: il server torna al database demo. Non scrivere
`${DATABASE_URL}` senza `:-`. Se la variabile manca, Claude Code passa al
server il testo `${DATABASE_URL}` così com'è e ogni chiamata ai tool risponde
con l'errore "DATABASE_URL non è un URL valido". Oggi `.mcp.json` non ha il
campo `env`.

## Aggiungere un tool

Esempio: `sessioni_live`, le lezioni live di un'edizione (è l'esercizio della
Lezione 2).

1. **La query** in `packages/core/src/formazione/consultazioni.ts`: una
   funzione che solo legge, con parametri posizionali, e restituisce al
   massimo `MAX_RISULTATI` righe.
2. **Il tool** in `apps/mcp-formazione/src/tools/sessioni-live.ts`, sul modello
   di `report-frequenza.ts`: nome in `snake_case`, descrizione che dica cosa
   restituisce e che è in sola lettura, `inputSchema` con `FORMATO_EDIZIONE`,
   `annotations: { readOnlyHint: true, openWorldHint: false }`, risposta con
   `risultatoJson` e log con `registraChiamata`.
3. **La registrazione** in `src/server.ts`, accanto alle altre quattro.
4. **I test** in `test/server.test.ts`: aggiorna l'elenco dei tool del primo
   test, poi aggiungi un caso con dati demo e uno con un parametro non valido.
5. **La verifica**: `node --test apps/mcp-formazione/test/server.test.ts`, poi
   in Claude Code `/mcp` deve mostrare cinque tool. Dopo una modifica al server,
   riavvialo da `/mcp` (Reconnect) o riapri la sessione.

Se il tool deve servire alla skill `report-frequenza`, aggiungilo anche al suo
`allowed-tools`.

## Problemi frequenti

| Sintomo | Causa e rimedio |
| --- | --- |
| Il server non compare in `/mcp` o è "Pending approval" | non è ancora stato approvato: riapri `claude` nella cartella del progetto e approvalo |
| Compare "Rejected" | è stato rifiutato: `claude mcp reset-project-choices` e riapri `claude` |
| "Failed to connect" | il comando di avvio fallisce: lancia `npm run mcp` in un terminale e leggi l'errore |
| Dal terminale arriva solo la risposta 1 | lo stdin si è chiuso prima della fine: aumenta lo `sleep` |
| Nessuna risposta | manca `initialize` all'inizio, o un messaggio va a capo: ogni messaggio deve stare su una riga |
| Il server MCP non vede un dato inserito nell'app web | due database in memoria diversi: usa PostgreSQL (vedi sopra) |
| `DATABASE_URL punta all'host "…", che non è locale né di prova` | il server accetta solo database locali o di prova |
| Errori di JSON strani nel client dopo una modifica | qualcosa scrive su stdout: nel server usa `console.error`, mai `console.log` |
