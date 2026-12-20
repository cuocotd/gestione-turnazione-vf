/**
 * FERIE SU TELEGRAM - ognuno, in chat privata con il bot, scrive /ferie e tocca i propri turni.
 *
 * Regole (Impostazioni, sezione FERIE SU TELEGRAM, intervallo con nome FerieRegole): dal giorno 1 al 5 di ogni mese si compila il mese di due mesi dopo
 * (a novembre: gennaio). Ogni diurno e ogni notturno e un turno (il notturno sta nel giorno in cui inizia).
 * Un tocco scrive il codice L nel foglio Servizio, un altro tocco lo toglie. Nessun limite: chi controlla
 * parla con le persone e corregge a mano. Salti (SP) e altri codici gia nel foglio non si toccano da qui.
 * Ogni modifica viene annotata nel foglio "Log" (tipo "Ferie").
 *
 * Sicurezza: il bot risponde solo a chi e iscritto al canale (TELEGRAM_CHAT; il bot deve esserne amministratore),
 * solo in chat privata. La prima volta la persona sceglie il proprio nome tra quelli non ancora collegati:
 * il suo ID Telegram (che non si puo falsificare) viene scritto nella tabella Telegram di Impostazioni
 * (intervallo con nome TelegramFerie) e annotato nel Registro.
 * Per correggere un collegamento sbagliato basta cancellare l'ID dal foglio.
 * Chi entra nel canale (o scrive al bot) viene aggiunto da solo nella tabella Telegram con ID e nome Telegram;
 * se la colonna Nome e vuota, la scrivi tu oppure la persona sceglie il suo nome dal bot.
 * Menu "Ferie: aggiungi un ID Telegram a mano": scrivi l'ID, il nome Telegram lo prende il bot. Telegram chiama lo script
 * con un codice segreto nell'indirizzo.
 *
 * Il giorno di apertura (dal 1, alle 9) il bot pubblica nel canale un messaggio con il bottone
 * "Compila le ferie": apre la chat col bot, basta toccare Avvia.
 *
 * Il bot riceve tutto subito (webhook):
 * anche /nota nel gruppo/canale viene gestito subito da doPost.
 *
 * Mini App: il bottone "📅 Apri il calendario" (e il bottone Ferie accanto alla casella di testo, nella chat col bot)
 * apre un calendario del mese da compilare dentro Telegram: un tocco su un turno mette o toglie L.
 * La pagina e MiniApp.html, servita da doGet di questa stessa app web. Ogni persona ha il SUO indirizzo
 * (?u=<ID Telegram>&k=<firma>): la firma la calcola solo questo script con un codice segreto
 * (proprieta WEBAPP_SEGRETO), quindi nessuno puo fingersi un altro. Il bottone con quell'indirizzo
 * il bot lo manda solo nella chat privata di quella persona.
 *
 * Installazione (una volta sola, nel file continuo "Turno D"):
 * 1. Aggiungi questo file (Ferie.gs) e MiniApp.html (File HTML, nome "MiniApp") al progetto Apps Script del file.
 * 2. Esegui "preparaFerie": aggiunge in fondo a Impostazioni le sezioni delle regole e della
 *    tabella Telegram, e crea il foglio "Log".
 * 3. Distribuisci > Nuova distribuzione > tipo "App web": Esegui come "Me", Chi ha accesso "Chiunque".
 *    Copia l'URL (finisce con /exec) in Impostazioni, riga "URL app web".
 * 4. Esegui "impostaWebhook" (rieseguilo dopo ogni aggiornamento di questo file). Da qui il bot risponde subito.
 *    Dopo ogni modifica al codice: Gestisci distribuzioni > modifica > Nuova versione (l'URL resta uguale).
 *    Per tornare alla lettura una volta all ora (getUpdates): esegui "togliWebhook".
 * 5. Controlla nella tabella Telegram di Impostazioni che i nomi siano quelli dei fogli Servizio. Gli ID si riempiono da soli.
 *    Per provare subito l'avviso nel canale: esegui "provaAvvisoFerie".
 */

const FOGLIO_REGISTRO = 'Log';   // un solo foglio per ferie, controlli, listone e avvisi (Anni.gs, log_)
/** ID Telegram gia noti, scritti da preparaFerie se mancano: [['parte del nome', 'id', 'nome Telegram']].
 *  Vuoto nel codice pubblico: gli ID arrivano da soli quando le persone scrivono /start al bot. */
const ID_INIZIALI = [];
const NOMI_MESI = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
const RIGA_PRIMA = 8, RIGHE_SQUADRA = 18;   // personale di turno: righe 8-25 dei fogli Servizio

/* ---------- installazione ---------- */

