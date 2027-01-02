# Regole del sistema

Tutte le regole che il sistema segue, prese dal codice (Apps Script, pagina ferie) e dalle formule del foglio. La stessa lista, con filtri, ordinamento e spunte per verificarle una a una, e su https://telegram-ferie-mini-app.pages.dev/regole/

**Badge.** Tipo: Automatico, Manuale, Calcolo, Limite, Colore, Sicurezza. "Da verificare" = il codice o il foglio e la documentazione non dicono la stessa cosa, oppure c'e un dubbio.

## Da verificare (4)

- **FER-01 Giorni di compilazione**: Il README dice "di solito 2, 1, 5" (dal 1 al 5, due mesi dopo): e il valore di partenza di una nuova installazione. Il vostro foglio dice 1, 1, 10.
- **CT-04 Conta solo la L**: In Codici anche LP ha Ferie = VERO, ma per l'aggiornamento al CT conta solo L (come chiesto).
- **BUO-03 Chi ha il buono**: La colonna "Buono pasto" di Codici non e usata da nessuna formula ne dallo script: conta solo "Presente in sede". Per esempio i rinforzi R-LT ... R-GZ hanno Buono pasto = VERO ma Presente = FALSO. Da verificare se e voluto.
- **COL-02 Arancione: AS**: I codici APS (CAPS, A1^, APS e varianti +T) non hanno un colore: da verificare se e voluto.

## Ciclo e turni

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| CIC-01 | **Ciclo di 4 giorni**. Ogni giorno ha una posizione nel ciclo: (data meno Data di riferimento meno Sfasamento) diviso 4, resto. Lo Sfasamento viene dalla lettera del turno: A = 0, B = 1, C = 2, D = 3. Resto 2 = diurno (D), resto 3 = notturno (N), resto 0 e 1 = liberi. | Calcolo | Script e foglio |  | Impostazioni: Turno (lettera) | `Codice.gs posizione_ · Listone!BM2` |
| CIC-02 | **Orari dei turni**. Il diurno va dalle 08:00 alle 20:00. Il notturno va dalle 20:00 alle 08:00 del giorno dopo e appartiene al giorno in cui inizia. | Calcolo | Script | 08:00 / 20:00 |  | `Codice.gs turnoFinito_, turnoDi_` |
| CIC-03 | **Gruppi di salto 1-8**. Ogni coppia diurno + notturno ha un gruppo di salto: la lettera del turno e un numero da 1 a 8 (D1-D8 per il turno D, B1-B8 per il turno B), poi si ricomincia: un giro completo dura 32 giorni. Il gruppo del giorno e nella riga 6 di ogni foglio Servizio. | Calcolo | Foglio |  |  | `Servizio riga 6 · 'Buoni Pasto'!C2` |
| CIC-04 | **Salti (SP) automatici**. Quando lo script crea un mese, scrive SP nei giorni del gruppo di salto di ognuno (gruppo preso da Personale, colonna Gruppo salto). Solo nelle celle vuote delle righe del personale (8-25): non sovrascrive nulla. | Automatico | Script | Creazione del mese | Personale: Gruppo salto | `Anni.gs compilaSalti_` |

