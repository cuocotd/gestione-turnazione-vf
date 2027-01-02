/**
 * Turno D - script per Telegram e Google Calendar.
 * Incollare in: Estensioni > Apps Script del file continuo "Turno D" (insieme ad Anni.gs e Ferie.gs).
 *
 * Prima volta:
 * 1. Impostazioni progetto > Proprietà script: aggiungi
 *      TELEGRAM_TOKEN  = token del bot (da @BotFather)
 *      TELEGRAM_CHAT   = id del canale (es. -100123456789) o @nomecanale
 * 2. Esegui una volta la funzione "installaTrigger" e concedi i permessi.
 */

const TZ = 'Europe/Rome';
/**
 * Nome del turno, dal foglio Impostazioni (cella "Turno", intervallo con nome Turno): "Turno D", "Turno B"...
 * Tutti i testi (menu, listone, PDF, email, bot) lo usano: lo stesso codice va bene per ogni turno e sede.
 */
let NOME_TURNO = null;
function nomeTurno_() {
  if (NOME_TURNO) return NOME_TURNO;
  let l = '';
  try { const r = SpreadsheetApp.getActive().getRangeByName('Turno'); l = r ? String(r.getDisplayValue()).trim() : ''; } catch (err) {}
  return NOME_TURNO = 'Turno ' + (l || 'D');
}
/** Riga finale delle email: "Turno D - Distaccamento di ..." (sede da Impostazioni, riga "Nome sede"). */
function firmaEmail_() {
  const sede = typeof regole_ === 'function' ? regole_().sede : '';
  return nomeTurno_() + (sede ? ' - ' + sede : '');
}

function onOpen() {
  // negli archivi di un anno ("Turno D 2026 - archivio") niente menu: sono solo da consultare
  if (SpreadsheetApp.getActive().getRangeByName('ArchivioAnno')) return;
  const menu = SpreadsheetApp.getUi().createMenu(nomeTurno_())
    .addItem('Vai alla Home', 'vaiHome')
    .addItem('Vai al mese corrente', 'vaiMeseCorrente')
    .addItem('Vai al Listone', 'vaiListone')
    .addItem('Stampa listone (PDF, 2 pagine A4)', 'stampaListone')
    .addSeparator()
    .addItem('Invia listone su Telegram ora', 'inviaListone')
    .addItem('Aggiorna Google Calendar', 'aggiornaCalendario')
    .addItem('Aggiorna scadenze del mese (Home)', 'aggiornaScadenze')
    .addSeparator()
    .addItem('Codici fuori ruolo: avviso invece di blocco', 'consentiCodiciFuoriRuolo')
    .addItem('Nascondi righe vuote (Servizio, Buoni Pasto, Ferie)', 'aggiornaRigheBuoni')
    .addItem('Prova messaggio lavori di oggi', 'lavoriMattino')
    .addItem('Formatta i fogli Servizio (colori e larghezze)', 'formattaServizio')
    .addItem('Allinea larghezze e altezze dei fogli Servizio al mese corrente', 'allineaFogliServizio')
    .addSeparator()
    .addItem('Mesi: sistema ora (blocca, archivia, aggiunge i mesi)', 'sistemaMesiOra')
    .addItem('Controllo completo (foglio "Log")', 'verificaTutto');
  (typeof menuFerie_ === 'function' ? menuFerie_(menu) : menu).addToUi();
  const ss = SpreadsheetApp.getActive();
  const home = ss.getSheetByName('Home');
  if (home) ss.setActiveSheet(home);
  // una sola volta per file: i menu dei codici avvisano invece di bloccare
  try {
    const dp = PropertiesService.getDocumentProperties();
    if (dp.getProperty('codiciFuoriRuolo') !== '1') { consentiCodiciFuoriRuolo(); dp.setProperty('codiciFuoriRuolo', '1'); }
  } catch (err) {}
}

const MESI = ['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'];
function vaiHome() { const ss = SpreadsheetApp.getActive(); ss.setActiveSheet(ss.getSheetByName('Home')); }
function vaiListone() { const ss = SpreadsheetApp.getActive(); ss.setActiveSheet(ss.getSheetByName('Listone')); }
function vaiMeseCorrente() {
  const ss = SpreadsheetApp.getActive();
  const sh = foglioDi_(new Date());
  if (sh) ss.setActiveSheet(sh);
}

/** Servizio: i menu dei codici restano per ruolo, ma un codice di un altro ruolo e accettato con un avviso. */
function consentiCodiciFuoriRuolo() {
  SpreadsheetApp.getActive().getSheets()
    .filter(sh => sh.getName().indexOf('Servizio ') === 0)
    .forEach(sh => {
      const rng = sh.getRange('D8:AH40');
      const regole = rng.getDataValidations().map(riga => riga.map(r => r ? r.copy().setAllowInvalid(true).build() : null));
      rng.setDataValidations(regole);
    });
}

/**
 * Mese collegato: quando cambi il mese in cima a Buoni Pasto (Y1) o Ferie per CT (U1),
 * lo stesso mese viene messo anche nell'altra scheda. (Rinforzi è annuale.)
 * In Ferie per CT si nascondono le colonne dei giorni senza turno, come nell'originale.
 */
/**
 * Data listone: si sceglie nella Home (DataListone) oppure scrivendo una data sopra "Servizio del" nel foglio
 * Listone (DataListoneFoglio, cella gialla con una formula). La data scritta li' passa nella Home e la formula
 * torna subito al suo posto (mostra la data del turno del listone). Cancellare quella cella = prossimo turno.
 */
const FORMULA_DATA_LISTONE = '=IF(BM1="";"";BM1)';   // una data vera (formato "dddd dd/mm/yyyy"): col doppio clic si apre il calendario
function sincronizzaDataListone_(e) {
  const ss = e.source, a = ss.getRangeByName('DataListone'), b = ss.getRangeByName('DataListoneFoglio');
  if (!a || !b) return false;
  const r = e.range;
  if (r.getSheet().getSheetId() !== b.getSheet().getSheetId() ||
      b.getRow() < r.getRow() || b.getRow() > r.getLastRow() || b.getColumn() < r.getColumn() || b.getColumn() > r.getLastColumn()) return false;
  const v = b.getValue();
  if (v instanceof Date) a.setValue(new Date(v.getFullYear(), v.getMonth(), v.getDate()));
  else if (v === '' || v === null) a.clearContent();
  else { try { ss.toast('Scrivi una data, es. 02/01/2027. Cancella la cella per tornare al prossimo turno.', 'Data listone', 8); } catch (err) {} }
  b.setFormula(FORMULA_DATA_LISTONE);
  // scegliendo o incollando una data il foglio puo cambiare carattere: si rimette quello del listone
  try { (b.getMergedRanges()[0] || b).setFontFamily('Arial').setFontSize(12).setNumberFormat('dd/mm/yyyy').setHorizontalAlignment('center'); } catch (err) {}
  return true;
}
/** Svuota la data scelta a mano: il listone torna al prossimo turno (e la cella del Listone riavrà la sua formula). */
function svuotaDataListone_(ss) {
  ss = ss || SpreadsheetApp.getActive();
  const a = ss.getRangeByName('DataListone'), b = ss.getRangeByName('DataListoneFoglio');
  if (a) a.clearContent();
  if (b && b.getFormula() === '') b.setFormula(FORMULA_DATA_LISTONE);
}

const CELLE_MESE = { 'Buoni Pasto': 'Y1', 'Ferie per CT': 'U1' };
function onEdit(e) {
  const r = e.range, sh = r.getSheet(), nome = sh.getName();
  if (sincronizzaDataListone_(e)) return;
  // un nome aggiunto/tolto nei fogli Servizio o in Personale: aggiorna le righe visibili di Buoni Pasto
  if ((nome.indexOf('Servizio ') === 0 && r.getColumn() <= 3) || nome === 'Personale') {
    SpreadsheetApp.flush();
    if (nome === 'Personale') mesiAperti_(e.source).forEach(x => nascondiRigheServizio_(x.sh));
    else nascondiRigheServizio_(sh);
    nascondiRigheBuoni_(e.source);
    nascondiRigheFerie_(e.source);
    return;
  }
  if (!CELLE_MESE[nome]) return;
  const cella = sh.getRange(CELLE_MESE[nome]);
  if (r.getRow() !== cella.getRow() || r.getColumn() !== cella.getColumn()) return;
  const mese = cella.getValue();
  Object.keys(CELLE_MESE).forEach(n => {
    if (n !== nome) e.source.getSheetByName(n).getRange(CELLE_MESE[n]).setValue(mese);
  });
  SpreadsheetApp.flush();
  nascondiGiorniFerie_(e.source);
  nascondiRigheBuoni_(e.source);
  nascondiRigheFerie_(e.source);
}

/** Ferie per CT: nasconde solo le righe vuote (senza nome) delle tabelle del personale, righe 7-38. */
function nascondiRigheFerie_(ss) {
  const sh = (ss || SpreadsheetApp.getActive()).getSheetByName('Ferie per CT');
  const PRIMA = 7, ULTIMA = 38;
  const v = sh.getRange(PRIMA, 1, ULTIMA - PRIMA + 1, 2).getDisplayValues();
  sh.showRows(PRIMA, ULTIMA - PRIMA + 1);
  v.forEach((r, i) => { if (String(r[0]).trim() === '' && String(r[1]).trim() === '') sh.hideRows(PRIMA + i); });
}

/** Buoni Pasto: nasconde le righe senza nome (anche nella parte rinforzi) per il mese scelto. */
function nascondiRigheBuoni_(ss) {
  const sh = (ss || SpreadsheetApp.getActive()).getSheetByName('Buoni Pasto');
  const PRIMA = 5, ULTIMA = 44;
  const nomi = sh.getRange(PRIMA, 1, ULTIMA - PRIMA + 1, 1).getDisplayValues();
  sh.showRows(PRIMA, ULTIMA - PRIMA + 1);
  nomi.forEach((v, i) => { if (String(v[0]).trim() === '') sh.hideRows(PRIMA + i); });
}
function aggiornaRigheBuoni() {
  const ss = SpreadsheetApp.getActive();
  mesiAperti_(ss).forEach(x => nascondiRigheServizio_(x.sh));
  nascondiRigheBuoni_(ss); nascondiRigheFerie_(ss);
}

/**
 * Fogli Servizio: nasconde la riga D/N (4), le righe del personale senza nome (8-25)
 * e, tra i rinforzi esterni (27-40), lascia visibili quelli compilati piu UNA riga vuota:
 * quando la riempi, alla modifica successiva compare la riga sotto.
 */
function nascondiRigheServizio_(sh) {
  if (!sh) return;
  sh.hideRows(4);
  const nomi = sh.getRange(8, 3, 33, 1).getDisplayValues().map(r => String(r[0]).trim());
  sh.showRows(8, 33);
  for (let i = 0; i < 18; i++) if (nomi[i] === '') sh.hideRows(8 + i);
  let vuotaMostrata = false;
  for (let i = 19; i < 33; i++) {          // righe 27-40
    if (nomi[i] !== '') continue;
    if (!vuotaMostrata) { vuotaMostrata = true; continue; }
    sh.hideRows(8 + i);
  }
}

/** Ferie per CT: mostra solo le colonne E:AI che hanno una data di turno in riga 2. */
function nascondiGiorniFerie_(ss) {
  const sh = (ss || SpreadsheetApp.getActive()).getSheetByName('Ferie per CT');
  const date = sh.getRange('E2:AI2').getValues()[0];
  sh.showColumns(5, 31);
  date.forEach((d, i) => { if (d === '') sh.hideColumns(5 + i); });
  // l'anno (riga 1, da colonna E a T) parte dalla prima colonna visibile, così resta sempre leggibile
  const primo = date.slice(0, 16).findIndex(d => d !== '');
  const da = 5 + Math.max(primo, 0);
  sh.getRange('E1:T1').breakApart().clearContent();
  sh.getRange(1, da, 1, 20 - da + 1).merge();
  sh.getRange(1, da).setFormula('=""&$BQ$2');   // anno del mese scelto
}

/**
 * Crea: i controlli di fine turno (08:05 e 20:05), il messaggio dei lavori del giorno (07:55),
 * il controllo orario degli avvisi a parte (es. immondizia alle 22) e il "bottone" della Home.
 * Google avvia gli orari con una tolleranza di qualche minuto.
 */
function installaTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  [8, 20].forEach(h => ScriptApp.newTrigger('controlloFineTurno')
    .timeBased().atHour(h).nearMinute(5).everyDays(1).inTimezone(TZ).create());
  ScriptApp.newTrigger('lavoriMattino').timeBased().atHour(7).nearMinute(55).everyDays(1).inTimezone(TZ).create();
  ScriptApp.newTrigger('avvisiOrari').timeBased().everyHours(1).create();
  registraComandi_();
  ScriptApp.newTrigger('bottoneHome').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
}

