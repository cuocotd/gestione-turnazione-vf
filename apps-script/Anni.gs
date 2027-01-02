/**
 * FILE CONTINUO: un solo file "Turno D" per sempre, niente piu file nuovo ogni anno.
 *
 * Fogli Servizio: ce ne sono sempre 7 (mese scorso bloccato, mese corrente e 5 mesi avanti).
 * Si chiamano "Servizio <mese> <anno a due cifre>": "Servizio Dic 26", "Servizio Gen 27", ...
 * Ogni foglio ha il SUO anno in B1 (e il mese in B2). In Impostazioni (E12:G23) lo script tiene l'elenco
 * dei mesi presenti: E = come si sceglie nei menu ("Dicembre 26"), F = nome breve ("Dic 26"), G = gid del foglio.
 * Le formule (Home, Listone, Buoni Pasto, Ferie per CT, Rinforzi) leggono da li.
 *
 * Personale resta come oggi (Attivo dal / Attivo al): chi finisce compare fino al suo ultimo mese.
 *
 * Il giorno 1 di ogni mese, subito dopo il listone delle 08:05 (o dal controllo orario), in quest'ordine:
 *   1. blocca il mese scorso: nomi fissati come valori, foglio protetto (solo il proprietario lo modifica);
 *   2. invia i buoni pasto del mese scorso (email al CD e Telegram), come prima;
 *   3. copia il mese scorso nel file di archivio del suo anno ("Turno D 2026 - archivio"),
 *      creato da solo la prima volta (copia del file, senza fogli Servizio);
 *   4. il mese prima ancora viene ricopiato nell'archivio (con eventuali correzioni), i suoi rinforzi
 *      vanno nel foglio "Storico rinforzi" (cosi il totale dell'anno resta giusto) e il foglio si toglie;
 *   5. a gennaio: pulizia di Personale (via chi ha "Attivo al" prima del 1 gennaio) e della tabella Telegram;
 *   6. aggiunge i mesi che mancano fino a 5 mesi avanti (nomi da Personale, salti e SP gia compilati);
 *   7. aggiorna i mesi che si possono scegliere in Buoni Pasto e Ferie per CT.
 * Ogni passo si puo ripetere senza danni: se qualcosa si ferma, al giro dopo riparte da dove serve.
 *
 * Prima volta: esegui "convertiInFileContinuo" (una volta sola). Vedi LEGGIMI.md.
 */

const MESI_PRIMA = 1, MESI_DOPO = 5;
const FOGLIO_STORICO_RINF = 'Storico rinforzi';
const DESCR_BLOCCO = 'Mese chiuso';
const COL_LISTE = 38, N_LISTE = 59;   // AL:CR: menu dei codici di ogni riga dei fogli Servizio

/* ---------- mesi e anni ---------- */

function chiaveMese_(anno, mese) { return anno * 12 + mese; }
function spostaMese_(anno, mese, k) { const d = new Date(anno, mese + k, 1); return { anno: d.getFullYear(), mese: d.getMonth() }; }
function etichettaMese_(anno, mese) { return Utilities.formatDate(new Date(anno, mese, 1), TZ, 'yyyy-MM'); }
function aa_(anno) { return String(anno).slice(-2); }
/** Nome del foglio: "Servizio Gen 27". */
function nomeFoglio_(anno, mese) { return 'Servizio ' + MESI[mese] + ' ' + aa_(anno); }
/** Nome breve del mese: "Gen 27" (Impostazioni F, Home). */
function breveMese_(anno, mese) { return MESI[mese] + ' ' + aa_(anno); }
/** Come si sceglie il mese nei menu di Buoni Pasto e Ferie per CT: "Gennaio 27". */
function sceltaMese_(anno, mese) { return NOMI_MESI[mese] + ' ' + aa_(anno); }
const RE_SERVIZIO = /^Servizio (Gen|Feb|Mar|Apr|Mag|Giu|Lug|Ago|Set|Ott|Nov|Dic)(?: (\d\d))?$/;

/** Anno di un foglio Servizio (B1). Se manca (file non ancora convertito) usa Impostazioni > Anno. */
function annoFoglio_(sh) {
  const v = Number(sh.getRange('B1').getValue());
  if (v > 2000) return v;
  const a = SpreadsheetApp.getActive().getRangeByName('Anno');
  return a ? Number(a.getValue()) : new Date().getFullYear();
}
function meseFoglio_(sh) { return Number(sh.getRange('B2').getValue()) - 1; }

/**
 * Foglio Servizio di quel mese di quell'anno, o null se non c'e.
 * Vale anche il vecchio nome senza anno ("Servizio Gen"), se B1 e l'anno giusto (prima della rinomina).
 */
function foglioMese_(anno, mese, ss) {
  ss = ss || SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(nomeFoglio_(anno, mese));
  if (sh) return sh;
  const vecchio = ss.getSheetByName('Servizio ' + MESI[mese]);
  return vecchio && annoFoglio_(vecchio) === anno ? vecchio : null;
}
function foglioDi_(data) { return foglioMese_(data.getFullYear(), data.getMonth()); }

/** Fogli Servizio presenti, in ordine di data: [{ sh, anno, mese, k }]. Mese dal nome, anno da B1. */
function mesiAperti_(ss) {
  return (ss || SpreadsheetApp.getActive()).getSheets()
    .map(sh => ({ sh, m: RE_SERVIZIO.exec(sh.getName()) }))
    .filter(x => x.m)
    .map(x => { const anno = annoFoglio_(x.sh), mese = MESI.indexOf(x.m[1]); return { sh: x.sh, anno, mese, k: chiaveMese_(anno, mese) }; })
    .sort((a, b) => a.k - b.k);
}

/** Vero se nel foglio Servizio non e stato scritto nessun codice (es. i mesi del modello vuoto). */
function meseVuoto_(sh) {
  return sh.getRange('D8:AH40').getDisplayValues().every(r => r.every(c => String(c).trim() === ''));
}

function bloccato_(sh) {
  return sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).some(p => p.getDescription() === DESCR_BLOCCO);
}

/* ---------- il lavoro del giorno 1 ---------- */

/**
 * Cambio mese. Lo chiamano il controllo delle 08:05/20:05 e quello orario:
 * il giorno 1 dalle 08:10 (dopo il listone delle 08:05); se per qualunque motivo quel giorno non e andato,
 * recupera da solo nei giorni dopo. Una volta sola al mese.
 */
function giornoUno_(dopoListone) {
  const ora = new Date();
  const p = PropertiesService.getScriptProperties(), chiave = Utilities.formatDate(ora, TZ, 'yyyy-MM');
  if (p.getProperty('GIORNO_UNO') === chiave) return;
  // il giorno 1 si parte dopo il listone delle 08:05 (subito dopo, se lo chiama proprio quel controllo)
  const minuti = Number(Utilities.formatDate(ora, TZ, 'H')) * 60 + Number(Utilities.formatDate(ora, TZ, 'm'));
  if (ora.getDate() === 1 && minuti < 8 * 60 + (dopoListone ? 0 : 10)) return;
  const lock = LockService.getDocumentLock();   // non il lock dello script: intanto il bot continua a rispondere
  if (!lock.tryLock(1000)) return;
  try {
    // i buoni pasto partono da soli solo nei primi 3 giorni del mese (dopo, si inviano dal menu)
    aggiornaMesi_(ora, ora.getDate() <= 3);
    p.setProperty('GIORNO_UNO', chiave);
    log_('Mese', 'OK', 'Cambio mese ' + chiave, '', '', mesiAperti_().map(x => x.sh.getName()).join(', '));
  } catch (err) {
    console.error('Giorno 1: ' + err + '\n' + (err.stack || ''));
    if (p.getProperty('GIORNO_UNO_ERRORE') !== chiave) {   // un solo avviso al giorno, poi riprova da solo ogni ora
      p.setProperty('GIORNO_UNO_ERRORE', chiave);
      avvisaAdmin_('⚠️ Cambio mese non riuscito, riprovo da solo ogni ora.\n<code>' + esc_(String(err)) + '</code>');
    }
  } finally {
    lock.releaseLock();
  }
}

/** Da menu: rifa subito i passi del cambio mese (senza inviare i buoni pasto). Utile dopo un errore. */
function sistemaMesiOra() {
  aggiornaMesi_(new Date(), false);
  try { SpreadsheetApp.getActive().toast('Mesi aggiornati', nomeTurno_(), 5); } catch (e) {}
}

function aggiornaMesi_(oggi, inviaBuoni) {
  const ss = SpreadsheetApp.getActive(), p = PropertiesService.getScriptProperties();
  const cur = { anno: oggi.getFullYear(), mese: oggi.getMonth() };
  const prec = spostaMese_(cur.anno, cur.mese, -MESI_PRIMA);
  const kPrec = chiaveMese_(prec.anno, prec.mese);

  // 1. blocca il mese scorso
  const shPrec = foglioMese_(prec.anno, prec.mese);
  if (shPrec) bloccaMese_(shPrec);

  // 2. buoni pasto del mese scorso: un solo tentativo automatico, e solo le parti non gia inviate a mano.
  //    Se qualcosa non parte, dal giorno 4 lo dice il controllo del mattino.
  const chiaveBuoni = Utilities.formatDate(oggi, TZ, 'yyyy-MM');
  if (inviaBuoni && shPrec && p.getProperty('BUONI_TENTATI') !== chiaveBuoni) {
    const mancano = buoniMancanti_(oggi);
    p.setProperty('BUONI_TENTATI', chiaveBuoni);
    if (mancano.length) inviaBuoni_(prec, mancano.indexOf('email') >= 0, mancano.indexOf('mensa') >= 0);
  }

  // 3. il mese scorso va nell'archivio del suo anno (se e stato compilato)
  if (shPrec && !meseVuoto_(shPrec)) archiviaMese_(shPrec);

  // 4. i mesi che mancano, fino a 5 mesi avanti (il mese scorso non si ricrea).
  //    Prima di togliere i vecchi, cosi c'e sempre un foglio da copiare (anche al primo avvio dal modello vuoto).
  for (let k = 0; k <= MESI_DOPO; k++) {
    const m = spostaMese_(cur.anno, cur.mese, k);
    if (foglioMese_(m.anno, m.mese)) continue;
    if (ss.getSheetByName(nomeFoglio_(m.anno, m.mese)))
      throw new Error('Il foglio "' + nomeFoglio_(m.anno, m.mese) + '" ha un anno sbagliato in B1: correggilo.');
    creaMese_(m.anno, m.mese);
  }
  ordinaMesi_();

  // 5. i mesi piu vecchi: ultima copia in archivio, rinforzi nello storico, poi via (un mese mai compilato si toglie e basta)
  mesiAperti_().forEach(x => {
    if (x.k >= kPrec) return;
    if (!meseVuoto_(x.sh)) {
      archiviaMese_(x.sh);
      salvaRinforzi_(x.sh, x.anno, x.mese);
    }
    ss.deleteSheet(x.sh);
  });

  // 6. gennaio: pulizia di Personale
  if (cur.mese === 0 && p.getProperty('PULIZIA_ANNO') !== String(cur.anno)) {
    puliziaAnno_(cur.anno);
    p.setProperty('PULIZIA_ANNO', String(cur.anno));
  }


  // 7. mesi che si possono scegliere in Buoni Pasto e Ferie per CT, link della Home
  aggiornaSceltaMesi_(ss);
}

/* ---------- buoni pasto: cosa e gia partito del mese scorso ----------
 * BUONI_PARTI = { mese: 'yyyy-MM' (il mese del resoconto), email: true, mensa: true }.
 * BUONI_INVIATI = 'yyyy-MM' del mese in cui si invia: tutto inviato (si puo anche scrivere a mano).
 */

/** Segna una parte ('email' | 'mensa') partita. Conta solo il mese scorso, gia finito: non un altro mese o quello in corso. */
function segnaBuoni_(m, parte) {
  try {
    const ora = new Date(), prec = spostaMese_(ora.getFullYear(), ora.getMonth(), -1);
    if (m.anno !== prec.anno || m.mese !== prec.mese) return;
    const p = PropertiesService.getScriptProperties(), mese = etichettaMese_(m.anno, m.mese);
    let x = leggiJson_('BUONI_PARTI');
    if (x.mese !== mese) x = { mese: mese };
    x[parte] = true;
    p.setProperty('BUONI_PARTI', JSON.stringify(x));
    if (!buoniMancanti_(ora).length) p.setProperty('BUONI_INVIATI', etichettaMese_(ora.getFullYear(), ora.getMonth()));
  } catch (err) { console.error('Buoni inviati: ' + err); }   // l'invio e gia partito: non deve sembrare fallito
}

/** Le parti del mese scorso non ancora partite: ['email', 'mensa']. L'email conta solo se c'e l'indirizzo del CD. */
function buoniMancanti_(ora) {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('BUONI_INVIATI') === etichettaMese_(ora.getFullYear(), ora.getMonth())) return [];
  const prec = spostaMese_(ora.getFullYear(), ora.getMonth(), -1), x = leggiJson_('BUONI_PARTI');
  const fatto = x.mese === etichettaMese_(prec.anno, prec.mese) ? x : {};
  return ['email', 'mensa'].filter(k => !fatto[k] && (k !== 'email' || indirizzi_('EmailCD')));
}