## Listone

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| LIS-01 | **Quale turno**. Il listone e sempre quello del primo turno D, da ieri a 5 giorni avanti, che non e ancora finito. Se nella Home e scelta a mano una Data listone, vale quella. | Calcolo | Foglio |  | Home: Data listone | `Listone!BM1` |
| LIS-02 | **Invio a fine turno**. Quando un turno D e finito da almeno 5 minuti e da meno di 6 ore, e per quel turno non e ancora partito, il listone del turno dopo va nel canale. Una volta sola per turno. | Automatico | Script | 08:05 / 20:05 |  | `Codice.gs fineTurno_` |
| LIS-03 | **Prima i resoconti**. A fine turno partono prima i resoconti del turno appena finito (ferie al CT, rinforzi), poi il listone. | Automatico | Script | 08:05 / 20:05 |  | `Codice.gs fineTurno_` |
| LIS-04 | **La data scelta a mano si cancella**. A fine turno la Data listone scelta a mano nella Home si cancella: da li in poi vale di nuovo il prossimo turno. | Automatico | Script | 08:05 / 20:05 |  | `Codice.gs fineTurno_` |
| LIS-05 | **Tentativi**. Se il listone non parte: nuovo tentativo dopo 5 minuti e dopo 10 minuti. Al terzo fallimento avviso in privato agli admin. Poi riprova ogni ora, fino a 6 ore dalla fine del turno. | Limite | Script | +5 / +10 min |  | `Codice.gs fineTurno_, programmaRiprova_` |
| LIS-06 | **Inviato a mano**. Se il listone parte a mano (/listone, /invia o la casella della Home) dopo la fine di un turno, i tentativi automatici non lo rimandano. | Manuale | Script |  |  | `Codice.gs inviaListone` |
| LIS-07 | **Quando non si puo inviare**. Il listone non parte se il giorno non e tra i mesi del file (mese scorso, corrente e 5 avanti) o se quel giorno il turno D non e in servizio. Il motivo e scritto nel foglio Listone. | Limite | Foglio |  |  | `Listone!BM5` |
| LIS-08 | **Cosa contiene**. APS e AS (capo, autista, vigili), altri incarichi, telefoni T1 e T2, Non in squadra (rinforzi, salto SP, congedo L e LP, malattia M-INF, recupero Ro e RC, corso e mantenimento, missione, permesso PR e ART), lavori e note. Ogni codice va nella voce scritta in Codici, colonna Voce listone. I nomi sono abbreviati (CS M. Rossi). | Calcolo | Script e foglio |  | Codici: Voce listone, Telefono | `Codice.gs listoneHtml_` |
| LIS-09 | **Separatore tra turni**. Prima di un messaggio che appartiene a un turno diverso dall'ultimo scritto nel canale, il bot manda una riga con turno e data. Il listone appartiene al turno che descrive, i resoconti al turno appena finito. | Automatico | Bot |  |  | `Codice.gs separatore_` |
| LIS-10 | **Casella della Home**. Spuntare la casella "Invia listone su Telegram" nella Home invia subito il listone; la casella torna vuota da sola. | Manuale | Foglio |  |  | `Codice.gs bottoneHome (Home!B31)` |
| LIS-11 | **Avvisi del turno dopo**. Un avviso nella riga 43 del foglio Servizio (o /avviso 25/12 testo nel canale) esce nel listone del turno prima, nel riquadro "Turno dopo". Un giorno senza turno vale per il primo turno dopo, con la data indicata. | Automatico | Bot | Con il listone | Servizio: riga 43 Avvisi | `Codice.gs riquadriListone_, gestisciAvviso_` |
| LIS-12 | **Permessi brevi**. Righe 44 Entra dopo e 45 Esce prima del foglio Servizio: nella colonna del turno si scelgono dal menu i nomi di Personale (anche piu persone), orario nella nota della cella. Escono nel listone di quel turno, nel canale; il codice della persona non cambia. Non sono un cambio di ferie: non vanno mai al CT. | Automatico | Bot | Con il listone | Servizio: righe 44-45 | `Codice.gs permessiDelTurno_` |
| LIS-13 | **Dove va chi non e in squadra**. Foglio Listone e listone nel canale: mantenimento (MANT.) va in "Rinforzo - Altro" con i rinforzi; Corsi solo il corso. In "Permessi - Articolo" va ogni codice di categoria Assenza che non ha un riquadro suo (oggi PR e ART, e i codici nuovi). Congedo, salto, malattia, recupero e missione restano nei loro riquadri. Nel foglio Listone, sotto Permessi - Articolo, ci sono anche le righe "Entra dopo (in servizio)" ed "Esce prima (in servizio)" dalle righe 44-45 del turno: sono in servizio e non contano come assenti. | Calcolo | Foglio |  | Codici: Categoria | `Listone!U31, A36, U36; Codice.gs listoneHtml_` |