/** Home, casella B31 "Invia listone su Telegram": quando la spunti invia e si rimette a posto. */
function bottoneHome(e) {
  const r = e.range;
  if (r.getSheet().getName() !== 'Home' || r.getA1Notation() !== 'B31' || r.getValue() !== true) return;
  r.setValue(false);
  if (inviaListone()) e.source.toast('Listone inviato su Telegram', nomeTurno_(), 5);
}

/** Data di riferimento e sfasamento del ciclo: letti una volta sola per esecuzione (posizione_ li usa per ogni giorno). */
let IMPOSTAZIONI_LETTE = null;
function impostazioni_() {
  if (IMPOSTAZIONI_LETTE) return IMPOSTAZIONI_LETTE;
  const ss = SpreadsheetApp.getActive();
  return IMPOSTAZIONI_LETTE = {
    dataRif: ss.getRangeByName('DataRif').getValue(),
    sfas: ss.getRangeByName('Sfasamento').getValue(),
  };
}

/** Posizione nel ciclo di 4 giorni: 2 = diurno, 3 = notturno, 0/1 = libero. */
function posizione_(data) {
  const s = impostazioni_();
  const giorno = Math.floor((stripTime_(data) - stripTime_(s.dataRif)) / 86400000);
  return (((giorno - s.sfas) % 4) + 4) % 4;
}
function stripTime_(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

/**
 * Alle 08:05 e 20:05 (trigger): fine turno (resoconti + listone), note del turno che inizia, cambio mese.
 * Se questo trigger salta o va in errore, lo stesso lavoro lo rifa il controllo orario (avvisiOrari).
 */
function controlloFineTurno() {
  try { fineTurno_(); } catch (err) { console.error('Fine turno: ' + err); }
  try { programmaSecondoControllo_(new Date()); } catch (err) { console.error('Secondo controllo: ' + err); }
  try { inviaPromemoria_(); } catch (err) { console.error('Note: ' + err); }
  giornoUno_(true);
}

/**
 * FINE TURNO - il messaggio piu importante del canale: il listone del prossimo turno.
 * Quando un turno D e finito da almeno 5 minuti (e da meno di 6 ore) e per quel turno non e ancora partito:
 * prima i resoconti (ferie, rinforzi), poi il listone del prossimo turno. Una volta sola per turno.
 * La chiamano due controlli diversi (08:05/20:05 e ogni ora): se uno salta o va in errore,
 * il listone parte lo stesso al giro dopo. Se non puo partire, avvisa l'amministratore in privato.
 */
function fineTurno_() {
  const ora = new Date();
  const finito = turnoFinito_(ora);
  if (!finito) return;
  const p = PropertiesService.getScriptProperties();
  // a ogni fine turno la data scelta a mano si toglie sempre (anche se il listone era gia partito o l'invio fallisce)
  if (p.getProperty('FINE_TURNO_DATA') !== finito.chiave) {
    svuotaDataListone_();
    p.setProperty('FINE_TURNO_DATA', finito.chiave);
  }
  if (p.getProperty('FINE_TURNO') === finito.chiave) return;
  // (prima qui la primissima volta si saltava il turno appena finito: ora il punto di partenza lo salva aggiornaTurnoD)
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(2000)) return;   // un altro controllo lo sta gia facendo
  try {
    if (p.getProperty('FINE_TURNO') === finito.chiave) return;
    // prima i resoconti del turno appena finito, poi il listone che apre il gruppo del prossimo turno
    if (p.getProperty('FINE_TURNO_RESOCONTI') !== finito.chiave) {
      p.setProperty('FINE_TURNO_RESOCONTI', finito.chiave);
      try { controlloFerie_(finito.tipo === 'DIURNO' ? ora : null); } catch (err) { console.error('Ferie: ' + err); }
      try { controlloRinforzi_(); } catch (err) { console.error('Rinforzi: ' + err); }
    }
    let motivo = '';
    try {
      // a fine turno vale sempre il prossimo turno: una data scelta a mano nella Home si toglie
      svuotaDataListone_();
      if (inviaListone()) {
        p.setProperty('FINE_TURNO', finito.chiave);
        // se avevi gia ricevuto l'avviso, ti dice che alla fine e partito
        if (p.getProperty('FINE_TURNO_AVVISO') === finito.chiave) avvisaAdmin_('✅ Listone inviato nel canale (dopo un nuovo tentativo).');
        return;
      }
      motivo = SpreadsheetApp.getActive().getRangeByName('StatoListone').getDisplayValue() || 'il listone e vuoto';
    } catch (err) {
      motivo = String(err.message || err);
    }
    console.error('Listone non inviato: ' + motivo);
    log_('Listone', 'ERRORE', 'Non inviato (fine ' + finito.tipo.toLowerCase() + ')', finito.data, '', motivo);
    // tentativi: subito, dopo 5 minuti, dopo 10 minuti. Se il terzo non va, avviso in privato agli admin.
    let t = {};
    try { t = JSON.parse(p.getProperty('FINE_TURNO_TENTATIVI') || '{}'); } catch (err) {}
    const n = t.chiave === finito.chiave ? t.n + 1 : 1;
    p.setProperty('FINE_TURNO_TENTATIVI', JSON.stringify({ chiave: finito.chiave, n: n }));
    if (n < 3) programmaRiprova_();
    else if (p.getProperty('FINE_TURNO_AVVISO') !== finito.chiave) {
      p.setProperty('FINE_TURNO_AVVISO', finito.chiave);
      avvisaAdmin_('🚨 <b>Listone non inviato nel canale</b> (fine ' + finito.tipo.toLowerCase() + ' del ' +
        Utilities.formatDate(finito.data, TZ, 'dd/MM') + '), dopo 3 tentativi (subito, +5 e +10 minuti).\n' + esc_(motivo) +
        '\nRiprovo da solo ogni ora per 6 ore. Per inviarlo tu: scrivi /listone qui al bot, oppure dalla Home.');
    }
  } finally {
    lock.releaseLock();
  }
}

/**
 * SECONDO CONTROLLO del listone, 10 minuti dopo la fine del turno (08:10 / 20:10).
 * Il trigger delle 08:05 / 20:05 Google lo avvia con +/- 15 minuti; questo invece e un avvio unico a un'ora precisa
 * (di solito entro un paio di minuti), fissato dal controllo orario e dal controllo di fine turno.
 * Se il listone e gia partito non fa niente (fineTurno_ lo invia una volta sola per turno).
 */
const ANTICIPO_LISTONE = 10 * 60000;   // il listone puo partire fino a 10 minuti prima della fine del turno
function secondoControllo() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'secondoControllo').forEach(t => ScriptApp.deleteTrigger(t));
  try { fineTurno_(); } catch (err) { console.error('Fine turno (secondo controllo): ' + err); }
  try { inviaPromemoria_(); } catch (err) { console.error('Note: ' + err); }
  giornoUno_(true);
  try { programmaSecondoControllo_(new Date()); } catch (err) {}
}

/** Fissa l'avvio unico di secondoControllo 10 minuti dopo la prossima fine di un turno D (se e entro 3 ore). */
function programmaSecondoControllo_(ora) {
  const oggi = new Date(ora.getFullYear(), ora.getMonth(), ora.getDate());
  const fini = [];
  for (let k = -1; k <= 1; k++) {
    const g = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + k);
    if (posizione_(g) === 2) fini.push(new Date(g.getFullYear(), g.getMonth(), g.getDate(), 20));       // diurno
    if (posizione_(g) === 3) fini.push(new Date(g.getFullYear(), g.getMonth(), g.getDate() + 1, 8));    // notturno
  }
  const quando = fini.map(f => new Date(f.getTime() + 10 * 60000)).find(q => q > ora && q - ora < 3 * 3600000);
  if (!quando) return;
  const p = PropertiesService.getScriptProperties(), chiave = String(quando.getTime());
  const gia = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'secondoControllo');
  if (gia && p.getProperty('SECONDO_CONTROLLO') === chiave) return;
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'secondoControllo').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('secondoControllo').timeBased().at(quando).create();
  p.setProperty('SECONDO_CONTROLLO', chiave);
}

/** Un nuovo tentativo del listone tra 5 minuti (trigger che si usa una volta e poi si cancella). */
function programmaRiprova_() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'riprovaListone').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('riprovaListone').timeBased().after(5 * 60000).create();
}
function riprovaListone() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'riprovaListone').forEach(t => ScriptApp.deleteTrigger(t));
  fineTurno_();
}

/** Il turno D che finisce entro 10 minuti o e finito da meno di 6 ore: { data, tipo, fine, chiave } o null. */
function turnoFinito_(ora) {
  const oggi = new Date(ora.getFullYear(), ora.getMonth(), ora.getDate());
  const ieri = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 1);
  const casi = [
    { data: oggi, tipo: 'DIURNO', fine: new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate(), 20), ok: posizione_(oggi) === 2 },
    { data: ieri, tipo: 'NOTTURNO', fine: new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate(), 8), ok: posizione_(ieri) === 3 },
    { data: ieri, tipo: 'DIURNO', fine: new Date(ieri.getFullYear(), ieri.getMonth(), ieri.getDate(), 20), ok: posizione_(ieri) === 2 },
  ];
  // da 10 minuti prima della fine (il trigger delle 08:05 puo partire alle 07:50) fino a 6 ore dopo
  const t = casi.find(c => c.ok && ora - c.fine >= -ANTICIPO_LISTONE && ora - c.fine < 6 * 3600000);
  if (!t) return null;
  t.chiave = Utilities.formatDate(t.data, TZ, 'yyyy-MM-dd') + ' ' + t.tipo;
  return t;
}

/**
 * Il turno del listone (Listone!BM1) dipende da ADESSO() e il foglio ricalcola solo quando qualcosa cambia:
 * una scrittura in una cella di appoggio (BM8) lo obbliga a ricalcolare prima di leggere.
 */
function ricalcolaListone_(ss) {
  try { ss.getSheetByName('Listone').getRange('BM8').setValue(new Date()); } catch (err) {}
  SpreadsheetApp.flush();
}
/** Ora di fine del turno (DIURNO 20:00 dello stesso giorno, NOTTURNO 08:00 del giorno dopo). */
function fineDelTurno_(data, tipo) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + (tipo === 'NOTTURNO' ? 1 : 0), tipo === 'NOTTURNO' ? 8 : 20);
}

function inviaListone() {
  const ss = SpreadsheetApp.getActive();
  ricalcolaListone_(ss);
  const anteprima = ss.getRangeByName('MessaggioTelegram').getDisplayValue().trim();
  if (anteprima === '') {
    // niente da inviare (data fuori dall'anno del file o giorno senza turno): spiega il motivo
    const motivo = ss.getRangeByName('StatoListone').getDisplayValue() || 'Il listone e vuoto.';
    try { ss.toast(motivo, 'Listone non inviato', 15); } catch (err) {}
    console.log('Listone non inviato: ' + motivo);
    return false;
  }
  const chat = chatGruppo_();
  if (!chat) throw new Error('Manca TELEGRAM_CHAT nelle proprieta script');
  const prossimo = ss.getRangeByName('DataListone').getDisplayValue() === '';   // non una data scelta a mano
  const sh = ss.getSheetByName('Listone');
  const turnoListone = { data: sh.getRange('BM1').getValue(), tipo: sh.getRange('BM2').getDisplayValue() };
  // senza data scelta a mano il listone e del prossimo turno: se mostra un turno gia finito, il foglio non ha ricalcolato
  if (prossimo && turnoListone.data instanceof Date && fineDelTurno_(turnoListone.data, turnoListone.tipo) <= new Date(Date.now() + ANTICIPO_LISTONE)) {
    const motivo = 'Il foglio mostra ancora il turno del ' + Utilities.formatDate(turnoListone.data, TZ, 'dd/MM') + ' (gia finito): ricalcolo non avvenuto, riprovo.';
    console.log('Listone non inviato: ' + motivo);
    try { ss.toast(motivo, 'Listone non inviato', 15); } catch (err) {}
    return false;
  }
  const esito = telegram_(chat, listoneHtml_(), turnoListone);
  if (!esito.ok) throw new Error('Telegram ha risposto: ' + esito.errore);
  // le note di quel turno erano nel listone: quelle in attesa non vanno rimandate a inizio turno
  const p = PropertiesService.getScriptProperties(), chiave = chiaveTurno_(turnoListone.data, turnoListone.tipo);
  p.setProperty('LISTONE_TURNO', chiave);
  log_('Listone', 'OK', 'Inviato nel canale', turnoListone.data, turnoListone.tipo === 'DIURNO' ? 'Diurno' : 'Notturno', prossimo ? '' : 'data scelta a mano nella Home');
  // inviato a mano (Home o /listone) dopo la fine di un turno: i tentativi automatici non lo rimandano
  const fin = prossimo ? turnoFinito_(new Date()) : null;
  if (fin) p.setProperty('FINE_TURNO', fin.chiave);
  try {
    const lista = JSON.parse(p.getProperty('PROMEMORIA') || '[]');
    const resto = lista.filter(x => chiaveTurno_(new Date(x.data), x.tipo) !== chiave);
    if (resto.length !== lista.length) p.setProperty('PROMEMORIA', JSON.stringify(resto));
  } catch (err) { console.error('Note: ' + err); }
  // inviato: la data scelta nella Home si svuota e il listone torna al prossimo turno
  svuotaDataListone_(ss);
  return true;
}