function preparaFerie() {
  const ss = SpreadsheetApp.getActive();
  const imp = ss.getSheetByName('Impostazioni') || ss.insertSheet('Impostazioni');
  const vecchieRegole = ss.getSheetByName('Regole ferie'), vecchiId = ss.getSheetByName('Telegram ferie');
  let riga = imp.getLastRow() + 2;
  if (!ss.getRangeByName('FerieRegole')) {
    imp.getRange(riga, 1).setValue('FERIE SU TELEGRAM').setFontWeight('bold');
    imp.getRange(riga + 1, 1, 1, 3).setValues([['Regola', 'Valore', 'Spiegazione']]).setFontWeight('bold');
    const righe = [
      ['Mesi avanti', 2, 'Si compila il mese che viene N mesi dopo quello corrente (2: a novembre si compila gennaio)'],
      ['Apertura dal giorno', 1, 'Primo giorno del mese in cui si puo compilare'],
      ['Chiusura al giorno', 5, 'Ultimo giorno del mese in cui si puo compilare'],
      ['Codice ferie', 'L', 'Codice scritto nei fogli Servizio'],
      ['URL app web', '', 'URL della distribuzione "App web" (finisce con /exec)'],
      URL_MINIAPP_RIGA,
    ];
    if (vecchieRegole && vecchieRegole.getLastRow() > 1) {   // riprende i valori del vecchio foglio "Regole ferie"
      const vecchi = {};
      vecchieRegole.getRange(2, 1, vecchieRegole.getLastRow() - 1, 2).getValues().forEach(x => { vecchi[String(x[0]).trim()] = x[1]; });
      righe.forEach(r => { if (vecchi[r[0]] !== undefined && vecchi[r[0]] !== '') r[1] = vecchi[r[0]]; });
    }
    const rng = imp.getRange(riga + 2, 1, righe.length, 3);
    rng.setValues(righe);
    ss.setNamedRange('FerieRegole', rng);
    riga += righe.length + 4;
  }
  if (!ss.getRangeByName('TelegramFerie')) {
    const RIGHE = 60;
    imp.getRange(riga, 1).setValue('TELEGRAM FERIE: chi puo usare il bot (gli ID si riempiono da soli)').setFontWeight('bold');
    imp.getRange(riga + 1, 1, 1, 3).setValues([['Nome (come nei fogli Servizio)', 'ID Telegram', 'Nome su Telegram']]).setFontWeight('bold');
    const rng = imp.getRange(riga + 2, 1, RIGHE, 3);
    rng.offset(0, 1, RIGHE, 1).setNumberFormat('@');
    let elenco;
    if (vecchiId && vecchiId.getLastRow() > 1) {           // riprende il vecchio foglio "Telegram ferie"
      elenco = vecchiId.getRange(2, 1, vecchiId.getLastRow() - 1, 3).getDisplayValues().filter(x => x[0] || x[1]);
    } else {
      const nomi = {};
      mesiAperti_(ss).forEach(x => squadra_(x.sh).forEach(p => { nomi[p.nome] = true; }));
      elenco = Object.keys(nomi).map(n => [n, '', '']);
    }
    elenco = elenco.slice(0, RIGHE);
    if (elenco.length) rng.offset(0, 0, elenco.length, 3).setValues(elenco);
    ss.setNamedRange('TelegramFerie', rng);
  }
  // ID gia noti: li scrive accanto al nome se non ci sono gia
  const righe = idRighe_();
  ID_INIZIALI.forEach(([parte, id, nick]) => {
    if (righe.some(x => x.id === id)) return;
    const r = righe.find(x => x.nome.indexOf(parte) >= 0 && !x.id);
    if (r) idScrivi_(r.i, 1, [id, nick]); else idAggiungi_(['', id, nick]);
  });
  foglioLog_();
  if (vecchieRegole || vecchiId)
    ss.toast('Valori copiati in Impostazioni: ora puoi eliminare i fogli "Regole ferie" e "Telegram ferie".', 'Turno D', 10);
}

/* ---------- tabella ID Telegram (Impostazioni, intervallo con nome TelegramFerie: Nome | ID | Nome su Telegram) ---------- */

function tabellaId_() {
  const r = SpreadsheetApp.getActive().getRangeByName('TelegramFerie');
  if (!r) throw new Error('Manca la tabella TelegramFerie in Impostazioni: esegui "preparaFerie".');
  return r;
}
/** Righe della tabella: Nome | ID | Nome su Telegram | Admin (la colonna subito a destra, casella). */
function idRighe_() {
  const t = tabellaId_();
  return t.offset(0, 0, t.getNumRows(), 4).getDisplayValues()
    .map((x, i) => ({ i: i, nome: String(x[0]).trim(), id: String(x[1]).trim(), nick: String(x[2]).trim(),
                      admin: String(x[3]).toUpperCase() === 'TRUE' || String(x[3]).toUpperCase() === 'VERO' }));
}
/** Scrive "valori" nella riga i della tabella, dalla colonna col (0 = Nome, 1 = ID, 2 = Nome su Telegram). */
function idScrivi_(i, col, valori) { tabellaId_().offset(i, col, 1, valori.length).setValues([valori]); }
function idSvuota_(i) { tabellaId_().offset(i, 0, 1, 3).clearContent(); tabellaId_().offset(i, 3).setValue(false); }
function idAggiungi_(valori) {
  const i = idRighe_().findIndex(x => !x.nome && !x.id && !x.nick);
  if (i < 0) throw new Error('Tabella TelegramFerie piena: allunga l\'intervallo con nome in Impostazioni.');
  idScrivi_(i, 0, valori);
}

function nomeDaTelegram_(id) {
  const r = idRighe_().find(x => x.id === String(id) && x.nome);
  return r ? r.nome : null;
}

/** Collega il bot a questo script (consegna immediata) e mostra /ferie nel menu delle chat private. */
function impostaWebhook() {
  const p = PropertiesService.getScriptProperties();
  let segreto = p.getProperty('WEBHOOK_SEGRETO');
  if (!segreto) { segreto = Utilities.getUuid().replace(/-/g, ''); p.setProperty('WEBHOOK_SEGRETO', segreto); }
  const url = regole_().url;
  if (!/\/exec$/.test(url)) throw new Error('Manca l\'URL dell\'app web (finisce con /exec) in Impostazioni, riga "URL app web".');
  // drop_pending_updates: butta via i vecchi aggiornamenti rimasti in coda (erano quelli che tornavano due volte al giorno)
  // max_connections 1: un aggiornamento alla volta, in ordine
  const r = tg_('setWebhook', { url: url + '?s=' + segreto, drop_pending_updates: true, max_connections: 1,
    allowed_updates: ['message', 'channel_post', 'callback_query', 'chat_member'] });
  if (!r.ok) throw new Error('setWebhook: ' + JSON.stringify(r));
  p.setProperty('WEBHOOK', '1');
  tg_('setMyCommands', { scope: { type: 'all_private_chats' },
    commands: [{ command: 'ferie', description: 'Scegli i turni di ferie' }] });
  // il bottone "Ferie" accanto alla casella di testo e personale: lo mette menuPersonale_ in ogni chat.
  // Quello generale torna al menu dei comandi (senza firma la Mini App non saprebbe chi sei).
  tg_('setChatMenuButton', { menu_button: { type: 'commands' } });
  console.log('Webhook attivo. ' + JSON.stringify(tg_('getWebhookInfo', {}).result));
}

/** Bottone "Ferie" accanto alla casella di testo, nella chat privata di questa persona, con il suo indirizzo. */
function menuPersonale_(chat, id) {
  const url = urlMiniApp_(id);
  if (url) tg_('setChatMenuButton', { chat_id: Number(chat), menu_button: { type: 'web_app', text: 'Ferie', web_app: { url: url } } });
}

