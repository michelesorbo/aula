# REQUISITI-NORMATIVI.md — prove di frequenza e fruizione (bozza del 7 dicembre 2026)

> **Stato: bozza di lavoro, non validata.** Questo file raccoglie requisiti
> ricavati da atti regionali reperiti online il 7 dicembre 2026. Non stabilisce
> che la piattaforma "è conforme" a nulla. Ogni riga va validata dall'ufficio
> accreditamento, che deve anche confermare quali atti sono in vigore e quali si
> applicano a ciascun tipo di corso (finanziato, autofinanziato, riconosciuto).
> I requisiti sono riportati in sintesi: fa fede il testo dell'atto.
>
> Per la validazione c'è un fascicolo con domande numerate (D1-D26):
> [docs/VALIDAZIONE-REGIONI.md](docs/VALIDAZIONE-REGIONI.md).

## Quadro comune

| ID | Requisito (sintesi) | Atto e punto |
| --- | --- | --- |
| COM-01 | Professioni regolamentate: FAD fino al 50% delle ore di teoria: almeno il 40% in sincrona, al massimo il 10% in asincrona. Aula tratta il 40% come un massimo: vedi D4 | Accordo Conferenza delle Regioni 21/181/CR5a/C17 del 3.11.2021, come recepito da Calabria (DGR 133/2022, All. 2, art. 3) e Piemonte (DD 554/2025, §6.2) |
| COM-02 | Formazione non regolamentata: fino al 50% della teoria, secondo quanto fissa ogni Regione; fino al 100% in casi particolari, tra cui i corsi GOL | Accordo 22/230/CR6/C17 del 21.12.2022 e integrazione 24/141/CR08/C17 del 7.11.2024, letti il 30 dicembre 2026 |

## Calabria

Atto principale: DGR n. 133 del 28.3.2022, Allegato 2 (linee guida regionali).
https://www.regione.calabria.it/wp-content/uploads/2022/04/dgr-n.-133_2022.pdf

| ID | Requisito (sintesi) | Punto | Impatto su Aula |
| --- | --- | --- | --- |
| CAL-01 | Asincrona: tracciamento dell'erogazione e report di fruizione. Sincrona: autenticazione, tracciamento della presenza di docenti e discenti, registro presenze online | All. 2, art. 4 | `presenze_live`, `eventi_fruizione` |
| CAL-02 | Tracciamento per singolo allievo: identità, data, tempo di collegamento, oggetti visti, test | All. 2, art. 4 | `eventi_fruizione`, `tentativi_scorm` |
| CAL-03 | Limite giornaliero di 8 ore; pausa di 15 minuti ogni 120; pop-up di verifica della presenza; help desk | All. 2, art. 4 | regole in `regioni/calabria.ts`; avvisi nel registro; conferma di presenza in lezioni e SCORM; Assistenza |
| CAL-04 | Report di collegamento per utente con giorno, fascia oraria e durata | All. 2, art. 4 | `generaReportFrequenza` |
| CAL-05 | Accesso riservato in sola visione per l'Amministrazione; link e credenziali all'ufficio controlli | All. 2, artt. 4, 7, 11 | ruolo "ispettore" in sola lettura |
| CAL-06 | Oggetti didattici compatibili AICC o SCORM; componenti LMS, CMS, repository | All. 2, art. 6 | `pacchetti_scorm` |
| CAL-07 | Verifica dell'identità all'accesso; tracciato stampabile; report PDF di fine corso; backup notturno | All. 2, art. 6 | accesso personale; registro stampabile; `registro/pdf`; job `backup-notturno` e `copia-fuori-sede`; comando `prova-ripristino` |
| CAL-08 | Corsi autofinanziati: fornire alla Regione link e credenziali della piattaforma FAD, se autorizzata | D.D.G. 8361 dell'11.8.2021, All. A, art. 5 c. 8 | come CAL-05 |

