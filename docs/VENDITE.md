# Vendere i corsi

Fascicolo per il legale e per il commercialista: cosa chiedono le norme, cosa fa Aula, cosa
va deciso prima di vendere. Serve solo se l'ente vende corsi da Aula.

Confronto del 30 dicembre 2026 ([fonti](#fonti)). **Non è un parere legale né fiscale**: le
scelte qui sotto sono proposte da validare.

## In breve

- **Recesso online**: dal 19 giugno 2026 chi vende online a persone deve offrire una funzione
  per recedere. Aula non l'aveva, adesso c'è.
- **IVA**: dal 1° gennaio 2027 il Testo unico IVA sostituisce il DPR 633/1972. Aula cita la
  norma giusta secondo la data del pagamento.
- **Esenzione**: si valuta corso per corso. In Aula si sceglie in ogni edizione.
- **Fatture**: Aula non le emette. Raccoglie i dati, ricorda le scadenze e conserva gli estremi.
- **Blocco**: fuori dalla demo nessun corso a pagamento si può ordinare finché mancano i dati
  dell'ente o le condizioni di vendita sono di esempio.

## Come si attiva

1. **Impostazioni**: nome, sede, codice fiscale o partita IVA, email e telefono dell'ente.
2. **Impostazioni → Catalogo e vendite**: incolla le condizioni di vendita controllate dal
   legale. La bozza è in [condizioni-di-vendita.txt](vendite/condizioni-di-vendita.txt).
3. Rileggi le informazioni sul recesso, già compilate nella stessa pagina.
4. **Edizione → Impostazioni → Iscrizioni online**: scegli il trattamento IVA indicato dal
   commercialista. Con "Da decidere" il corso non si può vendere.
5. Attiva l'invio delle email. Senza, conferma d'ordine e ricevuta del recesso vanno mandate
   a mano.

## Condizioni di vendita e ordine

| La norma chiede | Prima | Adesso |
| --- | --- | --- |
| Informazioni prima dell'ordine: chi vende, contatti, cosa comprende, prezzo totale (art. 49) | corso e prezzo | anche ente, sede, contatti, durata, modalità e IVA |
| Informazioni e modulo di recesso (art. 49, allegato I) | nessuno | testo e modulo ufficiali, prima di ordinare; nell'ordine resta la copia di ciò che è stato letto |
| Pulsante che dica l'obbligo di pagare (art. 51 c. 2) | "Ordina con obbligo di pagare" | invariato |
| Conferma su supporto durevole prima che il servizio inizi (art. 51 c. 7) | solo la pagina dell'ordine | email con riepilogo, condizioni, recesso e modulo |
| Richiesta espressa se il corso inizia nei 14 giorni (art. 51 c. 8) | nessuna | casella obbligatoria, non preselezionata |

Gli articoli sono quelli del Codice del consumo (D.Lgs. 206/2005). Riguardano chi compra come
**persona**. Aziende, professionisti ed enti non hanno il recesso di 14 giorni.

## Recesso

1. Nell'ordine c'è **Recedere dal contratto qui**, disponibile fino all'ultimo giorno utile.
2. L'allievo controlla nome, ordine ed email, poi preme **Conferma recesso** (art. 54-bis).
3. Riceve per email una ricevuta con contenuto, data e ora. La ritrova nell'ordine.
4. L'accesso al corso si chiude. Se aveva già frequentato, il registro resta com'è.
5. La segreteria vede **Recesso da rimborsare**, con la scadenza di 14 giorni (art. 56).
6. Restituita la somma dalla banca o da Stripe, la registra in Aula.

Un recesso arrivato per email o lettera lo registra la segreteria dall'ordine, anche dopo il
termine: Aula lo segna come fuori termine e la decisione resta all'ente.

Scelte di Aula, da validare:

| Scelta | Perché |
| --- | --- |
| I 14 giorni partono dall'ordine, non dal pagamento | è il momento in cui il contratto si conclude (domanda L1) |
| Se l'ultimo giorno è sabato, domenica o festa, vale il primo giorno lavorativo | scelta a favore di chi compra (L2) |
| Il corso è un servizio, non un contenuto digitale | con docente, verifiche e attestato il recesso resta possibile (L3) |
| Se il corso inizia nei 14 giorni, senza la richiesta espressa non si può ordinare | altrimenti chi recede non dovrebbe nulla per la parte già svolta (L4) |
| Si può trattenere una somma solo se c'era la richiesta espressa | art. 57 cc. 3 e 4. L'importo lo scrive la segreteria, Aula non lo calcola (L5) |
| Il recesso online non controlla se il corso è già finito | decide la segreteria, che può non accoglierlo scrivendo il motivo (L6) |

## IVA

| Regime in Aula | Quando | Cosa mostra Aula |
| --- | --- | --- |
| Da decidere | valore iniziale | il corso non si può vendere |
| 22%, compresa nel prezzo | corsi senza esenzione | imponibile e imposta, scorporati dal prezzo |
| Esente | corsi per cui l'ente ha il riconoscimento | norma, natura **N4** e avviso sul bollo oltre 77,47 euro |

L'esenzione per la didattica era all'art. 10, primo comma, n. 20 del DPR 633/1972. Dal
1° gennaio 2027 è all'**art. 37, comma 1, lettera v)** del D.Lgs. 10/2026. Vale per istituti
riconosciuti da pubbliche amministrazioni ed enti del Terzo settore. L'Agenzia delle Entrate,
risposta 287/2025, collega il riconoscimento all'attività approvata: un ente accreditato non
ha automaticamente esenti tutti i suoi corsi.

Aula non prevede regime forfettario, operazioni fuori campo IVA e clienti esteri.

## Fatture

Il termine è di 12 giorni dal pagamento (art. 72 c. 4 del Testo unico; prima art. 21 del DPR
633/1972). Per ogni ordine pagato:

1. La segreteria trova l'ordine in **Ordini → Fatture da registrare**. Dopo una settimana
   compare anche nella pagina iniziale.
2. Emette la fattura elettronica con il proprio programma. I dati sono nell'ordine e nel CSV:
   intestazione, partita IVA, codice destinatario o PEC, imponibile, imposta, natura, bollo.
3. Scrive numero e data nell'ordine, oppure il motivo per cui non serve.
4. Se rimborsa un ordine già fatturato, Aula chiede anche la nota di credito.

Per i corsi **esenti** la fattura risulta dovuta anche ai privati: l'art. 81 del Testo unico
elenca le operazioni esenti che ne sono dispensate, e la didattica non c'è. L'art. 94 prevede
una dispensa a richiesta, con effetti sulla detrazione (domanda C3).

## Domande per il legale

- **L1.** Il contratto si conclude con l'ordine o con il pagamento? Da qui partono i 14 giorni.
- **L2.** È giusto spostare al primo giorno lavorativo un termine che cade in un giorno festivo?
- **L3.** Un corso solo online, senza docente, è un servizio o un contenuto digitale (art. 59
  lett. o)? Nel secondo caso cambiano la casella e il testo del recesso.
- **L4.** Si può rifiutare l'ordine a chi non chiede di iniziare subito?
- **L5.** Come si calcola la parte da trattenere: ore svolte, lezioni aperte, moduli?
- **L6.** Quando un corso è "completamente prestato" (art. 59 lett. a)? Se l'attestato è già
  emesso, il recesso va accolto? Aula non revoca l'attestato da sola.
- **L7.** Le informazioni sul recesso vanno bene? Il testo segue l'allegato I. Da controllare
  la frase sulla prestazione di servizi, il paragrafo "Quando il recesso non è più possibile"
  e l'indicazione di dove si trova la funzione online.
- **L8.** Per i corsi con date fisse si applica l'eccezione dell'art. 59 lett. n)?
- **L9.** Chi compra senza partita IVA per un'altra persona, o un datore di lavoro che paga per
  un dipendente: chi è il consumatore?
- **L10.** Condizioni di vendita: garanzia di conformità, reclami, foro, minori, corsi annullati
  dall'ente. Nella bozza i punti sono segnati con [DA COMPLETARE].
- **L11.** Per i corsi riconosciuti o finanziati la Regione pone regole su quote e rimborsi?
- **L12.** La vendita online rientra nel D.Lgs. 82/2022 sull'accessibilità? Vedi
  [ACCESSIBILITA.md](ACCESSIBILITA.md).
- **L13.** Il D.Lgs. 30/2026 modifica l'art. 49 dal 27 settembre 2026: cosa va aggiunto?

## Domande per il commercialista

- **C1.** Per ogni corso a catalogo: 22% o esente? Con quale atto di riconoscimento?
- **C2.** I corsi solo online e automatici sono "servizi prestati tramite mezzi elettronici"?
  Il regolamento UE 282/2011 li distingue da quelli con docente. Cambia l'obbligo di fattura
  ai privati?
- **C3.** Per i corsi esenti conviene la dispensa dell'art. 94? Quali effetti ha sulla detrazione?
- **C4.** Imposta di bollo sulle fatture esenti: importo, versamento, e chi la paga? Aula non la
  aggiunge al prezzo.
- **C5.** Rimborso parziale dopo un recesso: nota di credito per la sola somma restituita? E se
  la fattura non è ancora stata emessa?
- **C6.** Con la carta, il pagamento è alla data dell'addebito o dell'accredito di Stripe?
- **C7.** Per i corsi al 22% venduti a privati: fattura sempre, o corrispettivi?
- **C8.** Se compra una pubblica amministrazione servono altri dati (codice ufficio, CIG, CUP)?
  Aula non li chiede.
- **C9.** I dati del CSV bastano al programma di fatturazione dell'ente?
- **C10.** Ordini a cavallo tra 2026 e 2027: quale norma va citata in fattura?

## Limiti

- Aula non emette fatture, non parla con il Sistema di Interscambio e non muove denaro.
- Il codice fiscale e la partita IVA sono controllati solo nella forma.
- Se si restituisce una parte da Stripe, la registrazione in Aula è a mano.
- Gli ordini fatti prima di questa versione non hanno le informazioni sul recesso: per quelli
  il termine può allungarsi di 12 mesi (art. 53). La segreteria può registrare il recesso.
- Le email vengono abbandonate dopo 48 ore di tentativi: controlla **Impostazioni → Email**.
- Solo clienti con indirizzo italiano.

## Cosa resta all'ente

- [ ] Far controllare condizioni di vendita e informazioni sul recesso.
- [ ] Avere una risposta scritta sull'IVA per ogni corso in vendita.
- [ ] Decidere come calcolare la somma da trattenere dopo un recesso.
- [ ] Scegliere il programma di fatturazione e provare il CSV.
- [ ] Attivare le email e provare un ordine, un recesso e un rimborso con le chiavi di prova di
      Stripe.
- [ ] Completare le parti sugli acquisti dell'[informativa](privacy/informativa-allievi.txt).

## Fonti

Lette sul testo:

- [D.Lgs. 209/2025](https://www.normattiva.it/eli/id/2026/01/08/26G00002/ORIGINAL): art. 54-bis
  e modifiche all'allegato I.
- [Gazzetta Ufficiale n. 58 dell'11 marzo 2014](https://www.gazzettaufficiale.it/eli/gu/2014/03/11/58/sg/pdf)
  (PDF): D.Lgs. 21/2014, con l'allegato I.
- [D.Lgs. 10/2026, Testo unico IVA](https://www.gazzettaufficiale.it/eli/gu/2026/01/30/24/so/4/sg/pdf)
  (PDF): artt. 23, 24, 37, 72, 81, 82, 92, 94, 170, 171.
- [Agenzia delle Entrate, risposta 287/2025](https://www.agenziaentrate.gov.it/portale/documents/d/guest/risposta-n-287_2025)
  (PDF).
- [Agenzia delle Entrate, fatturazione elettronica](https://www.agenziaentrate.gov.it/portale/web/guest/aree-tematiche/fatturazione-elettronica)
  e [FAQ sulle fatture ai consumatori](https://www.agenziaentrate.gov.it/portale/schede/comunicazioni/fatture-e-corrispettivi/faq-fe/risposte-alle-domande-piu-frequenti-categoria/fatture-elettroniche-verso-consumatori-finali-non-piva).
- [Regolamento UE 282/2011](https://eur-lex.europa.eu/eli/reg_impl/2011/282/oj/ita), testo
  originario.
- [MIMIT, domande sul recesso](https://www.mimit.gov.it/it/assistenza/domande-frequenti/diritto-di-recesso-domande-frequenti-faq).

Lette su una fonte non ufficiale: artt. 49, 51, 52, 53, 56, 57 e 59 del Codice del consumo, su
[Brocardi](https://brocardi.it/codice-del-consumo/parte-iii/titolo-iii/capo-i/sezione-ii/art49.html).

**Non letti, da verificare**: l'aliquota del 22% nel Testo unico (art. 34); l'importo del bollo;
il D.Lgs. 30/2026; il decreto correttivo del Testo unico IVA, ancora in Parlamento; la versione
aggiornata del regolamento 282/2011; il regolamento 1182/71 sui termini festivi; le specifiche
tecniche FatturaPA; le norme sulla garanzia di conformità dei servizi digitali.