/** Rifa il bottone "Ferie" di tutti gli iscritti (dopo un cambio di indirizzo della Mini App). */
function menuPerTutti_() {
  idRighe_().filter(x => /^\d+$/.test(x.id)).forEach(x => { try { menuPersonale_(x.id, x.id); } catch (err) {} });
}

/** Torna alla lettura dei comandi dal controllo orario (getUpdates). */
function togliWebhook() {
  tg_('deleteWebhook', {});
  tg_('setChatMenuButton', { menu_button: { type: 'commands' } });
  PropertiesService.getScriptProperties().deleteProperty('WEBHOOK');
}

function webhookAttivo_() { return PropertiesService.getScriptProperties().getProperty('WEBHOOK') === '1'; }

/** Voci di menu: chiamata da onOpen. */
function menuFerie_(menu) {
  return menu.addSeparator()
    .addItem('Ferie: prepara i fogli (prima volta)', 'preparaFerie')
    .addItem('Ferie: attiva il bot immediato (webhook)', 'impostaWebhook')
    .addItem('Ferie: aggiungi un ID Telegram a mano', 'aggiungiIdTelegram')
    .addItem('Ferie: pubblica nel canale il bottone di registrazione', 'pubblicaRegistrazione')
    .addItem('Ferie: prova l\'avviso nel canale', 'provaAvvisoFerie')
    .addItem('Ferie: apri la compilazione per 2 ore (prova)', 'apriFeriePerProva')
    .addItem('Ferie: chiudi la prova', 'chiudiProvaFerie');
}

/** Da menu: per provare il bot e la Mini App fuori dai giorni 1-5. Vale per tutti, per 2 ore. */
function apriFeriePerProva() {
  PropertiesService.getScriptProperties().setProperty('FERIE_PROVA_FINO', String(Date.now() + 2 * 3600000));
  try { SpreadsheetApp.getActive().toast('Compilazione ferie aperta per 2 ore (prova). Le L messe sono vere: toglile se non servono.', 'Turno D', 10); } catch (e) {}
}
function chiudiProvaFerie() { PropertiesService.getScriptProperties().deleteProperty('FERIE_PROVA_FINO'); }
function provaFerieAttiva_() { return Date.now() < Number(PropertiesService.getScriptProperties().getProperty('FERIE_PROVA_FINO') || 0); }

/* ---------- Telegram ---------- */

function tg_(metodo, dati) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + metodo, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(dati),
  });
  let j;
  try { j = JSON.parse(r.getContentText()); } catch (err) { j = { ok: false, description: r.getResponseCode() + ' ' + r.getContentText().slice(0, 200) }; }
  // ogni rifiuto di Telegram finisce nel Log (tipo "Bot"), tranne i tocchi scaduti e "messaggio non modificato"
  if (!j.ok && !/query is too old|message is not modified/.test(String(j.description)))
    log_('Bot', 'ERRORE', 'Telegram ha rifiutato ' + metodo, '', '', String(j.description || JSON.stringify(j)).slice(0, 500));
  return j;
}

/**
 * Da eseguire nell'editor se il bot non risponde. Scrive nel Log (tipo "Bot"):
 * lo stato del webhook ADESSO (ultimo errore di Telegram), e poi prova a rispondere a /ferie e /prova come se
 * li avessi scritti tu (con il codice dell'editor): se qui arrivano i messaggi ma dal telefono no,
 * il problema e la versione pubblicata dell'app web.
 */
function provaBot() {
  const p = PropertiesService.getScriptProperties();
  const w = tg_('getWebhookInfo', {}).result || {};
  log_('Bot', w.last_error_message ? 'ERRORE' : 'OK', 'Webhook adesso', '', '',
    'url ' + String(w.url || '').split('?')[0] + ' · in coda ' + w.pending_update_count +
    (w.last_error_date ? ' · ultimo errore ' + Utilities.formatDate(new Date(w.last_error_date * 1000), TZ, 'dd/MM HH:mm:ss') + ': ' + w.last_error_message : ' · nessun errore') +
    ' · ultimo aggiornamento gestito: ' + (p.getProperty('TG_ULTIMO_UPDATE') || 'nessuno'));
  const id = Number(admin_()[0]);
  const finto = t => ({ message_id: 0, date: Math.floor(Date.now() / 1000), text: t, from: { id: id, first_name: 'Prova' }, chat: { id: id, type: 'private' } });
  try { messaggioPrivato_(finto('/ferie')); log_('Bot', 'OK', 'Prova /ferie dall\'editor', '', '', 'Eseguita: controlla la chat del bot'); }
  catch (err) { log_('Bot', 'ERRORE', 'Prova /ferie dall\'editor', '', '', String(err) + ' ' + (err.stack || '')); }
}

/**
 * Telegram chiama qui ogni messaggio e ogni tocco su un bottone.
 * Rifiuta chi non ha il codice segreto. Ogni aggiornamento si fa UNA volta sola: lo script ricorda per sempre
 * il numero dell'ultimo aggiornamento fatto (TG_ULTIMO_UPDATE), quindi se Telegram lo rimanda (lo fa se
 * pensa che la risposta non sia arrivata) non succede niente. Si risponde con HtmlService: risposta diretta,
 * senza il rinvio (302) che fa ContentService e che Telegram prende per un errore.
 */