/* =====================================================================
 * STILE DEI MESSAGGI TELEGRAM (HTML di Telegram: grassetto, corsivo, citazioni)
 * Motto: meno testo, piu leggibile. Nomi come "M. Rossi", grado davanti dove serve.
 * ===================================================================== */
const GIORNI_BREVI = ['dom','lun','mar','mer','gio','ven','sab'];

/** Toglie i caratteri che Telegram in modalita HTML non accetta. */
/** Un riquadro (card) di Telegram: titolo in grassetto e righe sotto. */
function box_(titolo, righe) {
  return '<blockquote>' + (titolo ? '<b>' + titolo.toUpperCase() + '</b>\n' : '') + righe.map(r => '~ ' + r).join('\n') + '</blockquote>';
}
function esc_(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

/** "CS Rossi Mario" -> "CS M. Rossi";  "De Luca Marco" -> "M. De Luca". */
function nomeBreve_(s) {
  const p = String(s).trim().split(/\s+/);
  if (p.length < 2) return String(s).trim();
  let grado = '';
  if (p.length >= 3 && /^[A-Z0-9^.]+$/.test(p[0])) grado = p.shift() + ' ';
  const nome = p.pop();
  return grado + nome.charAt(0) + '. ' + p.join(' ');
}

/** Il listone del prossimo turno, formattato, a partire dalle colonne di appoggio del foglio Listone. */
function listoneHtml_() {
  const sh = SpreadsheetApp.getActive().getSheetByName('Listone');
  const data = sh.getRange('BM1').getValue();
  const turno = sh.getRange('BM2').getDisplayValue();
  const lavori = sh.getRange('BM6').getDisplayValue().split('\n').map(x => x.replace(/^-\s*/, '').trim()).filter(String);
  const note = sh.getRange('BM7').getDisplayValue().trim();
  const righe = sh.getRange('BL10:BR42').getDisplayValues()
    .filter(r => r[0].trim() !== '' && r[1].trim() !== '')
    .map(r => ({ cod: r[1].trim(), voce: r[2].trim(), tel: r[3].trim(), nome: esc_(nomeBreve_(r[6] || r[0])),
                 solo: esc_(nomeBreve_(r[0])) }));
  const chi = f => righe.filter(f).map(r => r.nome).join(', ');
  const voce = v => chi(r => r.voce === v);
  const cod = (...c) => chi(r => c.indexOf(r.cod) >= 0);

  const dn = turno === 'DIURNO';
  const out = [];
  out.push('<b>LISTONE ' + nomeTurno_().toUpperCase() + ' · ' + turno + '</b>');
  out.push('<i>' + GIORNI[data.getDay()] + ' ' + Utilities.formatDate(data, TZ, 'dd/MM/yyyy') +
    ' · ' + (dn ? '08:00 – 20:00' : '20:00 – 08:00') + '</i>');

  const mezzo = (titolo, capo, autista, operatori) => {
    const r = [];
    if (capo) r.push('<b>Capo</b>  ' + capo);
    if (autista) r.push('<b>Autista</b>  ' + autista);
    if (operatori) r.push('<b>Vigili</b>  ' + operatori);
    if (r.length) out.push(box_(titolo, r));
  };
  mezzo('APS', voce('APS Capo'), voce('APS Autista'), voce('APS Operatori'));
  mezzo('AS', voce('AS Capo'), voce('AS Autista'), voce('AS Operatori'));

  const altri = [['Carri diversi', voce('Carri diversi')], ['Capo distaccamento', voce('Capo distaccamento')],
                 ['Rientro', voce('Rientro')]].filter(x => x[1]);
  if (altri.length) out.push(box_('Altri incarichi', altri.map(x => '<b>' + x[0] + '</b>  ' + x[1])));

  const tel = t => righe.filter(r => r.tel === t).map(r => r.solo).join(', ');
  const t1 = tel('T1'), t2 = tel('T2');
  if (t1 || t2) out.push(box_('Telefoni', [[t1 && '<b>T1</b>  ' + t1, t2 && '<b>T2</b>  ' + t2].filter(String).join('   ·   ')]));

  // come nel foglio Listone: mantenimento con i rinforzi ("Rinforzo - Altro"); ogni altra assenza senza riquadro
  // suo (permesso, articolo, codici nuovi di categoria Assenza) va in "Permessi - Articolo"
  const rinf = righe.filter(r => r.voce === 'Rinforzi' || r.voce === 'Mantenimento').map(r => r.nome + ' (' + esc_(r.cod) + ')').join(', ');
  const categoria = {};
  SpreadsheetApp.getActive().getSheetByName('Codici').getRange('A2:C60').getDisplayValues().forEach(x => { if (x[0]) categoria[String(x[0]).trim()] = String(x[2]).trim(); });
  const propri = ['L', 'LP', 'M-INF', 'SP', 'Ro', 'RC', 'Mis'];
  const permessi = chi(r => categoria[r.cod] === 'Assenza' && propri.indexOf(r.cod) < 0 && r.voce !== 'Corso' && r.voce !== 'Mantenimento');
  const fuori = [['Rinforzo / altro', rinf], ['Salto', cod('SP')], ['Congedo', cod('L', 'LP')],
                 ['Malattia', cod('M-INF')], ['Recupero', cod('Ro', 'RC')],
                 ['Corso', chi(r => r.voce === 'Corso')],
                 ['Missione', cod('Mis')], ['Permessi / articolo', permessi]].filter(x => x[1]);
  if (fuori.length) out.push(box_('Non in squadra', fuori.map(x => '<b>' + x[0] + '</b>  ' + x[1])));

  if (lavori.length) out.push(box_('Lavori', lavori.map(voceLavoro_)));
  if (note) out.push(box_('Note', [esc_(note)]));
  if (data instanceof Date) out.push.apply(out, riquadriListone_({ data: data, tipo: turno }));
  return out.join('\n');
}

/**
 * Scrive ogni turno dell'anno nel calendario principale dell'account,
 * con l'elenco dei presenti nella descrizione. Rifa gli eventi ogni volta.
 */
function aggiornaCalendario() {
  const ss = SpreadsheetApp.getActive();
  const cal = CalendarApp.getDefaultCalendar();
  const aperti = mesiAperti_();
  if (!aperti.length) return;
  const codici = ss.getSheetByName('Codici').getRange('A2:H60').getValues()
    .filter(r => r[0] !== '');
  const presente = {}, voce = {};
  codici.forEach(r => { presente[r[0]] = r[3] === true; voce[r[0]] = r[7]; });

  // cancella gli eventi creati prima da questo script
  // i mesi presenti nel file (mese scorso ... 5 mesi avanti)
  const ultimo = aperti[aperti.length - 1];
  const da = new Date(aperti[0].anno, aperti[0].mese, 1), a = new Date(ultimo.anno, ultimo.mese + 1, 2);
  cal.getEvents(da, a).forEach(e => { if (e.getTag('turnoD') === '1') e.deleteEvent(); });

  aperti.map(x => x.sh).forEach(sh => {
    const date = sh.getRange('D3:AH3').getValues()[0];
    const nomi = sh.getRange('C8:C40').getValues().map(r => r[0]);
    const griglia = sh.getRange('D8:AH40').getDisplayValues();
    const note = sh.getRange('D42:AH42').getDisplayValues()[0];
    date.forEach((d, c) => {
      if (!(d instanceof Date) || posizione_(d) < 2) return;
      const notte = posizione_(d) === 3;
      const inizio = new Date(d.getFullYear(), d.getMonth(), d.getDate(), notte ? 20 : 8);
      const fine = new Date(inizio.getTime() + 12 * 3600000);
      const righe = [];
      nomi.forEach((n, r) => {
        const cod = griglia[r][c];
        if (n && cod) righe.push((voce[cod] || cod) + ': ' + n);
      });
      if (note[c]) righe.push('Lavori: ' + note[c]);
      const ev = cal.createEvent(nomeTurno_() + ' ' + (notte ? 'notturno' : 'diurno'), inizio, fine,
        { description: righe.join('\n') });
      ev.setTag('turnoD', '1');
    });
  });
}

/* =====================================================================
 * TELEGRAM: lavori del giorno, avvisi a parte, ferie e rinforzi
 * Proprieta script: TELEGRAM_TOKEN, TELEGRAM_CHAT (gruppo, usato se nessuno in turno ha l'ID).
 * ===================================================================== */
const GIORNI = ['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'];

/** Invia un messaggio in HTML di Telegram. Restituisce { ok, errore }. */
/** turno: a quale turno appartiene il messaggio (per il separatore); false = nessun separatore. */
function telegram_(chat, testo, turno) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  if (!token || !chat) throw new Error('Mancano TELEGRAM_TOKEN o la chat');
  if (turno !== false) separatore_(chat, turno);
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ chat_id: String(chat), text: testo, parse_mode: 'HTML',
                              link_preview_options: { is_disabled: true } }),
  });
  const ok = r.getResponseCode() === 200;
  if (!ok) console.error('Telegram (' + chat + '): ' + r.getContentText());
  return { ok: ok, errore: ok ? '' : r.getContentText() };
}
function telegramDoc_(chat, blob, didascalia, turno) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  if (!token || !chat) throw new Error('Mancano TELEGRAM_TOKEN o la chat');
  separatore_(chat, turno);
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendDocument', {
    method: 'post', muteHttpExceptions: true,
    payload: { chat_id: String(chat), caption: didascalia || '', parse_mode: 'HTML', document: blob },
  });
  const ok = r.getResponseCode() === 200;
  if (!ok) console.error('Telegram doc (' + chat + '): ' + r.getContentText());
  return ok;
}
/**
 * Separatore tra un turno e l'altro: quando un messaggio appartiene a un turno diverso
 * dall'ultimo scritto nella chat, prima si invia un messaggio con turno e data.
 * Il listone appartiene al turno che descrive (anche se inviato giorni prima),
 * i resoconti di fine turno (ferie, rinforzi) al turno appena finito.
 * turno = { data: Date, tipo: 'DIURNO' | 'NOTTURNO' }
 */
function separatore_(chat, turno) {
  if (!turno) turno = turnoDi_(new Date());
  if (!turno) return;
  const p = PropertiesService.getScriptProperties();
  const chiave = 'ULTIMO_TURNO_' + chat;
  const id = Utilities.formatDate(turno.data, TZ, 'yyyy-MM-dd') + ' ' + turno.tipo;
  if (p.getProperty(chiave) === id) return;
  p.setProperty(chiave, id);
  const d = turno.data, mesi = SpreadsheetApp.getActive().getRangeByName('MesiNome').getDisplayValues();
  const riga = '━━━━━━━━━━━━━━━━━━';
  telegram_(chat, riga + '\n<b>' + turno.tipo + '  ·  ' +
    (GIORNI[d.getDay()] + ' ' + d.getDate() + ' ' + mesi[d.getMonth()][0]).toUpperCase() + '</b>\n' + riga, false);
}

/** L'ultimo turno D iniziato prima di "momento" (diurno dalle 8, notturno dalle 20). */
function turnoDi_(momento) {
  for (let k = 0; k <= 4; k++) {
    const g = new Date(momento.getFullYear(), momento.getMonth(), momento.getDate() - k);
    const pos = posizione_(g);
    const inizio = new Date(g.getFullYear(), g.getMonth(), g.getDate(), pos === 3 ? 20 : 8);
    if ((pos === 2 || pos === 3) && inizio <= momento) return { data: g, tipo: pos === 2 ? 'DIURNO' : 'NOTTURNO' };
  }
  return null;
}

/**
 * Invia il PDF come immagine (si vede subito nella chat). Google crea l'immagine
 * dalla prima pagina del PDF caricato per un momento su Drive, poi il file va nel cestino.
 * Se l'immagine non e pronta entro ~40 secondi, invia il PDF come documento.
 * Restituisce true se Telegram ha accettato il messaggio.
 */