## Messaggi nel canale

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| CAN-01 | **Lavori del giorno**. Alle 07:55, solo se oggi c'e il diurno del turno D: messaggio con i lavori del giorno senza ora. Il controllo quotidiano di APS e AS non va nel messaggio. | Automatico | Bot | 07:55 | Foglio Lavori programmati | `Codice.gs lavoriMattino` |
| CAN-02 | **Lavori con un'ora**. Ogni ora: i lavori con un'ora nella colonna E (es. immondizia alle 22) partono a quell'ora, se in quel momento il turno D e in servizio. | Automatico | Bot | Ogni ora | Lavori programmati, colonna E | `Codice.gs avvisiOrari` |
| CAN-03 | **Lavori mensili**. "Primo turno del mese" va al primo diurno del mese. "Ogni turno" va a ogni turno D (col turno della colonna C) nei mesi della colonna F. "Giorno del mese" vale solo in quel giorno esatto (col turno della colonna C): se quel giorno il turno D non è in servizio, quel mese non si fa. | Calcolo | Script | 07:55 | Lavori programmati | `Codice.gs lavori_` |
| CAN-04 | **Scadenze del mese in Home**. Home righe 35-45: buoni pasto al CD e quota mensa (giorno 1), ferie (apertura, vigilia, ultimo giorno, chiusura da FerieRegole), programma ferie mensile al CT (ultimo diurno prima del 16) e ultimo aggiornamento al CT. Fatto solo se registrato dopo l invio; data passata senza registrazione = Non risulta. | Calcolo | Script | Ogni ora | Home | `Codice.gs aggiornaScadenze` |
| CAN-05 | **Lavori solo in certi mesi**. Un lavoro con la colonna "Solo nei mesi" compilata (es. Gen, Mag, Set) esce solo in quei mesi. Serve per i lavori a rotazione tra i turni: la pulizia docce tocca al turno D a gennaio, maggio e settembre. | Calcolo | Script | 07:55 | Lavori programmati: colonna F | `Codice.gs lavori_, nelMese_` |
| CAN-06 | **Note con /nota**. "/nota testo" nel canale scrive la nota nella riga 42 del foglio Servizio, nella colonna del prossimo turno D. Se il listone di quel turno non e ancora partito, la nota esce nel listone; se e gia partito, arriva all'inizio del turno. "/nota" da sola mostra le note del prossimo turno. | Manuale | Bot | Inizio turno |  | `Codice.gs gestisciNota_` |
| CAN-07 | **Dove vanno i messaggi**. Tutti i messaggi per la squadra vanno nel canale. Gli avvisi tecnici (errori, controlli, richieste) vanno solo agli admin in privato, mai nel canale. | Sicurezza | Bot |  |  | `Codice.gs chatGruppo_ · Anni.gs avvisaAdmin_` |

## Ferie: compilazione

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| FER-01 | **Giorni di compilazione**. Le ferie si compilano dal giorno di Apertura al giorno di Chiusura di ogni mese, compresi, fino a mezzanotte. Ora: dal 1 al 10. *Da verificare: Il README dice "di solito 2, 1, 5" (dal 1 al 5, due mesi dopo): e il valore di partenza di una nuova installazione. Il vostro foglio dice 1, 1, 10.* | Limite | Script | 1-10 del mese | Impostazioni: Apertura dal giorno, Chiusura al giorno | `Ferie.gs meseAperto_` |
| FER-02 | **Quale mese**. Si compila il mese che viene "Mesi avanti" dopo quello corrente. Ora 1: a gennaio si compila febbraio. | Calcolo | Script |  | Impostazioni: Mesi avanti | `Ferie.gs meseAperto_` |
| FER-03 | **Il mese deve esserci**. Se il foglio Servizio del mese da compilare non c'e ancora nel file, la pagina dice di avvisare il capo turno. | Limite | Script |  |  | `Ferie.gs statoMiniApp_` |
| FER-04 | **Un turno alla volta**. Ogni diurno e ogni notturno e un turno a se. Si possono scegliere solo i giorni D e N del turno. | Calcolo | Pagina ferie |  |  | `Ferie.gs turniMese_` |
| FER-05 | **Mettere e togliere**. Un tocco scrive il codice ferie nel foglio Servizio, un altro tocco lo toglie. Il codice e L. | Manuale | Pagina ferie |  | Impostazioni: Codice ferie | `Ferie.gs impostaFerie_` |
| FER-06 | **Celle con un altro codice**. Se nel turno c'e gia un altro codice (es. SP), dalla pagina non si tocca: si cambia solo nel foglio. Chi ci prova riceve un messaggio dal bot. | Limite | Pagina ferie |  |  | `Ferie.gs impostaFerie_, avvisaRifiuti_` |
| FER-07 | **Nessun limite di numero**. Non c'e un numero massimo di ferie per persona o per turno: chi controlla parla con le persone e corregge a mano. | Limite | Script |  |  | `Ferie.gs (commento in testa)` |
| FER-08 | **Pallino giallo**. Un turno chiesto ha il pallino giallo quando, contando anche te, gli assenti in quel turno sono almeno 5. Contano L, LP e SP. E solo un avviso: la ferie resta. | Calcolo | Pagina ferie |  | Impostazioni: Avviso dal numero di assenti | `Ferie.gs turniMese_ · app.js pieno` |
| FER-09 | **Compilazione chiusa**. Fuori dai giorni la pagina mostra "Compilazione chiusa" e quando si riapre. Ogni tocco viene rifiutato. | Limite | Pagina ferie |  |  | `Ferie.gs impostaFerie_` |
| FER-10 | **Apertura di prova**. Dall'editor di Apps Script, apriFeriePerProva apre la compilazione per 2 ore, per tutti. Le L messe sono vere. Non e nel menu ne nel bot. | Manuale | Script | 2 ore |  | `Ferie.gs apriFeriePerProva` |
| FER-11 | **Cambio regole programmato**. Se c'e un cambio programmato (dall'editor, programmaFerieDal1al10), il controllo orario scrive i nuovi valori in Impostazioni il giorno indicato e avvisa gli admin. | Automatico | Script | Ogni ora |  | `Ferie.gs cambioRegoleFerie_` |