function doPost(e) {
  if (e && e.parameter && e.parameter.api) return apiMiniApp_(e);   // pagina ferie su Cloudflare
  const ok = HtmlService.createHtmlOutput('ok');
  const p = PropertiesService.getScriptProperties();
  const segreto = p.getProperty('WEBHOOK_SEGRETO');
  if (!segreto || !e || !e.parameter || e.parameter.s !== segreto || !e.postData) return ok;
  let u;
  try { u = JSON.parse(e.postData.contents); } catch (err) { return ok; }
  if (!u || typeof u.update_id !== 'number') return ok;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return ok;
  try {
    const ultimo = Number(p.getProperty('TG_ULTIMO_UPDATE') || 0);
    if (u.update_id <= ultimo) return ok;   // gia fatto
    p.setProperty('TG_ULTIMO_UPDATE', String(u.update_id));
    // un messaggio vecchio di ore (rimasto in coda) non deve far partire risposte fuori tempo
    const quando = (u.message || u.channel_post || {}).date;
    if (quando && Date.now() / 1000 - quando > 3600) return ok;
    if (u.chat_member) nuovoMembro_(u.chat_member);
    else if (u.callback_query) {
      if (String(u.callback_query.data || '').indexOf('n|') === 0) tastoNome_(u.callback_query);
      else tastoFerie_(u.callback_query);
    }
    else {
      const m = u.message || u.channel_post;
      if (m && m.chat && m.chat.type === 'private') messaggioPrivato_(m);
      else if (m) {
        const lista = JSON.parse(p.getProperty('PROMEMORIA') || '[]');
        gestisciNota_(m, lista);
        p.setProperty('PROMEMORIA', JSON.stringify(lista));
      }
    }
  } catch (err) {
    console.error('doPost: ' + err + '\n' + (err.stack || ''));
    log_('Bot', 'ERRORE', 'Messaggio al bot non gestito', '', '', String(err) + ' · ' + String(e.postData.contents).slice(0, 300));
  } finally {
    lock.releaseLock();
  }
  return ok;
}

/** Vero se l'utente e iscritto al canale (il bot deve essere amministratore del canale). Risposta tenuta 10 minuti. */
function membroCanale_(id) {
  const cache = CacheService.getScriptCache(), k = 'membro' + id;
  const c = cache.get(k);
  if (c) return c === '1';
  const r = tg_('getChatMember', { chat_id: chatGruppo_(), user_id: Number(id) });
  const st = r.ok && r.result ? r.result.status : '';
  const si = st === 'creator' || st === 'administrator' || st === 'member' || (st === 'restricted' && r.result.is_member);
  if (!r.ok) console.error('getChatMember: ' + JSON.stringify(r));
  cache.put(k, si ? '1' : '0', 600);
  return si;
}

const NON_MEMBRO = 'Questo bot e solo per chi e iscritto al canale del Turno D.';

function messaggioPrivato_(m) {
  if (!m.from) return;
  if (!membroCanale_(m.from.id)) { tg_('sendMessage', { chat_id: m.chat.id, text: NON_MEMBRO }); return; }
  registraId_(m.from);
  if (comandoAdmin_(m)) return;
  const nome = nomeDaTelegram_(m.from.id);
  if (!nome) { scegliNome_(m.chat.id); return; }
  menuPersonale_(m.chat.id, m.from.id);
  if (/^\/start\s+reg\b/i.test(String(m.text || ''))) {
    tg_('sendMessage', { chat_id: m.chat.id, text: '✅ Sei gia registrato come ' + nome + '. Non serve fare altro: ' +
      'quando si apre la compilazione delle ferie trovi il bottone nel canale (oppure scrivi /ferie).' });
    return;
  }
  // qualunque messaggio (anche "Avvia" dal bottone del canale) mostra i turni
  mostraFerie_(m.chat.id, nome, null, m.from.id);
}


/** Prima volta: bottoni con i nomi non ancora collegati a un ID. */
function scegliNome_(chat) {
  const righe = idRighe_();
  const collegati = {};
  righe.forEach(x => { if (x.nome && x.id) collegati[x.nome] = true; });
  const liberi = righe.filter(x => x.nome && !x.id && !collegati[x.nome]);
  if (!liberi.length) {
    tg_('sendMessage', { chat_id: chat, text: 'Non trovo nomi da collegare. Chiedi al capo turno di controllare la tabella Telegram in Impostazioni.' });
    return;
  }
  tg_('sendMessage', { chat_id: chat, text: 'Registrazione: tocca il tuo nome. Si fa una volta sola.',
    reply_markup: { inline_keyboard: liberi.map(x => [{ text: x.nome, callback_data: 'n|' + x.i }]) } });
}