Da validare: (a) **se la DGR 133/2022 e il D.D.G. 8361/2021 valgono ancora**, dopo che
la L.R. 51/2025 ha abrogato la L.R. 18/1985 (D1); (b) il "20%" della DGR 133/2022: riguarda
il monte ore dell'accreditamento, non la quota del corso (D5); (c) blocco a 8 ore e pausa
automatica: l'atto li chiede alla piattaforma, Aula si limita ad avvisare (D6);
(d) nessun periodo di conservazione dei dati trovato nell'atto (D23); (e) i singoli
avvisi finanziati (es. GOL, FSE+) possono imporre regole proprie, ad esempio la sola
modalità sincrona. Le linee guida per l'accreditamento 2026 (DGR 402/2026,
https://www.regione.calabria.it/wp-content/uploads/2026/07/All.-1-4.pdf) sono state lette
il 30 dicembre 2026: non hanno requisiti propri per la FAD e rinviano agli Accordi
Stato-Regioni.
D.D.G. 8361/2021: https://www.regione.calabria.it/wp-content/uploads/2021/11/allegato_a--decreto-n.-8361.pdf

## Campania

Atto principale per l'autofinanziata: "Manuale operativo per la formazione
professionale autofinanziata" (piattaforma SILF), attuativo della D.G.R. 294/2018.
https://burc.regione.campania.it/eBurcWeb/directServlet?DOCUMENT_ID=127895&ATTACH_ID=191062

| ID | Requisito (sintesi) | Punto | Impatto su Aula |
| --- | --- | --- | --- |
| CAM-01 | DaD = sincrona in videoconferenza; FaD = asincrona | Manuale operativo, art. 14 c. 1 | due tipi di attività |
| CAM-02 | Tracciare la presenza di docenti, allievi e tutor: log-in, effettività della connessione, attività, interattività. Report giornalieri automatici, conservati almeno tre mesi dalla fine dell'attività | art. 14 c. 3 | `presenze_live`, `report_frequenza` in sola aggiunta |
| CAM-03 | Prima dell'avvio: link e credenziali per l'accesso remoto dell'Amministrazione e relazione sulle modalità (tracking, report) | art. 7 cc. 7-9 | ruolo "ispettore" |
| CAM-04 | Report FaD per utente: giorno, fascia oraria, durata di ogni collegamento, attività svolta; da caricare su SILF entro 5 giorni | art. 12 c. 2 | `generaReportFrequenza` |
| CAM-05 | L'ente registra le assenze sul sistema entro 30 minuti dall'inizio (mancato ingresso) o 15 minuti dall'evento (uscita anticipata) | art. 12 c. 5 | avvisi nel registro. Aula usa i due tempi come tolleranza dell'allievo: probabile errore di lettura, vedi D10 |
| CAM-06 | Fruizione asincrona entro le 24:00 del settimo giorno dalla calendarizzazione | art. 8 c. 7 | `calendario_asincrono`; avvisi nel registro |
| CAM-07 | Corsi FSE+: FAD al massimo 40% delle ore; piattaforma sotto controllo di un tutor; tempi di utilizzo registrati, log-file disponibili alla Regione su richiesta; almeno una verifica finale | Linee guida per i beneficiari PR Campania FSE+ 2021-2027, v. 2 (aprile 2024), §2.2.2 | `regioni/quote.ts`; esportazione dei log |

