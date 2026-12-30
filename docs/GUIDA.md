# Guida ad Aula

Come provarla, come installarla e cosa fa ogni ruolo. Il piano di sviluppo è in
[PIANO-LMS.md](PIANO-LMS.md), i nomi di file e tabelle in
[STRUTTURA.md](../STRUTTURA.md).

## Provarla subito

```bash
npm run dev
```

Apri http://localhost:3000 e scegli un utente demo. I dati stanno in memoria: a
ogni riavvio tornano quelli iniziali.

## Installarla con un database vero

Per metterla su un server, con HTTPS, backup e copia fuori sede, segui
[INSTALLAZIONE.md](INSTALLAZIONE.md): fa da sola quasi tutto ciò che segue. I passi qui
sotto servono a provarla sul proprio computer o a installarla senza Docker.

1. Prepara un PostgreSQL e imposta le variabili (i nomi sono in `.env.example`):

   | Variabile | Serve a |
   | --- | --- |
   | `DATABASE_URL` | database; senza, partono i dati demo in memoria |
   | `AULA_DB_HOST_CONSENTITI` | host del database, se non è locale |
   | `AULA_SESSIONE_SEGRETO` | firma delle sessioni, almeno 32 caratteri casuali |
   | `AULA_URL` | indirizzo pubblico, usato negli inviti e sugli attestati |
   | `CARTELLA_FILE`, `CARTELLA_SCORM` | dove salvare materiali, consegne e pacchetti |
   | `BBB_URL`, `BBB_SECRET` | BigBlueButton, se lo usi |
   | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | pagamenti con carta, se li usi: vedi [Amministratore](#amministratore) |
   | `AULA_POSTA_MITTENTE`, `AULA_SMTP_URL` | invio delle email: vedi [Email](#email) |
   | `AULA_SCORM_URL` | indirizzo separato per i pacchetti SCORM: vedi [sotto](#indirizzo-separato-per-gli-scorm) |
   | `AULA_CARTELLA_BACKUP` | dove salvare i backup notturni (predefinita `.aula/backup`) |
   | `AULA_PROXY_FIDATI` | quanti proxy ci sono davanti ad Aula, se più di uno (per esempio una CDN e nginx: `2`) |

2. Crea le tabelle senza dati demo:

   ```bash
   npm run db:prepara -- --senza-demo
   ```

3. Crea il primo amministratore. Il comando stampa un link per la password,
   valido 72 ore e una volta sola:

   ```bash
   npm run admin:crea -- "Nome Cognome" nome@esempio.it
   ```

4. Compila e avvia. `npm run worker` va tenuto acceso accanto all'app: chiude le
   lezioni, prepara i report, spedisce le email e fa il backup.

   ```bash
   npm run build
   ```

   ```bash
   npm run start
   ```

5. Entra e compila **Impostazioni**: dati dell'ente, informativa privacy e
   condizioni d'uso. I testi presenti sono solo esempi: una bozza di informativa da
   completare, con registro dei trattamenti e nomine, è in
   [privacy/LEGGIMI.md](privacy/LEGGIMI.md).

Se Aula era già installata, dopo un aggiornamento ripeti il passo 2: aggiunge le
tabelle nuove e lascia i dati come sono.

Prima di usarla con allievi veri completa la fase 7 del piano: HTTPS, backup,
email, informativa, regole regionali.

### Email

Come scegliere il servizio, autorizzare il dominio (SPF, DKIM) e provarlo con una casella
vera è in [INSTALLAZIONE.md](INSTALLAZIONE.md#email).

Imposta `AULA_POSTA_MITTENTE` e `AULA_URL` per l'app e per il worker, e `AULA_SMTP_URL`
solo per il worker (`smtps://utente:password@server:465`). Aula spedisce i link di
accesso, le notifiche a chi ha confermato l'indirizzo e i promemoria. In
**Impostazioni** si legge se è attiva e quante email sono in coda: se la coda cresce,
il worker è spento o il server rifiuta.

Un link vale solo per l'indirizzo a cui è partito: se correggi l'email di un utente,
mandane uno nuovo. Chi usa "Password dimenticata" ne riceve al massimo 5 al giorno.

Senza queste variabili non parte nulla e i link si copiano a mano. Agli indirizzi
dimostrativi, come `example.test`, Aula non spedisce.

### Indirizzo separato per gli SCORM

Un pacchetto SCORM contiene codice scritto da altri. Per tenerlo lontano dai dati di
Aula fai puntare un secondo nome alla stessa app e indicalo in `AULA_SCORM_URL`. Con
Docker ci pensa l'installazione: basta il nome, come spiega
[INSTALLAZIONE.md](INSTALLAZIONE.md#secondo-dominio-per-i-pacchetti-scorm). Senza Docker:

- meglio un dominio diverso che un sottodominio, sempre in HTTPS;
- il proxy davanti ad Aula deve passare l'intestazione `Host` originale;
- su quell'indirizzo si apre solo il contenuto dei pacchetti: ogni altra pagina
  risponde "Non trovato".

L'indirizzo di una lezione aperta vale fino a 8 ore anche senza accesso: chi lo riceve
può vedere quel contenuto e registrare progressi a nome dell'allievo. Smette di valere
se l'allievo cambia password, viene sospeso o il corso si chiude.

Senza la variabile i pacchetti girano sull'indirizzo di Aula, dove il loro codice può
leggere le pagine dell'allievo. Per questo in esercizio si possono usare solo quelli creati
da Aula: per caricarne di altri serve l'indirizzo separato. I pacchetti condividono tra
loro la memoria del browser su quell'indirizzo.

### Backup e ripristino

Ogni notte alle 3:30 il worker salva i dati in un file `aula-<data>.json.gz` e copia
accanto i file caricati e i pacchetti SCORM. I backup contengono dati personali, restano
sulla stessa macchina e Aula non li elimina: decidi per quanto tenerli. Un'ora dopo il
worker ne manda una copia cifrata fuori sede, se la configuri come spiega
[INSTALLAZIONE.md](INSTALLAZIONE.md#backup-e-copia-fuori-sede).

In **Impostazioni** si legge l'esito dell'ultimo: "incompleto" vuol dire che i dati sono
salvi ma manca qualche file caricato. Un avviso compare se da più di un giorno non ce n'è
uno completo o se la copia fuori sede manca. Lì c'è anche l'ultima prova di ripristino.

Per ripristinare serve un database nuovo, con `DATABASE_URL` che punta a quello:

```bash
npm run db:prepara -- --senza-demo
```

```bash
npm run ripristina -w @aula/worker -- .aula/backup/aula-<data>.json.gz
```

Poi ricopia le cartelle `file` e `scorm` del backup dove indicano `CARTELLA_FILE` e
`CARTELLA_SCORM`. Per provare il ripristino senza toccare i dati in uso:

```bash
npm run prova-ripristino -w @aula/worker
```

## Amministratore

| Voglio | Dove |
| --- | --- |
| Creare un utente e dargli l'accesso | Utenti → Nuovo utente → Manda per email il link, oppure Crea link di primo accesso |
| Importare una classe | Utenti → Importa da CSV (c'è il modello da scaricare) |
| Dare accesso a un ispettore | Utenti → Nuovo utente → Ispettore, con regione e scadenza |
| Aprire una classe | Edizioni → Nuova edizione, poi Impostazioni per iscrivere gli allievi |
| Emettere o revocare un attestato | Edizione → Attestati |
| Scaricare il verbale della verifica finale | Edizione → Attestati → Verbale della verifica finale |
| Controllare email, backup, SCORM e servizi | Impostazioni |
| Preparare i layout degli attestati | Layout attestati |
| Scaricare i dati | Report → Scarica i dati |
| Sapere chi ha fatto cosa | Registro attività |
| Mettere un corso nel catalogo | Edizione → Impostazioni → Iscrizioni online |
| Registrare un bonifico, annullare, rimborsare | Ordini |

**Preparare i layout degli attestati**

1. In **Layout attestati** scrivi un nome, scegli da quale modello partire e premi
   "Crea e apri l'editor".
2. Nell'editor sposta gli elementi, cambia testi e colori, carica i loghi. "Prova con
   testi lunghi" mostra se nomi e titoli lunghi ci stanno. Poi salva.
3. Premi "Dichiara di default": da quel momento il layout si può scegliere in ogni
   corso. Puoi averne quanti ne vuoi.
4. Con "Rendi principale" ne indichi uno solo, usato dai corsi che non hanno scelto.
   Senza un principale resta l'aspetto classico di Aula.

Un layout si può dichiarare di default solo se contiene i dati obbligatori
dell'attestato, il numero e il codice di verifica: se manca qualcosa, Aula dice cosa.
Gli attestati già emessi non cambiano mai, nemmeno se modifichi o elimini il layout.

**Vendere un corso, o aprirlo a tutti**

1. In **Impostazioni → Catalogo e vendite** scegli se chiunque può crearsi un
   account, poi inserisci IBAN, giorni per pagare e condizioni di vendita.
   All'inizio la registrazione è spenta. Se sotto **Prima di vendere** manca
   qualcosa, fuori dalla demo i corsi a pagamento non si possono ordinare.
2. Pubblica il corso. Nell'edizione apri **Impostazioni → Iscrizioni online**, scegli
   "Anche gli allievi, dal catalogo" e indica prezzo, IVA, posti e periodo. Prezzo 0 =
   gratuito. L'IVA te la dice il commercialista, corso per corso.
3. Il corso compare su `/catalogo`, visibile anche senza accesso. Se è gratuito
   l'allievo entra subito. Se è a pagamento fa un ordine, che gli tiene il posto
   fino alla scadenza.
4. Quando vedi il bonifico sul conto, apri **Ordini** e premi "Registra incasso e
   iscrivi". Da quel momento l'allievo è iscritto.

Il rimborso in Aula è solo una registrazione: i soldi li restituisci tu, dalla banca
o da Stripe. L'iscrizione viene tolta, tranne quando l'allievo ha già frequentato.

**Fatture e recessi**

- L'ordine non è una fattura. Falla con il tuo programma entro 12 giorni dal pagamento,
  poi scrivi numero e data nell'ordine. In **Ordini**, il filtro "Fatture da registrare"
  mostra quelle che mancano.
- Chi compra come persona può recedere entro 14 giorni, dalla pagina dell'ordine. Il corso
  si chiude subito e in **Oggi** compare "Recesso da rimborsare": hai 14 giorni per
  restituire la somma e registrarla.
- Se il recesso arriva per email o lettera, apri l'ordine e usa "Registra un recesso
  arrivato per email o lettera".

Prima di vendere davvero leggi [VENDITE.md](VENDITE.md): cosa far controllare al legale e
al commercialista.

**Incassare con carta (Stripe)**

L'allievo paga sulla pagina di Stripe: Aula non vede i dati della carta. L'iscrizione
è immediata, e un rimborso totale fatto su Stripe si registra da solo. In
**Impostazioni → Catalogo e vendite** si legge se Stripe è attivo e, se no, perché.

Per provarlo sul tuo computer, senza addebiti:

1. Su Stripe, in modalità di prova, crea una chiave limitata con il solo permesso di
   scrittura su *Checkout Sessions*.
2. Inoltra le conferme ad Aula con la [CLI di Stripe](https://docs.stripe.com/stripe-cli).
   Il comando stampa il segreto `whsec_...` e va lasciato acceso:

   ```bash
   stripe listen --events checkout.session.completed,charge.refunded --forward-to localhost:3000/api/stripe/webhook
   ```

3. Scrivi i due valori in `apps/web/.env.local`, che git ignora, e riavvia Aula:

   ```text
   STRIPE_SECRET_KEY=la chiave di prova
   STRIPE_WEBHOOK_SECRET=il segreto stampato dal comando
   ```

4. Ordina un corso e paga con una [carta di prova di Stripe](https://docs.stripe.com/testing).

Per incassare davvero servono la chiave reale, `DATABASE_URL`, `AULA_URL` in HTTPS e
l'accesso demo spento. Su Stripe aggiungi il webhook
`https://il-tuo-indirizzo/api/stripe/webhook` con gli eventi
`checkout.session.completed` e `charge.refunded`. Una chiave di prova in produzione
viene rifiutata: chiunque potrebbe iscriversi con una carta finta.

Se arriva un pagamento che non si può confermare, ad esempio a posti finiti, l'ordine
compare in cima all'elenco come "Da controllare": fai posto nell'edizione o
restituisci la somma su Stripe.

Senza chiavi la demo usa un pagamento simulato.

## Docente

**Creare un corso.** Progettazione → Nuovo corso. Aggiungi un modulo, poi le
lezioni. Ogni lezione nasce in bozza: gli allievi la vedono quando la pubblichi.

**Mettere un'immagine di copertina.** Corso → Impostazioni → Immagine di copertina.
Scegli un file JPG, PNG o WebP, meglio se orizzontale e largo almeno 1200 pixel: si
salva subito e Aula lo rimpicciolisce da sola. Il titolo del corso è già scritto sopra,
quindi evita immagini con testo. Senza immagine si vede il colore del corso. La
copertina è pubblica come il catalogo: usa immagini di cui hai i diritti.

**Rendere accessibili le lezioni.** Descrivi le immagini nel blocco Immagine. Nel blocco
Video aggiungi i sottotitoli (`.vtt` o `.srt`) o la trascrizione, nel blocco Audio la
trascrizione: il riepilogo del corso segnala quelli che mancano. Le altre regole sono in
[ACCESSIBILITA.md](ACCESSIBILITA.md#per-chi-prepara-i-corsi).

**Scegliere o personalizzare l'attestato.** Corso → Attestato. Scegli uno dei layout di
default, oppure creane uno solo per questo corso, anche partendo da una copia, e poi
premi "Usa questo". Vale per gli attestati emessi da quel momento.

Nell'editor, **Campi personalizzati** aggiunge dati che Aula non ha, ad esempio il
settore o il voto finale. Un campo può avere lo stesso valore su tutti gli attestati
oppure essere compilato a ogni emissione: in questo caso Aula lo chiede in Edizione →
Attestati. Ricordati di metterlo anche sul foglio.

| Tipo | Cosa contiene |
| --- | --- |
| Lezione | blocchi: testo, titolo, immagine, video, audio, file, riquadro, espandibile, domanda di autoverifica |
| Esercizio | otto tipi di domanda; può essere la verifica finale, con tempo e tentativi |
| Compito | istruzioni, e l'allievo consegna testo o file |
| SCORM | un pacchetto creato da Aula o caricato come zip |

**Scrivere un esercizio in fretta.** Nell'editor apri "Incolla tante domande insieme" e
scrivile così; l'asterisco segna la risposta giusta:

```text
Che cos'è il phishing?
* Un messaggio che finge di essere qualcun altro
- Un programma antivirus
- Un tipo di rete
```

**Creare un oggetto SCORM.** Corso → Pacchetti SCORM → Crea dalle tue lezioni.
Scegli cosa inserire, la versione e la soglia; poi "Aggiungi a questo corso" o
"Scarica lo zip" per un'altra piattaforma. Le domande aperte restano fuori,
perché le corregge una persona. Nei pacchetti le soluzioni viaggiano nel file:
per la verifica finale usa un esercizio di Aula.

**Corsi con regole particolari.** In Corso → Impostazioni:

| Campo | Effetto |
| --- | --- |
| Ore di teoria | permette di controllare la quota di formazione a distanza; vuoto = nessun controllo |
| Verifica finale solo con la frequenza minima | chi è sotto la soglia non può iniziarla |
| Chiedi la presa visione della scheda del corso | l'allievo conferma di aver letto e di accettare la scheda |
| Corso sulla sicurezza sul lavoro | chiede almeno il 90% di frequenza e accende la verifica con la frequenza minima; se c'è una parte e-learning, anche la presa visione, e le lezioni online si aprono dopo la conferma |

Per i corsi sulla sicurezza compila anche **Scheda progettuale**, con i nomi di
responsabile, tutor, sviluppatore e autori: finiscono nella scheda del corso e nel verbale.
Cosa chiede l'Accordo e cosa resta da fare a mano è in
[CORSI-SICUREZZA.md](CORSI-SICUREZZA.md).

Quando un'edizione è partita, regione, ore, test previsti, modalità, frequenza minima e questi campi li cambia
solo l'amministratore, perché valgono per tutte le classi. Nel Registro attività resta il
valore di prima e quello di dopo.

**Durante il corso**

| Voglio | Dove |
| --- | --- |
| Correggere compiti e risposte aperte | Valutazioni |
| Aggiungere una lezione dal vivo | Edizione → Calendario |
| Fare l'appello e chiudere la lezione | Edizione → Calendario → Gestisci |
| Scrivere alla classe | Edizione → Comunicazioni |
| Vedere come va un allievo | Edizione → Classe → nome |
| Dare una data alle attività online | Edizione → Calendario → Attività online |
| Mandare un promemoria a chi è fermo | Oggi → Allievi da sentire, oppure la pagina dell'allievo |
| Stampare il registro o scaricarlo in PDF | Edizione → Registro |
| Scaricare il verbale | Edizione → Attestati |
| Stampare la scheda del corso per il fascicolo | Edizione → Attestati → Scheda del corso |

Le presenze registrate non si possono modificare: controlla gli orari prima di
inviare. I promemoria sono al massimo uno ogni tre giorni per allievo. Il verbale è una
traccia: controllalo, completalo e firmalo. Se la verifica è un colloquio o una prova
pratica, esiti e argomenti si scrivono a mano: guarda il verbale firmato prima di emettere
gli attestati, perché Aula quell'esito non lo conosce.

## Allievo

La pagina **Oggi** mostra la giornata: l'attività da riprendere e le prossime lezioni.
Nel corso, le sezioni **Percorso**, **Calendario**, **Attestato** e **Forum** raccolgono
lezioni ed esercizi, date, cosa manca per l'attestato e discussioni; il tutor AI è nel Percorso.
Sul telefono il menu è la barra in basso: le altre voci sono sotto **Menu**. Le risposte si
salvano da sole. Dal **Catalogo** si iscrive in autonomia ad altri corsi; in **I miei
ordini** trova le istruzioni per pagare e lo stato dei pagamenti. Chiunque può controllare un attestato su `/verifica`.

In alcuni corsi compare "Sei ancora qui?": finché non conferma, il tempo di studio è
fermo. La **Scheda del corso** riporta obiettivi e programma, e a volte va
confermata; nei corsi sulla sicurezza le lezioni online si aprono solo dopo. Se dimentica la password la sceglie di nuovo da "Primo accesso o
password dimenticata?"; nel **Profilo** decide se ricevere le notifiche per email.

## Ispettore

Vede edizioni, registri, schede degli allievi, prove, attestati, report e
registro attività, nella regione assegnata e fino alla scadenza. Può scaricare e
stampare, non può modificare nulla. Ogni consultazione resta nel registro.