function leggiJson_(chiave) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(chiave) || '{}') || {}; } catch (err) { return {}; }
}

/** Blocca un mese: nomi e qualifiche diventano valori fissi (non cambiano piu se cambia Personale), foglio protetto. */
function bloccaMese_(sh) {
  if (bloccato_(sh)) return;
  ['A8:C25', 'CS8:CS40'].forEach(a => { const r = sh.getRange(a); r.setValues(r.getValues()); });
  const pr = sh.protect().setDescription(DESCR_BLOCCO);
  pr.addEditor(Session.getEffectiveUser());
  pr.removeEditors(pr.getEditors().filter(u => u.getEmail() !== Session.getEffectiveUser().getEmail()));
  if (pr.canDomainEdit()) pr.setDomainEdit(false);
}

/** Crea "Servizio <mese> <aa>" per quell'anno copiando l'ultimo mese aperto, poi lo svuota e lo prepara. */
function creaMese_(anno, mese) {
  const ss = SpreadsheetApp.getActive();
  const modelli = mesiAperti_().filter(x => !bloccato_(x.sh));
  if (!modelli.length) throw new Error('Nessun foglio Servizio da usare come modello.');
  const modello = modelli[modelli.length - 1].sh;
  const sh = modello.copyTo(ss).setName(nomeFoglio_(anno, mese));
  sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(p => p.remove());
  sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(p => p.remove());
  sh.getRange('B1').setValue(anno);
  sh.getRange('B2').setValue(mese + 1);
  sh.getRange('D8:AH40').clearContent();    // codici
  sh.getRange('B27:C40').clearContent();    // rinforzi esterni scritti a mano
  sh.getRange('D42:AH45').clearContent().clearNote();   // note del turno, avvisi, permessi brevi
  righeAvvisi_(sh);
  // i menu dei codici devono leggere le liste di QUESTO foglio (la copia punterebbe ancora al modello)
  [[8, 18], [27, 14]].forEach(([da, n]) => {
    for (let r = da; r < da + n; r++) {
      sh.getRange(r, 4, 1, 31).setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInRange(sh.getRange(r, COL_LISTE, 1, N_LISTE), true).setAllowInvalid(true).build());
    }
  });
  SpreadsheetApp.flush();
  compilaSalti_(sh);
  nascondiRigheServizio_(sh);
  // le colonne larghe vanno sui giorni di turno di QUESTO mese (la copia aveva quelle del mese modello)
  applicaDimensioni_(sh, dimensioniServizio_());
  menuQualifica_(sh);
  return sh;
}

/* ---------- dimensioni dei fogli Servizio ---------- */

/** Il valore piu frequente di un elenco (o "riserva" se vuoto). */
function piuFrequente_(v, riserva) {
  const n = {};
  v.forEach(x => { n[x] = (n[x] || 0) + 1; });
  const k = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  return k ? Number(k) : riserva;
}

/**
 * Le dimensioni scelte a mano nel mese corrente (o nel primo mese aperto): larghezza delle colonne
 * di turno, delle colonne libere e altezza delle righe del personale. { turno, libero, riga }
 */
function dimensioniServizio_() {
  const ora = new Date();
  const ref = foglioDi_(ora) || (mesiAperti_()[0] || {}).sh;
  const out = { turno: 74, libero: 28, riga: 24 };
  if (!ref) return out;
  const t = ref.getRange('D4:AH4').getDisplayValues()[0], wT = [], wL = [];
  t.forEach((x, i) => (x === 'D' || x === 'N' ? wT : wL).push(ref.getColumnWidth(4 + i)));
  const h = [];
  for (let r = 8; r <= 25; r++) if (!ref.isRowHiddenByUser(r)) h.push(ref.getRowHeight(r));
  out.turno = piuFrequente_(wT, 74); out.libero = piuFrequente_(wL, 28); out.riga = piuFrequente_(h, 24);
  return out;
}

/** Colonne larghe sui giorni di turno di questo foglio, strette negli altri; righe del personale alte uguali. */
function applicaDimensioni_(sh, dim) {
  const t = sh.getRange('D4:AH4').getDisplayValues()[0];
  let i = 0;
  while (i < t.length) {   // a gruppi di colonne uguali: meno chiamate
    const on = t[i] === 'D' || t[i] === 'N';
    let j = i;
    while (j < t.length && (t[j] === 'D' || t[j] === 'N') === on) j++;
    sh.setColumnWidths(4 + i, j - i, on ? dim.turno : dim.libero);
    sh.getRange(3, 4 + i, 4, j - i).setNumberFormat(on ? 'dd/mm' : 'd').setFontSize(on ? 10 : 8);
    i = j;
  }
  sh.setRowHeights(8, 18, dim.riga);
}

/**
 * Rinforzi esterni (righe 27-40): il menu della qualifica (CS, AUT, VIG) su ogni riga, non solo sulla prima.
 * Dalla qualifica dipende il menu dei codici dei giorni (colonne AL:CR), quindi senza qualifica il menu e vuoto.
 */
function menuQualifica_(sh) {
  const regola = SpreadsheetApp.newDataValidation().requireValueInList(['CS', 'AUT', 'VIG'], true).setAllowInvalid(false)
    .setHelpText('Qualifica del rinforzo: da qui dipendono i codici che si possono scegliere nei giorni').build();
  sh.getRange(27, 2, 14, 1).setDataValidation(regola);
}
function menuQualificaRinforzi_() {
  mesiAperti_().forEach(x => { if (!bloccato_(x.sh)) menuQualifica_(x.sh); });
}

/** Menu (e aggiornaTurnoD): stesse dimensioni del mese corrente in tutti i mesi aperti, colonne giuste per ogni mese. */
function allineaFogliServizio() {
  const dim = dimensioniServizio_();
  mesiAperti_().filter(x => !bloccato_(x.sh)).forEach(x => applicaDimensioni_(x.sh, dim));
  try { SpreadsheetApp.getActive().toast('Colonne ' + dim.turno + '/' + dim.libero + ' px, righe ' + dim.riga + ' px', 'Fogli Servizio allineati', 5); } catch (e) {}
}

/**
 * Colonna A (gruppo salto): torna alla formula che lo prende da Personale (come nei mesi creati a mano;
 * chi vuole lo cambia per quel mese dal menu). Poi SP nei giorni del proprio gruppo (righe 8-25, solo celle vuote).
 */
function compilaSalti_(sh) {
  const colA = sh.getRange('A8:A25');
  const menu = colA.getDataValidations();
  colA.clearDataValidations();
  const formule = [];
  for (let r = 8; r <= 25; r++) {
    formule.push(['=IF($C' + r + '="";"";IFERROR(INDEX(FILTER(Personale!$D$2:$D$54;Personale!$B$2:$B$54=$C' + r + ';' +
      '(Personale!$E$2:$E$54="")+(Personale!$E$2:$E$54<=EOMONTH(DATE($B$1;$B$2;1);0));' +
      '(Personale!$F$2:$F$54="")+(Personale!$F$2:$F$54>=DATE($B$1;$B$2;1)));1)&"";""))']);
  }
  colA.setFormulas(formule);
  SpreadsheetApp.flush();
  colA.setDataValidations(menu);
  const a = colA.getDisplayValues();
  const salto = sh.getRange('D6:AH6').getDisplayValues()[0];
  const griglia = sh.getRange('D8:AH25').getValues();
  let cambiato = false;
  a.forEach((g, i) => {
    if (!g[0]) return;
    salto.forEach((s, c) => { if (s === g[0] && griglia[i][c] === '') { griglia[i][c] = 'SP'; cambiato = true; } });
  });
  if (cambiato) sh.getRange('D8:AH25').setValues(griglia);
}

/**
 * File appena creato dal modello: i suoi mesi non passano da creaMese_, quindi i salti si scrivono qui.
 * Solo nei mesi ancora del tutto vuoti e non chiusi: un mese gia iniziato non si tocca.
 */
function saltiMesiVuoti_() {
  mesiAperti_().forEach(x => { if (!bloccato_(x.sh) && meseVuoto_(x.sh)) compilaSalti_(x.sh); });
}

/** Fogli Servizio in ordine di data, uno dopo l'altro, al posto del primo. */
function ordinaMesi_() {
  const ss = SpreadsheetApp.getActive();
  const aperti = mesiAperti_();
  if (!aperti.length) return;
  const attivo = ss.getActiveSheet();
  const inizio = Math.min.apply(null, aperti.map(x => x.sh.getIndex()));
  aperti.forEach((x, i) => {
    if (x.sh.getIndex() === inizio + i) return;
    ss.setActiveSheet(x.sh);
    ss.moveActiveSheet(inizio + i);
  });
  if (attivo) try { ss.setActiveSheet(attivo); } catch (e) {}
}

/**
 * Elenco dei mesi presenti (Impostazioni E12:G23) e menu del mese in Buoni Pasto (Y1) e Ferie per CT (U1).
 * E: "Dicembre 26" (si sceglie questo), F: "Dic 26" (nome breve, per le formule), G: gid (link della Home).
 * Vale anche per gli archivi (ss = file dell'archivio).
 */
function aggiornaSceltaMesi_(ss) {
  ss = ss || SpreadsheetApp.getActive();
  const lista = ss.getRangeByName('MesiAperti');
  if (!lista) return;
  const imp = lista.getSheet(), r0 = lista.getRow(), c0 = lista.getColumn(), n = lista.getNumRows();
  const tabella = imp.getRange(r0, c0, n, 3);
  const aperti = mesiAperti_(ss).slice(-n);
  intestazione_(imp.getRange(r0 - 1, c0, 1, 3).setValues([['Mesi nel file', 'Nome breve', 'gid']]));
  tabella.clearContent();
  tabella.setNumberFormat('@');   // "Dic 26" non deve diventare una data
  if (aperti.length) tabella.offset(0, 0, aperti.length, 3)
    .setValues(aperti.map(x => [sceltaMese_(x.anno, x.mese), breveMese_(x.anno, x.mese), String(x.sh.getSheetId())]));
  const voci = aperti.map(x => sceltaMese_(x.anno, x.mese));
  const regola = SpreadsheetApp.newDataValidation().requireValueInRange(lista, true).setAllowInvalid(false).build();
  // mese proposto: il corrente (negli archivi l'ultimo presente)
  const oggi = new Date();
  const corrente = ss.getRangeByName('ArchivioAnno') ? voci[voci.length - 1] : sceltaMese_(oggi.getFullYear(), oggi.getMonth());
  Object.keys(CELLE_MESE).forEach(nome => {
    const sh = ss.getSheetByName(nome);
    if (!sh) return;
    const c = sh.getRange(CELLE_MESE[nome]);
    const ora = c.getDisplayValue();
    c.setNumberFormat('@').setDataValidation(regola);
    if (voci.indexOf(ora) >= 0) return;
    // vecchio valore senza anno ("Dicembre"): prende lo stesso mese con l'anno
    const stesso = voci.filter(v => v.split(' ')[0] === ora);
    c.setValue(stesso.length === 1 ? stesso[0] : (voci.indexOf(corrente) >= 0 ? corrente : voci[0] || ''));
  });
  SpreadsheetApp.flush();
  try { nascondiGiorniFerie_(ss); nascondiRigheBuoni_(ss); nascondiRigheFerie_(ss); } catch (err) { console.error('Righe/colonne: ' + err); }
}

/* ---------- archivio dell'anno ---------- */

/** File "Turno D <anno> - archivio": lo apre, o lo crea copiando questo file senza fogli Servizio. */
function archivio_(anno) {
  const p = PropertiesService.getScriptProperties(), k = 'ARCHIVIO_' + anno;
  const id = p.getProperty(k);
  if (id) { try { return SpreadsheetApp.openById(id); } catch (err) { console.error('Archivio ' + anno + ' non trovato, lo ricreo: ' + err); } }
  const ss = SpreadsheetApp.getActive();
  const file = DriveApp.getFileById(ss.getId());
  const cartelle = file.getParents();
  const nome = nomeTurno_() + ' ' + anno + ' - archivio';
  const copia = cartelle.hasNext() ? file.makeCopy(nome, cartelle.next()) : file.makeCopy(nome);
  const arch = SpreadsheetApp.openById(copia.getId());
  mesiAperti_(arch).forEach(x => arch.deleteSheet(x.sh));
  // un anno solo: l'anno e fisso, il menu dei mesi torna a tutti i 12 mesi
  arch.getRangeByName('Anno').setValue(anno);
  arch.setNamedRange('ArchivioAnno', arch.getRangeByName('Anno'));
  const rinf = arch.getSheetByName('Rinforzi');
  if (rinf) rinf.getRange('BE1').setValue(anno);
  const st = arch.getSheetByName(FOGLIO_STORICO_RINF);
  if (st && st.getLastRow() > 1) st.getRange(2, 1, st.getLastRow() - 1, 3).clearContent();   // i mesi ci sono tutti come fogli
  p.setProperty(k, arch.getId());
  avvisaAdmin_('🗄 Creato l\'archivio <b>' + anno + '</b>: i mesi chiusi del ' + anno + ' si copiano qui da soli.\n' + arch.getUrl());
  return arch;
}

