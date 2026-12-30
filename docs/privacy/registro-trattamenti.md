# Registro delle attività di trattamento: Aula

> **Bozza da validare.** Dati, tabelle e destinatari sono ricavati dal codice di Aula
> (dicembre 2026). Basi giuridiche e tempi sono proposte: li decide il titolare con il
> DPO o un legale. Copre solo ciò che passa da Aula: paghe, contabilità, sito e
> posta dell'ente vanno aggiunti a parte.

Registro del titolare, art. 30, par. 1 del GDPR.

| | |
| --- | --- |
| Titolare | [DA COMPLETARE: ente, sede, codice fiscale, contatti] |
| Rappresentante legale | [DA COMPLETARE] |
| DPO | [DA COMPLETARE, oppure "non nominato", con il motivo] |
| Registro istituito il | [DA COMPLETARE] |
| Ultimo aggiornamento | [DA COMPLETARE] |

Le misure di sicurezza valgono per tutti i trattamenti e sono [in fondo](#misure-di-sicurezza).
"Fornitori di base" indica server, copie fuori sede e assistenza tecnica, che possono
raggiungere tutti i dati. L'elenco dei fornitori è in [LEGGIMI.md](LEGGIMI.md#fornitori-da-nominare).

Le tabelle non citate (`corsi`, `moduli`, `lezioni`, `quiz`, `domande`, `pacchetti_scorm`,
`impostazioni`) contengono materiali e configurazione. Di personale hanno solo il codice di
chi ha creato un corso, il nome del rappresentante legale, l'intestatario del conto e, nei
corsi sulla sicurezza, i nomi della scheda progettuale (responsabile, tutor, sviluppatore,
autori), che gli allievi leggono.

## 1. Account e accessi

| | |
| --- | --- |
| Finalità | creare gli account, far entrare le persone, recuperare la password |
| Base giuridica proposta | contratto (6.1.b); per il personale, contratto di lavoro o di collaborazione |
| Interessati | allievi, docenti, amministratori, ispettori |
| Dati | nome, email, ruolo, password cifrata, stato, ultimo accesso; per gli ispettori regione e scadenza; versione e data dei documenti confermati |
| Dove | `utenti`, `allievi`, `docenti`, `inviti`, `consensi` |
| Destinatari | fornitori di base, servizio email |
| Fuori UE | no, se i fornitori sono nell'UE [DA CONFERMARE] |
| Conservazione proposta | 12 mesi dall'ultimo accesso per chi non ha corsi; altrimenti come il fascicolo |
| Oggi in Aula | un account si può sospendere, non cancellare |

## 2. Anagrafica e iscrizioni

| | |
| --- | --- |
| Finalità | iscrivere ai corsi, comporre classi e registri |
| Base giuridica proposta | contratto (6.1.b); obbligo di legge o interesse pubblico (6.1.c, 6.1.e) per i corsi riconosciuti o finanziati |
| Interessati | allievi, anche iscritti dal datore di lavoro o da un ente finanziatore |
| Dati | nome, email, codice fiscale, data e luogo di nascita, telefono, edizioni seguite |
| Dove | `allievi`, `iscrizioni`, `edizioni`, `prese_visione` |
| Destinatari | Regioni ed enti finanziatori, datore di lavoro se paga il corso, fornitori di base |
| Fuori UE | no [DA CONFERMARE] |
| Conservazione proposta | come il fascicolo |
| Oggi in Aula | l'iscrizione si annulla solo se non c'è ancora frequenza |

## 3. Lezioni online e frequenza

| | |
| --- | --- |
| Finalità | erogare le lezioni; dimostrare ore e presenza (CAL-01/04, CAM-02/04, PIE-01, ASR-01 in `REQUISITI-NORMATIVI.md`) |
| Base giuridica proposta | obbligo di legge o interesse pubblico (6.1.c, 6.1.e); contratto (6.1.b) per i corsi non regolati |
| Interessati | allievi |
| Dati | lezioni aperte e completate, un segnale al minuto con la pagina visibile, richieste di conferma della presenza ed esito, stato dei pacchetti SCORM, minuti totali |
| Dove | `eventi_fruizione`, `progressi_lezioni`, `tentativi_scorm`, `calendario_asincrono`, `report_frequenza` |
| Destinatari | Regioni ed enti finanziatori, datore di lavoro se previsto, fornitori di base; YouTube e Vimeo se una lezione ne usa i video |
| Fuori UE | solo per i video di YouTube e Vimeo |
| Conservazione proposta | come il fascicolo. Minimo per la Campania: 3 mesi dalla fine del corso per gli autofinanziati (CAM-02), 5 anni dall'ultimo pagamento per i corsi FSE+ (CAM-09) |
| Oggi in Aula | eventi e report non si possono né modificare né cancellare: lo impedisce il database |

## 4. Lezioni in diretta e in aula

| | |
| --- | --- |
| Finalità | tenere le lezioni e registrare chi era presente |
| Base giuridica proposta | come il trattamento 3 |
| Interessati | allievi, docenti |
| Dati | nome, codice, ruolo, orari di ingresso e uscita, appello con il nome di chi lo ha fatto; durante la lezione voce, immagine e chat, che Aula non registra |
| Dove | `sessioni_live`, `presenze_live` |
| Destinatari | fornitore di BigBlueButton o della piattaforma indicata nel link; Regioni ed enti finanziatori; fornitori di base |
| Fuori UE | dipende dalla piattaforma [DA COMPLETARE] |
| Conservazione proposta | come il fascicolo |
| Oggi in Aula | presenze non modificabili né cancellabili. Aula chiede a BigBlueButton di non registrare; con un'altra piattaforma va controllato lì |

## 5. Esercizi, verifiche e compiti

| | |
| --- | --- |
| Finalità | valutare l'apprendimento, redigere il verbale della verifica finale |
| Base giuridica proposta | come il trattamento 3 |
| Interessati | allievi, docenti che correggono |
| Dati | domande ricevute, risposte, punteggi, tentativi, testi e file consegnati, voti e commenti |
| Dove | `tentativi_quiz`, `consegne`, `file_caricati` |
| Destinatari | Regioni ed enti finanziatori, fornitori di base |
| Fuori UE | no [DA CONFERMARE] |
| Conservazione proposta | come il fascicolo |
| Nota | le domande chiuse si correggono da sole e la soglia di frequenza può bloccare la verifica finale: l'informativa dice come chiedere il controllo di una persona. I testi liberi possono contenere dati che l'ente non ha chiesto |

## 6. Attestati

| | |
| --- | --- |
| Finalità | rilasciare gli attestati e permettere a terzi di verificarli |
| Base giuridica proposta | obbligo di legge o interesse pubblico (6.1.c, 6.1.e); contratto (6.1.b) |
| Interessati | allievi, legale rappresentante e firmatari |
| Dati | nome, codice fiscale, data e luogo di nascita, corso, ore, date, codice di verifica, eventuale revoca con motivo; immagini delle firme nei layout |
| Dove | `attestati`, `layout_attestati`, `file_caricati` |
| Destinatari | l'allievo; chi ha il codice di verifica vede nome, ultimi 4 caratteri del codice fiscale, corso, ore, ente e data; Regioni; fornitori di base |
| Fuori UE | no [DA CONFERMARE] |
| Conservazione proposta | come il fascicolo |
| Oggi in Aula | un attestato si revoca, non si cancella. Il motivo della revoca non deve contenere dati delicati |

## 7. Controlli di Regioni ed enti

| | |
| --- | --- |
| Finalità | mostrare registri e prove a chi controlla (CAL-05, CAL-08, CAM-03) |
| Base giuridica proposta | obbligo di legge o interesse pubblico (6.1.c, 6.1.e) |
| Interessati | allievi, docenti, ispettori |
| Dati | registri, prove, attestati e discussioni del corso, in sola lettura; per gli ispettori, cosa hanno consultato e quando |
| Dove | tutte le tabelle dei trattamenti 2-6; consultazioni in `audit_log` |
| Destinatari | Regioni ed enti, titolari autonomi |
| Fuori UE | no |
| Conservazione proposta | come il fascicolo |
| Nota | l'ispettore non vede le richieste di assistenza. L'accesso va dato a una persona, con regione e scadenza |

## 8. Catalogo, ordini e pagamenti

Solo se l'ente vende corsi da Aula.

| | |
| --- | --- |
| Finalità | vendere i corsi, incassare, preparare le fatture, gestire recessi e rimborsi |
| Base giuridica proposta | contratto (6.1.b); obblighi fiscali (6.1.c) |
| Interessati | allievi, persone a cui è intestata la fattura |
| Dati | corso, importo, IVA, metodo, stato, tipo di cliente, nome, codice fiscale o partita IVA, indirizzo e recapito per la fattura, riferimento del pagamento, condizioni e informazioni sul recesso accettate, dichiarazione di recesso con data e ora, somma rimborsata, estremi di fattura e nota di credito |
| Dove | `ordini` |
| Destinatari | Stripe per le carte (email, corso, importo, numero d'ordine); banca; commercialista e programma di fatturazione; Agenzia delle Entrate con la fattura elettronica; servizio email; fornitori di base |
| Fuori UE | sì, Stripe: Stati Uniti e altri Paesi |
| Conservazione proposta | 10 anni (art. 2220 del codice civile) |
| Oggi in Aula | gli ordini non si possono cancellare. I numeri delle carte non passano da Aula |

## 9. Comunicazioni e assistenza

| | |
| --- | --- |
| Finalità | avvisi, notifiche, promemoria, discussioni del corso, richieste di aiuto |
| Base giuridica proposta | contratto (6.1.b); CAL-03 e PIE-02 chiedono assistenza e tutoraggio |
| Interessati | allievi, docenti, amministratori |
| Dati | testi scritti dalle persone, notifiche, email in uscita con esito (anche conferme d'ordine e ricevute di recesso) |
| Dove | `avvisi`, `notifiche`, `discussioni`, `messaggi`, `posta_in_uscita` |
| Destinatari | la classe per le discussioni; docente e segreteria per l'assistenza; servizio email; fornitori di base |
| Fuori UE | dipende dal servizio email [DA COMPLETARE] |
| Conservazione proposta | 12 mesi dalla fine del corso; storico delle email 90 giorni |
| Oggi in Aula | lo storico delle email si cancella da solo dopo 90 giorni; il resto resta. Un allievo può scrivere di sua iniziativa dati sulla salute, per esempio per un'assenza (art. 9) |

## 10. Tutor AI

Solo se è impostata `ANTHROPIC_API_KEY`.

| | |
| --- | --- |
| Finalità | rispondere alle domande dell'allievo su avanzamento, frequenza e test |
| Base giuridica proposta | legittimo interesse (6.1.f) o consenso (6.1.a): sceglie il titolare. Sotto i 14 anni serve il consenso dei genitori (legge 132/2025, art. 4) |
| Interessati | allievi che lo usano |
| Dati | domanda, nome, titolo del corso; se il modello li chiede, codice allievo, corsi, ultimo accesso, minuti e orari di frequenza, test e contenuti completati |
| Dove | non salvato in Aula |
| Destinatari | Anthropic, responsabile del trattamento |
| Fuori UE | sì: clausole contrattuali tipo (decisione UE 2021/914) comprese nel contratto Anthropic |
| Conservazione | presso Anthropic di norma entro 30 giorni; fino a 2 anni se il contenuto viola le regole d'uso |
| Nota | non valuta e non decide. Il contratto Anthropic non prevede categorie particolari di dati: l'informativa chiede di non scriverle |

## 11. Questionario di gradimento

| | |
| --- | --- |
| Finalità | misurare la qualità dei corsi (ASR-07) |
| Base giuridica proposta | obbligo di legge per i corsi sulla sicurezza (6.1.c); legittimo interesse per gli altri (6.1.f) |
| Interessati | allievi |
| Dati | chi ha compilato il questionario; le risposte sono separate, senza autore e con il solo giorno |
| Dove | `gradimento_compilato`, `risposte_gradimento` |
| Destinatari | fornitori di base |
| Fuori UE | no [DA CONFERMARE] |
| Conservazione proposta | come il fascicolo |
| Nota | i risultati si vedono da 3 risposte in su. Un commento libero può comunque far riconoscere chi scrive |

## 12. Sicurezza, registro delle attività e backup

| | |
| --- | --- |
| Finalità | bloccare gli accessi abusivi, ricostruire chi ha fatto cosa, ripristinare i dati |
| Base giuridica proposta | legittimo interesse (6.1.f) e obbligo di sicurezza (6.1.c, art. 32) |
| Interessati | tutti gli utenti |
| Dati | email, indirizzo IP, data ed esito di ogni accesso; operazioni con autore e data; copia completa di tutti i dati |
| Dove | `tentativi_accesso`, `audit_log`, cartella dei backup, archivio fuori sede |
| Destinatari | fornitori di base; ispettori, per le sole operazioni sui corsi di loro competenza |
| Fuori UE | no, se server e archivio sono nell'UE [DA CONFERMARE] |
| Conservazione proposta | accessi 6 mesi; registro delle attività come il fascicolo; backup [DA COMPLETARE] |
| Oggi in Aula | accessi, registro e backup non si cancellano mai da soli. I conteggi per i limiti d'uso e i file caricati ma mai consegnati si cancellano dopo un giorno |

## Misure di sicurezza

Ci sono già, nel codice o nell'installazione descritta in [INSTALLAZIONE.md](../INSTALLAZIONE.md):

- HTTPS obbligatorio; database non raggiungibile da Internet;
- password di almeno 12 caratteri, conservate con scrypt; link di accesso monouso validi 72 ore, 4 se li chiede la persona dalla pagina di accesso;
- blocco di 15 minuti dopo 5 password sbagliate dalla stessa persona e dallo stesso posto, 50 per email o 200 per indirizzo IP;
- limiti a registrazioni, caricamenti, messaggi e domande al tutor; il browser esegue solo gli script di Aula;
- sessione di 8 ore in un cookie non leggibile dagli script;
- permessi per ruolo: il docente vede solo i propri corsi, l'ispettore solo in lettura e solo la sua regione;
- prove di frequenza e registro delle attività in sola aggiunta;
- backup ogni notte, copia fuori sede cifrata, comando per provare il ripristino;
- contenuti SCORM isolati su un secondo dominio, se attivato.

Mancano o dipendono dall'ente:

- secondo fattore di accesso, almeno per gli amministratori (fase 8 del piano);
- cifratura del disco del server: i backup sul server non sono cifrati, quelli fuori sede sì;
- test di sicurezza indipendente: revisione interna fatta, incarico pronto in [CARICO-E-SICUREZZA.md](../CARICO-E-SICUREZZA.md#il-test-indipendente);
- istruzioni scritte al personale, elenco degli amministratori di sistema e loro verifica annuale;
- procedura per le violazioni: avviso al Garante entro 72 ore quando c'è un rischio per le persone.