function telegramFoto_(chat, pdf, didascalia, turno) {
  let file = null, img = null;
  try {
    file = DriveApp.createFile(pdf.copyBlob().setName('tmp ' + pdf.getName()));
    const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
    for (let i = 0; i < 20 && !img; i++) {
      Utilities.sleep(2000);
      const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + file.getId() + '?fields=thumbnailLink',
        { headers: auth, muteHttpExceptions: true });
      const link = r.getResponseCode() === 200 ? JSON.parse(r.getContentText()).thumbnailLink : null;
      if (!link) continue;
      const f = UrlFetchApp.fetch(link.replace(/=s\d+$/, '') + '=s2400', { headers: auth, muteHttpExceptions: true });
      if (f.getResponseCode() === 200) img = f.getBlob().setName(pdf.getName().replace(/\.pdf$/, '.png'));
    }
  } catch (err) { console.error('Immagine ferie: ' + err); }
  if (file) try { file.setTrashed(true); } catch (err) {}
  if (!img) return telegramDoc_(chat, pdf, didascalia, turno);
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  separatore_(chat, turno);
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendPhoto', {
    method: 'post', muteHttpExceptions: true,
    payload: { chat_id: String(chat), caption: didascalia || '', parse_mode: 'HTML', photo: img },
  });
  if (r.getResponseCode() !== 200) {
    console.error('Telegram foto: ' + r.getContentText());
    return telegramDoc_(chat, pdf, didascalia, turno);
  }
  return true;
}
function chatGruppo_() { return PropertiesService.getScriptProperties().getProperty('TELEGRAM_CHAT'); }

/** Nomi presenti in sede (codice con "Presente in sede" = VERO) nel giorno indicato. */
function presenti_(data) {
  const ss = SpreadsheetApp.getActive();
  const sh = foglioDi_(data);
  if (!sh) return [];
  const date = sh.getRange('D3:AH3').getValues()[0];
  const col = date.findIndex(d => d instanceof Date && stripTime_(d) === stripTime_(data));
  if (col < 0) return [];
  const presente = {};
  ss.getSheetByName('Codici').getRange('A2:D60').getValues()
    .forEach(r => { if (r[0] !== '' && r[3] === true) presente[String(r[0]).trim()] = true; });
  const nomi = sh.getRange('C8:C40').getDisplayValues();
  const codici = sh.getRange(8, 4 + col, 33, 1).getDisplayValues();
  return nomi.map((n, i) => presente[String(codici[i][0]).trim()] ? String(n[0]).trim() : '')
    .filter(n => n !== '');
}

/** Tutti i messaggi vanno al gruppo Telegram (TELEGRAM_CHAT). */
function destinatari_(data) { return [chatGruppo_()]; }

/** Primo giorno (nel mese di "data") con turno D di quel tipo (2 = diurno, 3 = notturno) a partire dal giorno "dal". */
function primoTurnoDal_(data, dal, pos) {
  for (let g = dal; g <= 31; g++) {
    const d = new Date(data.getFullYear(), data.getMonth(), g);
    if (d.getMonth() !== data.getMonth()) return null;
    if (posizione_(d) === pos) return g;
  }
  return null;
}

/**
 * Lavori del foglio "Lavori programmati" per il turno D del giorno indicato.
 * conOra = false: solo quelli senza ora in colonna E (vanno nel messaggio delle 07:55);
 * conOra = numero: solo quelli con quell'ora in colonna E.
 * "Primo turno del mese": sempre e solo al primo diurno del mese.
 * "Ogni turno": a ogni turno D (diurno, notturno o entrambi, colonna C) nei mesi della colonna F.
 * "Giorno del mese": solo in quel giorno esatto (colonna B, vuota = 1) e col turno della colonna C;
 *   se quel giorno il turno D non e in servizio, per quel mese non si fa.
 * Colonna F "Solo nei mesi" (facoltativa): es. "Gen, Mag, Set" o "1, 5, 9". Vuota = tutti i mesi.
 *   Serve per i lavori a rotazione tra i turni (es. pulizia docce: un mese ogni 4 per turno).
 */
function lavori_(data, turno, conOra) {
  const righe = SpreadsheetApp.getActive().getSheetByName('Lavori programmati').getRange('A2:F200').getDisplayValues();
  const giorno = GIORNI[data.getDay()], g = data.getDate();
  const out = [];
  righe.forEach(r => {
    const quando = String(r[0]).trim(), t = String(r[2]).trim(), testo = String(r[3]).trim();
    const ora = String(r[4]).trim();
    if (testo === '') return;
    if (conOra === false ? ora !== '' : Number(ora) !== conOra || ora === '') return;
    if (!nelMese_(r[5], data.getMonth())) return;
    const okTurno = t === 'Entrambi' || t === turno;
    let ok = false;
    if (quando === 'Tutti i giorni' || quando === giorno) ok = okTurno;
    else if (quando === 'Primo turno del mese') ok = turno === 'Diurno' && primoTurnoDal_(data, 1, 2) === g;
    else if (quando === 'Giorno del mese') ok = okTurno && g === (Number(r[1]) || 1);
    else if (quando === 'Ogni turno') ok = okTurno;   // ogni turno D (col turno della colonna C) nei mesi scelti
    if (ok) out.push(testo);
  });
  return out;
}

/** "Gen, Mag, Set" / "1, 5, 9" / "" (tutti) -> il mese m (0-11) e compreso? */
function nelMese_(testo, m) {
  const p = String(testo || '').toLowerCase().split(/[\s,;\/]+/).filter(String);
  if (!p.length) return true;
  const nomi = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  return p.some(x => /^\d+$/.test(x) ? Number(x) === m + 1 : nomi.indexOf(x.slice(0, 3)) === m);
}

/**
 * Una riga di lavoro: "Immondizia: esporre vetro / umido" -> <b>Immondizia</b>  esporre vetro · umido
 * Le cose tra parentesi vanno in corsivo, piu piccole alla vista.
 */
function voceLavoro_(t) {
  let s = esc_(t).replace(/\s*\/\s*/g, ' · ').replace(/\(([^)]*)\)/g, '<i>($1)</i>');
  const m = s.match(/^([^:]{2,40}):\s*(.*)$/);
  if (m) s = '<b>' + m[1] + '</b>  ' + m[2];
  return s;
}

/** 07:55: se oggi c'e il diurno del turno D, invia i lavori del giorno al gruppo. */
function lavoriMattino() {
  const oggi = new Date();
  if (posizione_(oggi) !== 2) return;
  // il controllo quotidiano di APS e AS e scontato: non va nel messaggio
  const lista = lavori_(oggi, 'Diurno', false).filter(t => !/^controllo aps e as\b/i.test(t));
  if (!lista.length) return;
  const testo = '<b>Lavori di oggi</b>  ·  <i>' + GIORNI_BREVI[oggi.getDay()] + ' ' +
    Utilities.formatDate(oggi, TZ, 'dd/MM') + '</i>\n' + box_('', lista.map(voceLavoro_));
  destinatari_(oggi).forEach(c => telegram_(c, testo, { data: oggi, tipo: 'DIURNO' }));
}

/**
 * Ogni ora: invia i lavori che hanno un'ora in colonna E (es. immondizia alle 22),
 * se in quel momento e in servizio il turno D (diurno 8-20, notturno 20-8).
 * Per il notturno vale il giorno in cui la notte inizia.
 */
function avvisiOrari() {
  // senza webhook (bot che legge i comandi da solo) i comandi /nota si leggono qui, una volta all'ora
  if (!webhookAttivo_()) { try { leggiComandi_(); } catch (err) { console.error('Comandi: ' + err); } }
  try { fineTurno_(); } catch (err) { console.error('Fine turno: ' + err); }
  try { programmaSecondoControllo_(new Date()); } catch (err) { console.error('Secondo controllo: ' + err); }
  try { inviaPromemoria_(); } catch (err) { console.error('Note: ' + err); }
  try { if (typeof cambioRegoleFerie_ === 'function') cambioRegoleFerie_(); } catch (err) { console.error('Regole ferie: ' + err); }
  try { if (typeof avvisoFerie_ === 'function') avvisoFerie_(); } catch (err) { console.error('Avviso ferie: ' + err); }
  try { if (typeof promemoriaFerie_ === 'function') promemoriaFerie_(); } catch (err) { console.error('Promemoria ferie: ' + err); }
  try { giornoUno_(); } catch (err) { console.error('Giorno 1: ' + err); }
  try { controlloSalute_(); } catch (err) { console.error('Controllo: ' + err); }
  try { aggiornaScadenze(); } catch (err) { console.error('Scadenze: ' + err); }
  const ora = new Date();
  const h = Number(Utilities.formatDate(ora, TZ, 'H'));
  let giorno = ora, turno = null;
  if (h >= 8 && h < 20 && posizione_(ora) === 2) turno = 'Diurno';
  else if (h >= 20 && posizione_(ora) === 3) turno = 'Notturno';
  else if (h < 8) { giorno = new Date(ora.getTime() - 86400000); if (posizione_(giorno) === 3) turno = 'Notturno'; }
  if (!turno) return;
  const lista = lavori_(giorno, turno, h);
  if (!lista.length) return;
  const testo = '<b>Promemoria ' + ('0' + h).slice(-2) + ':00</b>\n' + box_('', lista.map(voceLavoro_));
  const t = { data: new Date(giorno.getFullYear(), giorno.getMonth(), giorno.getDate()), tipo: turno.toUpperCase() };
  destinatari_(giorno).forEach(c => telegram_(c, testo, t));
}

/* ---------- Ferie per CT: PDF, Telegram ed email al CT ---------- */

/** Indirizzi da una cella: piu email separate da virgola (o punto e virgola / spazio). */
function indirizzi_(nome) {
  const r = SpreadsheetApp.getActive().getRangeByName(nome);
  if (!r) return '';
  return String(r.getDisplayValue()).split(/[,;\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)).join(',');
}
function emailCT_() { return indirizzi_('EmailCT'); }

/** PDF di "Ferie per CT" per il mese m = { anno, mese }. Rimette poi il mese che c'era. */
// Usa DriveApp (permesso Drive) per esportare il PDF e crearne l'immagine
function pdfFerie_(m) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName('Ferie per CT');
  const cella = sh.getRange(CELLE_MESE['Ferie per CT']);
  const prima = cella.getValue();
  cella.setValue(sceltaMese_(m.anno, m.mese));
  SpreadsheetApp.flush();
  nascondiGiorniFerie_(ss); nascondiRigheFerie_(ss);
  SpreadsheetApp.flush();
  const blob = esportaPdf_(sh, '', false);
  cella.setValue(prima);
  SpreadsheetApp.flush();
  nascondiGiorniFerie_(ss); nascondiRigheFerie_(ss);
  return blob.setName('Ferie ' + nomeTurno_() + ' ' + NOMI_MESI[m.mese] + ' ' + m.anno + '.pdf');
}

/** PDF di un foglio (o solo di un intervallo, es. 'AZ1:BA45'). */
/** Formato carta su misura (pollici) per un intervallo: larghezza e altezza delle sole righe/colonne visibili, piu i margini. */
function misuraPagina_(sh, intervallo) {
  const r = sh.getRange(intervallo);
  let w = 0, h = 0;
  for (let c = r.getColumn(); c <= r.getLastColumn(); c++) if (!sh.isColumnHiddenByUser(c)) w += sh.getColumnWidth(c);
  for (let i = r.getRow(); i <= r.getLastRow(); i++) if (!sh.isRowHiddenByUser(i) && !sh.isRowHiddenByFilter(i)) h += sh.getRowHeight(i);
  const m = 0.15; // margine per lato
  return (w / 96 + 2 * m + 0.05).toFixed(2) + 'x' + (h / 96 + 2 * m + 0.05).toFixed(2);
}