Da validare: **su quale atto si basa oggi la distanza**, perché gli artt. 14-17 valgono
durante lo stato di emergenza, finito il 31.3.2022 (D2); decreto che approva il Manuale
operativo (BURC n. 12 dell'1.2.2021; la ricerca indica D.D. n. 40 dell'1.2.2021, non
aperto) e sua versione vigente; versione vigente delle
Linee guida FSE+ (https://fse.regione.campania.it/wp-content/uploads/2024/05/Linee-guida-per-i-beneficiari.pdf);
gli "ulteriori standard per i web service di monitoraggio" citati all'art. 14 c. 4.

## Piemonte

Atto principale: D.D. n. 554 del 26.9.2025 (A1504D), "Standard di progettazione
dei percorsi – settembre 2025", sezione 6 "Linee guida per la FAD".
https://www.regione.piemonte.it/governo/bollettino/abbonati/2025/40/attach/dda1500000554_11600.pdf

| ID | Requisito (sintesi) | Punto | Impatto su Aula |
| --- | --- | --- | --- |
| PIE-01 | Requisiti essenziali: tracciabilità delle ore erogate ed evidenza di quelle fruite dai singoli allievi | §6.1 | `presenze_live`, `eventi_fruizione` |
| PIE-02 | Tutoraggio, assistenza e monitoraggio della fruizione, sistematici | §6.1 | tutor AI e `allievi_inattivi` come supporto, non come sostituto |
| PIE-03 | Non regolamentate: FAD fino al 50% delle ore teoriche, solo sincrona | §6.1 | `regioni/piemonte.ts`, `regioni/quote.ts` |
| PIE-04 | Regolamentate: di norma 50% della teoria (40% sincrona, 10% asincrona), salvo disciplina del profilo | §6.2 | `regioni/piemonte.ts`, `regioni/quote.ts` |
| PIE-05 | Accreditamento specifico per la tipologia FAD | §6.1 | fuori dal software |

Da validare: né la D.D. 554/2025 né la D.D. n. 351 del 18.6.2025 ("Tracciatura della
FAD", https://www.regione.piemonte.it/web/media/49863/download) precisano quali log o
report produrre (D17). La D.D. 351 chiede piattaforma e link a calendario: vedi PIE-06.
Pagina di riferimento:
https://www.regione.piemonte.it/web/temi/istruzione-formazione-lavoro/formazione-professionale/direttive-regionali/direttiva-per-riconoscimento-corsi

## Aggiunte del 15 dicembre 2026 (bozza, da validare)

L'Accordo Stato-Regioni 59/CSR del 17.4.2025 riguarda la formazione sulla
sicurezza sul lavoro. Per gli altri corsi le sue soglie sono un riferimento, non
un obbligo. Gli ID sono quelli di [docs/PIANO-LMS.md](docs/PIANO-LMS.md), con le
fonti.

| ID | Requisito (sintesi) | Punto | In Aula | Limiti |
| --- | --- | --- | --- | --- |
| ASR-01 | Certificare svolgimento, completamento, durata e verifiche per unità didattica | parte IV, 3.3.2 | `progressi_lezioni`, `eventi_fruizione` | |
| ASR-02 | Corsi conformi a SCORM o equivalente | parte IV, 3.3.2 | generatore e lettore SCORM | |
| ASR-03 | Frequenza di almeno il 90% per la verifica finale | parte I, 3 e) | soglia per corso, controllata all'emissione dell'attestato; `verifica_con_frequenza` blocca l'avvio della verifica. Con `sicurezza_lavoro` sono obbligatorie entrambe | la spunta la mette l'ente; non vale per le verifiche dentro uno SCORM |
| ASR-04 | Almeno 30 domande (10 negli aggiornamenti), 3 alternative, soglia 70% | parte IV, 6 | avvisi nell'editor, anche se le domande valgono punti diversi; il verbale segnala chi ha meno del 70% di risposte esatte | avvisi, non blocchi |
| ASR-05 | Contenuto dell'attestato | parte I, 6 | `attestati`; un layout si può usare solo se ha i contenuti obbligatori | firma a mano sulla stampa |
| ASR-06 | Verbale della verifica e fascicolo conservato 10 anni | parte I, 5 e 7 | verbale in PDF, confrontato con l'Accordo il 30.12.2026 ([docs/CORSI-SICUREZZA.md](docs/CORSI-SICUREZZA.md)); registro; scheda del corso stampabile | firma a mano; esito e argomenti di colloqui e prove pratiche a mano; elenco dei docenti con firme fuori da Aula; la conservazione dipende dai backup |
| ASR-07 | Gradimento anonimo | parte IV, 5 | `risposte_gradimento` | risultati da 3 risposte in su |
| ASR-08 | Scheda progettuale con presa visione | parte IV, 3.3.4 | scheda del corso con i 10 elementi richiesti; `prese_visione` con la copia della scheda letta. Nei corsi sulla sicurezza le lezioni online si aprono dopo la conferma | nomi delle figure da scrivere; la conferma non blocca le lezioni in diretta e in aula |
| ASR-09 | Niente social login; consenso archiviato | parte IV, 3.2.3 | `consensi`, con versione e data | testi dell'ente da scrivere |
| PIE-06 | Piattaforma e link a calendario per ogni lezione in FAD | Piemonte, D.D. 351 del 18.6.2025 | `sessioni_live` | un link mancante non blocca la creazione |

Novità sui requisiti già elencati:

- **CAL-03**: la conferma periodica di presenza c'è per lezioni, compiti ed
  esercizi di Aula e, dal 29 dicembre 2026, per i contenuti SCORM
  dei corsi in Calabria: compare ogni 15 minuti, con 2 minuti per rispondere. Se la
  richiesta non arriva al server, il tempo si ferma comunque dopo 17 minuti. L'atto
  non fissa questi tempi: **da validare.**
- **CAL-05, CAM-03**: l'ispettore ha un account proprio, limitabile per regione e
  con scadenza. Le consultazioni finiscono in `audit_log`.
- **CAL-07**: accesso con email e password personale. La verifica
  dell'identità resta a carico dell'ente, come la copia dei backup fuori sede.
- **Calcolo del tempo asincrono**: le lezioni di Aula entrano nel report di
  frequenza. Tra due segnali di attività si contano al massimo 3 minuti; per gli
  SCORM resta il limite precedente di 30. **Da validare.**
- **CAL-04, CAM-04**: due attività aperte insieme (una lezione online durante una
  diretta) restano entrambe nel report con la loro durata, ma nei totali quei minuti
  contano una volta sola, a favore della diretta. **Da validare.**

Novità del 29 dicembre 2026:

- **COM-01, PIE-03, PIE-04, CAM-07**: calendario e registro confrontano le ore
  previste a distanza con la quota della regione. Per Calabria e Piemonte servono le
  ore di teoria del corso: se mancano, il controllo non si fa e Aula lo scrive.
- **CAM-02**: i report giornalieri non si possono modificare né cancellare. Quando
  eliminarli, passato il periodo minimo, lo deve decidere l'ente (domanda 3).
- **CAM-06**: il docente indica la data di ogni attività online; chi non la apre
  entro il settimo giorno, o la usa dopo, compare negli avvisi del registro. Chi la
  apre in tempo ma non la completa non viene segnalato (D12).

## Aggiunte del 30 dicembre 2026 (bozza, da validare)

Requisiti trovati rileggendo gli atti per intero. Aula non li controlla: prima di
aggiungerli serve la risposta dell'ufficio.

| ID | Requisito (sintesi) | Punto | In Aula | Domanda |
| --- | --- | --- | --- | --- |
| CAL-09 | Dicitura sui massimali FAD nell'attestato e allegato con ore, contenuti e modalità a distanza | DGR 133/2022, All. 2, art. 12 | la dicitura si può scrivere nel layout; il dettaglio non c'è | D20 |
| CAL-10 | Ammissione all'esame con almeno il 70% delle lezioni svolte; attestati rilasciati dalla Regione | D.D.G. 8361/2021, All. A, art. 10 | soglia per corso, proposta al 90% | D19, D20 |
| CAL-11 | Caratteristiche tecniche: chat, FAQ, forum moderato, dati del tutor, firewall hardware, doppia linea Internet | DGR 133/2022, All. 2, artt. 5-6 | in parte | D26 |
| CAM-08 | Lezioni in presenza e sincrone dal lunedì al sabato, 8-20, al massimo 8 ore al giorno; sospensioni ad agosto e a Natale; al massimo 20 allievi | Manuale operativo, art. 8 cc. 1-2 e art. 6 c. 4 | nessun controllo | D11 |
| CAM-09 | Documenti FSE+ conservati 5 anni dal 31 dicembre dell'anno dell'ultimo pagamento; 10 anni per gli aiuti di Stato | Linee guida FSE+ v. 2, cap. 6 | il registro mostra 3 mesi per tutta la Campania | D23 |
| PIE-07 | Registro cartaceo vidimato e registro elettronico regionale entro 7 giorni | Linee guida tecniche, D.D. 320/2023, §12 | fuori da Aula | D17 |
| PIE-08 | Frequenza minima di due terzi, esame escluso, salvo regole del corso | Linee guida tecniche, D.D. 320/2023, §17 | soglia per corso, proposta al 90% | D19 |

## Vendita dei corsi (30 dicembre 2026, bozza da validare)

Recesso, informazioni prima dell'ordine, IVA e fatture non riguardano l'accreditamento.
Il confronto con le norme e le domande per il legale e il commercialista sono in
[docs/VENDITE.md](docs/VENDITE.md).

## Domande per l'ufficio accreditamento

Sono le domande generali. Quelle complete, regola per regola, sono nel
[fascicolo di validazione](docs/VALIDAZIONE-REGIONI.md).

1. Per ciascun corso a catalogo: quale regime si applica (regolamentato o no,
   finanziato da quale avviso)?
2. Quali atti sopra sono superati o integrati da atti più recenti?
3. Per quanto tempo vanno conservati log e report, per regione e per avviso?
4. Quale formato di report accetta ciascun sistema regionale (SILF, SISFO,
   sistema informativo Piemonte)?
5. Il tutor AI può concorrere al requisito di tutoraggio o è solo un supporto?