## Ferie: avvisi nel canale

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| FAV-01 | **Apertura**. Il giorno di apertura, dalle 9: messaggio "Ferie di <mese>" nel canale con il bottone Compila le ferie. Una volta al mese. | Automatico | Bot | 09:00 |  | `Ferie.gs avvisoFerie_` |
| FAV-02 | **Il giorno prima della chiusura**. Il giorno prima della chiusura, dalle 7: "domani si chiude", con il bottone. Solo se quel giorno viene dopo l'apertura. | Automatico | Bot | 07:00 |  | `Ferie.gs promemoriaFerie_` |
| FAV-03 | **L'ultimo giorno**. L'ultimo giorno, dalle 7: "oggi e l'ultimo giorno", con il bottone. | Automatico | Bot | 07:00 |  | `Ferie.gs promemoriaFerie_` |
| FAV-04 | **Situazione provvisoria**. L'ultimo giorno, dalle 7, subito dopo il promemoria: nel canale ferie (L, LP) e salti (SP) di ogni turno del mese da compilare, con i nomi. I turni con almeno "Avviso dal numero di assenti" sono segnati. Serve ad accordarsi prima della chiusura. | Automatico | Bot | 07:00 | Impostazioni: Chiusura al giorno | `Ferie.gs inviaRiepilogoFerie_` |
| FAV-05 | **Chiusura**. Al primo controllo dopo mezzanotte del giorno di chiusura: "compilazione chiusa, per aggiungere ferie contatta un admin". Senza suono. | Automatico | Bot | 00:00 circa |  | `Ferie.gs promemoriaFerie_` |
| FAV-06 | **Una volta sola**. Ogni avviso parte una volta al mese. Se c'e un cambio di regole programmato non ancora fatto, i promemoria di chiusura sono fermi. | Limite | Script |  |  | `Ferie.gs promemoriaFerie_` |
| FAV-07 | **Orari "dalle"**. Il controllo orario di Google non ha un minuto fisso: un avviso "dalle 7" parte nel giro delle 7, di solito entro l'ora. | Calcolo | Script | Ogni ora |  | `Codice.gs installaTrigger` |

## Ferie al CT

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| CT-01 | **Aggiornamento a fine turno**. A fine turno, se qualcuno ha messo o tolto una L nel mese corrente, parte il PDF di quel mese: immagine nel canale ed email al CT. | Automatico | Script | 08:05 / 20:05 | Impostazioni: Email CT | `Codice.gs controlloFerie_` |
| CT-02 | **Mese successivo dal 16**. Le L del mese successivo mandano l'aggiornamento solo dal 16 in poi. Prima del 16 lo copre l'invio mensile. | Limite | Script | Dal 16 |  | `Codice.gs controlloFerie_` |
| CT-03 | **Solo il mese cambiato**. Parte solo il mese in cui c'e stata la modifica. I mesi piu avanti non mandano mai nulla. | Limite | Script |  |  | `Codice.gs controlloFerie_` |
| CT-04 | **Conta solo la L**. Conta solo il codice ferie L. LP, SP, altri codici, righe spostate o nomi in ordine diverso non mandano nulla. *Da verificare: In Codici anche LP ha Ferie = VERO, ma per l'aggiornamento al CT conta solo L (come chiesto).* | Calcolo | Script |  |  | `Codice.gs improntaFerie_` |
| CT-05 | **Invio mensile prima del 16**. Alla fine dell'ultimo diurno prima del 16: email al CT con il mese successivo, anche senza modifiche. Solo email, niente canale. | Automatico | Script | 20:05 |  | `Codice.gs controlloFerie_` |
| CT-06 | **Piu indirizzi**. Email CT puo avere piu indirizzi separati da virgola. Gli indirizzi scritti male si saltano. | Calcolo | Script |  | Impostazioni: Email CT | `Codice.gs indirizzi_` |
| CT-07 | **Punto di partenza**. La prima volta dopo un aggiornamento del codice, aggiornaTurnoD salva lo stato delle L senza inviare nulla. | Automatico | Script | aggiornaTurnoD |  | `Anni.gs aggiornaTurnoD` |
| CT-08 | **Foglio Ferie per CT**. Mostra solo le colonne dei giorni di turno. I giorni del gruppo in salto di ognuno sono in grigio. | Colore | Foglio |  |  | `Codice.gs (colonne) · formattazione di Ferie per CT` |