/** PDF ritagliato sull'intervallo (per le immagini Telegram); se il formato su misura non e accettato, A4 adattato alla pagina. */
function esportaPdfRitagliato_(sh, intervallo) {
  const id = sh.getParent().getId(), gid = sh.getSheetId();
  const base = 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=pdf&gid=' + gid +
    '&range=' + encodeURIComponent(intervallo) + '&portrait=true&scale=4&gridlines=false&printtitle=false&sheetnames=false' +
    '&pagenum=UNDEFINED&horizontal_alignment=CENTER&vertical_alignment=TOP' +
    '&top_margin=0.15&bottom_margin=0.15&left_margin=0.15&right_margin=0.15';
  const opz = { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  const r = UrlFetchApp.fetch(base + '&size=' + misuraPagina_(sh, intervallo), opz);
  if (r.getResponseCode() === 200 && r.getBlob().getContentType() === 'application/pdf') return r.getBlob();
  return esportaPdf_(sh, intervallo, true, true);
}

function esportaPdf_(sh, intervallo, verticale, unaPagina) {
  const url = 'https://docs.google.com/spreadsheets/d/' + sh.getParent().getId() + '/export?format=pdf&gid=' + sh.getSheetId() +
    (intervallo ? '&range=' + encodeURIComponent(intervallo) : '') +
    '&size=A4&portrait=' + (verticale ? 'true' : 'false') + (unaPagina ? '&scale=4' : '&fitw=true') + '&gridlines=false&printtitle=false&sheetnames=false' +
    '&pagenum=UNDEFINED&top_margin=0.4&bottom_margin=0.4&left_margin=0.4&right_margin=0.4';
  const r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Esportazione PDF non riuscita: ' + r.getResponseCode());
  return r.getBlob();
}

/**
 * Stampa del listone: un PDF A4 di due pagine, pronto da stampare.
 * Pagina 1 = il listone (A1:AD55). Pagina 2 = le qualifiche in servizio (AV:BJ), con un titolo.
 * Lavora su una copia temporanea con i soli valori (il foglio vero non cambia); il PDF va nella cartella del file.
 */
const STAMPA_P1 = { col: [1, 30], righe: [1, 55] };
const STAMPA_P2 = { col: [48, 62], righe: [1, 30] };

function stampaListone() {
  const ss = SpreadsheetApp.getActive(), ui = SpreadsheetApp.getUi();
  const lis = ss.getSheetByName('Listone');
  if (lis.getRange('BM4').getDisplayValue() === '') {
    ui.alert('Il listone e vuoto: scegli una data nella Home o sopra "Servizio del" nel Listone o aspetta il prossimo turno.');
    return;
  }
  const f = pdfListone_(ss, lis);
  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">' +
    '<p>Il PDF del listone e pronto (2 pagine A4).</p>' +
    '<p><a href="' + esc_(f.getUrl()) + '" target="_blank" rel="noopener" ' +
    'style="display:inline-block;padding:8px 14px;background:#18181b;color:#fff;border-radius:6px;text-decoration:none">Apri e stampa</a></p>' +
    '<p style="color:#555;font-size:12px">Si apre in Drive: usa l\'icona della stampante. Il file "' + esc_(f.getName()) +
    '" sta nella cartella del foglio e viene sostituito alla prossima stampa.</p></div>').setWidth(380).setHeight(200);
  ui.showModalDialog(html, 'Stampa listone');
}

/** Crea (o sostituisce) il PDF di stampa e restituisce il file Drive. */
function pdfListone_(ss, lis) {
  const tmp = SpreadsheetApp.create('tmp stampa listone');
  try {
    const p1 = copiaValori_(lis, tmp, 'Pagina 1');
    const p2 = copiaValori_(lis, tmp, 'Pagina 2');
    tmp.deleteSheet(tmp.getSheets()[0]);
    soloArea_(p1, STAMPA_P1);
    soloArea_(p2, STAMPA_P2);
    p2.getImages().forEach(i => i.remove());   // i loghi stanno nella prima pagina
    p1.getRange('E4:K4').setBackground(null);   // il giallo della data serve solo a schermo
    // titolo della seconda pagina
    const tipo = lis.getRange('BM2').getDisplayValue();
    const giorno = Utilities.formatDate(lis.getRange('BM1').getValue(), TZ, 'dd/MM/yyyy');
    const c0 = STAMPA_P2.col[0], larg = STAMPA_P2.col[1] - c0 + 1;
    p2.getRange(2, c0, 1, larg).merge().setValue('Qualifiche in servizio')
      .setFontFamily('Arial').setFontSize(14).setFontWeight('bold').setHorizontalAlignment('center').setVerticalAlignment('middle');
    p2.getRange(4, c0, 1, larg).merge().setValue(nomeTurno_() + '  ·  ' + giorno + '  ·  ' + (tipo === 'NOTTURNO' ? 'Notturno' : 'Diurno'))
      .setFontFamily('Arial').setFontSize(11).setHorizontalAlignment('center').setVerticalAlignment('middle');
    SpreadsheetApp.flush();
    const url = 'https://docs.google.com/spreadsheets/d/' + tmp.getId() + '/export?format=pdf' +
      '&size=A4&portrait=true&scale=4&gridlines=false&printtitle=false&sheetnames=false&pagenum=UNDEFINED' +
      '&horizontal_alignment=CENTER&vertical_alignment=TOP' +
      '&top_margin=0.4&bottom_margin=0.4&left_margin=0.4&right_margin=0.4';
    const r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Esportazione PDF non riuscita: ' + r.getResponseCode());
    const nome = 'Listone da stampare - ' + nomeTurno_() + '.pdf';
    const cartelle = DriveApp.getFileById(ss.getId()).getParents();
    const cartella = cartelle.hasNext() ? cartelle.next() : DriveApp.getRootFolder();
    const vecchi = cartella.getFilesByName(nome);
    while (vecchi.hasNext()) vecchi.next().setTrashed(true);
    return cartella.createFile(r.getBlob().setName(nome));
  } finally {
    DriveApp.getFileById(tmp.getId()).setTrashed(true);
  }
}

/** Copia il foglio nel file temporaneo e ci scrive sopra i valori come si vedono (le formule li' non funzionerebbero). */
function copiaValori_(sh, dest, nome) {
  const c = sh.copyTo(dest).setName(nome);
  const righe = Math.max(STAMPA_P1.righe[1], STAMPA_P2.righe[1]), col = STAMPA_P2.col[1];
  const vis = sh.getRange(1, 1, righe, col).getDisplayValues();
  c.getRange(1, 1, righe, col).clearContent().setNumberFormat('@').setValues(vis);
  return c;
}

/** Nasconde tutto quello che sta fuori dall'area di stampa. */
function soloArea_(sh, a) {
  const maxC = sh.getMaxColumns(), maxR = sh.getMaxRows();
  sh.showColumns(1, maxC); sh.showRows(1, maxR);
  if (a.col[0] > 1) sh.hideColumns(1, a.col[0] - 1);
  if (a.col[1] < maxC) sh.hideColumns(a.col[1] + 1, maxC - a.col[1]);
  if (a.righe[0] > 1) sh.hideRows(1, a.righe[0] - 1);
  if (a.righe[1] < maxR) sh.hideRows(a.righe[1] + 1, maxR - a.righe[1]);
}

/** mesi: [{ anno, mese }]. */
function inviaFerie_(mesi, motivo, email, telegram) {
  const conAnno = m => NOMI_MESI[m.mese] + ' ' + m.anno;   // ogni mese col suo anno (dicembre 2026 e gennaio 2027)
  const pdf = mesi.map(m => pdfFerie_(m));
  const titolo = 'Programma ferie ' + nomeTurno_() + ' - ' + mesi.map(conAnno).join(' e ');
  if (telegram) pdf.forEach((b, i) => telegramFoto_(chatGruppo_(), b,
    '<b>Piano ferie · ' + conAnno(mesi[i]) + '</b>\n<i>' +
    (motivo === 'aggiornato' ? 'Aggiornato il ' + Utilities.formatDate(new Date(), TZ, 'dd/MM') : esc_(motivo)) +
    '  ·  ' + nomeTurno_() + '</i>'));
  const a = emailCT_();
  if (email && a) {
    MailApp.sendEmail({ to: a, subject: titolo,
      body: 'Buongiorno,\nin allegato il programma ferie del ' + nomeTurno_() + ' (' + motivo + ').\n\n' + firmaEmail_(),
      attachments: pdf });
    segnaFerieCT_(mesi, motivo);   // solo dopo che Gmail l'ha presa: per le scadenze in Home
  }
}

/** Ricorda l'ultimo invio delle ferie al CT e, se c'era il mese prossimo, che l'invio mensile e fatto. */
function segnaFerieCT_(mesi, motivo) {
  try {
    const p = PropertiesService.getScriptProperties(), oggi = new Date();
    const dopo = spostaMese_(oggi.getFullYear(), oggi.getMonth(), 1);
    p.setProperty('FERIE_CT_ULTIMO', JSON.stringify({ quando: oggi.getTime(), motivo: String(motivo || ''),
      mesi: mesi.map(m => NOMI_MESI[m.mese].slice(0, 3) + ' ' + m.anno).join(', ') }));
    if (mesi.some(m => m.anno === dopo.anno && m.mese === dopo.mese))
      p.setProperty('FERIE_CT_MENSILE', etichettaMese_(oggi.getFullYear(), oggi.getMonth()));
  } catch (err) { console.error('Ferie CT segnate: ' + err); }
}

/**
 * Impronta delle ferie, mese per mese: { "2027-01": "...", ... }. Conta solo il codice ferie (L) nelle celle
 * delle persone: cambia solo se qualcuno mette o toglie una L. Ordinata, cosi spostare una riga non e un cambiamento.
 * (Proprieta IMPRONTA_FERIE_L: con il formato nuovo la prima volta si salva e basta, senza inviare.)
 */
function improntaFerie_() {
  const codice = regole_().codice || 'L';
  const out = {};
  mesiAperti_().forEach(x => {
    const parti = [];
    x.sh.getRange('A8:AH40').getDisplayValues().forEach(r => {
      const nome = String(r[2]).trim();
      if (!nome || nome === '0') return;
      r.slice(3).forEach((c, j) => { if (String(c).trim() === codice) parti.push(nome + '|' + j); });
    });
    parti.sort();
    out[etichettaMese_(x.anno, x.mese)] = parti.length ? Utilities.base64Encode(Utilities.computeDigest(
      Utilities.DigestAlgorithm.MD5, parti.join('#'), Utilities.Charset.UTF_8)) : '';
  });
  return out;
}

/**
 * A fine turno: se qualcuno ha messo o tolto una L nel mese corrente o (dal 16) nel successivo, invia il PDF
 * solo dei mesi cambiati (Telegram nel canale ed email al CT). Le L dei mesi piu avanti non mandano nulla.
 * Se "fineDiurno" e l'ultimo diurno prima del 16, invia comunque al CT il mese successivo.
 */
function controlloFerie_(fineDiurno) {
  const p = PropertiesService.getScriptProperties();
  const oggi = new Date(), m = oggi.getMonth();
  const dopo = new Date(oggi.getFullYear(), m + 1, 1);   // a dicembre: gennaio dell'anno dopo, che e gia nel file
  const ceDopo = !!foglioDi_(dopo);
  const questo = { anno: oggi.getFullYear(), mese: m }, prossimo = { anno: dopo.getFullYear(), mese: dopo.getMonth() };
  const mesi = [questo]; if (ceDopo) mesi.push(prossimo);
  const nuova = improntaFerie_();
  let vecchia = null;
  try { vecchia = JSON.parse(p.getProperty('IMPRONTA_FERIE_L') || 'null'); } catch (err) {}
  // cambiati: solo mese corrente e successivo, se c'erano gia nell'impronta e sono diversi
  // il mese successivo solo dal 16: prima lo manda l'invio mensile (ultimo diurno prima del 16)
  const cambiati = vecchia === null ? [] : mesi.filter(x => {
    if (x === prossimo && oggi.getDate() <= 15) return false;
    const k = etichettaMese_(x.anno, x.mese);
    return (k in vecchia) ? vecchia[k] !== nuova[k] : nuova[k] !== '';
  });
  let ultimoPrima16 = false;
  if (fineDiurno && oggi.getDate() < 16 && ceDopo) {
    const fra4 = new Date(oggi.getTime() + 4 * 86400000);
    ultimoPrima16 = fra4.getMonth() !== m || fra4.getDate() >= 16;
  }
  if (cambiati.length) inviaFerie_(cambiati, 'aggiornato', true, true);
  // l'invio mensile parte anche se nello stesso turno e cambiato il mese corrente (prima lo saltava)
  if (ultimoPrima16 && cambiati.indexOf(prossimo) < 0) inviaFerie_([prossimo], 'invio mensile', true, false);
  p.setProperty('IMPRONTA_FERIE_L', JSON.stringify(nuova));
}

/* ---------- Rinforzi: resoconto su Telegram se cambiato ---------- */

/** Rinforzi dell'anno: { nome breve: ["13/12 RE", ...] } dal foglio Rinforzi. */
function elencoRinforzi_() {
  const v = SpreadsheetApp.getActive().getSheetByName('Rinforzi').getRange('A4:AZ80').getDisplayValues();
  const out = {};
  v.forEach(r => {
    if (String(r[0]).trim() === '') return;
    const c = r.slice(2).map(x => String(x).trim()).filter(String);
    if (c.length) out[nomeBreve_(r[0])] = c;
  });
  return out;
}