/** Tocco sul proprio nome: collega l'ID Telegram a quella riga, se e ancora libera. */
function tastoNome_(q) {
  const risposta = t => tg_('answerCallbackQuery', { callback_query_id: q.id, text: t || '' });
  if (!q.message || q.message.chat.type !== 'private') return risposta();
  if (!membroCanale_(q.from.id)) return risposta(NON_MEMBRO);
  const chat = q.message.chat.id;
  const gia = nomeDaTelegram_(q.from.id);
  if (gia) { mostraFerie_(chat, gia, q.message.message_id, q.from.id); return risposta(); }
  const righe = idRighe_(), i = Number(String(q.data).slice(2));
  const r = righe[i];
  if (!r) return risposta('Nome non valido.');
  if (!r.nome || r.id || righe.some(x => x.nome === r.nome && x.id)) {
    tg_('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: 'Questo nome e gia collegato. Riprova.' });
    scegliNome_(chat);
    return risposta();
  }
  idScrivi_(i, 1, [String(q.from.id), nickTelegram_(q.from)]);
  // svuota la riga senza nome creata quando era entrato nel canale
  righe.forEach(x => { if (x.i !== i && !x.nome && x.id === String(q.from.id)) idSvuota_(x.i); });
  registra_(r.nome, '', '', 'Collegato a Telegram: ' + nickTelegram_(q.from) + ' (' + q.from.id + ')');
  menuPersonale_(chat, q.from.id);
  tg_('editMessageText', { chat_id: chat, message_id: q.message.message_id,
    text: '✅ Registrato come ' + r.nome + '. Quando si apre la compilazione delle ferie trovi il bottone nel canale (oppure scrivi /ferie).' });
  mostraFerie_(chat, r.nome, null, q.from.id);   // il riepilogo con il bottone del calendario
  risposta('Registrato come ' + r.nome);
}

/* ---------- ID Telegram nel foglio ---------- */

function nickTelegram_(u) {
  return (((u.first_name || '') + ' ' + (u.last_name || '')).trim() + (u.username ? ' @' + u.username : '')).trim();
}

/**
 * Se l'ID non c'e ancora nella tabella, aggiunge una riga con ID e nome Telegram (Nome vuoto).
 * Se c'e, aggiorna il nome Telegram. Restituisce 'nuovo', 'aggiornato' o 'gia presente'.
 */
function registraId_(u) {
  if (!u || !u.id || u.is_bot) return '';
  const nick = nickTelegram_(u);
  const r = idRighe_().find(x => x.id === String(u.id));
  if (!r) { idAggiungi_(['', String(u.id), nick]); return 'nuovo'; }
  if (r.nick !== nick) { idScrivi_(r.i, 2, [nick]); return 'aggiornato'; }
  return 'gia presente';
}

/** Telegram: qualcuno e entrato nel canale (serve "chat_member" nel webhook e il bot amministratore). */
function nuovoMembro_(cm) {
  if (!cm.chat || String(cm.chat.id) !== String(chatGruppo_()) || !cm.new_chat_member) return;
  const dentro = s => s === 'member' || s === 'administrator' || s === 'creator';
  const nuovo = cm.new_chat_member, vecchio = cm.old_chat_member || {};
  const entrato = (dentro(nuovo.status) || (nuovo.status === 'restricted' && nuovo.is_member)) &&
    !(dentro(vecchio.status) || (vecchio.status === 'restricted' && vecchio.is_member));
  if (!entrato) return;
  CacheService.getScriptCache().remove('membro' + nuovo.user.id);
  if (registraId_(nuovo.user) === 'nuovo') registra_('', '', '', 'Entrato nel canale: ' + nickTelegram_(nuovo.user) + ' (' + nuovo.user.id + ')');
}

/** Menu: aggiunge un ID Telegram a mano. Il nome Telegram lo chiede il bot al canale. */
function aggiungiIdTelegram() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Aggiungi ID Telegram', 'ID Telegram (solo numeri). Facoltativo, dopo una virgola: il Nome come nei fogli Servizio.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const parti = r.getResponseText().split(',');
  const id = parti[0].trim(), nome = parti.slice(1).join(',').trim();
  if (!/^\d{4,15}$/.test(id)) { ui.alert('ID non valido: deve essere un numero.'); return; }
  const cm = tg_('getChatMember', { chat_id: chatGruppo_(), user_id: Number(id) });
  const user = cm.ok && cm.result ? cm.result.user : { id: Number(id) };
  const stato = cm.ok && cm.result ? cm.result.status : 'sconosciuto';
  const esito = registraId_(user);
  let msg = 'ID ' + id + ' (' + (nickTelegram_(user) || 'nome Telegram non trovato') + '): ' + esito + '.';
  if (nome) {
    const righe = idRighe_();
    const libera = righe.find(x => x.nome === nome && !x.id);
    const mia = righe.find(x => x.id === id);
    if (libera) {
      idScrivi_(libera.i, 1, [id, nickTelegram_(user)]);
      if (mia && !mia.nome) idSvuota_(mia.i);
      msg += ' Collegato a ' + nome + '.';
    } else if (mia && !mia.nome) {
      idScrivi_(mia.i, 0, [nome]);
      msg += ' Nome scritto: ' + nome + '.';
    } else msg += ' Nome non collegato: non c\'e libero "' + nome + '".';
  }
  if (stato !== 'member' && stato !== 'administrator' && stato !== 'creator')
    msg += '\nAttenzione: per Telegram questa persona non e nel canale (stato: ' + stato + '), quindi il bot non le rispondera.';
  CacheService.getScriptCache().remove('membro' + id);
  ui.alert(msg);
}

/* ---------- avviso nel canale il giorno di apertura ---------- */

/** Dal controllo orario: il giorno di apertura, dalle 9, una volta al mese. */
function avvisoFerie_() {
  const rg = regole_(), oggi = new Date();
  if (oggi.getDate() !== rg.apertura || Number(Utilities.formatDate(oggi, TZ, 'H')) < 9) return;
  const p = PropertiesService.getScriptProperties(), chiave = Utilities.formatDate(oggi, TZ, 'yyyy-MM');
  if (p.getProperty('FERIE_AVVISO') === chiave) return;
  p.setProperty('FERIE_AVVISO', chiave);
  inviaAvvisoFerie_(rg, oggi);
}

/** Menu: messaggio nel canale con il bottone per registrarsi al bot (una volta sola, per chi c'e gia). */
function pubblicaRegistrazione() {
  const me = tg_('getMe', {});
  if (!me.ok) throw new Error('getMe: ' + JSON.stringify(me));
  tg_('sendMessage', { chat_id: chatGruppo_(), parse_mode: 'HTML',
    text: '<b>Registrazione al bot del Turno D</b>\n' +
      'Serve <b>una volta sola</b> per poter poi compilare le ferie da Telegram.\n' +
      'Tocca il bottone, poi <b>Avvia</b> nella chat del bot e scegli il tuo nome.',
    reply_markup: { inline_keyboard: [[{ text: '📝 Registrati al bot', url: 'https://t.me/' + me.result.username + '?start=reg' }]] } });
}

function provaAvvisoFerie() { inviaAvvisoFerie_(regole_(), new Date()); }

function inviaAvvisoFerie_(rg, oggi) {
  const me = tg_('getMe', {});
  if (!me.ok) throw new Error('getMe: ' + JSON.stringify(me));
  const d = new Date(oggi.getFullYear(), oggi.getMonth() + rg.mesiAvanti, 1);
  const fine = new Date(oggi.getFullYear(), oggi.getMonth(), rg.chiusura);
  tg_('sendMessage', { chat_id: chatGruppo_(), parse_mode: 'HTML',
    text: '<b>Ferie di ' + NOMI_MESI[d.getMonth()] + ' ' + d.getFullYear() + '</b>\n' +
      'Si compilano fino al ' + Utilities.formatDate(fine, TZ, 'd/MM') + '. Tocca il bottone, poi Avvia nella chat del bot.',
    reply_markup: { inline_keyboard: [[{ text: '📅 Compila le ferie', url: 'https://t.me/' + me.result.username + '?start=ferie' }]] } });
}

/**
 * Manda (o aggiorna, se c'e idMessaggio) il riepilogo delle ferie con UN bottone: "📅 Apri il calendario".
 * I turni si scelgono nel calendario (Mini App), non piu con una griglia di bottoni in chat.
 */