## Buoni pasto e mensa

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| BUO-01 | **Invio del giorno 1**. Il giorno 1, dopo il listone delle 08:05 (dalle 08:10): buoni pasto del mese scorso per email al CD (PDF firmato) e quota mensa nel canale. Una volta al mese. | Automatico | Script | 08:10 del giorno 1 | Impostazioni: Email Capo distaccamento | `Anni.gs giornoUno_, aggiornaMesi_` |
| BUO-02 | **Solo nei primi 3 giorni**. In automatico i buoni partono solo nei primi 3 giorni del mese. Dopo si mandano a mano con /invia. | Limite | Script | Giorni 1-3 |  | `Anni.gs giornoUno_` |
| BUO-03 | **Chi ha il buono**. Un buono per ogni giorno con un codice che in Codici ha "Presente in sede" = VERO. *Da verificare: La colonna "Buono pasto" di Codici non e usata da nessuna formula ne dallo script: conta solo "Presente in sede". Per esempio i rinforzi R-LT ... R-GZ hanno Buono pasto = VERO ma Presente = FALSO. Da verificare se e voluto.* | Calcolo | Foglio |  | Codici: Presente in sede | `'Buoni Pasto'!BC5` |
| BUO-04 | **Rinforzi nella tabella**. I giorni di rinforzo sono contati a parte, codice per codice (colonne AI-AW), con il totale in AX. AY = buoni meno giorni di rinforzo. | Calcolo | Foglio |  |  | `'Buoni Pasto'!AH5:AY5` |
| BUO-05 | **Quota mensa**. Quota di ognuno = buoni del mese per Valore buono pasto. Il totale e in fondo alla colonna. | Calcolo | Foglio |  | Impostazioni: Valore buono pasto | `'Buoni Pasto'!BA5, BA45` |
| BUO-06 | **Firma nel PDF**. La firma va sotto la tabella solo nel PDF dell'email, poi si toglie: nel foglio non resta. Senza firma il PDF parte lo stesso. | Sicurezza | Script |  | Proprieta script: FIRMA_PNG | `Codice.gs (firma buoni pasto)` |
| BUO-07 | **Righe vuote nascoste**. Prima del PDF le righe senza nome si nascondono; poi il foglio torna al mese che c'era. | Automatico | Script |  |  | `Codice.gs inviaBuoni_` |
| BUO-08 | **Avviso se non inviati**. Dal giorno 4, il controllo del mattino avvisa se del mese scorso manca l'email al CD o la quota mensa nel canale. Conta ogni invio riuscito, automatico o a mano; non conta quello di un altro mese o del mese ancora in corso. | Automatico | Script | Dal giorno 4 |  | `Anni.gs buoniMancanti_, segnaBuoni_` |

## Rinforzi

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| RIN-01 | **Resoconto a fine turno**. A fine turno, se l'elenco dei rinforzi dell'anno e cambiato, messaggio nel canale: prima le novita, poi il riepilogo dell'anno. | Automatico | Bot | 08:05 / 20:05 |  | `Codice.gs controlloRinforzi_` |
| RIN-02 | **Un elenco per anno**. L'elenco riparte ogni anno: il 1 gennaio non arriva un finto "tolti tutti". | Limite | Script | 1 gennaio |  | `Codice.gs controlloRinforzi_` |
| RIN-03 | **Quali codici**. Sono rinforzi i codici che in Codici hanno Rinforzo = VERO (R-CE, R-LT, ...). | Calcolo | Foglio |  | Codici: Rinforzo | `Rinforzi!BA4` |
| RIN-04 | **Qualifica su ogni riga**. Ogni riga dei rinforzi (27-40) ha il menu della qualifica CS / AUT / VIG: i codici dei giorni di quella riga dipendono dalla qualifica scelta. | Limite | Foglio |  | Servizio: colonna B, righe 27-40 | `Anni.gs menuQualifica_` |
| RIN-05 | **Storico**. Quando un mese esce dal file, i suoi rinforzi vanno nel foglio "Storico rinforzi", cosi il totale dell'anno resta giusto. A gennaio lo storico tiene solo l'anno nuovo. | Automatico | Script | Giorno 1 |  | `Anni.gs salvaRinforzi_, puliziaAnno_` |

