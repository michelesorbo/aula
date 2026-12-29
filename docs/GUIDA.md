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
   lezioni e prepara i report.

   ```bash
   npm run build
   ```

   ```bash
   npm run start
   ```

5. Entra e compila **Impostazioni**: dati dell'ente, informativa privacy e
   condizioni d'uso. I testi presenti sono solo esempi.

Se Aula era già installata, dopo un aggiornamento ripeti il passo 2: aggiunge le
tabelle nuove e lascia i dati come sono.

Prima di usarla con allievi veri completa la fase 7 del piano: HTTPS, backup,
email, informativa, regole regionali.

## Amministratore

| Voglio | Dove |
| --- | --- |
| Creare un utente e dargli l'accesso | Utenti → Nuovo utente → Crea link di primo accesso |
| Importare una classe | Utenti → Importa da CSV (c'è il modello da scaricare) |
| Dare accesso a un ispettore | Utenti → Nuovo utente → Ispettore, con regione e scadenza |
| Aprire una classe | Edizioni → Nuova edizione, poi Impostazioni per iscrivere gli allievi |
| Emettere o revocare un attestato | Edizione → Attestati |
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
   All'inizio la registrazione è spenta.
2. Pubblica il corso. Nell'edizione apri **Impostazioni → Iscrizioni online**, scegli
   "Anche gli allievi, dal catalogo" e indica prezzo, posti e periodo. Prezzo 0 =
   gratuito.
3. Il corso compare su `/catalogo`, visibile anche senza accesso. Se è gratuito
   l'allievo entra subito. Se è a pagamento fa un ordine, che gli tiene il posto
   fino alla scadenza.
4. Quando vedi il bonifico sul conto, apri **Ordini** e premi "Registra incasso e
   iscrivi". Da quel momento l'allievo è iscritto.

Il rimborso in Aula è solo una registrazione: i soldi li restituisci tu, dalla banca
o da Stripe. L'iscrizione viene tolta, tranne quando l'allievo ha già frequentato.
L'ordine non è una fattura: i dati per farla sono nell'ordine e nel CSV.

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

**Durante il corso**

| Voglio | Dove |
| --- | --- |
| Correggere compiti e risposte aperte | Valutazioni |
| Aggiungere una lezione dal vivo | Edizione → Calendario |
| Fare l'appello e chiudere la lezione | Edizione → Calendario → Gestisci |
| Scrivere alla classe | Edizione → Comunicazioni |
| Vedere come va un allievo | Edizione → Classe → nome |
| Stampare il registro | Edizione → Registro |

Le presenze registrate non si possono modificare: controlla gli orari prima di
inviare.

## Allievo

La pagina **Oggi** mostra la giornata: l'attività da riprendere e le prossime lezioni.
Nel corso, le sezioni **Percorso**, **Calendario**, **Attestato** e **Forum** raccolgono
lezioni ed esercizi, date, cosa manca per l'attestato e discussioni; il tutor AI è nel Percorso.
Sul telefono il menu è la barra in basso: le altre voci sono sotto **Menu**. Le risposte si
salvano da sole. Dal **Catalogo** si iscrive in autonomia ad altri corsi; in **I miei
ordini** trova le istruzioni per pagare e lo stato dei pagamenti. Chiunque può controllare un attestato su `/verifica`.

## Ispettore

Vede edizioni, registri, schede degli allievi, prove, attestati, report e
registro attività, nella regione assegnata e fino alla scadenza. Può scaricare e
stampare, non può modificare nulla. Ogni consultazione resta nel registro.