function mostraFerie_(chat, nome, idMessaggio, idTelegram) {
  const rg = regole_(), oggi = new Date();
  const m = meseAperto_(rg, oggi);
  const url = urlMiniApp_(idTelegram || chat);
  let testo;
  if (!m) {
    testo = 'Il mese da compilare non c\'e ancora nel file. Avvisa il capo turno.';
  } else {
    const turni = turniMese_(m, nome, rg);
    const titolo = '<b>Ferie · ' + NOMI_MESI[m.mese] + ' ' + m.anno + '</b>\n' + esc_(nome) + '\n';
    if (!turni) testo = titolo + '\nNon trovo il tuo nome nel foglio ' + esc_(nomeFoglio_(m.anno, m.mese)) + '. Avvisa il capo turno.';
    else {
      const inFerie = turni.filter(t => t.stato === 'ferie');
      testo = titolo + 'Turni in ferie: <b>' + inFerie.length + '</b>' +
        (inFerie.length ? ' (' + inFerie.map(t => t.giorno + ' ' + t.tipo).join(', ') + ')' : '') + '\n\n' +
        (m.aperto ? '🟢 Compilazione aperta fino al ' + m.fine + '. Apri il calendario e tocca i turni.'
                  : '🔒 Compilazione chiusa. ' + m.prossima);
    }
  }
  const dati = { chat_id: chat, text: testo, parse_mode: 'HTML',
    reply_markup: { inline_keyboard: url ? [[{ text: '📅 Apri il calendario', web_app: { url: url } }]] : [] } };
  if (!url) dati.text += '\n\n(Manca l\'URL dell\'app web in Impostazioni: avvisa il capo turno.)';
  if (idMessaggio) { dati.message_id = idMessaggio; tg_('editMessageText', dati); }
  else tg_('sendMessage', dati);
}

/** Tocco su un bottone dei turni (solo nei vecchi messaggi con la griglia): ora porta al riepilogo col calendario. */
function tastoFerie_(q) {
  const risposta = t => tg_('answerCallbackQuery', { callback_query_id: q.id, text: t || '' });
  const dato = String(q.data || '');
  if (dato.indexOf('f|') !== 0 || !q.message || q.message.chat.type !== 'private') return risposta();
  if (!membroCanale_(q.from.id)) return risposta(NON_MEMBRO);
  const nome = nomeDaTelegram_(q.from.id);
  if (!nome) return risposta('Non sei abilitato.');
  mostraFerie_(q.message.chat.id, nome, q.message.message_id, q.from.id);
  risposta('Usa il bottone 📅 Apri il calendario');
}

/** Mette o toglie il codice ferie a "nome" nel turno del giorno g ("yyyy-MM-dd"). Restituisce il messaggio per la persona. */
function toccaFerie_(nome, g, da) {
  const rg = regole_(), m = meseAperto_(rg, new Date());
  const p = String(g).split('-').map(Number), data = new Date(p[0], p[1] - 1, p[2]);
  if (!m || m.mese !== data.getMonth() || m.anno !== data.getFullYear() || !m.aperto) return 'Compilazione chiusa per questo mese.';
  const t = (turniMese_(m, nome, rg) || []).find(x => x.g === g);
  const dove = da === 'miniapp' ? ' (Mini App)' : '';
  if (!t) return 'Turno non trovato.';
  if (t.stato === 'occupato') return 'Qui c\'e ' + t.info + ': si cambia solo a mano nel foglio.';
  if (t.stato === 'libero') {
    if (!scriviFerie_(nome, data, rg.codice)) return 'Non riuscito, riprova.';
    registra_(nome, data, t.tipo, 'Messa ' + rg.codice + dove);
    return rg.codice + ' messo: ' + t.giorno + ' ' + t.sett + ' ' + t.tipo;
  }
  if (!scriviFerie_(nome, data, '')) return 'Non riuscito, riprova.';
  registra_(nome, data, t.tipo, 'Tolta ' + rg.codice + dove);
  return rg.codice + ' tolto: ' + t.giorno + ' ' + t.sett + ' ' + t.tipo;
}

/** Una riga "Ferie" nel foglio Log. */
function registra_(nome, data, tipo, azione) {
  log_('Ferie', '', nome, data, tipo === 'D' ? 'Diurno' : tipo === 'N' ? 'Notturno' : '', azione);
}

/* ---------- fogli ---------- */

let REGOLE_LETTE = null;   // lette una volta sola per esecuzione
function regole_() {
  if (REGOLE_LETTE) return REGOLE_LETTE;
  const rng = SpreadsheetApp.getActive().getRangeByName('FerieRegole');
  const r = {};
  if (rng) rng.getValues().forEach(x => { r[String(x[0]).trim()] = x[1]; });
  const num = (k, d) => (r[k] === '' || r[k] == null || isNaN(Number(r[k]))) ? d : Number(r[k]);
  return REGOLE_LETTE = {
    mesiAvanti: num('Mesi avanti', 2),
    apertura: num('Apertura dal giorno', 1),
    chiusura: num('Chiusura al giorno', 5),
    codice: String(r['Codice ferie'] || 'L').trim(),
    url: String(r['URL app web'] || '').trim(),
    miniApp: String(r['URL Mini App'] || '').trim(),   // pagina su Cloudflare Pages; vuota = pagina servita da Google
  };
}

/** Personale di turno di un foglio Servizio: [{ nome, riga }]. */
function squadra_(sh) {
  return sh.getRange(RIGA_PRIMA, 3, RIGHE_SQUADRA, 1).getDisplayValues()
    .map((r, i) => ({ nome: String(r[0]).trim(), riga: RIGA_PRIMA + i }))
    .filter(p => p.nome && p.nome !== '0');
}

function giorno_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }

/**
 * Il mese da compilare: "Mesi avanti" dopo il corrente (anche nell'anno dopo), aperto tra "Apertura dal giorno"
 * e "Chiusura al giorno". null se il suo foglio Servizio non c'e (il file tiene 5 mesi avanti).
 */