/** Messaggio: prima le novita, poi il riepilogo dell'anno in un riquadro che si apre col tocco. */
function testoRinforzi_(ora, prima) {
  const anno = annoRinforzi_();
  const nuovi = [], tolti = [];
  Object.keys(ora).forEach(n => (ora[n] || []).forEach(x => { if (!(prima[n] || []).includes(x)) nuovi.push([n, x]); }));
  Object.keys(prima).forEach(n => (prima[n] || []).forEach(x => { if (!(ora[n] || []).includes(x)) tolti.push([n, x]); }));
  const riga = x => '<b>' + esc_(x[0]) + '</b>  ' + esc_(x[1]);
  const tot = Object.keys(ora).reduce((a, n) => a + ora[n].length, 0);
  const out = ['<b>Rinforzi aggiornati</b>'];
  if (nuovi.length) out.push(box_('Nuovi', nuovi.map(riga)));
  if (tolti.length) out.push(box_('Tolti', tolti.map(riga)));
  const elenco = Object.keys(ora).sort((a, b) => ora[b].length - ora[a].length || a.localeCompare(b))
    .map(n => '<b>' + esc_(n) + '</b>  ' + ora[n].length + '\n' + esc_(ora[n].join(' · ')));
  out.push('<b>Totale ' + anno + ': ' + tot + '</b>');
  if (elenco.length) out.push('<blockquote expandable>' + elenco.join('\n') + '</blockquote>');
  return out.join('\n');
}
function controlloRinforzi_() {
  const p = PropertiesService.getScriptProperties();
  const ora = elencoRinforzi_();
  // una chiave per anno: il 1 gennaio il foglio riparte da zero senza mandare un finto "tolti tutti"
  const chiave = 'ELENCO_RINFORZI_' + annoRinforzi_();
  const json = JSON.stringify(ora), vecchio = p.getProperty(chiave);
  if (vecchio !== null && vecchio !== json) telegram_(chatGruppo_(), testoRinforzi_(ora, JSON.parse(vecchio)));
  p.setProperty(chiave, json);
}

/** Da menu, per provare: invia subito le ferie del mese corrente su Telegram come immagine (nessuna email). */
function provaInvioFerie() {
  const oggi = new Date();
  inviaFerie_([{ anno: oggi.getFullYear(), mese: oggi.getMonth() }], 'prova', false, true);
}

/* =====================================================================
 * COMANDO /nota NEL GRUPPO O NEL CANALE
 * Nel canale il bot deve essere amministratore con il permesso "Pubblica messaggi".
 * "/nota testo" scrive la nota nel foglio Servizio, riga 42 ("Lavori / note del turno"), nella colonna
 * del prossimo turno D. Se il listone di quel turno non e ancora partito, la nota esce nel listone (riquadro Note);
 * se e gia partito, il bot la manda all'inizio del turno (controllo delle 08:05/20:05, o quello orario).
 * "/nota" da sola mostra le note del prossimo turno. Con il webhook il comando arriva subito.
 * ===================================================================== */

/** Inizio del prossimo turno D dopo "momento": { data, tipo, inizio }. */
function prossimoTurno_(momento) {
  for (let k = 0; k <= 5; k++) {
    const g = new Date(momento.getFullYear(), momento.getMonth(), momento.getDate() + k);
    const pos = posizione_(g);
    if (pos !== 2 && pos !== 3) continue;
    const inizio = new Date(g.getFullYear(), g.getMonth(), g.getDate(), pos === 2 ? 8 : 20);
    if (inizio > momento) return { data: g, tipo: pos === 2 ? 'DIURNO' : 'NOTTURNO', inizio: inizio };
  }
  return null;
}
function etichettaTurno_(t) {
  const mesi = SpreadsheetApp.getActive().getRangeByName('MesiNome').getDisplayValues();
  return t.tipo.charAt(0) + t.tipo.slice(1).toLowerCase() + ' ' + GIORNI[t.data.getDay()].toLowerCase() + ' ' +
    t.data.getDate() + ' ' + mesi[t.data.getMonth()][0].toLowerCase();
}

/** Mostra /nota nel menu comandi di Telegram. */
function registraComandi_() {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  if (!token) return;
  UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/setMyCommands', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ commands: [{ command: 'nota', description: 'Nota per l\'inizio del prossimo turno' },
      { command: 'avviso', description: 'Avviso per un giorno: esce nel listone del turno prima' }] }),
  });
}

function rispondi_(chat, idMessaggio, testo) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ chat_id: String(chat), text: testo, parse_mode: 'HTML',
      reply_parameters: { message_id: idMessaggio, allow_sending_without_reply: true } }),
  });
}

/**
 * Non c'e piu un trigger ogni 5 minuti: con il webhook /nota arriva subito (doPost), il resto lo fanno
 * i controlli delle 08:05/20:05 e quello orario. Resta solo per chi la esegue a mano.
 */
function comandiTelegram() {
  if (!webhookAttivo_()) leggiComandi_();
  inviaPromemoria_();
}

function leggiComandi_() {
  const p = PropertiesService.getScriptProperties();
  const token = p.getProperty('TELEGRAM_TOKEN'), gruppo = String(chatGruppo_());
  if (!token) return;
  const offset = Number(p.getProperty('TG_OFFSET') || 0);
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getUpdates?timeout=0&allowed_updates=' +
    encodeURIComponent('["message","channel_post"]') + (offset ? '&offset=' + offset : ''), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { console.error('getUpdates: ' + r.getContentText()); return; }
  const lista = JSON.parse(p.getProperty('PROMEMORIA') || '[]');
  let ultimo = offset - 1;
  JSON.parse(r.getContentText()).result.forEach(u => {
    ultimo = Math.max(ultimo, u.update_id);
    const m = u.message || u.channel_post;   // nel canale i post arrivano come channel_post
    if (!gestisciAvviso_(m)) gestisciNota_(m, lista);
  });
  if (ultimo >= offset) p.setProperty('TG_OFFSET', String(ultimo + 1));
  p.setProperty('PROMEMORIA', JSON.stringify(lista));
}

/** Un messaggio del gruppo/canale: se e /nota, la salva in "lista" (o mostra quelle in attesa). */
function gestisciNota_(m, lista) {
  const gruppo = String(chatGruppo_());
  if (!m || !m.text || String(m.chat.id) !== gruppo) return;
  const cmd = m.text.match(/^\/(nota)(@\S+)?(?:\s+([\s\S]+))?$/i);
  if (!cmd) return;
  const testo = (cmd[3] || '').trim();
  if (!testo) {
    const pt = prossimoTurno_(new Date(m.date * 1000)), sh = pt && foglioDi_(pt.data);
    let note = '';
    if (sh) {
      const date = sh.getRange('D3:AH3').getValues()[0];
      const c = date.findIndex(d => d instanceof Date && stripTime_(d) === stripTime_(pt.data));
      if (c >= 0) note = String(sh.getRange(42, 4 + c).getDisplayValue()).trim();
    }
    rispondi_(gruppo, m.message_id, note
      ? '<b>Note del turno: ' + esc_(etichettaTurno_(pt)) + '</b>\n' + note.split('\n').map(x => '~ ' + esc_(x)).join('\n')
      : 'Nessuna nota per il prossimo turno.\nPer aggiungerne una: <code>/nota testo</code>');
    return;
  }
  const t = prossimoTurno_(new Date(m.date * 1000));
  if (!t) return;
  const da = m.from ? nomeBreve_(((m.from.last_name || '') + ' ' + (m.from.first_name || '')).trim()) || m.from.username || ''
    : (m.author_signature || '');
  const nelFoglio = scriviNotaFoglio_(t.data, testo);
  // il listone di quel turno e gia partito? allora la nota va mandata a parte, all'inizio del turno
  const giaPartito = PropertiesService.getScriptProperties().getProperty('LISTONE_TURNO') === chiaveTurno_(t.data, t.tipo);
  if (giaPartito || !nelFoglio) lista.push({ testo: testo, da: da, inizio: t.inizio.getTime(), data: t.data.getTime(), tipo: t.tipo });
  rispondi_(gruppo, m.message_id, 'Nota salvata per il turno: <b>' + esc_(etichettaTurno_(t)) + '</b>\n<i>' +
    (nelFoglio ? 'Scritta nel foglio Servizio (riga note). ' : '') +
    (giaPartito || !nelFoglio ? 'Arriva qui all\'inizio del turno.' : 'Esce nel listone del turno.') + '</i>');
}

function chiaveTurno_(data, tipo) { return Utilities.formatDate(data, TZ, 'yyyy-MM-dd') + ' ' + tipo; }

/** Aggiunge la nota nella riga 42 del foglio Servizio, colonna del giorno del turno. false se non si puo. */
function scriviNotaFoglio_(data, testo) {
  try {
    const sh = foglioDi_(data);
    if (!sh || bloccato_(sh)) return false;
    const date = sh.getRange('D3:AH3').getValues()[0];
    const c = date.findIndex(d => d instanceof Date && stripTime_(d) === stripTime_(data));
    if (c < 0) return false;
    const cella = sh.getRange(42, 4 + c), ora = String(cella.getDisplayValue()).trim();
    cella.setValue(testo_(ora ? ora + '\n' + testo : testo));
    return true;
  } catch (err) {
    console.error('Nota nel foglio: ' + err);
    return false;
  }
}

/** Invia, raggruppati in una card, i promemoria del turno appena iniziato. */
function inviaPromemoria_() {
  const p = PropertiesService.getScriptProperties();
  const lista = JSON.parse(p.getProperty('PROMEMORIA') || '[]');
  const ora = Date.now();
  const pronti = lista.filter(x => x.inizio <= ora);
  if (!pronti.length) return;
  p.setProperty('PROMEMORIA', JSON.stringify(lista.filter(x => x.inizio > ora)));
  const gruppi = {};
  pronti.forEach(x => { const k = x.data + x.tipo; (gruppi[k] = gruppi[k] || []).push(x); });
  Object.keys(gruppi).forEach(k => {
    const g = gruppi[k], t = { data: new Date(g[0].data), tipo: g[0].tipo };
    telegram_(chatGruppo_(), box_('Note per il turno', g.map(x => esc_(x.testo) + (x.da ? '  <i>(' + esc_(x.da) + ')</i>' : ''))), t);
  });
}

/* =====================================================================
 * BUONI PASTO: QUOTA MENSA DI OGNUNO (Buoni Pasto, colonne AZ-BA)
 * Il giorno 1 di ogni mese, dalle 08:00, invia il mese precedente: email al Capo distaccamento e Telegram al gruppo.
 * ===================================================================== */

/**
 * Buoni Pasto del mese m = { anno, mese }:
 * - email al Capo distaccamento (Impostazioni, EmailCD) con il PDF della tabella di sinistra (A-AH);
 * - Telegram al gruppo con l'immagine della parte AZ-BA (quota mensa di ognuno e totale).
 * Le righe vuote vengono nascoste, poi il foglio torna al mese che c'era.
 * Restituisce { email, mensa }: true per ogni parte partita davvero. Ogni parte riuscita si segna (segnaBuoni_,
 * Anni.gs), da qualunque strada parta l'invio: cosi il controllo del mattino non la chiede piu.
 */
function inviaBuoni_(m, email, telegram) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName('Buoni Pasto');
  const nomi = NOMI_MESI, mese = m.mese, anno = m.anno;
  const cella = sh.getRange(CELLE_MESE['Buoni Pasto']);
  const prima = cella.getValue();
  const indirizzo = indirizzi_('EmailCD');
  cella.setValue(sceltaMese_(anno, mese));
  SpreadsheetApp.flush();
  nascondiRigheBuoni_(ss);
  SpreadsheetApp.flush();
  const totale = sh.getRange('BA45').getDisplayValue();
  let tabella = null, quote = null;
  try {
    if (email && indirizzo) tabella = conFirma_(sh, () => esportaPdf_(sh, 'A1:AH58', false, true));
    if (telegram) quote = esportaPdfRitagliato_(sh, 'AZ1:BA45');
  } finally {
    cella.setValue(prima);
    SpreadsheetApp.flush();
    nascondiRigheBuoni_(ss);
  }
  const titolo = 'Buoni pasto ' + nomeTurno_() + ' - ' + nomi[mese] + ' ' + anno;
  const partiti = { email: false, mensa: false };
  if (tabella) {
    MailApp.sendEmail({ to: indirizzo, subject: titolo,
      body: 'Buongiorno,\nin allegato l\'elenco del personale che ha usufruito del servizio mensa nel mese di ' +
        nomi[mese] + ' ' + anno + '.\n\n' + firmaEmail_(),
      attachments: [tabella.setName(titolo + '.pdf')] });
    partiti.email = true;
    segnaBuoni_(m, 'email');
  }
  if (quote) partiti.mensa = telegramFoto_(chatGruppo_(), quote.setName('Quote mensa ' + nomi[mese] + ' ' + anno + '.pdf'),
    '<b>Buoni pasto · ' + nomi[mese] + ' ' + anno + '</b>\n<i>Quota mensa da versare  ·  totale ' + esc_(totale) + '</i>');
  if (partiti.mensa) segnaBuoni_(m, 'mensa');
  return partiti;
}