/** Copia un mese nell'archivio del suo anno, come valori fissi e protetto. Se c'era gia, lo sostituisce. */
function archiviaMese_(sh) {
  const anno = annoFoglio_(sh), mese = meseFoglio_(sh), nome = nomeFoglio_(anno, mese);
  const arch = archivio_(anno);
  unisciPersonale_(arch);
  const vecchio = foglioMese_(anno, mese, arch);
  if (vecchio) vecchio.setName(nome + ' (vecchio)');
  const copia = sh.copyTo(arch).setName(nome);
  const dati = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn());
  copia.getRange(1, 1, dati.getNumRows(), dati.getNumColumns()).setValues(dati.getValues());
  if (vecchio) arch.deleteSheet(vecchio);
  const pr = copia.protect().setDescription(DESCR_BLOCCO);
  pr.removeEditors(pr.getEditors().filter(u => u.getEmail() !== Session.getEffectiveUser().getEmail()));
  if (pr.canDomainEdit()) pr.setDomainEdit(false);
  // in ordine di mese, dove c'erano i fogli Servizio (dopo la Home)
  const prima = mesiAperti_(arch).filter(x => x.mese < mese);
  arch.setActiveSheet(copia);
  arch.moveActiveSheet(prima.length ? prima[prima.length - 1].sh.getIndex() + 1 : 2);
  aggiornaSceltaMesi_(arch);
}

/** Personale dell'archivio = Personale dell'archivio + chi c'e qui (stesso nome: vince questo file). Nessuno si perde. */
function unisciPersonale_(arch) {
  const qui = SpreadsheetApp.getActive().getSheetByName('Personale').getRange('A2:P54').getValues();
  const shA = arch.getSheetByName('Personale'), rA = shA.getRange('A2:P54');
  const la = rA.getValues().filter(r => String(r[1]).trim() !== '');
  const pos = {};
  la.forEach((r, i) => { pos[String(r[1]).trim()] = i; });
  qui.forEach(r => {
    const n = String(r[1]).trim();
    if (!n) return;
    if (n in pos) la[pos[n]] = r; else { pos[n] = la.length; la.push(r); }
  });
  const out = la.slice(0, 53);
  while (out.length < 53) out.push(new Array(16).fill(''));
  rA.setValues(out);
}

/* ---------- rinforzi dell'anno ---------- */

/** Prima di togliere un mese: i suoi rinforzi (nome, data, codice) vanno nello storico, cosi il totale dell'anno resta. */
function salvaRinforzi_(sh, anno, mese) {
  const ss = SpreadsheetApp.getActive();
  const st = storicoRinforzi_();
  const rinforzo = {};
  ss.getSheetByName('Codici').getRange('A2:F60').getValues()
    .forEach(r => { if (r[0] !== '' && r[5] === true) rinforzo[String(r[0]).trim()] = true; });
  const nomi = sh.getRange('C8:C25').getDisplayValues(), date = sh.getRange('D3:AH3').getValues()[0];
  const cod = sh.getRange('D8:AH25').getDisplayValues();
  const nuove = [];
  nomi.forEach((n, i) => cod[i].forEach((c, j) => {
    c = String(c).trim();
    if (String(n[0]).trim() && rinforzo[c] && date[j] instanceof Date) nuove.push([String(n[0]).trim(), date[j], c]);
  }));
  // toglie quelle gia salvate per questo mese (se il passo viene ripetuto) e aggiunge le nuove
  const ultima = st.getLastRow();
  const vecchie = ultima > 1 ? st.getRange(2, 1, ultima - 1, 3).getValues() : [];
  const tenute = vecchie.filter(r => r[0] !== '' && !(r[1] instanceof Date && r[1].getFullYear() === anno && r[1].getMonth() === mese));
  const tutte = tenute.concat(nuove).sort((a, b) => a[1] - b[1]);
  if (ultima > 1) st.getRange(2, 1, ultima - 1, 3).clearContent();
  if (tutte.length) st.getRange(2, 1, tutte.length, 3).setValues(tutte);
}

function storicoRinforzi_() {
  const ss = SpreadsheetApp.getActive();
  let st = ss.getSheetByName(FOGLIO_STORICO_RINF);
  if (!st) {
    st = ss.insertSheet(FOGLIO_STORICO_RINF);
    intestazione_(st.getRange('A1:C1').setValues([['Cognome e nome', 'Data', 'Codice']]));
    st.getRange('B2:B').setNumberFormat('dd/MM/yyyy');
    st.setFrozenRows(1);
    st.hideSheet();
  }
  return st;
}

/** Anno del foglio Rinforzi (BE1: anno in corso; negli archivi, l'anno dell'archivio). */
function annoRinforzi_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('Rinforzi');
  const v = sh ? Number(sh.getRange('BE1').getValue()) : 0;
  return v > 2000 ? v : new Date().getFullYear();
}

/* ---------- 1 gennaio: pulizia ---------- */

/** Toglie da Personale chi ha "Attivo al" prima del 1 gennaio (e il suo ID dalla tabella Telegram). */
function puliziaAnno_(anno) {
  const ss = SpreadsheetApp.getActive();
  const inizio = new Date(anno, 0, 1);
  const rng = ss.getSheetByName('Personale').getRange('A2:P54');
  const righe = rng.getValues();
  const via = [], tenute = [];
  righe.forEach(r => {
    if (String(r[1]).trim() === '') return;
    if (r[5] instanceof Date && r[5] < inizio) via.push(String(r[1]).trim()); else tenute.push(r);
  });
  // l'ID Telegram si toglie solo a chi esce davvero: chi ha cambiato grado ha un'altra riga attiva con lo stesso nome
  const restano = new Set(tenute.map(r => String(r[1]).trim()).filter(String));
  if (via.length) {
    while (tenute.length < righe.length) tenute.push(new Array(16).fill(''));
    rng.setValues(tenute);
    try { idRighe_().forEach(x => { if (via.indexOf(x.nome) >= 0 && !restano.has(x.nome)) idSvuota_(x.i); }); } catch (err) { console.error('Tabella Telegram: ' + err); }
  }
  // lo storico dei rinforzi tiene solo l'anno nuovo (quelli vecchi sono nell'archivio)
  const st = storicoRinforzi_(), ultima = st.getLastRow();
  if (ultima > 1) {
    const v = st.getRange(2, 1, ultima - 1, 3).getValues().filter(r => r[1] instanceof Date && r[1].getFullYear() >= anno);
    st.getRange(2, 1, ultima - 1, 3).clearContent();
    if (v.length) st.getRange(2, 1, v.length, 3).setValues(v);
  }
  avvisaAdmin_('🧹 <b>Inizio ' + anno + '</b>: Personale pulito.' +
    (via.length ? '\nTolti: ' + via.map(n => esc_(n) + (restano.has(n) ? ' (solo la riga vecchia: resta col grado nuovo)' : '')).join(', ') : '\nNessuno da togliere.'));
}

/* ---------- avvisi all'amministratore ---------- */

/**
 * Messaggio privato agli admin: chi ha la spunta nella colonna "Admin" della tabella Telegram (Impostazioni).
 * Se nessuno ha la spunta, all'ID nella proprieta ADMIN_CHAT. Mai nel canale.
 */
function avvisaAdmin_(testo) {
  console.log(testo);
  log_('Avviso', '', 'Messaggio privato agli admin', '', '', testo.replace(/<[^>]+>/g, ''));
  admin_().forEach(chat => { try { telegram_(chat, testo, false); } catch (err) { console.error('Avviso admin: ' + err); } });
}

/** ID Telegram degli admin. */
function admin_() {
  let ids = [];
  try { ids = idRighe_().filter(x => x.admin && x.id).map(x => x.id); } catch (err) {}
  const riserva = PropertiesService.getScriptProperties().getProperty('ADMIN_CHAT');
  return ids.length ? ids : riserva ? [riserva] : [];
}
function eAdmin_(id) { return admin_().indexOf(String(id)) >= 0; }
/** Come si chiama un admin nei resoconti: il nome nel foglio, se no quello di Telegram. */
function nomeAdmin_(u) { return nomeDaTelegram_(u.id) || nickTelegram_(u) || 'Un admin'; }
/** Resoconto agli altri admin (non a chi ha fatto la cosa): "<nome> ha ...". */
function avvisaAltriAdmin_(u, testoHtml) {
  admin_().filter(a => a !== String(u.id)).forEach(a => {
    try { tg_('sendMessage', { chat_id: a, parse_mode: 'HTML', text: '<b>' + esc_(nomeAdmin_(u)) + '</b> ' + testoHtml }); } catch (err) {}
  });
}

/**
 * Colonna "Admin" accanto alla tabella Telegram (Impostazioni), con le caselle da spuntare.
 * La prima volta spunta chi c'era in ADMIN_CHAT. Poi ai comandi del bot degli admin aggiunge /invia, /listone, /controllo.
 */
/** Stile delle intestazioni, uguale a Personale e Codici: rosso scuro, testo bianco in grassetto. */
function intestazione_(r) {
  return r.setBackground('#991919').setFontColor('#ffffff').setFontWeight('bold').setVerticalAlignment('middle').setWrap(true);
}
/** Titolo di una sezione di Impostazioni. */
function titoloSezione_(r) { return r.setFontWeight('bold').setFontSize(12).setFontColor('#991919'); }

function preparaAdmin_() {
  const t = tabellaId_(), col = t.offset(0, 3, t.getNumRows(), 1);
  intestazione_(t.offset(-1, 3, 1, 1).setValue('Admin (avvisi e comandi)'));
  col.setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  const v = col.getValues();
  if (!v.some(r => r[0] === true)) {
    const riserva = PropertiesService.getScriptProperties().getProperty('ADMIN_CHAT');
    const r = idRighe_().find(x => x.id && x.id === riserva);
    if (r) col.getCell(r.i + 1, 1).setValue(true);
  }
  SpreadsheetApp.flush();
  comandiAdmin_();
}

/** Nel menu dei comandi del bot, nella chat di ogni admin: anche /invia, /listone, /controllo. */
function comandiAdmin_() {
  admin_().forEach(id => tg_('setMyCommands', { scope: { type: 'chat', chat_id: Number(id) }, commands: [
    { command: 'ferie', description: 'Scegli i turni di ferie' },
    { command: 'invia', description: 'Admin: invia listone, ferie, buoni pasto o quota mensa' },
    { command: 'listone', description: 'Admin: invia ora il listone nel canale' },
    { command: 'controllo', description: 'Admin: controllo completo' },
    { command: 'prova', description: 'Admin: prova la pagina ferie (non scrive nel foglio)' },
  ] }));
}

/** Comandi degli admin in chat privata. true se il messaggio era un comando admin. */
function comandoAdmin_(m) {
  const cmd = (String(m.text || '').match(/^\/(invia|listone|controllo|prova)\b/i) || [])[1];
  if (!cmd) return false;
  const chat = m.chat.id;
  if (!eAdmin_(m.from.id)) { tg_('sendMessage', { chat_id: chat, text: 'Comando riservato agli admin.' }); return true; }
  const c = cmd.toLowerCase();
  if (c === 'invia') {
    tg_('sendMessage', Object.assign({ chat_id: chat }, schermataInvia_('menu')));
  } else if (c === 'prova') {
    // pagina ferie in prova: solo per questo admin, sempre aperta, i tocchi restano sul telefono (niente foglio, niente CT)
    const url = urlMiniApp_(m.from.id);
    if (!url) telegram_(chat, '❌ Mancano "URL app web" o "URL Mini App" in Impostazioni, oppure il tuo ID non è nella tabella Telegram.', false);
    else tg_('sendMessage', { chat_id: chat, parse_mode: 'HTML',
      text: '<b>🧪 Prova della pagina ferie</b>\nSi apre come sempre, anche a compilazione chiusa. I tocchi restano sul tuo telefono: non vanno nel foglio e non arrivano al CT. Tieni premuto un turno per vedere chi è assente.',
      reply_markup: { inline_keyboard: [[{ text: '🧪 Apri la prova', web_app: { url: url + '&prova=1' } }]] } });
  } else if (c === 'listone') {
    let esito;
    try { esito = inviaListone() ? '✅ Listone inviato nel canale.' : '❌ Non inviato: ' + (SpreadsheetApp.getActive().getRangeByName('StatoListone').getDisplayValue() || 'listone vuoto'); }
    catch (err) { esito = '❌ Non inviato: ' + err; }
    telegram_(chat, esc_(esito), false);
    avvisaAltriAdmin_(m.from, 'ha usato /listone: ' + esc_(esito.replace(/^\S+ /, '')));
  } else {
    const r = controlli_();
    scriviControllo_(r);
    // a richiesta si vede tutto, anche gli avvisi gia segnati (con il tasto per riattivarli)
    const lista = avvisiControllo_(r), stato = leggiJson_('AVVISI_STATO');
    const aperti = lista.filter(a => !avvisoFermo_(stato[a.h])).length;
    if (lista.length) inviaAvvisi_([chat], '🩺 <b>' + puntiDaGuardare_(aperti) + '</b>' +
      (lista.length > aperti ? ' · gia gestiti: ' + (lista.length - aperti) : ''), lista);
    else telegram_(chat, '🩺 Tutto a posto (' + r.length + ' controlli).', false);
  }
  return true;
}