function meseAperto_(rg, oggi) {
  const d = new Date(oggi.getFullYear(), oggi.getMonth() + rg.mesiAvanti, 1);
  if (!foglioDi_(d)) return null;
  const nelPeriodo = oggi.getDate() >= rg.apertura && oggi.getDate() <= rg.chiusura;
  // prossima apertura: questo mese se non e ancora arrivata, altrimenti il mese dopo
  const ap = oggi.getDate() < rg.apertura ? new Date(oggi.getFullYear(), oggi.getMonth(), rg.apertura)
    : new Date(oggi.getFullYear(), oggi.getMonth() + 1, rg.apertura);
  const dopo = new Date(ap.getFullYear(), ap.getMonth() + rg.mesiAvanti, 1);
  return {
    mese: d.getMonth(), anno: d.getFullYear(),
    aperto: nelPeriodo || provaFerieAttiva_(),
    prova: !nelPeriodo && provaFerieAttiva_(),
    fine: nelPeriodo ? Utilities.formatDate(new Date(oggi.getFullYear(), oggi.getMonth(), rg.chiusura), TZ, 'd/MM')
      : Utilities.formatDate(new Date(Number(PropertiesService.getScriptProperties().getProperty('FERIE_PROVA_FINO') || 0)), TZ, 'HH:mm') + ' (prova)',
    prossima: 'Si riapre il ' + ap.getDate() + ' ' + NOMI_MESI[ap.getMonth()].toLowerCase() + ' per ' +
      NOMI_MESI[dopo.getMonth()] + ' ' + dopo.getFullYear() + ' (dal ' + rg.apertura + ' al ' + rg.chiusura + ' di ogni mese).',
  };
}

/**
 * Turni D/N di un mese per una persona: [{ g, giorno, sett, tipo, stato, info }].
 * stato: libero | ferie (c'e il codice ferie) | occupato (c'e un altro codice, es. SP: non si tocca).
 */
function turniMese_(m, nome, rg) {
  const mese = m.mese, sh = foglioMese_(m.anno, m.mese);
  if (!sh) return null;
  const io = squadra_(sh).find(p => p.nome === nome);
  if (!io) return null;
  const date = sh.getRange('D3:AH3').getValues()[0];
  const codici = sh.getRange(io.riga, 4, 1, 31).getDisplayValues()[0];
  const turni = [];
  date.forEach((d, c) => {
    if (!(d instanceof Date) || d.getMonth() !== mese) return;
    const pos = posizione_(d);
    if (pos !== 2 && pos !== 3) return;
    const mio = String(codici[c]).trim().replace(/^0$/, '');
    turni.push({ g: giorno_(d), giorno: d.getDate(), sett: GIORNI_BREVI[d.getDay()], tipo: pos === 2 ? 'D' : 'N',
      stato: mio === rg.codice ? 'ferie' : mio ? 'occupato' : 'libero', info: mio });
  });
  return turni;
}

/** Scrive il codice ferie (o lo toglie, con codice vuoto) nel foglio Servizio. Non tocca mai altri codici. */
function scriviFerie_(nome, data, codice) {
  const sh = foglioDi_(data);
  if (!sh) return false;
  const io = squadra_(sh).find(p => p.nome === nome);
  const date = sh.getRange('D3:AH3').getValues()[0];
  const c = date.findIndex(d => d instanceof Date && giorno_(d) === giorno_(data));
  if (!io || c < 0) return false;
  const cella = sh.getRange(io.riga, 4 + c);
  const ora = String(cella.getDisplayValue()).trim().replace(/^0$/, '');
  if (codice) { if (ora && ora !== codice) return false; cella.setValue(codice); return true; }
  if (ora !== regole_().codice) return false;
  cella.clearContent();
  return true;
}

/* =====================================================================
 * MINI APP DELLE FERIE (MiniApp.html)
 * La pagina la serve doGet. Telegram la apre con i dati firmati della persona (initData) nell'indirizzo:
 * la pagina li legge e li manda qui a ogni richiesta; qui si controlla la firma con il token del bot,
 * quindi nessuno puo fingersi un altro. Poi valgono le stesse regole dei bottoni in chat.
 * ===================================================================== */

function doGet(e) {
  const t = HtmlService.createTemplateFromFile('MiniApp');
  const q = (e && e.parameter) || {};
  // solo numeri e la firma esadecimale: nient'altro arriva nella pagina
  t.u = /^\d{1,15}$/.test(String(q.u || '')) ? String(q.u) : '';
  t.k = /^[0-9a-f]{40}$/.test(String(q.k || '')) ? String(q.k) : '';
  // il mese si prepara gia qui, dentro la pagina: si vede subito, senza una seconda chiamata al foglio
  t.stato = 'null';
  if (t.u && t.k) t.stato = JSON.stringify(miniAppStato({ u: t.u, k: t.k })).replace(/</g, '\\u003c');
  return t.evaluate()
    .setTitle('Ferie Turno D')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);   // Telegram Desktop e Web la aprono in un riquadro
}