## Mesi e cambio anno

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| MES-01 | **Sette mesi nel file**. Nel file ci sono sempre 7 fogli Servizio: mese scorso (bloccato), mese corrente e 5 mesi avanti. | Limite | Script |  |  | `Anni.gs (MESI_PRIMA, MESI_DOPO)` |
| MES-02 | **Cambio mese**. Il giorno 1 dalle 08:10, o al primo controllo dopo: blocca il mese scorso (nomi fissati, foglio protetto), lo copia nell'archivio dell'anno, crea i mesi mancanti e aggiorna i menu dei mesi. | Automatico | Script | 08:10 del giorno 1 |  | `Anni.gs giornoUno_, aggiornaMesi_` |
| MES-03 | **Recupero**. Se il giorno 1 qualcosa non va, riprova ogni ora e nei giorni dopo, una volta al mese. Avviso agli admin al massimo una volta al giorno. | Limite | Script | Ogni ora |  | `Anni.gs giornoUno_` |
| MES-04 | **Il mese piu vecchio esce**. Il mese prima del mese scorso: ultima copia in archivio, rinforzi nello storico, poi il foglio si toglie. Un mese mai compilato si toglie e basta. | Automatico | Script | Giorno 1 |  | `Anni.gs aggiornaMesi_` |
| MES-05 | **Mesi nuovi**. Un mese nuovo e la copia dell'ultimo: nomi da Personale, salti SP compilati, larghezze e altezze prese dal mese corrente e adattate ai suoi giorni D e N. | Automatico | Script | Giorno 1 |  | `Anni.gs creaMese_, applicaDimensioni_` |
| MES-06 | **Archivio dell'anno**. Ogni anno ha il suo file "<Turno> <anno> - archivio", creato da solo la prima volta. | Automatico | Script | Giorno 1 |  | `Anni.gs archivio_` |
| MES-07 | **Pulizia di gennaio**. A gennaio, una volta: da Personale si toglie chi ha "Attivo al" prima del 1 gennaio, e il suo ID Telegram si svuota. Gli admin ricevono l'elenco. | Automatico | Script | 1 gennaio |  | `Anni.gs puliziaAnno_` |

## Personale e codici

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| PER-01 | **Attivo dal / Attivo al**. Una persona vale nei giorni tra Attivo dal e Attivo al (vuoto = nessun limite). Due righe con lo stesso nome sono due periodi, per esempio un cambio di ruolo. | Calcolo | Foglio |  | Personale: Attivo dal, Attivo al | `Servizio colonna B · regola grigia` |
| PER-02 | **Menu dei codici per ruolo**. Nelle celle dei turni il menu mostra i codici del proprio ruolo (Codici: colonne CS, AUT, VIG). Un codice di un altro ruolo e accettato con un avviso, non bloccato. | Limite | Foglio |  | Codici: CS, AUT, VIG | `Codice.gs consentiCodiciFuoriRuolo` |
| PER-03 | **Cosa vuol dire un codice**. Ogni codice ha in Codici: categoria, Presente in sede, Buono pasto, Rinforzo, Ferie, Voce listone, Telefono. Da li leggono listone, buoni, rinforzi e ferie. | Calcolo | Foglio |  | Foglio Codici | `Codici!A1:L` |
| PER-04 | **Mese bloccato**. Nel mese scorso nomi e qualifiche sono valori fissi e il foglio e protetto: solo il proprietario lo modifica. | Sicurezza | Script | Giorno 1 |  | `Anni.gs bloccaMese_` |
| PER-05 | **Rinforzi esterni**. Nei fogli Servizio, tra i rinforzi esterni (righe 27-40) si vedono quelli compilati piu una riga vuota: quando la riempi compare la successiva. | Automatico | Foglio |  |  | `Codice.gs (righe Servizio)` |

