# Accessibilità

Obiettivo: chiunque deve poter studiare, consegnare e gestire i corsi con Aula, anche senza
vedere lo schermo, senza mouse, senza sentire l'audio o con difficoltà di lettura. Il
riferimento tecnico sono le WCAG 2.2, livello AA.

| Parte | Stato |
| --- | --- |
| Controllo tecnico: tastiera, contrasti, nomi letti dagli screen reader, zoom | fatto il 30 dicembre 2026, difetti corretti |
| Prova con persone che usano tecnologie assistive | **da fare**, la organizza l'ente: vedi [La prova con le persone](#la-prova-con-le-persone) |
| Prova con screen reader veri (NVDA, VoiceOver, TalkBack) | **da fare**, insieme alla precedente |
| Obblighi di legge e dichiarazione di accessibilità | da confermare con un legale: vedi [Cosa dice la legge](#cosa-dice-la-legge) |

Il controllo tecnico non sostituisce le persone. Gli strumenti automatici trovano solo una
parte dei problemi: dicono se un pulsante ha un nome, non se quel nome si capisce.

## Cosa è stato controllato

- 146 pagine, al massimo due per tipo, con i cinque punti di vista: senza accesso, allievo,
  docente, amministratore, ispettore. Ognuna a 1280 e a 320 pixel di larghezza (320 equivale a uno
  zoom del 400%), con axe-core e le regole WCAG A e AA.
- Solo tastiera: menu, schede dei corsi, lezione, esercizio fino al voto, conferma di
  presenza, editor delle lezioni, editor degli attestati.
- Contrasti di testi, bordi e riquadro del fuoco.
- Nove pagine dell'allievo con la spaziatura del testo aumentata come chiede il criterio
  1.4.12, a schermo largo e da telefono.

Per ripetere il controllo automatico servono Chrome e Aula avviata con i dati demo:

```bash
npm run accessibilita
```

Funziona solo su una copia locale. Va rilanciato quando si aggiunge o si cambia una pagina. Vede solo
ciò che c'è nei dati demo: un elenco vuoto non mostra i difetti delle sue righe. Prima di lanciarlo
conviene creare a mano ciò che manca, per esempio un layout di attestato.

## Cosa è stato corretto

| Problema | Chi ne era colpito | Criterio WCAG |
| --- | --- | --- |
| Sulle schede dei corsi il riquadro del fuoco era quasi invisibile (verde su blu) | chi usa la tastiera | 2.4.7 |
| Tutte le lezioni avevano lo stesso titolo di pagina, e così edizioni, discussioni e ordini | chi usa uno screen reader o tiene aperte più schede | 2.4.2 |
| I video non potevano avere sottotitoli, video e audio non avevano una trascrizione | chi non sente | 1.2.1, 1.2.2 |
| Nell'ordine di lettura l'indice del corso veniva prima della lezione | tastiera e screen reader | 1.3.2, 2.4.3 |
| Dopo la consegna di un esercizio, la conferma di presenza, un caricamento o l'eliminazione di un blocco, il fuoco tornava a inizio pagina | tastiera e screen reader | 2.4.3 |
| Lo spostamento negli esercizi di ordinamento, la risposta del tutor e il tempo che sta per scadere non venivano letti | screen reader | 4.1.3 |
| Le tabelle larghe non si potevano scorrere con le frecce | tastiera, da telefono o con lo zoom | 2.1.1 |
| Alcune pagine di progettazione costringevano a scorrere di lato | chi ingrandisce molto | 1.4.10 |
| Bordi di campi e pulsanti poco contrastati, fuoco poco visibile nei pacchetti SCORM creati da Aula | ipovedenti | 1.4.11 |
| Le barre fisse potevano coprire l'elemento raggiunto con Tab | tastiera, da telefono | 2.4.11 |
| Caselle troppo piccole per le risposte giuste nell'editor | chi ha difficoltà motorie | 2.5.8 |
| Titoli che saltavano un livello, link che aprivano una scheda nuova senza dirlo | screen reader | buona pratica |

## Limiti noti

1. **PDF non strutturati.** Attestato, registro e verbale in PDF non hanno i tag che servono
   a uno screen reader. Le stesse informazioni si leggono nelle pagine di Aula, e il
   registro anche in CSV. Chi riceve solo il PDF non ha questa alternativa.
2. **Tempo aggiuntivo negli esercizi.** Il tempo limite è uguale per tutti: non si può dare più tempo
   a un singolo allievo, per esempio con DSA. Oggi si può solo togliere il limite
   all'esercizio. Aggiungerlo richiede una modifica al database e una decisione sulla
   privacy: basta registrare «tempo in più», senza scrivere il motivo.
3. **Conferma di presenza (Calabria).** La finestra chiede risposta entro 2 minuti: lo impone la
   regola regionale. Chi risponde tardi può confermare e riprendere, ma il tempo in mezzo non conta.
4. **Contenuti degli altri.** Pacchetti SCORM importati, video di YouTube e Vimeo, file
   Word e PDF caricati dai docenti e le videolezioni su BigBlueButton non dipendono da Aula: vanno
   controllati uno per uno.
5. **Manca una pagina per la dichiarazione di accessibilità** e un recapito per segnalare problemi
   senza accedere. L'assistenza funziona solo dopo l'accesso.

## La prova con le persone

### Chi invitare

Da 5 a 8 persone, almeno una per riga. Meglio se sono allievi veri o si trovano tramite
associazioni come UICI (ciechi e ipovedenti), ENS (sordi) o AID (dislessia). Il loro tempo va pagato.

| Chi | Con che cosa | Cosa si impara |
| --- | --- | --- |
| 2 persone cieche | NVDA con Windows; VoiceOver con iPhone o TalkBack con Android | se titoli, pulsanti e avvisi si capiscono all'ascolto |
| 1 persona ipovedente | zoom dal 200% in su o ingranditore, colori invertiti | se si perde il filo quando si vede poco alla volta |
| 1 persona con difficoltà motorie | solo tastiera, sensore o comandi vocali | se tutto si raggiunge senza fatica |
| 1 persona sorda | nessuno strumento | se i sottotitoli bastano e se i testi sono chiari |
| 1 o 2 persone con dislessia o altri DSA | sintesi vocale, se la usano | se testi, tempi e istruzioni sono sostenibili |
| 1 docente o addetto alla segreteria che usa la tastiera o uno screen reader | il proprio | se anche il lavoro dell'ente è accessibile |

### Preparazione

1. Servono 60 minuti a persona, una alla volta, con un conduttore e una persona che prende appunti.
2. **Mai sulla piattaforma vera, mai con dati di allievi veri.** Due modi:
   - su un computer dell'ente, con `npm run dev` e i dati demo. Il riavvio azzera tutto: fallo tra
     una persona e l'altra. Su Windows installa prima NVDA, che è gratuito;
   - sul dispositivo della persona, con le sue impostazioni: è la prova più utile. Serve
     un'installazione separata ([INSTALLAZIONE.md](INSTALLAZIONE.md)) con persone e corsi
     inventati, perché l'accesso demo senza password funziona solo in sviluppo.
3. Prima dell'incontro fai tu tutti i compiti, così sai che funzionano.
4. Aggiungi a una lezione di prova un video con sottotitoli e un'immagine descritta: i dati demo
   non ne hanno.

**Privacy.** Non scrivere diagnosi né nomi. Per ogni persona bastano un numero e lo strumento
usato («P3, NVDA»). Anche così può emergere un dato sulla salute: chiedi al DPO il testo del
consenso. Audio e video solo se servono davvero e con un consenso a parte.

### Come condurre

- Apri con: «Proviamo Aula, non te. Se qualcosa non funziona è un difetto nostro.»
- Leggi il compito senza dire dove cliccare e chiedi di pensare ad alta voce.
- Non aiutare per i primi 3 minuti di blocco. Se aiuti, scrivilo: il compito vale «con aiuto».
- Alla fine di ogni compito chiedi: «Quanto è stato facile, da 1 a 5?»
- Non toccare tastiera, mouse o ausilio della persona senza chiedere.

### I compiti

**Allievo** (entra come `ALL-0001`, Ada Finta)

| N. | Compito da leggere | Riuscito se |
| --- | --- | --- |
| A1 | Scopri che cosa devi fare oggi. | dice qual è l'attività proposta |
| A2 | Apri la lezione sul phishing. Che cosa non ti chiede mai una banca? | trova la risposta nel riquadro «Attenzione» |
| A3 | Nella stessa lezione rispondi alla domanda e leggi cosa fare se hai già cliccato. | sente «Giusto» e apre il testo nascosto |
| A4 | Fai l'esercizio «riconosci la truffa» e dimmi il voto. | consegna e dice il punteggio senza cercarlo a lungo |
| A5 | Il docente ha già corretto il tuo compito sugli account? | risponde «no, è in valutazione» |
| A6 | Hai un corso da pagare: quanto costa e quale causale devi scrivere? | trova importo e codice dell'ordine |
| A7 | Quante ore di frequenza hai nel corso di sicurezza informatica? | dice le ore |
| A8 | Chiedi alla segreteria di spostare una lezione. | invia una richiesta di assistenza |
| A9 | Guarda il video di prova: di che cosa parla? | risponde, con i sottotitoli o la trascrizione |

**Docente** (`DOC-0001`)

| N. | Compito da leggere | Riuscito se |
| --- | --- | --- |
| D1 | Correggi il compito di Ada Finta e lasciale un commento. | il compito risulta approvato o da rifare |
| D2 | Aggiungi al corso di sicurezza una lezione con un titolo, un testo e un'immagine descritta. | la lezione è salvata |
| D3 | Sposta il testo sopra il titolo, poi rimettilo a posto. | sa sempre a che punto è il blocco |

**Segreteria** (`AMM-DEMO`)

| N. | Compito da leggere | Riuscito se |
| --- | --- | --- |
| S1 | Registra il pagamento dell'ordine di Ada Finta. | l'ordine risulta pagato |
| S2 | Rilascia l'attestato a Carla Esempio per il corso finito a ottobre. | l'attestato è emesso |

Con chi usa uno screen reader bastano A1-A8: è già tanto per un'ora.

### Che cosa osservare

- Sa in che pagina si trova, appena arriva?
- Dopo un clic capisce che cosa è successo, o resta in silenzio?
- Torna spesso all'inizio della pagina? Il fuoco si è perso.
- Salta tra i titoli o ascolta tutto? Se ascolta tutto, i titoli non aiutano.
- Gli errori nei moduli si sentono e dicono come rimediare?
- Quando si stanca o si arrabbia, su che cosa era?

### Scheda per ogni persona

Copia la tabella, una per persona.

```text
Persona: P__        Strumento e versione: ______________    Dispositivo e browser: ______________

| Compito | Riuscito (sì / con aiuto / no) | Minuti | Facilità 1-5 | Cosa è successo |
|---------|--------------------------------|--------|--------------|-----------------|
| A1      |                                |        |              |                 |

La cosa più difficile: ______________________________________________
La cosa da non cambiare: ____________________________________________
```

### Dopo le prove

Riunisci i problemi in un elenco solo, con la gravità:

| Gravità | Significato | Quando si corregge |
| --- | --- | --- |
| Bloccante | qualcuno non riesce a finire il compito | prima di aprire Aula agli allievi |
| Grave | ci riesce solo con aiuto o con molta fatica | prima di aprire, o con una soluzione provvisoria scritta |
| Lieve | rallenta o infastidisce | nel primo aggiornamento |

Aula è pronta quando non resta nessun problema bloccante e ogni compito dell'allievo riesce, senza aiuto,
ad almeno una persona per ogni strumento. Dopo le correzioni riprova gli stessi compiti con chi si
era bloccato.

## Provare da soli uno screen reader

Mezz'ora di ascolto prima degli incontri aiuta a capire che cosa succede. Non vale come prova.

| | NVDA (Windows) | VoiceOver (Mac) |
| --- | --- | --- |
| Accendere e spegnere | Ctrl+Alt+N per accendere, Ins+Q per spegnere | Cmd+F5 |
| Zittire | Ctrl | Ctrl |
| Leggere avanti | freccia giù | Ctrl+Opzione+freccia destra |
| Titolo successivo | H | Ctrl+Opzione+Cmd+H |
| Prossimo comando o campo | Tab | Tab |
| Elenco di titoli e link | Ins+F7 | Ctrl+Opzione+U |

Sul Mac, in Safari, attiva Impostazioni → Avanzate → «Premi Tab per evidenziare ogni elemento di
una pagina web», altrimenti Tab salta i link.

## Per chi prepara i corsi

Aula può essere accessibile e il corso no. Chi scrive le lezioni deve:

- **Immagini**: scrivere la descrizione, dicendo che cosa si vede e perché serve. Lasciarla vuota solo se
  l'immagine è decorativa.
- **Video caricati**: aggiungere i sottotitoli (file `.vtt` o `.srt`) o almeno la trascrizione. Quelli
  automatici vanno riletti. Se qualcosa si vede e non si dice, va scritto nella trascrizione.
- **Audio**: aggiungere la trascrizione.
- **Video di altri siti**: controllare che abbiano i sottotitoli in italiano.
- **Titoli**: usare il blocco Titolo, non il grassetto, per dividere la lezione.
- **Link**: scrivere dove portano. «Modulo di iscrizione», non «clicca qui».
- **Colori**: non dire solo «le voci in rosso». Aggiungere una parola o un simbolo.
- **File**: preferire il testo nella lezione al PDF. Se il PDF serve, crearlo da un documento con stili e
  titoli, non da una scansione.
- **Tempo negli esercizi**: metterlo solo se è parte della prova.

Il riepilogo del corso, in Progettazione, segnala i video e gli audio caricati senza sottotitoli né
trascrizione. L'editor lo ricorda anche nel blocco.

## Cosa dice la legge

Testi letti su Normattiva e sul sito AgID il 30 dicembre 2026. **È un orientamento, non un parere**: va
confermato da un legale prima di pubblicare una dichiarazione.

| Norma | Quando riguarda l'ente | Cosa chiede |
| --- | --- | --- |
| Legge 4/2004, art. 3, comma 1 | se riceve **contributi pubblici o agevolazioni** per erogare i propri servizi online, qualunque sia il fatturato | sito accessibile, dichiarazione di accessibilità pubblicata e aggiornata, un modo per segnalare i problemi (art. 3-quater) |
| Legge 4/2004, art. 3, comma 1-bis | se è un privato con oltre 500 milioni di fatturato medio | gli stessi obblighi |
| D.Lgs. 82/2022, dal 28 giugno 2025 | se **vende corsi online ai consumatori** (commercio elettronico) e non è una microimpresa: meno di 10 persone e fatturato o bilancio fino a 2 milioni | servizio accessibile e, nelle condizioni generali, la spiegazione di come lo è |

Per il D.Lgs. 82/2022 valgono le linee guida AgID, versione 1.0 del 4 marzo 2026: chiedono almeno i livelli A
e AA e rimandano alle WCAG 2.1 e alla norma EN 301 549. Aula punta alle WCAG 2.2 AA, che le comprendono.

Domande per il legale:

1. I finanziamenti regionali per i corsi contano come «contributi pubblici» per la Legge 4/2004?
2. Se l'ente ricade in entrambe le norme, quale regime segue? L'art. 25, comma 3, del D.Lgs. 82/2022
   toglie la dichiarazione della Legge 4/2004 ai servizi che il decreto disciplina.
3. L'ente è una microimpresa? L'esenzione è scritta nel D.Lgs. 82/2022, non nella Legge 4/2004.
4. Se la dichiarazione è dovuta: con quale modello, dove va pubblicata, entro quale data va aggiornata?
   Per i privati AgID indica il 23 settembre di ogni anno; la legge dice solo «periodicamente».

La dichiarazione va scritta **dopo** la prova con le persone, perché deve elencare i difetti che restano. I
[limiti noti](#limiti-noti) sono il punto di partenza.

Fonti:

- [Legge 4/2004, art. 3](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2004-01-09;4~art3) e [art. 3-quater](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2004-01-09;4~art3quater)
- [D.Lgs. 82/2022](https://www.normattiva.it/eli/stato/DECRETO_LEGISLATIVO/2022/05/27/82/CONSOLIDATED), articoli 1, 2, 3 e 25
- [AgID, linee guida sull'accessibilità dei servizi](https://www.agid.gov.it/it/notizie/european-accessibility-act-eaa-pubblicate-le-linee-guida-agid-sullaccessibilita-dei-servizi)
- [AgID, linee guida per i soggetti privati](https://www.agid.gov.it/it/design-servizi/accessibilita/linee-guida-accessibilita-privati)
- [WCAG 2.2, traduzione italiana](https://www.w3.org/Translations/WCAG22-it/)