/** Indirizzo personale della Mini App per quell'ID Telegram, o '' se manca l'URL dell'app web. */
function urlMiniApp_(id) {
  const rg = regole_(), url = /^https:\/\/[^\s?#]+$/.test(rg.miniApp) ? rg.miniApp : rg.url;
  if (!/\/exec$/.test(rg.url) || !id) return '';
  return url + '?u=' + encodeURIComponent(String(id)) + '&k=' + firmaMiniApp_(id);
}

/** Riga "URL Mini App" nella tabella delle regole ferie di Impostazioni. */
const URL_MINIAPP_RIGA = ['URL Mini App', '', 'Indirizzo della pagina ferie su Cloudflare Pages (https://...pages.dev). Vuoto = pagina servita da Google'];

/** Aggiunge la riga "URL Mini App" sotto le regole ferie, se manca (usa la riga vuota sotto la tabella). */
function rigaMiniApp_() {
  const ss = SpreadsheetApp.getActive(), rng = ss.getRangeByName('FerieRegole');
  if (!rng) return;
  if (rng.getValues().some(x => String(x[0]).trim() === URL_MINIAPP_RIGA[0])) return;
  const sh = rng.getSheet(), sotto = sh.getRange(rng.getLastRow() + 1, rng.getColumn(), 1, 3);
  if (sotto.getValues()[0].some(v => v !== '')) sh.insertRowAfter(rng.getLastRow());
  sotto.setValues([URL_MINIAPP_RIGA]);
  ss.setNamedRange('FerieRegole', sh.getRange(rng.getRow(), rng.getColumn(), rng.getNumRows() + 1, rng.getNumColumns()));
  REGOLE_LETTE = null;
}

/**
 * Chiamate della pagina ferie su Cloudflare: POST a /exec?api=1 con corpo testo JSON
 * { azione: 'stato' | 'tocca' | 'ping', u, k, initData, g }. Risposta JSON (ContentService: Google aggiunge
 * l'intestazione che permette di leggerla da un altro sito). Stesse regole e stessa firma della pagina di Google.
 */
function apiMiniApp_(e) {
  let r;
  try {
    const d = JSON.parse((e.postData && e.postData.contents) || '{}');
    const acc = { u: /^\d{1,15}$/.test(String(d.u || '')) ? String(d.u) : '',
                  k: /^[0-9a-f]{40}$/.test(String(d.k || '')) ? String(d.k) : '',
                  initData: String(d.initData || '').slice(0, 4096) };
    if (d.azione === 'ping') r = { ok: true };
    else if (d.azione === 'tocca') r = miniAppTocca(acc, String(d.g || ''));
    else r = miniAppStato(acc);
  } catch (err) {
    r = { errore: 'Richiesta non valida.' };
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

/** Firma dell'ID con il codice segreto dello script (creato la prima volta). */
function firmaMiniApp_(id) {
  const p = PropertiesService.getScriptProperties();
  let segreto = p.getProperty('WEBAPP_SEGRETO');
  if (!segreto) { segreto = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('WEBAPP_SEGRETO', segreto); }
  return Utilities.computeHmacSha256Signature('miniapp|' + String(id), segreto)
    .map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('').slice(0, 40);
}

/** Dalla pagina: stato del mese da compilare per chi la apre. acc = { u, k, initData }. */
function miniAppStato(acc) {
  try {
    return statoMiniApp_(utenteMiniApp_(acc));
  } catch (err) {
    return { errore: String(err.message || err) };
  }
}

/** Dalla pagina: tocco su un turno (g = "yyyy-MM-dd"). Restituisce il messaggio e lo stato aggiornato. */
function miniAppTocca(acc, g) {
  try {
    const nome = utenteMiniApp_(acc);
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) return { errore: 'Il foglio e occupato, riprova tra poco.' };
    let msg;
    try { msg = toccaFerie_(nome, String(g), 'miniapp'); SpreadsheetApp.flush(); }
    finally { lock.releaseLock(); }
    const stato = statoMiniApp_(nome);
    stato.messaggio = msg;
    return stato;
  } catch (err) {
    return { errore: String(err.message || err) };
  }
}

/**
 * Chi apre la pagina: dall'indirizzo personale (u + firma k) oppure, se Telegram li passa, dai dati firmati
 * di Telegram (initData, controllati con il token del bot). Restituisce il nome come nei fogli Servizio.
 */
function utenteMiniApp_(acc) {
  acc = acc || {};
  let id = '';
  const u = String(acc.u || ''), k = String(acc.k || '');
  if (u && k) {
    if (firmaMiniApp_(u) !== k) throw new Error('Indirizzo non valido: apri il calendario dal bot del Turno D (scrivi /ferie).');
    id = u;
  } else if (acc.initData) {
    id = String(idDaInitData_(acc.initData));
  } else {
    throw new Error('Apri il calendario dal bot del Turno D su Telegram (scrivi /ferie al bot).');
  }
  if (!membroCanale_(id)) throw new Error(NON_MEMBRO);
  const nome = nomeDaTelegram_(id);
  if (!nome) throw new Error('Prima collegati: scrivi /start al bot e tocca il tuo nome. Poi riapri il calendario.');
  return nome;
}

/** Controlla la firma di Telegram (initData) e restituisce l'ID Telegram. */
function idDaInitData_(initData) {
  const dati = {};
  String(initData || '').split('&').forEach(kv => {
    const i = kv.indexOf('=');
    if (i > 0) dati[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, '%20'));
  });
  const firma = dati.hash;
  if (!firma || !dati.user) throw new Error('Apri il calendario dal bot del Turno D su Telegram.');
  delete dati.hash;
  const controllo = Object.keys(dati).sort().map(k => k + '=' + dati[k]).join('\n');
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  const segreto = Utilities.computeHmacSha256Signature(Utilities.newBlob(token).getBytes(), Utilities.newBlob('WebAppData').getBytes());
  const calcolata = Utilities.computeHmacSha256Signature(Utilities.newBlob(controllo).getBytes(), segreto)
    .map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
  if (calcolata !== firma) throw new Error('Accesso non valido: chiudi e riapri il calendario dal bot.');
  if (Date.now() / 1000 - Number(dati.auth_date || 0) > 86400) throw new Error('Sessione scaduta: chiudi e riapri il calendario dal bot.');
  return JSON.parse(dati.user).id;
}

/** Tutto quello che serve alla pagina per disegnare il mese. */
function statoMiniApp_(nome) {
  const rg = regole_(), oggi = new Date(), m = meseAperto_(rg, oggi);
  if (!m) return { nome: nome, errore: 'Il mese da compilare non c\'e ancora nel file. Avvisa il capo turno.' };
  const turni = turniMese_(m, nome, rg);
  if (!turni) return { nome: nome, errore: 'Non trovo "' + nome + '" nel foglio ' + nomeFoglio_(m.anno, m.mese) + '. Avvisa il capo turno.' };
  const primo = new Date(m.anno, m.mese, 1);
  return {
    nome: nome,
    mese: NOMI_MESI[m.mese], anno: m.anno,
    giorni: new Date(m.anno, m.mese + 1, 0).getDate(),
    inizioSett: (primo.getDay() + 6) % 7,   // 0 = lunedi
    aperto: m.aperto, prova: m.prova,
    apertura: rg.apertura, chiusura: rg.chiusura,
    fine: m.fine, prossima: m.prossima,
    codice: rg.codice,
    turni: turni,
    inFerie: turni.filter(t => t.stato === 'ferie').length,
  };
}