## Colori e aspetto dei fogli

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| COL-01 | **Grigio: non attivo**. Grigio su chi non e attivo quel giorno (fuori da tutte le sue righe di Personale). Questa regola viene prima di tutte le altre. | Colore | Foglio |  | Personale: date | `Servizio, formattazione condizionale 1` |
| COL-02 | **Arancione: AS**. Arancione per i codici della squadra AS: CAS, AS, AS+T, AS+T2, AAS, AAS+T, AAS+T2. *Da verificare: I codici APS (CAPS, A1^, APS e varianti +T) non hanno un colore: da verificare se e voluto.* | Colore | Foglio |  |  | `Servizio, regole 2-8` |
| COL-03 | **Colori delle assenze**. SP blu, Ro grigio scuro, L verde, LP verde acqua, M-INF rosso, Mis giallo, Cors. viola, MANT. azzurro, RIENTRO marrone. PR, ART e i rinforzi non hanno sfondo. | Colore | Foglio |  |  | `Servizio, regole 9-28` |
| COL-04 | **Giorni D e N**. Colonne dei diurni gialle e dei notturni lilla (righe del personale e intestazioni); sabato e domenica evidenziati. | Colore | Foglio |  |  | `Servizio, regole 29-35` |
| COL-05 | **Larghezze**. Colonne di turno larghe con la data gg/mm, giorni liberi stretti con il solo numero. Altezza delle righe del personale presa dal mese corrente. | Automatico | Script |  | Menu: Allinea larghezze e altezze | `Anni.gs applicaDimensioni_` |
| COL-06 | **Pagina ferie**. Diurno giallo, notturno lilla, ferie verde, altro codice grigio con lucchetto, bordo tratteggiato = non ancora salvato, pallino giallo = tanti assenti. | Colore | Pagina ferie |  |  | `stile.css` |

## Bot: accesso e registrazione

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| BOT-01 | **Solo chi e nel canale**. Il bot risponde solo a chi e iscritto al canale. La verifica vale 10 minuti. | Sicurezza | Bot |  |  | `Ferie.gs membroCanale_` |
| BOT-02 | **Registrazione con il cognome**. Per registrarsi si scrive il cognome (almeno 3 lettere). Il bot mostra al massimo 8 nomi ancora liberi che corrispondono. | Limite | Bot |  |  | `Ferie.gs scegliNome_` |
| BOT-03 | **Conferma di un admin**. Senza la conferma di un admin nessuno si collega a un nome. La richiesta scade dopo 7 giorni; al massimo una richiesta ogni 10 minuti per persona. Se nella tabella non c'e nessun admin (prima installazione) il collegamento e diretto. | Sicurezza | Bot |  | Impostazioni: tabella Telegram, colonna Admin | `Ferie.gs tastoNome_, tastoRichiesta_` |
| BOT-04 | **Un nome, un Telegram**. Un nome gia collegato non si puo scegliere: il bot dice di avvisare il capo turno. | Limite | Bot |  |  | `Ferie.gs tastoNome_` |
| BOT-05 | **Messaggi vecchi**. Un messaggio arrivato al bot piu di un'ora prima si ignora. Ogni aggiornamento di Telegram si gestisce una volta sola. | Limite | Bot | 1 ora |  | `Ferie.gs doPost` |
| BOT-06 | **Webhook segreto**. Il bot accetta solo le chiamate con il codice segreto del webhook. | Sicurezza | Bot |  | Proprieta script: WEBHOOK_SEGRETO | `Ferie.gs doPost` |

## Admin e comandi

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| ADM-01 | **Chi e admin**. Admin = spunta nella colonna Admin della tabella Telegram in Impostazioni. Se non c'e nessuna spunta, vale l'ID in ADMIN_CHAT. | Sicurezza | Foglio |  | Impostazioni: colonna Admin | `Anni.gs admin_` |
| ADM-02 | **Comandi admin**. /invia, /listone e /controllo funzionano solo per gli admin, in chat privata con il bot. | Sicurezza | Bot |  |  | `Anni.gs comandoAdmin_` |
| ADM-03 | **/invia**. Menu per inviare a mano listone, ferie al CT, buoni al CD e quota mensa. Chiede conferma prima e dopo mostra l'esito con Rinvia, Altro invio, Chiudi. Un doppio tocco non invia due volte. Se un lavoro programmato sta usando il foglio aspetta fino a 60 secondi. | Manuale | Bot |  |  | `Anni.gs tastoInvia_` |
| ADM-04 | **Resoconto agli altri admin**. Quando un admin usa /invia o /listone, gli altri admin ricevono chi ha fatto cosa e com'e andata. Una richiesta di registrazione si chiude per tutti appena uno risponde. | Automatico | Bot |  |  | `Anni.gs avvisaAltriAdmin_ · Ferie.gs tastoRichiesta_` |