/* =====================================================================
 * /invia (solo admin, chat privata): menu con i tasti per inviare a mano
 * il listone del prossimo turno, le ferie al CT (email), i buoni pasto al CD (email)
 * e la quota mensa nel canale. Ogni invio chiede conferma; dopo l'invio il messaggio
 * dice com'e andata, con i tasti Rinvia e Chiudi.
 * Tasti: "a|menu", "a|c|<cosa>" (conferma), "a|s|<n>|<cosa>|<mesi>" (invia),
 * "a|x" (chiudi il menu), "a|f" (togli i tasti e lascia il resoconto).
 * <n> e un numero usa e getta: un doppio tocco sullo stesso tasto non invia due volte.
 * ===================================================================== */

const INVII = {
  listone: 'Listone del prossimo turno',
  ferie: 'Ferie al CT (email)',
  buoni: 'Buoni pasto al CD (email)',
  mensa: 'Quota mensa nel canale',
};

const etichettaMeseTg_ = m => NOMI_MESI[m.mese] + ' ' + m.anno;
const codiceMese_ = m => m.anno + '-' + ('0' + (m.mese + 1)).slice(-2);
function daCodiceMese_(c) { const x = String(c).split('-'); return { anno: Number(x[0]), mese: Number(x[1]) - 1 }; }
const nonceInvio_ = () => Date.now().toString(36).slice(-6);
const tasto_ = (text, dato) => ({ text: text, callback_data: dato });

/** Il testo e i tasti di una schermata: { text, parse_mode, reply_markup }. */
function schermataInvia_(cosa) {
  const indietro = [tasto_('⬅️ Indietro', 'a|menu'), tasto_('✖️ Chiudi', 'a|x')];
  if (cosa === 'menu') {
    return { text: '<b>📤 Cosa vuoi inviare?</b>\nPrima di partire ti chiedo conferma.', parse_mode: 'HTML', reply_markup: { inline_keyboard: [
      [tasto_('📋 ' + INVII.listone, 'a|c|listone')],
      [tasto_('🏖 ' + INVII.ferie, 'a|c|ferie')],
      [tasto_('🍽 ' + INVII.buoni, 'a|c|buoni')],
      [tasto_('💶 ' + INVII.mensa, 'a|c|mensa')],
      [tasto_('✖️ Chiudi', 'a|x')],
    ] } };
  }
  const n = nonceInvio_();
  const ss = SpreadsheetApp.getActive(), oggi = new Date();
  if (cosa === 'listone') {
    SpreadsheetApp.flush();
    const anteprima = ss.getRangeByName('MessaggioTelegram').getDisplayValue().trim();
    if (!anteprima) {
      const motivo = ss.getRangeByName('StatoListone').getDisplayValue() || 'Il listone e vuoto.';
      return { text: '<b>📋 Listone</b>\n❌ Ora non c\'e niente da inviare: ' + esc_(motivo), parse_mode: 'HTML', reply_markup: { inline_keyboard: [indietro] } };
    }
    const sh = ss.getSheetByName('Listone'), d = sh.getRange('BM1').getValue(), tipo = sh.getRange('BM2').getDisplayValue();
    const quando = d instanceof Date ? GIORNI[d.getDay()] + ' ' + d.getDate() + ' ' + NOMI_MESI[d.getMonth()] + ' · ' + tipo : tipo;
    const aMano = ss.getRangeByName('DataListone').getDisplayValue() !== '';
    return { text: '<b>📋 Listone</b>\nTurno: <b>' + esc_(quando) + '</b>' + (aMano ? '\n<i>Data scelta a mano nella Home (DataListone).</i>' : '') +
      '\nVa nel canale. Lo invio?', parse_mode: 'HTML', reply_markup: { inline_keyboard: [[tasto_('✅ Invia nel canale', 'a|s|' + n + '|listone')], indietro] } };
  }
  if (cosa === 'ferie') {
    const a = emailCT_();
    if (!a) return { text: '<b>🏖 Ferie al CT</b>\n❌ Manca l\'indirizzo: scrivilo in Impostazioni, EmailCT.', parse_mode: 'HTML', reply_markup: { inline_keyboard: [indietro] } };
    const questo = { anno: oggi.getFullYear(), mese: oggi.getMonth() };
    const d2 = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 1), prossimo = { anno: d2.getFullYear(), mese: d2.getMonth() };
    const righe = [];
    if (foglioDi_(d2)) {
      righe.push([tasto_('✅ ' + NOMI_MESI[questo.mese] + ' e ' + NOMI_MESI[prossimo.mese], 'a|s|' + n + '|ferie|' + codiceMese_(questo) + ',' + codiceMese_(prossimo))]);
      righe.push([tasto_('Solo ' + etichettaMeseTg_(prossimo), 'a|s|' + n + '|ferie|' + codiceMese_(prossimo)),
                  tasto_('Solo ' + etichettaMeseTg_(questo), 'a|s|' + n + '|ferie|' + codiceMese_(questo))]);
    } else righe.push([tasto_('✅ ' + etichettaMeseTg_(questo), 'a|s|' + n + '|ferie|' + codiceMese_(questo))]);
    righe.push(indietro);
    return { text: '<b>🏖 Ferie al CT</b>\nEmail con il PDF del programma ferie a:\n<code>' + esc_(a.replace(/,/g, ', ')) + '</code>\nQuali mesi?', parse_mode: 'HTML', reply_markup: { inline_keyboard: righe } };
  }
  if (cosa === 'buoni' || cosa === 'mensa') {
    const scorso = meseScorsoNelFile_(), questo = { anno: oggi.getFullYear(), mese: oggi.getMonth() };
    const mesi = codiceMese_(scorso) === codiceMese_(questo) ? [scorso] : [scorso, questo];
    let testa;
    if (cosa === 'buoni') {
      const a = indirizzi_('EmailCD');
      if (!a) return { text: '<b>🍽 Buoni pasto al CD</b>\n❌ Manca l\'indirizzo: scrivilo in Impostazioni, EmailCD.', parse_mode: 'HTML', reply_markup: { inline_keyboard: [indietro] } };
      testa = '<b>🍽 Buoni pasto al CD</b>\nEmail con il PDF firmato della tabella buoni pasto a:\n<code>' + esc_(a.replace(/,/g, ', ')) + '</code>';
    } else testa = '<b>💶 Quota mensa nel canale</b>\nImmagine della tabella con la quota di ognuno e il totale, nel canale.';
    return { text: testa + '\nQuale mese?', parse_mode: 'HTML', reply_markup: { inline_keyboard: [
      mesi.map((m, i) => tasto_((i ? '' : '✅ ') + etichettaMeseTg_(m) + (i ? ' (in corso)' : ''), 'a|s|' + n + '|' + cosa + '|' + codiceMese_(m))),
      indietro] } };
  }
  return schermataInvia_('menu');
}

/** Esegue l'invio. Restituisce { ok, testo } con il resoconto (HTML). */
function eseguiInvio_(cosa, mesi) {
  const ora = () => Utilities.formatDate(new Date(), TZ, 'HH:mm');
  const nomi = mesi.map(etichettaMeseTg_).join(' e ');
  const email = (a, invia) => {
    const prima = MailApp.getRemainingDailyQuota();
    invia();   // MailApp si ferma con un errore se Gmail non accetta l'email
    const dopo = MailApp.getRemainingDailyQuota();
    return '✅ <b>Email inviata</b> alle ' + ora() + ' a\n<code>' + esc_(a.replace(/,/g, ', ')) + '</code>\n' +
      '<i>Gmail l\'ha presa in carico' + (dopo < prima ? '' : ' (quota invariata: controlla in Posta inviata)') +
      '. Invii email rimasti oggi: ' + dopo + '. Se l\'indirizzo non esiste, la risposta di errore arriva nella casella Gmail del turno.</i>';
  };
  if (cosa === 'listone') {
    if (!inviaListone()) return { ok: false, testo: '❌ Listone non inviato: ' + esc_(SpreadsheetApp.getActive().getRangeByName('StatoListone').getDisplayValue() || 'listone vuoto') };
    return { ok: true, testo: '✅ <b>Listone inviato nel canale</b> alle ' + ora() + '.' };
  }
  if (cosa === 'ferie') {
    const a = emailCT_();
    if (!a) return { ok: false, testo: '❌ Manca l\'indirizzo EmailCT in Impostazioni.' };
    const t = email(a, () => inviaFerie_(mesi, 'invio dal bot', true, false));
    log_('Invio', 'OK', 'Ferie al CT per email', '', '', nomi + ' · ' + a);
    return { ok: true, testo: '<b>🏖 Ferie ' + esc_(nomi) + '</b>\n' + t };
  }
  if (cosa === 'buoni') {
    const a = indirizzi_('EmailCD');
    if (!a) return { ok: false, testo: '❌ Manca l\'indirizzo EmailCD in Impostazioni.' };
    const t = email(a, () => inviaBuoni_(mesi[0], true, false));
    log_('Invio', 'OK', 'Buoni pasto al CD per email', '', '', nomi + ' · ' + a);
    return { ok: true, testo: '<b>🍽 Buoni pasto ' + esc_(nomi) + '</b>\n' + t };
  }
  if (cosa === 'mensa') {
    if (!inviaBuoni_(mesi[0], false, true).mensa) {
      log_('Invio', 'ERRORE', 'Quota mensa nel canale', '', '', nomi + ' · Telegram ha rifiutato il messaggio');
      return { ok: false, testo: '❌ <b>Quota mensa ' + esc_(nomi) + ': non inviata</b>\nTelegram ha rifiutato il messaggio. Riprova tra qualche minuto.' };
    }
    log_('Invio', 'OK', 'Quota mensa nel canale', '', '', nomi);
    return { ok: true, testo: '✅ <b>Quota mensa ' + esc_(nomi) + '</b> inviata nel canale alle ' + ora() + '.' };
  }
  return { ok: false, testo: 'Invio sconosciuto.' };
}

/** Tocco su un tasto del menu /invia. */
function tastoInvia_(q) {
  const risposta = t => tg_('answerCallbackQuery', { callback_query_id: q.id, text: t || '' });
  if (!q.message || q.message.chat.type !== 'private') return risposta();
  if (!eAdmin_(q.from.id)) return risposta('Riservato agli admin.');
  const chat = q.message.chat.id, id = q.message.message_id;
  const mostra = s => tg_('editMessageText', Object.assign({ chat_id: chat, message_id: id }, s));
  const p = String(q.data).split('|');
  if (p[1] === 'menu') { risposta(); return mostra(schermataInvia_('menu')); }
  if (p[1] === 'x') { risposta(); return tg_('editMessageText', { chat_id: chat, message_id: id, text: 'Menu invii chiuso. Scrivi /invia per riaprirlo.' }); }
  if (p[1] === 'f') { risposta(); return tg_('editMessageReplyMarkup', { chat_id: chat, message_id: id, reply_markup: { inline_keyboard: [] } }); }
  if (p[1] === 'c') { risposta(); return mostra(schermataInvia_(p[2])); }
  if (p[1] !== 's' || !INVII[p[3]]) return risposta();
  // un tasto vale una volta sola: un doppio tocco (o Telegram che ripete) non invia due volte
  const cache = CacheService.getScriptCache(), chiave = 'invio|' + chat + '|' + id + '|' + p[2];
  if (cache.get(chiave)) return risposta('Gia fatto.');
  cache.put(chiave, '1', 21600);
  const cosa = p[3], mesi = p[4] ? p[4].split(',').map(daCodiceMese_) : [];
  risposta('Invio in corso…');
  mostra({ text: '⏳ <b>' + esc_(INVII[cosa]) + '</b>' + (mesi.length ? ' · ' + esc_(mesi.map(etichettaMeseTg_).join(' e ')) : '') +
    '\nInvio in corso, puo volerci fino a un minuto…', parse_mode: 'HTML', reply_markup: { inline_keyboard: [] } });
  // l'invio puo durare un minuto: il bot intanto deve poter rispondere agli altri (lock dello script lasciato),
  // ma i lavori programmati che cambiano gli stessi fogli aspettano (lock del documento)
  if (BOT_LOCK_) try { BOT_LOCK_.releaseLock(); } catch (err) {}
  const lockFoglio = LockService.getDocumentLock();
  let esito;
  if (!lockFoglio.tryLock(60000)) esito = { ok: false, testo: '❌ <b>' + esc_(INVII[cosa]) + ': non inviato</b>\nUn lavoro programmato sta usando il foglio. Riprova tra un minuto.' };
  else try { esito = eseguiInvio_(cosa, mesi); }
  catch (err) {
    esito = { ok: false, testo: '❌ <b>' + esc_(INVII[cosa]) + ': non inviato</b>\n' + esc_(String(err).slice(0, 400)) };
    log_('Invio', 'ERRORE', INVII[cosa], '', '', String(err));
  } finally { lockFoglio.releaseLock(); }
  avvisaAltriAdmin_(q.from, 'ha usato /invia (' + esc_(INVII[cosa]) + (mesi.length ? ', ' + esc_(mesi.map(etichettaMeseTg_).join(' e ')) : '') + '):\n' + esito.testo);
  const n = nonceInvio_(), ancora = 'a|s|' + n + '|' + cosa + (p[4] ? '|' + p[4] : '');
  mostra({ text: esito.testo, parse_mode: 'HTML', reply_markup: { inline_keyboard: [
    [tasto_(esito.ok ? '🔁 Rinvia' : '🔁 Riprova', ancora), tasto_('📤 Altro invio', 'a|menu')],
    [tasto_('✖️ Chiudi', 'a|f')]] } });
}