/* L'invio del giorno 1 ora lo fa giornoUno_ (Anni.gs), dopo aver bloccato il mese scorso. */

/** Il mese scorso { anno, mese } se e nel file, altrimenti il mese corrente. */
function meseScorsoNelFile_() {
  const ora = new Date(), prec = new Date(ora.getFullYear(), ora.getMonth() - 1, 1);
  const d = foglioDi_(prec) ? prec : ora;
  return { anno: d.getFullYear(), mese: d.getMonth() };
}

/** Da menu: invia subito il resoconto del mese scorso su Telegram. */
function provaBuoniMensili() { inviaBuoni_(meseScorsoNelFile_(), false, true); }

/** Da menu: invia subito per email al Capo distaccamento i buoni pasto del mese scorso. */
function provaEmailBuoni() { inviaBuoni_(meseScorsoNelFile_(), true, false); }

/* =====================================================================
 * ASPETTO DEI FOGLI SERVIZIO
 * Colonne dei turni larghe e colorate (diurno giallo, notturno lilla), giorni liberi stretti
 * e bianchi, sabato e domenica in rosso, intestazioni scure. Si puo rilanciare quando si vuole
 * (anche sul file del nuovo anno): legge i turni dalla riga 4 di ogni mese.
 * ===================================================================== */
/** Colori dei codici come nel vecchio file Excel (12 Dicembre): [codice, sfondo, testo, grassetto]. */
const COLORI_CODICI = [
  ['CAS', '#e46c0a'], ['AS', '#e46c0a'], ['AS+T', '#e46c0a'], ['AS+T2', '#e46c0a'],
  ['AAS', '#e46c0a'], ['AAS+T', '#e46c0a'], ['AAS+T2', '#e46c0a'],
  ['SP', '#0000d4', '#ffffff'], ['Ro', '#404040', '#ffff00'], ['L', '#1fb714', '#ffffff'],
  ['LP', '#00b050', '#ffffff'], ['M-INF', '#dd0806', '#ffffff'], ['PR', '#000000', '#ffffff'],
  ['ART', '#000000', '#ffffff'], ['Mis', '#ffff00'], ['Cors.', '#f03cb4', '#ffffff'],
  ['MANT.', '#00b0f0', '#ffff00'], ['RIENTRO', '#984807', '#ffffff'],
  ['R-CE', null, '#ff3399', true], ['R-LT', null, '#ff3399', true], ['R-MA', null, '#ff3399', true],
  ['R-DW', null, '#ff3399', true], ['R-SA', null, '#ff3399', true], ['R-SSG', null, '#ff3399', true],
  ['R-RHO', null, '#ff3399', true], ['R-LEG', null, '#ff3399', true], ['R-GZ', null, '#ff3399', true],
];

function formattaServizio() {
  const ss = SpreadsheetApp.getActive();
  const TINTE = ['#fff8e1', '#eee8f7'];
  const dim = dimensioniServizio_();
  mesiAperti_(ss).forEach(x => {
    const sh = x.sh;
    sh.setColumnWidths(1, 2, 48);
    sh.setColumnWidth(3, 190);
    sh.setRowHeight(1, 30); sh.setRowHeight(3, 24); sh.setRowHeights(5, 2, 22);
    sh.setRowHeight(7, 26); sh.setRowHeights(26, 16, 24);
    applicaDimensioni_(sh, dim);   // colonne dei turni e righe del personale come nel mese corrente
    sh.getRange('D3:AH41').setHorizontalAlignment('center').setVerticalAlignment('middle');
    sh.getRange('A7:C41').setVerticalAlignment('middle');
    sh.getRange('A8:B40').setHorizontalAlignment('center');
    sh.getRange('A7:AH7').setBackground('#37474f').setFontColor('#ffffff').setFontWeight('bold');
    sh.getRange('A26:AH26').setBackground('#607d8b').setFontColor('#ffffff').setFontWeight('bold');
    sh.getRange('C1').setFontSize(14).setFontWeight('bold').setVerticalAlignment('middle');
    sh.getRange('A41:AH41').setFontWeight('bold');
    sh.getRange('D8:AH40').setFontWeight('bold');

    // regole colore: si tiene solo quella del personale non attivo; i colori dei codici sono quelli del vecchio Excel
    const tenute = sh.getConditionalFormatRules().filter(r => {
      const c = r.getBooleanCondition();
      return c && /Personale/.test(String(c.getCriteriaValues()[0] || ''));
    });
    const tutto = [sh.getRange('D8:AH40')];
    const codici = COLORI_CODICI.map(([cod, bg, fc, bold]) => {
      let b = SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(cod).setRanges(tutto);
      if (bg) b = b.setBackground(bg);
      if (fc) b = b.setFontColor(fc);
      if (bold) b = b.setBold(true);
      return b.build();
    });
    const corpo = [sh.getRange('D8:AH25'), sh.getRange('D27:AH40')], testa = [sh.getRange('D3:AH6')];
    const nuova = (rng, f, bg, grassetto, rosso) => {
      let b = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(f).setRanges(rng);
      if (bg) b = b.setBackground(bg);
      if (grassetto) b = b.setBold(true);
      if (rosso) b = b.setFontColor('#c62828');
      return b.build();
    };
    const wk = '((D$5="sab")+(D$5="dom"))';
    sh.setConditionalFormatRules(tenute.concat(codici, [
      nuova(corpo, '=D$4="D"', TINTE[0]),
      nuova(corpo, '=D$4="N"', TINTE[1]),
      nuova(testa, '=(D$4="D")*' + wk, '#ffe08a', true, true),
      nuova(testa, '=(D$4="N")*' + wk, '#d6ccee', true, true),
      nuova(testa, '=D$4="D"', '#ffe08a', true),
      nuova(testa, '=D$4="N"', '#d6ccee', true),
      nuova(testa, '=' + wk, null, false, true),
    ]));
  });
  try { ss.toast('Fogli Servizio formattati', nomeTurno_(), 5); } catch (e) {}
}

/* =====================================================================
 * FIRMA SOTTO LA TABELLA DEI BUONI PASTO (solo nel PDF inviato per email)
 * La firma viene messa per un momento sotto la tabella (righe 52-58, a destra),
 * si crea il PDF e poi si toglie: nel foglio non resta niente.
 * ===================================================================== */
function conFirma_(sh, esporta) {
  const firma = firmaPng_();
  if (!firma) return esporta();
  const blob = Utilities.newBlob(Utilities.base64Decode(firma), 'image/png', 'firma.png');
  const img = sh.insertImage(blob, 27, 52, 10, 2);
  img.setWidth(190).setHeight(78);
  SpreadsheetApp.flush();
  try { return esporta(); }
  finally {
    img.remove();
    SpreadsheetApp.flush();
  }
}

/**
 * Firma (PNG in base64) nelle Proprieta script, chiave FIRMA_PNG: non sta nel codice, che e pubblico su GitHub.
 * Per cambiarla: Impostazioni progetto > Proprieta script > FIRMA_PNG. Senza firma il PDF parte lo stesso.
 */
function firmaPng_() { return PropertiesService.getScriptProperties().getProperty('FIRMA_PNG') || ''; }

/* =====================================================================
 * AVVISI PER IL TURNO DOPO e PERMESSI BREVI: due righe del foglio Servizio, sotto "Lavori / note del turno" (42).
 * Riga 43 "Avvisi": una cosa da sapere prima, nella colonna del giorno (es. visita delle scuole venerdi 25).
 *   Esce nel listone del turno PRIMA (riquadro "Turno dopo"), cosi la squadra lo sa in anticipo.
 *   Un avviso in un giorno senza turno D vale per il primo turno D dopo quel giorno.
 *   Anche dal canale: "/avviso 25/12 visita delle scuole"; "/avviso" da solo mostra i prossimi.
 * Righe 44 "Entra dopo" e 45 "Esce prima" (permessi brevi): nella colonna del turno si scelgono dal menu una o piu
 *   persone (nomi di Personale, come le altre celle: dato per persona, si conta nel riepilogo dell'anno).
 *   L'orario, se serve, va nella nota della cella (tasto destro > Inserisci nota), es. "09:00".
 *   Escono nel listone di quel turno, nel canale. Non sono un cambio di ferie: non vanno mai al CT.
 *   Il codice della persona nella sua riga (ruolo del turno) resta com'e.
 * ===================================================================== */
const RIGA_AVVISI = 43, RIGA_ENTRA = 44, RIGA_ESCE = 45;
const TITOLO_AVVISI = 'Avvisi (escono nel listone del turno prima)', TITOLO_ENTRA = 'Entra dopo (permesso breve)', TITOLO_ESCE = 'Esce prima (permesso breve)';

/** Mette titolo, aspetto e menu dei nomi alle righe 43-45 di un foglio Servizio, se mancano. */
function righeAvvisi_(sh) {
  if (!sh || bloccato_(sh)) return;
  if (sh.getMaxRows() < RIGA_ESCE) sh.insertRowsAfter(sh.getMaxRows(), RIGA_ESCE - sh.getMaxRows());
  if (String(sh.getRange(RIGA_ESCE, 3).getDisplayValue()).indexOf('Esce prima') !== 0) {
    sh.getRange('A42:AH42').copyTo(sh.getRange('A43:AH45'), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    sh.getRange(RIGA_AVVISI, 3, 3, 1).setValues([[TITOLO_AVVISI], [TITOLO_ENTRA], [TITOLO_ESCE]]);
    sh.setRowHeights(RIGA_AVVISI, 3, 40);
  }
  // menu dei nomi (nel file e nel modello e gia a scelta multipla; qui solo se manca del tutto)
  const pb = sh.getRange(RIGA_ENTRA, 4, 2, 31);
  if (!pb.getCell(1, 1).getDataValidation()) pb.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(SpreadsheetApp.getActive().getRange('Personale!$B$2:$B$60'), true).setAllowInvalid(true)
    .setHelpText('Chi entra dopo / esce prima in questo turno. Orario nella nota della cella.').build());
}
function righeAvvisiTutti_() { mesiAperti_().forEach(x => righeAvvisi_(x.sh)); }

/** Testo di una riga (43 o 44) nel giorno d: '' se il foglio o il giorno non ci sono. */
function cellaGiorno_(d, riga) {
  const sh = foglioDi_(d);
  if (!sh) return '';
  const date = sh.getRange('D3:AH3').getValues()[0];
  const c = date.findIndex(x => x instanceof Date && stripTime_(x) === stripTime_(d));
  return c < 0 ? '' : String(sh.getRange(riga, 4 + c).getDisplayValue()).trim();
}
const righeTesto_ = s => String(s).split('\n').map(x => x.trim()).filter(String);

/** Il turno D a cui appartiene un giorno: quello di quel giorno, o il primo dopo. { data, tipo } */
function turnoDelGiorno_(d) {
  for (let k = 0; k <= 4; k++) {
    const g = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k), pos = posizione_(g);
    if (pos === 2 || pos === 3) return { data: g, tipo: pos === 2 ? 'DIURNO' : 'NOTTURNO' };
  }
  return null;
}
/** Il turno D che viene dopo quello indicato. */
function turnoDopo_(t) {
  return prossimoTurno_(new Date(t.data.getFullYear(), t.data.getMonth(), t.data.getDate(), t.tipo === 'DIURNO' ? 8 : 20, 1));
}
/** Il turno D prima di t. */
function turnoPrima_(t) {
  for (let k = 1; k <= 5; k++) {
    const g = new Date(t.data.getFullYear(), t.data.getMonth(), t.data.getDate() - k), pos = posizione_(g);
    if (pos === 2 || pos === 3) return { data: g, tipo: pos === 2 ? 'DIURNO' : 'NOTTURNO' };
  }
  return null;
}

/** Avvisi del turno t: quelli del suo giorno e dei giorni liberi subito prima. [{ testo, quando }] */
function avvisiDelTurno_(t) {
  const out = [];
  for (let k = 0; k <= 3; k++) {
    const g = new Date(t.data.getFullYear(), t.data.getMonth(), t.data.getDate() - k);
    if (k > 0 && posizione_(g) >= 2) break;       // il giorno di un altro turno
    out.unshift.apply(out, righeTesto_(cellaGiorno_(g, RIGA_AVVISI)).map(x => ({ testo: x, quando: g })));
  }
  return out;
}
/** Nomi scelti in una cella a scelta multipla ("Rossi Mario, Bianchi Luca"). */
const nomiCella_ = s => String(s).split(/[,\n]/).map(x => x.trim()).filter(String);