## Controlli, tentativi ed errori

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| CTL-01 | **Controllo del mattino**. Ogni giorno dalle 7: controllo completo. Se qualcosa non va, avviso agli admin in privato; nel Log solo i problemi. | Automatico | Script | 07:00 |  | `Anni.gs controlloSalute_` |
| CTL-02 | **Controllo a mano**. /controllo, il menu e aggiornaTurnoD fanno il controllo completo e scrivono tutto nel foglio Log. | Manuale | Script |  |  | `Anni.gs verificaTutto` |
| CTL-03 | **Recupero dei controlli**. Se il controllo delle 08:05 o 20:05 salta, lo stesso lavoro lo rifa il controllo orario. | Automatico | Script | Ogni ora |  | `Codice.gs avvisiOrari` |
| CTL-04 | **Log**. Il foglio Log tiene le ultime 5000 righe: ferie messe e tolte, listone, invii, controlli, avvisi ed errori del bot. | Limite | Foglio |  |  | `Anni.gs log_ (LOG_MAX)` |
| CTL-05 | **Errori di Telegram**. Ogni rifiuto di Telegram finisce nel Log, tranne i tocchi scaduti e "messaggio non modificato". | Automatico | Script |  |  | `Ferie.gs tg_` |
| CTL-06 | **Tasti Fatto e Rimanda**. Sotto ogni avviso del controllo gli admin hanno Fatto e Rimanda 3 giorni. Un avviso segnato Fatto non torna finche il problema resta lo stesso; se cambia, o sparisce e poi torna, riparte. Il tocco di un admin aggiorna i tasti anche agli altri e si puo annullare con Riattiva. | Manuale | Bot |  |  | `Anni.gs tastoControllo_, avvisiControllo_` |
| CTL-07 | **Gli errori non si spengono**. Per gli errori (croce rossa) Fatto vale solo fino al controllo della mattina dopo e Rimanda 3 giorni: se l'errore c'e ancora, l'avviso torna. | Limite | Bot |  |  | `Anni.gs tastoControllo_` |

## Pagina ferie

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| APP-01 | **Chi sei**. La pagina sa chi sei dalla firma nel suo indirizzo (calcolata solo dallo script) o dai dati firmati di Telegram. Nessuno puo toccare i turni di un altro. | Sicurezza | Pagina ferie |  |  | `Ferie.gs utenteMiniApp_` |
| APP-02 | **Dati freschi**. Il mese si legge dal foglio e resta in memoria 2 minuti: le modifiche fatte a mano nel foglio si vedono entro 2 minuti, o subito con Aggiorna. | Limite | Script | 2 min |  | `Ferie.gs datiMese_` |
| APP-03 | **Tieni premuto**. Tenendo premuto un turno (mezzo secondo) si vede chi e gia assente in quel turno: ferie L, LP e salti SP, te compreso. Non mette e non toglie niente. Si vede anche a compilazione chiusa. | Manuale | Bot |  |  | `app.js chiAssente` |
| APP-04 | **Prova degli admin**. /prova (solo admin, chat privata) apre la propria pagina ferie in prova: sempre aperta, striscia PROVA, il mese senza ferie messe (L e LP tolte, i salti restano), i tocchi restano sul telefono. Foglio e strato veloce rifiutano ogni scrittura da una pagina di prova: niente arriva al CT. | Sicurezza | Bot |  |  | `Anni.gs comandoAdmin_, app.js PROVA, Ferie.gs apiMiniApp_, api.js` |
| APP-05 | **Salvataggi**. I tocchi ravvicinati partono insieme. Se manca la rete restano sul telefono e si riprova da solo (dopo 2, 5, 10, 20, 30 secondi), anche dopo aver chiuso e riaperto. | Automatico | Pagina ferie |  |  | `app.js` |
| APP-06 | **Tocchi in disordine**. Se due tocchi sullo stesso turno arrivano in disordine, vale il piu recente. | Calcolo | Script |  |  | `Ferie.gs impostaFerie_` |
| APP-07 | **Strato veloce**. Lo strato veloce su Cloudflare risponde subito e scrive nel foglio subito dopo. Parla solo con gli indirizzi del foglio scritti nella sua configurazione: per gli altri risponde 404. | Sicurezza | Pagina ferie |  | Cloudflare: API_VELOCI | `functions/api.js` |

## Sicurezza e dati

| ID | Regola | Tipo | Dove | Quando | Si cambia in | Fonte |
|---|---|---|---|---|---|---|
| SIC-01 | **Niente dati nel repository**. Il repository e il sito sono pubblici: niente nomi, ID Telegram, token, email, firma o indirizzo del foglio. La configurazione vera sta solo nelle Proprieta script e nel foglio. | Sicurezza | Repository |  |  | `README, LEGGIMI` |
| SIC-02 | **Modello in sola lettura**. Il modello vuoto e condiviso solo in lettura: chi lo usa ne fa una copia. | Sicurezza | Foglio |  |  | `Modello vuoto` |
| SIC-03 | **Pagine protette**. Le pagine del sito caricano solo i propri file e parlano solo con Google Apps Script (Content-Security-Policy). | Sicurezza | Pagina ferie |  |  | `_headers` |