/* =====================================================================
 * CONVERSIONE (una volta sola): il file "Turno D 2026" diventa il file continuo "Turno D".
 * Si puo rilanciare se si ferma per il limite di tempo: riparte da dove serve.
 * ===================================================================== */
function convertiInFileContinuo() {
  const ss = SpreadsheetApp.getActive(), p = PropertiesService.getScriptProperties();
  const annoFile = Number(ss.getRangeByName('Anno').getValue()) || new Date().getFullYear();

  // copia di sicurezza, una volta sola, prima di toccare qualcosa
  if (!p.getProperty('BACKUP_CONVERSIONE')) {
    const f = DriveApp.getFileById(ss.getId()), cartelle = f.getParents();
    const nomeB = ss.getName() + ' - backup prima del file continuo';
    const b = cartelle.hasNext() ? f.makeCopy(nomeB, cartelle.next()) : f.makeCopy(nomeB);
    p.setProperty('BACKUP_CONVERSIONE', b.getId());
  }
  // avvisi del cambio mese e dell'archivio: in privato a te (il primo ID noto di Ferie.gs), se non e gia impostato
  if (!p.getProperty('ADMIN_CHAT') && typeof ID_INIZIALI !== 'undefined' && ID_INIZIALI.length) p.setProperty('ADMIN_CHAT', ID_INIZIALI[0][1]);

  // celle di appoggio: devono essere libere (o gia nostre)
  const libera = (foglio, a, atteso) => {
    const c = ss.getSheetByName(foglio).getRange(a), f = c.getFormula(), v = c.getDisplayValue();
    if ((f || v) && f !== atteso) throw new Error('La cella ' + foglio + '!' + a + ' non e libera (' + (f || v) + '). Dimmi quale cella usare.');
    return c;
  };
  const AIUTI = {
    home: ['Home', 'O4', '=IFERROR(INDIRECT($O$3&"B1");YEAR(TODAY()))'],
    buoni: ['Buoni Pasto', 'CI2', '=IFERROR(INDIRECT("\'Servizio "&MeseBuoni&"\'!B1");YEAR(TODAY()))'],
    ferie: ['Ferie per CT', 'BQ2', '=IFERROR(INDIRECT("\'Servizio "&MeseFerie&"\'!B1");YEAR(TODAY()))'],
    rinf: ['Rinforzi', 'BE1', '=YEAR(TODAY())'],
  };
  Object.keys(AIUTI).forEach(k => libera(AIUTI[k][0], AIUTI[k][1], AIUTI[k][2]));
  const imp = ss.getSheetByName('Impostazioni');
  if (!ss.getRangeByName('MesiAperti')) {
    const r = imp.getRange('E11:E23');
    if (r.getDisplayValues().some(x => x[0] !== '')) throw new Error('Impostazioni E11:E23 non e vuoto: serve per l\'elenco dei mesi presenti.');
    intestazione_(imp.getRange('E11').setValue('Mesi nel file'));
    ss.setNamedRange('MesiAperti', imp.getRange('E12:E23'));
  }

  // 1. ogni foglio Servizio prende il suo anno in B1, e le sue formule usano B1 invece di Anno
  mesiAperti_().forEach(x => {
    if (!(Number(x.sh.getRange('B1').getValue()) > 2000)) {
      x.sh.getRange('B1').setValue(annoFile).setNote('Anno di questo foglio (lo scrive lo script quando crea il mese).');
      x.sh.getRange('A1').setValue('Anno');
    }
    sostituisciAnno_(x.sh, '$B$1', []);
  });

  // 2. Home: mese del prossimo turno senza controllo dell'anno; l'anno viene dal foglio del mese
  const home = ss.getSheetByName('Home');
  home.getRange('O1').setFormula('=IF(ISNUMBER(Listone!BM1);MONTH(Listone!BM1);MONTH(TODAY()))');
  home.getRange('O4').setFormula(AIUTI.home[2]);
  sostituisciAnno_(home, '$O$4', ['O1', 'O4']);

  // 3. Buoni Pasto e Ferie per CT: l'anno e quello del mese scelto
  ss.getSheetByName('Buoni Pasto').getRange('CI2').setFormula(AIUTI.buoni[2]);
  sostituisciAnno_(ss.getSheetByName('Buoni Pasto'), '$CI$2', ['CI2']);
  ss.getSheetByName('Ferie per CT').getRange('BQ2').setFormula(AIUTI.ferie[2]);
  sostituisciAnno_(ss.getSheetByName('Ferie per CT'), '$BQ$2', ['BQ2']);

  // 4. Rinforzi: anno in corso, mesi presenti + storico dei mesi gia tolti
  storicoRinforzi_();
  const rinf = ss.getSheetByName('Rinforzi');
  rinf.getRange('BE1').setFormula(AIUTI.rinf[2]);
  sostituisciAnno_(rinf, '$BE$1', ['BE1']);
  rinf.getRange('BA4').setFormula('=ARRAYFORMULA(LET(yr;$BE$1;R;FILTER(CodCodice;CodRinforzo=TRUE);' +
    'f;LAMBDA(s;IFERROR(LET(sv;"\'Servizio "&s&"\'!";n;INDIRECT(sv&"C8:C25");c;INDIRECT(sv&"D8:AH25");d;INDIRECT(sv&"D3:AH3");' +
    'ok;(n<>"")*(c<>"")*ISNUMBER(MATCH(c;R;0))*(IFERROR(YEAR(d);0)=yr);' +
    'HSTACK(TOCOL(IF(ok;n;NA());2);TOCOL(IF(ok;d;NA());2);TOCOL(IF(ok;c;NA());2)));HSTACK("";"";"")));' +
    'st;IFERROR(FILTER(\'' + FOGLIO_STORICO_RINF + '\'!A2:C;IFERROR(YEAR(\'' + FOGLIO_STORICO_RINF + '\'!B2:B);0)=yr);HSTACK("";"";""));' +
    'REDUCE(VSTACK(HSTACK("";"";"");st);Mesi;LAMBDA(a;s;VSTACK(a;f(s))))))');

  // 5. Listone: il foglio del giorno scelto deve esserci ed essere dell'anno giusto
  const lis = ss.getSheetByName('Listone');
  lis.getRange('BM3').setFormula('=IF(BM1="";"";LET(s;"\'Servizio "&INDEX(Mesi;MONTH(BM1))&"\'!";IF(IFERROR(INDIRECT(s&"B1");0)=YEAR(BM1);s;"")))');
  lis.getRange('BM5').setFormula('=IF(BM1="";"";IF(BM3="";"Il turno del "&TEXT(BM1;"dd/mm/yyyy")&" non è nei mesi del file (mese scorso, mese corrente e 5 mesi avanti).";' +
    'IF(BM4="";"Il "&TEXT(BM1;"dd/mm/yyyy")&" il turno "&Turno&" non è in servizio: scegli un giorno di turno nella Home (Data listone).";"")))');
  sostituisciAnno_(lis, 'YEAR($BM$1)', ['BM3', 'BM5']);   // il resto del Listone: l'anno del turno mostrato

  // 6. Anno in Impostazioni: ora e solo l'anno in corso (per le formule rimaste)
  imp.getRange('B4').setFormula('=YEAR(TODAY())');
  imp.getRange('C4').setValue('Anno in corso (automatico). Ogni foglio Servizio ha il suo anno in B1.');

  // 7. stato degli invii, prima di togliere mesi (cosi non partono messaggi "aggiornato" finti)
  if (!p.getProperty('IMPRONTA_FERIE_L')) p.setProperty('IMPRONTA_FERIE_L', JSON.stringify(improntaFerie_()));
  const vecchiRinf = p.getProperty('ELENCO_RINFORZI');
  if (vecchiRinf && !p.getProperty('ELENCO_RINFORZI_' + annoFile)) p.setProperty('ELENCO_RINFORZI_' + annoFile, vecchiRinf);

  // 8. i mesi: archivio dei mesi passati, mesi nuovi fino a 5 avanti
  SpreadsheetApp.flush();
  aggiornaMesi_(new Date(), false);
  SpreadsheetApp.flush();
  p.setProperty('IMPRONTA_FERIE_L', JSON.stringify(improntaFerie_()));
  p.setProperty('ELENCO_RINFORZI_' + new Date().getFullYear(), JSON.stringify(elencoRinforzi_()));

  // 9. nomi dei fogli con l'anno e formule che li cercano
  rinominaFogli_(ss);

  // 10. il file non e piu di un anno solo
  if (/^Turno D \d{4}$/.test(ss.getName())) ss.rename('Turno D');
  p.setProperty('FILE_CONTINUO', '1');
  try { ss.toast('Fatto: ora il file e continuo. Controlla i fogli Servizio e l\'archivio.', nomeTurno_(), 15); } catch (e) {}
}

/** Nelle formule del foglio sostituisce il nome Anno (fuori dalle virgolette) con "con". Salta le celle in "salta". */
function sostituisciAnno_(sh, con, salta) {
  const rng = sh.getDataRange(), f = rng.getFormulas();
  const no = {};
  salta.forEach(a => { const c = sh.getRange(a); no[c.getRow() + ',' + c.getColumn()] = true; });
  const cambi = [];
  f.forEach((riga, i) => riga.forEach((x, j) => {
    if (!x || x.indexOf('Anno') < 0 || no[(i + 1) + ',' + (j + 1)]) return;
    const parti = x.split('"');
    for (let k = 0; k < parti.length; k += 2) parti[k] = parti[k].replace(/(^|[^A-Za-z0-9_.!$])Anno(?![A-Za-z0-9_])/g, (x, prima) => prima + con);
    const nuova = parti.join('"');
    if (nuova !== x) cambi.push([sh.getRange(i + 1, j + 1), nuova]);
  }));
  // le celle con un menu rigido (es. colonna A, gruppo salto: D1-D8) rifiutano una formula che da vuoto:
  // si toglie il menu, si scrive la formula, poi si rimette il menu com'era
  const menu = cambi.map(([c]) => c.getDataValidation());
  cambi.forEach(([c], k) => { if (menu[k]) c.clearDataValidations(); });
  cambi.forEach(([c, nuova]) => c.setFormula(nuova));
  if (menu.some(Boolean)) {
    SpreadsheetApp.flush();
    cambi.forEach(([c], k) => { if (menu[k]) c.setDataValidation(menu[k]); });
  }
}

/* =====================================================================
 * NOMI DEI FOGLI CON L'ANNO ("Servizio Gen 27") - si puo rieseguire quando si vuole.
 * Rinomina i fogli Servizio del file e degli archivi e aggiorna le formule che li cercano.
 * ===================================================================== */
function rinominaFogli_(ss) {
  ss = ss || SpreadsheetApp.getActive();
  mesiAperti_(ss).forEach(x => {
    const nome = nomeFoglio_(x.anno, x.mese);
    if (x.sh.getName() !== nome) x.sh.setName(nome);
  });
  formuleNomiFogli_(ss);
  aggiornaSceltaMesi_(ss);
}