/** Permessi brevi del turno t: ["Entra dopo: M. Rossi (09:00)", "Esce prima: L. Bianchi"]. */
function permessiDelTurno_(t) {
  const sh = foglioDi_(t.data);
  if (!sh) return [];
  const date = sh.getRange('D3:AH3').getValues()[0];
  const c = date.findIndex(x => x instanceof Date && stripTime_(x) === stripTime_(t.data));
  if (c < 0) return [];
  const r = sh.getRange(RIGA_ENTRA, 4 + c, 2, 1), v = r.getDisplayValues(), n = r.getNotes();
  const out = [];
  [['Entra dopo', 0], ['Esce prima', 1]].forEach(([tit, i]) => {
    const nomi = nomiCella_(v[i][0]);
    if (!nomi.length) return;
    const nota = String(n[i][0]).trim().replace(/\s*\n\s*/g, ', ');
    out.push(tit + ': ' + nomi.map(nomeBreve_).join(', ') + (nota ? ' (' + nota + ')' : ''));
  });
  return out;
}

/** Riquadri in fondo al listone del turno t: "Permessi brevi" di questo turno e "Turno dopo" (avvisi). */
function riquadriListone_(t) {
  const out = [];
  try {
    const pb = permessiDelTurno_(t);
    if (pb.length) out.push(box_('Permessi brevi', pb.map(esc_)));
  } catch (err) { console.error('Permessi brevi: ' + err); }
  try {
    const dopo = turnoDopo_(t), av = dopo ? avvisiDelTurno_(dopo) : [];
    if (av.length) out.push(box_('Turno dopo · ' + etichettaTurno_(dopo), av.map(a =>
      (stripTime_(a.quando) !== stripTime_(dopo.data) ? '<b>' + Utilities.formatDate(a.quando, TZ, 'dd/MM') + '</b>  ' : '') + esc_(a.testo))));
  } catch (err) { console.error('Avvisi: ' + err); }
  return out;
}

/** "25/12", "25/12/2026", "25/12/26" -> Date (senza anno: la prossima volta che arriva quel giorno). null se non e una data. */
function leggiData_(s, oggi) {
  const m = /^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?$/.exec(String(s).trim());
  if (!m) return null;
  const g = Number(m[1]), me = Number(m[2]) - 1;
  let a = m[3] ? Number(m[3]) : oggi.getFullYear();
  if (a < 100) a += 2000;
  let d = new Date(a, me, g);
  if (d.getMonth() !== me || d.getDate() !== g) return null;
  if (!m[3] && stripTime_(d) < stripTime_(oggi)) d = new Date(a + 1, me, g);
  return d;
}

/** Scrive l'avviso nella riga 43 del giorno d (in coda a quelli che ci sono). false se il mese non c'e o e chiuso. */
function scriviAvvisoFoglio_(d, testo) {
  const sh = foglioDi_(d);
  if (!sh || bloccato_(sh)) return false;
  righeAvvisi_(sh);
  const date = sh.getRange('D3:AH3').getValues()[0];
  const c = date.findIndex(x => x instanceof Date && stripTime_(x) === stripTime_(d));
  if (c < 0) return false;
  const cella = sh.getRange(RIGA_AVVISI, 4 + c), ora = String(cella.getDisplayValue()).trim();
  cella.setValue(testo_(ora ? ora + '\n' + testo : testo));
  return true;
}

/** /avviso nel canale o nel gruppo. true se era il comando. */
function gestisciAvviso_(m) {
  const gruppo = String(chatGruppo_());
  if (!m || !m.text || String(m.chat.id) !== gruppo) return false;
  const cmd = m.text.match(/^\/avviso(@\S+)?(?:\s+([\s\S]+))?$/i);
  if (!cmd) return false;
  const resto = (cmd[2] || '').trim(), oggi = new Date(m.date * 1000);
  if (!resto) {
    const righe = [];
    for (let k = 0; k <= 30; k++) {
      const g = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + k);
      righeTesto_(cellaGiorno_(g, RIGA_AVVISI)).forEach(x => righe.push('~ <b>' + Utilities.formatDate(g, TZ, 'dd/MM') + '</b>  ' + esc_(x)));
    }
    rispondi_(gruppo, m.message_id, righe.length ? '<b>Prossimi avvisi</b>\n' + righe.join('\n')
      : 'Nessun avviso nei prossimi 30 giorni.\nPer aggiungerne uno: <code>/avviso 25/12 visita delle scuole</code>');
    return true;
  }
  const p = resto.split(/\s+/), d = leggiData_(p[0], oggi), testo = p.slice(1).join(' ').trim().slice(0, 300);
  if (!d || !testo) {
    rispondi_(gruppo, m.message_id, 'Scrivi la data e poi cosa: <code>/avviso 25/12 visita delle scuole</code>');
    return true;
  }
  if (!scriviAvvisoFoglio_(d, testo)) {
    rispondi_(gruppo, m.message_id, 'Il ' + Utilities.formatDate(d, TZ, 'dd/MM/yyyy') + ' non è nei mesi aperti del file: non l\'ho salvato.');
    return true;
  }
  const t = turnoDelGiorno_(d), prima = t ? turnoPrima_(t) : null;
  rispondi_(gruppo, m.message_id, 'Avviso salvato per <b>' + Utilities.formatDate(d, TZ, 'dd/MM/yyyy') + '</b>.\n<i>' +
    (prima ? 'Esce nel listone del turno prima: ' + esc_(etichettaTurno_(prima)) + '.' : 'Esce nel listone del turno prima.') + '</i>');
  return true;
}

/* =====================================================================
 * HOME: SCADENZE E INVII DEL MESE (righe 35-45, colonne B-M)
 * Le cose del mese corrente che escono dal turno (email al CD e al CT, messaggi nel canale) e le date delle ferie,
 * in ordine di data. Lo stato viene da quello che lo script ha segnato davvero dopo ogni invio:
 * una data passata senza segno resta "Non risulta", mai "Fatto".
 * Si aggiorna ogni ora (avvisiOrari) e dal menu.
 * ===================================================================== */

const SCADENZE = { riga: 35, righe: 8 };   // titolo in riga 35, intestazioni in 36, eventi da 37, nota sotto

function scadenze_(oggi) {
  const p = PropertiesService.getScriptProperties();
  const a = oggi.getFullYear(), m = oggi.getMonth(), chiave = etichettaMese_(a, m);
  const oggi0 = new Date(a, m, oggi.getDate()).getTime();
  const mese = (d) => NOMI_MESI[d.getMonth()] + ' ' + d.getFullYear();
  const prec = new Date(a, m - 1, 1), dopo = new Date(a, m + 1, 1);
  const out = [];
  // fatto: true / false; nota: testo al posto dello stato (es. manca l'indirizzo)
  const ev = (giorno, ora, cosa, chi, fatto, nota) => out.push({ d: new Date(a, m, giorno), ora: ora, cosa: cosa, chi: chi, fatto: fatto, nota: nota || '' });

  // 1. buoni pasto del mese scorso (giorno 1, dopo il listone delle 08:05)
  const x = leggiJson_('BUONI_PARTI'), tutto = p.getProperty('BUONI_INVIATI') === chiave;
  const parti = x.mese === etichettaMese_(prec.getFullYear(), prec.getMonth()) ? x : {};
  ev(1, '08:10', 'Email buoni pasto di ' + mese(prec) + ' (PDF firmato)', 'Capo distaccamento · email',
    tutto || !!parti.email, indirizzi_('EmailCD') ? '' : 'Manca EmailCD in Impostazioni');
  ev(1, '08:10', 'Quota mensa di ' + mese(prec), 'Canale', tutto || !!parti.mensa);

  // 2. ferie su Telegram (regole in Impostazioni, FerieRegole)
  if (typeof regole_ === 'function') {
    const rg = regole_(), chiude = giornoChiusura_(rg, oggi);
    const fermo = p.getProperty('CAMBIO_REGOLE_FERIE') ? 'Fermo: cambio regole in attesa' : '';
    const comp = mese(new Date(a, m + rg.mesiAvanti, 1));
    const segno = (k) => p.getProperty('FERIE_' + k) === chiave;
    ev(rg.apertura, '09:00', 'Si aprono le ferie di ' + comp + ' (fino al ' + chiude + ')', 'Canale', segno('AVVISO'));
    if (chiude > rg.apertura) {
      if (chiude - 1 > rg.apertura) ev(chiude - 1, '07:00', 'Promemoria ferie: domani si chiude', 'Canale', segno('VIGILIA'), fermo);
      ev(chiude, '07:00', 'Ultimo giorno ferie + situazione provvisoria', 'Canale', segno('ULTIMO'), fermo);
    }
    if (chiude >= rg.apertura) ev(chiude + 1, 'notte', 'Ferie chiuse: da ora si cambiano solo tramite un admin', 'Canale', segno('CHIUSA'), fermo);
  }

  // 3. programma ferie del mese prossimo al CT: a fine dell'ultimo diurno prima del 16
  if (foglioDi_(dopo)) {
    let g = 15;
    while (g > 0 && posizione_(new Date(a, m, g)) !== 2) g--;
    if (g > 0) ev(g, '20:00', 'Email programma ferie di ' + mese(dopo) + ' (invio mensile)', 'CT · email',
      p.getProperty('FERIE_CT_MENSILE') === chiave, emailCT_() ? '' : 'Manca EmailCT in Impostazioni');
  }
  out.sort((u, v) => u.d - v.d || u.ora.localeCompare(v.ora));

  // stato di ognuno
  let prossimo = false;
  out.forEach(e => {
    const giorno = e.d.getTime();
    if (e.fatto) { e.stato = '✓ Fatto'; e.tipo = 'ok'; return; }
    if (e.nota) { e.stato = e.nota; e.tipo = 'no'; return; }
    if (giorno < oggi0) { e.stato = '⚠ Non risulta'; e.tipo = 'no'; return; }
    if (giorno === oggi0) { e.stato = 'Oggi'; e.tipo = 'oggi'; prossimo = true; return; }
    e.stato = prossimo ? 'In programma' : '▶ Prossimo'; e.tipo = prossimo ? '' : 'prossimo'; prossimo = true;
  });

  // 4. aggiornamenti delle ferie al CT (quando cambiano le L): non hanno data, si mostra l'ultimo
  let u = {};
  try { u = JSON.parse(p.getProperty('FERIE_CT_ULTIMO') || '{}') || {}; } catch (err) {}
  out.push({ quando: 'Fine turno', cosa: 'Se cambiano le ferie del mese (dal 16 anche del prossimo): PDF aggiornato', chi: 'CT · email + canale',
    stato: u.quando ? 'Ultimo: ' + Utilities.formatDate(new Date(u.quando), TZ, 'dd/MM HH:mm') + ' (' + u.mesi + ')' : 'Nessun invio registrato', tipo: '' });
  return out;
}

/** Scrive le scadenze in Home. Da menu e ogni ora. */
function aggiornaScadenze() {
  const ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName('Home');
  if (!sh || ss.getRangeByName('ArchivioAnno')) return;
  const oggi = new Date(), lista = scadenze_(oggi).slice(0, SCADENZE.righe);
  const r0 = SCADENZE.riga, n = SCADENZE.righe;
  if (sh.getMaxRows() < r0 + n + 2) return;   // la parte in Home non c'e (file vecchio): non tocca nulla
  const gg = GIORNI_BREVI;
  const val = [], col = [], bold = [];
  for (let i = 0; i < n; i++) {
    const e = lista[i];
    if (!e) { val.push(['', '', '', '', '', '', '', '', '', '', '', '']); col.push(Array(12).fill('#1e2838')); bold.push(Array(12).fill('normal')); continue; }
    const quando = e.quando || (gg[e.d.getDay()] + ' ' + Utilities.formatDate(e.d, TZ, 'd/MM') + ' · ' + e.ora);
    val.push([quando, e.cosa, '', '', '', '', '', e.chi, '', e.stato, '', '']);
    const c = e.tipo === 'ok' ? '#2e7d32' : e.tipo === 'no' ? '#b71c1c' : e.tipo === 'oggi' ? '#e65100' : e.tipo === 'prossimo' ? '#1e2838' : '#6b727f';
    const riga = Array(12).fill('#1e2838'); riga[0] = '#6b727f'; riga[7] = '#6b727f'; riga[9] = c; col.push(riga);
    const b = Array(12).fill('normal'); b[0] = 'bold'; if (e.tipo === 'prossimo' || e.tipo === 'oggi' || e.tipo === 'no') b[9] = 'bold'; bold.push(b);
  }
  const area = sh.getRange(r0 + 2, 2, n, 12);
  area.setValues(val).setFontColors(col).setFontWeights(bold);
  sh.getRange(r0, 10).setValue(NOMI_MESI[oggi.getMonth()] + ' ' + oggi.getFullYear());
  sh.getRange(r0 + n + 2, 2).setValue('Aggiornato ' + Utilities.formatDate(oggi, TZ, 'dd/MM HH:mm') +
    ' · si aggiorna da solo ogni ora · "Fatto" solo se lo script ha registrato l\'invio');
}