/** Le formule che costruiscono il nome di un foglio Servizio. Ogni passo controlla se e gia fatto. */
function formuleNomiFogli_(ss) {
  const F = "Impostazioni!$F$12:$F$23", G = "Impostazioni!$G$12:$G$23";
  const metti = (foglio, a, formula) => {
    const sh = ss.getSheetByName(foglio);
    if (sh && sh.getRange(a).getFormula() !== formula) sh.getRange(a).setFormula(formula);
  };
  /** Sostituisce un pezzo di testo nelle formule di un foglio (solo dove c'e). */
  const sostituisci = (foglio, da, a) => {
    const sh = ss.getSheetByName(foglio);
    if (!sh) return;
    const rng = sh.getDataRange(), f = rng.getFormulas();
    f.forEach((riga, i) => riga.forEach((x, j) => {
      if (x && x.indexOf(da) >= 0) sh.getRange(i + 1, j + 1).setFormula(x.split(da).join(a));
    }));
  };

  // Buoni Pasto e Ferie per CT: il mese scelto ("Dicembre 26") -> nome breve ("Dic 26") del foglio
  metti('Buoni Pasto', 'CI1', '=IFERROR(INDEX(' + F + ';MATCH($Y$1;MesiAperti;0));"")');
  metti('Ferie per CT', 'BQ1', '=IFERROR(INDEX(' + F + ';MATCH($U$1;MesiAperti;0));"")');
  sostituisci('Buoni Pasto', 'MATCH(MeseBuoni;Mesi;0)', 'MATCH(LEFT(MeseBuoni;3);Mesi;0)');
  sostituisci('Ferie per CT', 'MATCH(MeseFerie;Mesi;0)', 'MATCH(LEFT(MeseFerie;3);Mesi;0)');
  [['Buoni Pasto', 'CI2'], ['Ferie per CT', 'BQ2']].forEach(([n, a]) => { const sh = ss.getSheetByName(n); if (sh) sh.getRange(a).setNumberFormat('0'); });

  // Home: foglio del mese del prossimo turno, con l'anno; link ai 7 mesi presenti
  metti('Home', 'O5', '=INDEX(Mesi;$O$1)&" "&TEXT(MOD(IF(ISNUMBER(Listone!BM1);YEAR(Listone!BM1);YEAR(TODAY()));100);"00")');
  metti('Home', 'O3', '="\'Servizio "&$O$5&"\'!"');
  metti('Home', 'B28', '=IFERROR(HYPERLINK("#gid="&INDEX(' + G + ';MATCH($O$5;' + F + ';0));"→  Servizio "&$O$5);"→  Servizio "&$O$5)');
  const home = ss.getSheetByName('Home');
  if (home) {
    const link = [];
    for (let k = 1; k <= 12; k++) link.push(k <= MESI_PRIMA + 1 + MESI_DOPO
      ? '=IFERROR(IF(INDEX(' + F + ';' + k + ')="";"";HYPERLINK("#gid="&INDEX(' + G + ';' + k + ');INDEX(' + F + ';' + k + ')));"")' : '');
    const r = home.getRange('B24:M24');
    if (r.getFormulas()[0].join('|') !== link.join('|')) { r.clearContent(); r.setFormulas([link]); }
  }

  // Listone: il foglio del giorno scelto, con l'anno
  metti('Listone', 'BM3', '=IF(BM1="";"";LET(s;"\'Servizio "&INDEX(Mesi;MONTH(BM1))&" "&TEXT(MOD(YEAR(BM1);100);"00")&"\'!";IF(IFERROR(INDIRECT(s&"B1");0)=YEAR(BM1);s;"")))');

  // Rinforzi: i fogli presenti (nome breve da Impostazioni F) invece dei 12 mesi
  sostituisci('Rinforzi', ';Mesi;LAMBDA(a;s;', ';FILTER(' + F + ';' + F + '<>"");LAMBDA(a;s;');
  // i mesi senza rinforzi davano righe #REF! in fondo: errori -> vuoto
  const rinf = ss.getSheetByName('Rinforzi');
  if (rinf) {
    const f = rinf.getRange('BA4').getFormula(), coda = ';LAMBDA(a;s;VSTACK(a;f(s))))))';
    if (f.indexOf('IFERROR(REDUCE(') < 0 && f.slice(-coda.length) === coda)
      rinf.getRange('BA4').setFormula(f.replace('REDUCE(VSTACK(', 'IFERROR(REDUCE(VSTACK(').slice(0, -2) + ';"")))');   // IFERROR, poi LET e ARRAYFORMULA
  }
}

/** Rinomina e aggiorna anche gli archivi gia creati (proprieta ARCHIVIO_<anno>). */
function rinominaArchivi_() {
  const p = PropertiesService.getScriptProperties().getProperties();
  Object.keys(p).filter(k => /^ARCHIVIO_\d{4}$/.test(k)).forEach(k => {
    try { rinominaFogli_(SpreadsheetApp.openById(p[k])); }
    catch (err) { console.error('Archivio ' + k + ': ' + err); }
  });
}

/* =====================================================================
 * DOPO OGNI AGGIORNAMENTO DEL CODICE: esegui "aggiornaTurnoD" (una volta). Fa tutto in ordine:
 * nomi dei fogli con l'anno (anche negli archivi), mesi, trigger, webhook del bot, controllo completo.
 * Si puo rieseguire quando si vuole: non manda messaggi nel canale.
 * ===================================================================== */
function aggiornaTurnoD() {
  const ss = SpreadsheetApp.getActive(), p = PropertiesService.getScriptProperties();
  foglioLog_();   // "Registro ferie" diventa "Log"
  // firma dei buoni pasto: dal codice alle Proprieta script (il codice va su GitHub). SalvaFirma.gs si usa una volta sola.
  if (typeof FIRMA_PNG !== 'undefined' && FIRMA_PNG && !p.getProperty('FIRMA_PNG')) p.setProperty('FIRMA_PNG', FIRMA_PNG);
  rigaMiniApp_();   // riga "URL Mini App" in Impostazioni (pagina ferie su Cloudflare)
  rinominaFogli_(ss);
  rinominaArchivi_();
  aggiornaMesi_(new Date(), false);
  try { saltiMesiVuoti_(); } catch (err) { console.error('Salti: ' + err); }   // file nuovo: i mesi gia nel modello
  try { allineaFogliServizio(); } catch (err) { console.error('Dimensioni: ' + err); }
  try { righeAvvisiTutti_(); } catch (err) { console.error('Avvisi: ' + err); }   // righe 43-45: avvisi e permessi brevi
  try { menuQualificaRinforzi_(); } catch (err) { console.error('Qualifica rinforzi: ' + err); }
  // punto di partenza dei controlli di fine turno: le ferie di adesso (cosi il primo fine turno vede le L messe da qui in poi)
  try { if (!p.getProperty('IMPRONTA_FERIE_L')) p.setProperty('IMPRONTA_FERIE_L', JSON.stringify(improntaFerie_())); } catch (err) { console.error('Impronta ferie: ' + err); }
  p.setProperty('GIORNO_UNO', Utilities.formatDate(new Date(), TZ, 'yyyy-MM'));
  // il turno appena finito (se c'e) l'ha gia gestito la versione di prima: niente doppioni nel canale
  const fin = turnoFinito_(new Date());
  if (fin && !p.getProperty('FINE_TURNO')) p.setProperty('FINE_TURNO', fin.chiave);
  installaTrigger();
  if (/\/exec$/.test(regole_().url)) impostaWebhook();
  preparaAdmin_();
  menuPerTutti_();   // bottone "Ferie" di ognuno con l'indirizzo giusto
  verificaTutto();
}

/** Errore di Apps Script nella pagina di Google (testo visibile, non il codice JavaScript di Google), o null. */
function erroreScript_(html) {
  const testo = String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const m = /(SyntaxError|ReferenceError|TypeError|Script function not found|Funzione script non trovata|has already been declared)[^.]{0,160}/i.exec(testo);
  return m ? m[0].trim() : null;
}

/* =====================================================================
 * CONTROLLO COMPLETO
 * verificaTutto (menu): scrive il risultato nel foglio "Log" (tipo "Controllo").
 * controlloSalute_ (ogni giorno alle 7, dal controllo orario): stesso controllo; se qualcosa non va
 * avvisa gli admin in privato su Telegram, con i tasti Fatto e Rimanda per ogni avviso.
 * ===================================================================== */
function verificaTutto() {
  const r = controlli_();
  scriviControllo_(r);
  const male = r.filter(x => x[0] !== 'OK').length;
  try { SpreadsheetApp.getActive().toast(male ? male + ' punti da guardare: vedi il foglio "Log".' : 'Tutto a posto.', 'Controllo completo', 10); } catch (e) {}
  return r;
}

function controlloSalute_() {
  const ora = new Date();
  if (Number(Utilities.formatDate(ora, TZ, 'H')) < 7) return;
  const p = PropertiesService.getScriptProperties(), oggi = Utilities.formatDate(ora, TZ, 'yyyy-MM-dd');
  if (p.getProperty('SALUTE_GIORNO') === oggi) return;
  p.setProperty('SALUTE_GIORNO', oggi);
  const r = controlli_();
  scriviControllo_(r, true);
  const tutti = avvisiControllo_(r);
  let stato = {};
  conLockBot_(() => {
    // un problema sparito (o un rinvio scaduto) si dimentica: se torna, si avvisa di nuovo
    stato = leggiJson_('AVVISI_STATO');
    Object.keys(stato).forEach(h => { if (!avvisoFermo_(stato[h]) || !tutti.some(a => a.h === h)) delete stato[h]; });
    p.setProperty('AVVISI_STATO', JSON.stringify(stato));
  });
  const lista = tutti.filter(a => !stato[a.h]);
  if (!lista.length) return;
  const testa = '🩺 <b>Controllo del ' + nomeTurno_() + '</b>: ' + puntiDaGuardare_(lista.length);
  log_('Avviso', '', 'Messaggio privato agli admin', '', '', (testa + '\n' + testoAvvisi_(lista, {})).replace(/<[^>]+>/g, ''));
  inviaAvvisi_(admin_(), testa, lista);
}

/* ---------- avvisi del controllo: tasti Fatto e Rimanda (solo admin, chat privata) ----------
 * ⚠️ Fatto: non torna finche il problema resta lo stesso. Rimanda: torna dopo RINVIO_GIORNI.
 * ❌ non si spegne per sempre: Fatto vale fino al controllo di domattina, Rimanda come sopra.
 * Se il problema cambia o sparisce e poi torna, l'avviso riparte.
 * Tasti: "c|f|<E o A>|<numero>|<impronta>" (fatto), "c|r|..." (rimanda), "c|u|..." (riattiva).
 * AVVISI_STATO = { impronta: { s: 'f' | 'r', fino: 'yyyy-MM-dd' o '', chi } }
 * AVVISI_MSG = gli ultimi messaggi mandati, per aggiornare i tasti anche agli altri admin.
 */
const RINVIO_GIORNI = 3;
const AVVISI_MAX = 10;   // avvisi in un messaggio: gli altri sono nel Log

const puntiDaGuardare_ = n => n + (n === 1 ? ' punto da guardare' : ' punti da guardare');

/** Gli avvisi di un controllo: [{ e: 'E' | 'A', cosa, dett, h: impronta }]. */
function avvisiControllo_(r) {
  return r.filter(x => x[0] === 'ERRORE' || x[0] === 'ATTENZIONE').map(x => {
    // di norma l'impronta ignora i numeri (ore, date, conteggi), che cambiano anche se il problema e lo stesso
    const chiave = x[0] + '|' + x[1] + '|' + (x[3] || String(x[2]).replace(/\d+/g, ''));
    const h = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, chiave, Utilities.Charset.UTF_8)
      .slice(0, 6).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
    return { e: x[0] === 'ERRORE' ? 'E' : 'A', cosa: x[1], dett: String(x[2]), h: h };
  });
}

/** Vero se l'avviso e segnato fatto o rimandato, e il rinvio non e scaduto. */
function avvisoFermo_(s) { return !!s && (!s.fino || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd') < s.fino); }
const giornoBreve_ = d => d.slice(8, 10) + '/' + d.slice(5, 7);
function statoAvviso_(s) { return (s.s === 'f' ? 'Fatto' : 'Rimandato al ' + giornoBreve_(s.fino)) + (s.chi ? ' · ' + s.chi : ''); }

function testoAvvisi_(lista, stato) {
  return lista.slice(0, AVVISI_MAX).map((a, i) => (lista.length > 1 ? (i + 1) + '. ' : '') + (a.e === 'E' ? '❌ ' : '⚠️ ') +
    '<b>' + esc_(a.cosa) + '</b>: ' + esc_(a.dett.slice(0, 300)) +
    (avvisoFermo_(stato[a.h]) ? ' <i>(' + esc_(statoAvviso_(stato[a.h])) + ')</i>' : '')).join('\n') +
    (lista.length > AVVISI_MAX ? '\n… e altri ' + (lista.length - AVVISI_MAX) + ': vedi il foglio Log.' : '');
}

/** I tasti di un messaggio. voci: [[E o A, numero nel messaggio (0 se e uno solo), impronta]]. */
function tastiAvvisi_(voci, stato) {
  return { inline_keyboard: voci.map(v => {
    const coda = '|' + v.join('|'), n = Number(v[1]) ? v[1] + '. ' : '', s = stato[v[2]];
    return avvisoFermo_(s) ? [tasto_('↩️ ' + n + statoAvviso_(s) + ' · riattiva', 'c|u' + coda)]
      : [tasto_('✅ ' + n + 'Fatto', 'c|f' + coda), tasto_('⏰ ' + n + 'Rimanda ' + RINVIO_GIORNI + ' giorni', 'c|r' + coda)];
  }) };
}

/** Manda gli avvisi con i tasti a ogni chat (senza webhook i tasti non rispondono: solo il testo). */
function inviaAvvisi_(chat, testa, lista) {
  const stato = leggiJson_('AVVISI_STATO'), voci = lista.slice(0, AVVISI_MAX).map((a, i) => [a.e, lista.length > 1 ? i + 1 : 0, a.h]);
  const dati = { parse_mode: 'HTML', text: testa + '\n' + testoAvvisi_(lista, stato), link_preview_options: { is_disabled: true } };
  if (webhookAttivo_()) dati.reply_markup = tastiAvvisi_(voci, stato);
  const msg = [];
  chat.forEach(c => {
    try { const x = tg_('sendMessage', Object.assign({ chat_id: c }, dati)); if (x.ok) msg.push([String(c), x.result.message_id]); }
    catch (err) { console.error('Avviso admin: ' + err); }
  });
  if (!dati.reply_markup || !msg.length) return;
  conLockBot_(() => {
    const giri = leggiJson_('AVVISI_MSG').giri || [];
    giri.push({ voci: voci, msg: msg });
    PropertiesService.getScriptProperties().setProperty('AVVISI_MSG', JSON.stringify({ giri: giri.slice(-5) }));
  });
}

/** Tocco su Fatto, Rimanda o Riattiva. */
function tastoControllo_(q) {
  const risposta = t => tg_('answerCallbackQuery', { callback_query_id: q.id, text: t || '' });
  if (!q.message || q.message.chat.type !== 'private') return risposta();
  if (!eAdmin_(q.from.id)) return risposta('Riservato agli admin.');
  const d = String(q.data).split('|'), azione = d[1], errore = d[2] === 'E', n = Number(d[3]), h = d[4];
  if (!/^[fru]$/.test(azione) || !/^[0-9a-f]{12}$/.test(h || '')) return risposta();
  const ora = new Date();
  const fra = g => Utilities.formatDate(new Date(ora.getFullYear(), ora.getMonth(), ora.getDate() + g, 12), TZ, 'yyyy-MM-dd');
  const stato = leggiJson_('AVVISI_STATO'), chi = String(nomeAdmin_(q.from)).slice(0, 25);
  let detto;
  if (azione === 'u') { delete stato[h]; detto = 'Riattivato: se il problema c\'e ancora, torna domattina.'; }
  else if (avvisoFermo_(stato[h])) detto = 'Gia segnato: ' + statoAvviso_(stato[h]);   // ci ha pensato prima un altro admin
  else if (azione === 'f') {
    stato[h] = { s: 'f', fino: errore ? fra(1) : '', chi: chi };
    detto = errore ? 'Segnato. Domattina ricontrollo: se l\'errore c\'e ancora, ti riavviso.' : 'Fatto: questo avviso non torna piu.';
  } else {
    stato[h] = { s: 'r', fino: fra(RINVIO_GIORNI), chi: chi };
    detto = 'Rimandato al ' + giornoBreve_(stato[h].fino) + '.';
  }
  PropertiesService.getScriptProperties().setProperty('AVVISI_STATO', JSON.stringify(stato));
  risposta(detto);

  // i tasti di questo messaggio si rifanno da quelli che ha; poi quelli degli altri messaggi con lo stesso avviso
  const chat = String(q.message.chat.id), id = q.message.message_id;
  const mostra = (c, m, voci) => { try { tg_('editMessageReplyMarkup', { chat_id: c, message_id: m, reply_markup: tastiAvvisi_(voci, stato) }); } catch (err) {} };
  const righe = (q.message.reply_markup && q.message.reply_markup.inline_keyboard) || [];
  mostra(chat, id, righe.map(r => String(r[0].callback_data).split('|').slice(2)));
  (leggiJson_('AVVISI_MSG').giri || []).filter(g => g.voci.some(v => v[2] === h)).forEach(g =>
    g.msg.forEach(m => { if (m[0] !== chat || m[1] !== id) mostra(m[0], m[1], g.voci); }));

  const riga = String(q.message.text || '').split('\n').find(x => n ? x.indexOf(n + '. ') === 0 : /^(❌|⚠)/.test(x)) || h;
  log_('Controllo', 'INFO', azione === 'u' ? 'Avviso riattivato' : 'Avviso: ' + (stato[h].s === 'f' ? 'fatto' : 'rimandato'), '', '', nomeAdmin_(q.from) + ' · ' + riga);
}

/** Esegue f con il lock del bot, cosi un tocco arrivato nello stesso momento non si perde. Dentro il bot il lock c'e gia. */
function conLockBot_(f) {
  if (BOT_LOCK_) return f();
  const lock = LockService.getScriptLock(), preso = lock.tryLock(20000);
  try { return f(); } finally { if (preso) lock.releaseLock(); }
}

/**
 * Il controllo nel foglio Log: tutte le righe se richiesto a mano (menu, aggiornaTurnoD, /controllo),
 * solo i problemi (o una riga "tutto a posto") per quello automatico di ogni mattina.
 */
function scriviControllo_(r, soloProblemi) {
  const male = r.filter(x => x[0] === 'ERRORE' || x[0] === 'ATTENZIONE');
  const righe = soloProblemi ? male : r;
  righe.forEach(x => log_('Controllo', x[0], x[1], '', '', x[2]));
  if (soloProblemi && !male.length) log_('Controllo', 'OK', 'Controllo del mattino', '', '', 'Tutto a posto (' + r.length + ' controlli)');
  // il vecchio foglio "Controllo" non serve piu
  const vecchio = SpreadsheetApp.getActive().getSheetByName('Controllo');
  if (vecchio) try { SpreadsheetApp.getActive().deleteSheet(vecchio); } catch (err) {}
}

/* ---------- foglio Log: ferie, controlli, listone, cambio mese, avvisi agli admin ---------- */

const LOG_TITOLI = ['Quando', 'Tipo', 'Esito', 'Nome / cosa', 'Giorno', 'Turno', 'Dettaglio'];
const LOG_MAX = 5000;   // righe tenute: le piu vecchie si tolgono

/** Il foglio Log. La prima volta: rinomina "Registro ferie" in "Log" (le righe di prima restano, tipo "Ferie"). */
function foglioLog_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('Log');
  if (sh) { filtroLog_(sh); return sh; }
  const vecchio = ss.getSheetByName('Registro ferie');
  if (vecchio) {
    sh = vecchio.setName('Log');
    sh.insertColumnsBefore(2, 2);   // Quando | Tipo | Esito | Nome | Giorno | Turno | Azione
    const n = sh.getLastRow() - 1;
    if (n > 0) sh.getRange(2, 2, n, 1).setValue('Ferie');
  } else {
    sh = ss.insertSheet('Log', ss.getSheets().length);
  }
  intestazione_(sh.getRange(1, 1, 1, LOG_TITOLI.length).setValues([LOG_TITOLI]));
  sh.setFrozenRows(1);
  sh.getRange('A2:A').setNumberFormat('dd/MM/yyyy HH:mm');
  sh.getRange('E2:E').setNumberFormat('ddd dd/MM/yyyy');
  [140, 90, 95, 220, 120, 80, 600].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.getRange('G2:G').setWrap(true);
  const c = sh.getRange('C2:C');
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('ERRORE').setBackground('#f8d0d0').setRanges([c]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('ATTENZIONE').setBackground('#fff0c2').setRanges([c]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('OK').setBackground('#d9f2d9').setRanges([c]).build(),
  ]);
  filtroLog_(sh);
  return sh;
}

/** Filtro sulle colonne A:G (colonne intere, cosi vale anche per le righe nuove): si filtra per Tipo, Esito, Nome... */
function filtroLog_(sh) {
  if (!sh.getFilter()) sh.getRange('A:G').createFilter();
}

/**
 * Testo che arriva da fuori (Telegram: nomi, note, avvisi) scritto in una cella sempre come testo:
 * se comincia con = + - @ il foglio lo prenderebbe per una formula. L'apostrofo davanti non si vede.
 */
function testo_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

/** Una riga nel Log. tipo: Ferie | Controllo | Listone | Mese | Avviso. */
function log_(tipo, esito, nome, giorno, turno, dettaglio) {
  try {
    const sh = foglioLog_();
    sh.appendRow([new Date(), tipo, testo_(esito || ''), testo_(nome || ''), giorno || '', turno || '', testo_(String(dettaglio || '').slice(0, 2000))]);
    if (sh.getLastRow() > LOG_MAX + 200) sh.deleteRows(2, sh.getLastRow() - 1 - LOG_MAX);
  } catch (err) { console.error('Log: ' + err); }
}

/**
 * Tutti i controlli: [esito, cosa, dettaglio, chiave], esito = OK | ATTENZIONE | ERRORE | INFO.
 * chiave (facoltativa) dice quando e lo stesso problema di ieri, per i tasti Fatto e Rimanda: vedi avvisiControllo_.
 */
function controlli_() {
  const out = [], ss = SpreadsheetApp.getActive(), p = PropertiesService.getScriptProperties(), ora = new Date();
  const add = (esito, cosa, dett, chiave) => out.push([esito, cosa, dett || '', chiave || '']);
  const prova = (cosa, f) => { try { f(); } catch (err) { add('ERRORE', cosa, 'Il controllo si e fermato: ' + err); } };

  // 1. proprieta
  prova('Proprieta script', () => {
    const manca = ['TELEGRAM_TOKEN', 'TELEGRAM_CHAT', 'ADMIN_CHAT'].filter(k => !p.getProperty(k));
    add(manca.length ? 'ERRORE' : 'OK', 'Proprieta script', manca.length ? 'Mancano: ' + manca.join(', ') : 'TELEGRAM_TOKEN, TELEGRAM_CHAT, ADMIN_CHAT presenti');
  });

  // 2. bot e canale
  let bot = null;
  prova('Bot Telegram', () => {
    const me = tg_('getMe', {});
    if (!me.ok) { add('ERRORE', 'Bot Telegram', 'getMe non risponde: ' + JSON.stringify(me)); return; }
    bot = me.result;
    add('OK', 'Bot Telegram', '@' + bot.username);
  });
  prova('Canale', () => {
    if (!bot) return;
    const c = tg_('getChat', { chat_id: chatGruppo_() });
    const m = tg_('getChatMember', { chat_id: chatGruppo_(), user_id: bot.id });
    const st = m.ok ? m.result.status : '?';
    const pubblica = m.ok && (m.result.status === 'creator' || m.result.can_post_messages !== false);
    add(c.ok && st === 'administrator' && pubblica ? 'OK' : 'ERRORE', 'Canale',
      (c.ok ? (c.result.title || c.result.id) : 'non trovato: ' + JSON.stringify(c)) + ' · bot: ' + st + (pubblica ? ', puo pubblicare' : ', NON puo pubblicare'));
  });
  prova('Admin', () => {
    const ids = admin_();
    if (!ids.length) { add('ERRORE', 'Admin', 'Nessun admin: spunta la colonna "Admin" nella tabella Telegram di Impostazioni'); return; }
    const righe = idRighe_();
    ids.forEach(a => {
      const c = tg_('getChat', { chat_id: a }), r = righe.find(x => x.id === a);
      add(c.ok ? 'OK' : 'ATTENZIONE', 'Admin ' + (r && r.nome ? r.nome : a), c.ok ? 'Riceve gli avvisi in privato' : 'Il bot non gli puo scrivere: deve premere Avvia nella chat del bot');
    });
  });

  // 3. webhook
  prova('Webhook', () => {
    const url = regole_().url;
    if (!webhookAttivo_()) { add('ERRORE', 'Webhook', 'Non attivo: /nota e il bot delle ferie non rispondono subito. Esegui impostaWebhook.'); return; }
    const w = tg_('getWebhookInfo', {});
    if (!w.ok) { add('ERRORE', 'Webhook', JSON.stringify(w)); return; }
    const r = w.result, giusto = r.url && r.url.indexOf(url + '?s=') === 0;
    const errRecente = r.last_error_date && Date.now() / 1000 - r.last_error_date < 86400;
    add(!giusto ? 'ERRORE' : errRecente || r.pending_update_count > 5 ? 'ATTENZIONE' : 'OK', 'Webhook',
      (giusto ? 'Collegato a questa app web' : 'Collegato a un altro indirizzo: ' + String(r.url).split('?')[0]) +
      ' · in coda: ' + r.pending_update_count +
      (r.last_error_date ? ' · ultimo errore ' + Utilities.formatDate(new Date(r.last_error_date * 1000), TZ, 'dd/MM HH:mm') + ': ' + r.last_error_message : ' · nessun errore'),
      !giusto ? 'indirizzo' : errRecente ? 'errore ' + r.last_error_date : 'coda');
  });
  prova('Mini App', () => {
    const rg = regole_();
    if (!rg.miniApp) { add('ERRORE', 'Mini App (pagina ferie)', 'Manca l\'indirizzo in Impostazioni, riga "URL Mini App": senza, il bot non puo aprire il calendario'); return; }
    if (!/^https:\/\/[^\s?#]+$/.test(rg.miniApp)) { add('ERRORE', 'Mini App (pagina ferie)', 'Indirizzo non valido in Impostazioni: ' + rg.miniApp); return; }
    const pag = UrlFetchApp.fetch(rg.miniApp, { muteHttpExceptions: true, followRedirects: true });
    const giusta = pag.getResponseCode() === 200 && /gtvf-ferie|Ferie Turno D/.test(pag.getContentText());
    const api = /\/exec$/.test(rg.url) ? UrlFetchApp.fetch(rg.url + '?api=1', { method: 'post', contentType: 'text/plain', payload: '{"azione":"ping"}', muteHttpExceptions: true, followRedirects: true }) : null;
    let ping = false;
    try { ping = !!(api && JSON.parse(api.getContentText()).ok); } catch (err) {}
    // strato veloce su Cloudflare (facoltativo): /api accanto alla pagina
    let veloce = 'strato veloce non presente (la pagina chiama direttamente il foglio)';
    if (giusta) {
      try {
        const v = UrlFetchApp.fetch(rg.miniApp.replace(/\/[^\/]*$/, '').replace(/^(https:\/\/[^\/]+).*$/, '$1') + '/api',
          { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ azione: 'ping', api: rg.url }), muteHttpExceptions: true });
        if (v.getResponseCode() === 200 || v.getResponseCode() === 502) {
          const j = JSON.parse(v.getContentText());
          veloce = j.veloce ? 'strato veloce attivo'
            : j.database ? 'strato veloce spento: aggiungi questo URL app web alla variabile API_VELOCI su Cloudflare'
            : 'strato veloce spento: manca il database D1 (variabile DB) su Cloudflare';
        }
      } catch (err) {}
    }
    add(giusta && ping ? 'OK' : 'ERRORE', 'Mini App (pagina ferie)',
      (giusta ? 'Pagina ok' : 'La pagina risponde ' + pag.getResponseCode() + ' o non e quella delle ferie') +
      ' · ' + (ping ? 'collegamento al foglio ok' : 'il foglio non risponde alla pagina: pubblica una Nuova versione') +
      ' · ' + veloce);
  });
  prova('App web', () => {
    const url = regole_().url;
    if (!/\/exec$/.test(url)) { add('ERRORE', 'App web (Mini App)', 'Manca l\'URL in Impostazioni (riga "URL app web")'); return; }
    // la versione PUBBLICATA (non quella dell'editor): se ha un errore, Google risponde 200 con una pagina di errore
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    const pagina = r.getContentText();
    const giusta = pagina.indexOf('Ferie ' + nomeTurno_()) >= 0;   // il titolo c'e solo se doGet ha funzionato
    const rotta = giusta ? null : erroreScript_(pagina);
    add(r.getResponseCode() === 200 && giusta ? 'OK' : 'ERRORE', 'App web pubblicata (bot e Mini App)',
      r.getResponseCode() !== 200 ? 'Risponde ' + r.getResponseCode()
        : giusta ? 'Risponde 200 · ok'
        : rotta ? 'La versione pubblicata ha un errore: ' + rotta + ' · Gestisci deployment > Modifica > Nuova versione'
        : 'Risponde con una pagina diversa dalla Mini App: pubblica una Nuova versione');
    const segreto = p.getProperty('WEBHOOK_SEGRETO');
    if (segreto) {
      const post = UrlFetchApp.fetch(url + '?s=' + segreto, { method: 'post', contentType: 'application/json', payload: '{}', muteHttpExceptions: true, followRedirects: true });
      const t = post.getContentText(), giusto = /gtvf-bot|Turno D bot/.test(t), err = giusto ? null : erroreScript_(t);
      add(post.getResponseCode() === 200 && !err ? 'OK' : 'ERRORE', 'Bot (doPost pubblicato)',
        err ? 'La versione pubblicata non parte: ' + err + ' · Gestisci deployment > Modifica > Nuova versione'
            : 'Risponde ' + post.getResponseCode() + (giusto ? ' · ok' : ''));
    }
  });

  // 4. trigger
  prova('Trigger', () => {
    const conta = {};
    ScriptApp.getProjectTriggers().forEach(t => { conta[t.getHandlerFunction()] = (conta[t.getHandlerFunction()] || 0) + 1; });
    const attesi = { controlloFineTurno: 2, lavoriMattino: 1, avvisiOrari: 1, bottoneHome: 1 };
    delete conta.riprovaListone;   // tentativo del listone a +5 minuti: c'e solo quando serve
    delete conta.secondoControllo;   // secondo controllo del listone (08:10 / 20:10): c'e solo prima di una fine turno
    const male = Object.keys(attesi).filter(k => (conta[k] || 0) !== attesi[k]).map(k => k + ' ' + (conta[k] || 0) + ' invece di ' + attesi[k]);
    const extra = Object.keys(conta).filter(k => !(k in attesi));
    add(male.length ? 'ERRORE' : extra.length ? 'ATTENZIONE' : 'OK', 'Trigger di questo progetto',
      (male.length ? male.join('; ') + ' (esegui installaTrigger)' : 'Tutti presenti') + (extra.length ? ' · in piu: ' + extra.join(', ') : ''));
  });

  // 5. mesi del file
  prova('Mesi', () => {
    const aperti = mesiAperti_(ss), cur = { anno: ora.getFullYear(), mese: ora.getMonth() };
    const manca = [];
    for (let k = 0; k <= MESI_DOPO; k++) { const m = spostaMese_(cur.anno, cur.mese, k); if (!foglioMese_(m.anno, m.mese)) manca.push(nomeFoglio_(m.anno, m.mese)); }
    const nomiVecchi = aperti.filter(x => x.sh.getName() !== nomeFoglio_(x.anno, x.mese)).map(x => x.sh.getName());
    const b2 = aperti.filter(x => meseFoglio_(x.sh) !== x.mese).map(x => x.sh.getName());
    add(manca.length || b2.length ? 'ERRORE' : nomiVecchi.length ? 'ATTENZIONE' : 'OK', 'Fogli Servizio',
      aperti.map(x => x.sh.getName() + (bloccato_(x.sh) ? ' (chiuso)' : '')).join(', ') +
      (manca.length ? ' · MANCANO: ' + manca.join(', ') : '') + (b2.length ? ' · mese in B2 sbagliato: ' + b2.join(', ') : '') +
      (nomiVecchi.length ? ' · nomi senza anno: ' + nomiVecchi.join(', ') + ' (esegui aggiornaTurnoD)' : ''),
      ['fogli'].concat(manca, b2, nomiVecchi).join(','));
    const prec = spostaMese_(cur.anno, cur.mese, -1), shp = foglioMese_(prec.anno, prec.mese);
    const fatto = p.getProperty('GIORNO_UNO') === Utilities.formatDate(ora, TZ, 'yyyy-MM');
    add(fatto && (!shp || bloccato_(shp)) ? 'OK' : ora.getDate() === 1 ? 'INFO' : 'ATTENZIONE', 'Cambio mese',
      (fatto ? 'Fatto per ' + Utilities.formatDate(ora, TZ, 'MM/yyyy') : 'Non ancora fatto questo mese') +
      (shp ? ' · ' + shp.getName() + (bloccato_(shp) ? ' chiuso' : ' NON chiuso') : ''),
      Utilities.formatDate(ora, TZ, 'yyyy-MM') + (fatto ? ' chiusura' : ' cambio'));
    const mancano = ora.getDate() > 3 ? buoniMancanti_(ora) : [];
    if (mancano.length) add('ATTENZIONE', 'Buoni pasto', 'Il resoconto di ' + NOMI_MESI[prec.mese] + ' non risulta inviato: ' + (mancano.length > 1 ? 'mancano ' : 'manca ') +
      mancano.map(k => k === 'email' ? 'l\'email al CD' : 'la quota mensa nel canale').join(' e ') + '. Si manda da /invia.',
      etichettaMese_(prec.anno, prec.mese));
  });

  // 6. i prossimi turni: foglio, squadra, listone
  prova('Prossimi turni', () => {
    const righe = [], mancano = [];
    let male = false;
    for (let g = 0; g <= 8; g++) {
      const d = new Date(ora.getFullYear(), ora.getMonth(), ora.getDate() + g), pos = posizione_(d);
      if (pos < 2) continue;
      const sh = foglioDi_(d), n = sh ? squadra_(sh).length : 0;
      if (!sh || !n) { male = true; mancano.push(Utilities.formatDate(d, TZ, 'yyyy-MM')); }
      righe.push(Utilities.formatDate(d, TZ, 'dd/MM') + (pos === 2 ? ' D' : ' N') + ': ' + (sh ? sh.getName() + ', ' + n + ' in squadra' : 'FOGLIO MANCANTE'));
    }
    add(male ? 'ERRORE' : 'OK', 'Prossimi turni (9 giorni)', righe.join(' · '),
      'mesi ' + mancano.filter((x, i) => mancano.indexOf(x) === i).join(','));
    const lis = ss.getSheetByName('Listone'), msg = ss.getRangeByName('MessaggioTelegram').getDisplayValue().trim();
    const stato = ss.getRangeByName('StatoListone').getDisplayValue();
    let html = '';
    try { if (msg) html = listoneHtml_(); } catch (err) { html = ''; male = true; add('ERRORE', 'Listone', 'Il testo non si costruisce: ' + err); }
    add(msg && html ? 'OK' : 'ERRORE', 'Listone del prossimo turno',
      msg ? Utilities.formatDate(lis.getRange('BM1').getValue(), TZ, 'dd/MM') + ' ' + lis.getRange('BM2').getDisplayValue() + ' · ' + lis.getRange('BM3').getDisplayValue() + ' · pronto da inviare (' + html.length + ' caratteri)'
          : 'VUOTO: ' + (stato || 'motivo sconosciuto'));
    add('INFO', 'Ultimo fine turno gestito', (p.getProperty('FINE_TURNO') || 'nessuno ancora') +
      (p.getProperty('FINE_TURNO_AVVISO') ? ' · ultimo avviso di listone non inviato: ' + p.getProperty('FINE_TURNO_AVVISO') : ''));
  });

  // 7. menu dei mesi e formule
  prova('Scelta del mese', () => {
    const voci = ss.getRangeByName('MesiAperti').getDisplayValues().map(r => r[0]).filter(String);
    const v = Object.keys(CELLE_MESE).map(n => n + ' = "' + ss.getSheetByName(n).getRange(CELLE_MESE[n]).getDisplayValue() + '"');
    const fuori = Object.keys(CELLE_MESE).filter(n => voci.indexOf(ss.getSheetByName(n).getRange(CELLE_MESE[n]).getDisplayValue()) < 0);
    const ci = ss.getSheetByName('Buoni Pasto').getRange('CI1').getDisplayValue(), bq = ss.getSheetByName('Ferie per CT').getRange('BQ1').getDisplayValue();
    add(fuori.length || !ci || !bq ? 'ERRORE' : 'OK', 'Scelta del mese', 'Voci: ' + voci.join(', ') + ' · ' + v.join(', ') + ' · fogli: "' + ci + '", "' + bq + '"');
  });
  prova('Errori nelle formule', () => {
    const fogli = ['Home', 'Listone', 'Buoni Pasto', 'Ferie per CT', 'Rinforzi', 'Specializzazioni'].map(n => ss.getSheetByName(n)).filter(Boolean)
      .concat(mesiAperti_(ss).map(x => x.sh));
    const trovati = [];
    fogli.forEach(sh => {
      const v = sh.getDataRange().getDisplayValues();
      v.forEach((riga, i) => riga.forEach((x, j) => {
        if (/^#(REF!|ERROR!|NAME\?|VALUE!|DIV\/0!|NUM!)/.test(x)) trovati.push(sh.getName() + '!' + sh.getRange(i + 1, j + 1).getA1Notation() + ' ' + x);
      }));
    });
    add(trovati.length ? 'ERRORE' : 'OK', 'Errori nelle formule', trovati.length ? trovati.slice(0, 30).join(', ') + (trovati.length > 30 ? ' … (' + trovati.length + ')' : '') : 'Nessun #REF!, #ERROR!, #NAME?, #VALUE!',
      trovati.join(','));
  });

  // 8. archivio
  prova('Archivio', () => {
    const ar = Object.keys(p.getProperties()).filter(k => /^ARCHIVIO_\d{4}$/.test(k)).sort();
    if (!ar.length) { add('INFO', 'Archivi', 'Nessun archivio ancora'); return; }
    ar.forEach(k => {
      try {
        const a = SpreadsheetApp.openById(p.getProperty(k));
        add('OK', 'Archivio ' + k.slice(9), a.getName() + ' · ' + mesiAperti_(a).map(x => x.sh.getName()).join(', '));
      } catch (err) { add('ERRORE', 'Archivio ' + k.slice(9), 'Non si apre: ' + err); }
    });
  });

  // 9. ferie su Telegram
  prova('Ferie', () => {
    const rg = regole_(), m = meseAperto_(rg, ora);
    add(m ? 'OK' : 'ATTENZIONE', 'Ferie su Telegram', m
      ? NOMI_MESI[m.mese] + ' ' + m.anno + ': ' + (m.aperto ? 'aperta fino al ' + m.fine : 'chiusa. ' + m.prossima)
      : 'Il mese da compilare non e nel file', Utilities.formatDate(ora, TZ, 'yyyy-MM'));
    const ids = idRighe_().filter(x => x.nome && x.id).length;
    add('INFO', 'Persone collegate al bot', ids + ' nomi con ID Telegram');
  });
  return out;
}
