/**
 * FERIE SU TELEGRAM - ognuno, in chat privata con il bot, scrive /ferie e tocca i propri turni.
 *
 * Regole (Impostazioni, sezione FERIE SU TELEGRAM, intervallo con nome FerieRegole): dal giorno Apertura al giorno Chiusura di ogni mese si compila il mese
 * "Mesi avanti" dopo (es. 1, 1, 10: dal 1 al 10 di gennaio si compila febbraio). Ogni diurno e ogni notturno e un turno (il notturno sta nel giorno in cui inizia).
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
 * La pagina e statica (telegram-ferie-mini-app, su Cloudflare Pages) e chiede i dati a questa app web.
 * Ogni persona ha il SUO indirizzo (?u=<ID Telegram>&k=<firma>): la firma la calcola solo questo script con un codice segreto
 * (proprieta WEBAPP_SEGRETO), quindi nessuno puo fingersi un altro. Il bottone con quell'indirizzo
 * il bot lo manda solo nella chat privata di quella persona.
 *
 * Installazione: vedi docs/INSTALLAZIONE.md nel repository (in breve: preparaFerie, app web, URL in Impostazioni,
 * aggiornaTurnoD). Dopo ogni modifica al codice: Gestisci distribuzioni > modifica > Nuova versione (l'URL resta uguale).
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
    titoloSezione_(imp.getRange(riga, 1).setValue('FERIE SU TELEGRAM'));
    intestazione_(imp.getRange(riga + 1, 1, 1, 3).setValues([['Regola', 'Valore', 'Spiegazione']]));
    const righe = [
      ['Mesi avanti', 2, 'Si compila il mese che viene N mesi dopo quello corrente (2: a novembre si compila gennaio)'],
      ['Apertura dal giorno', 1, 'Primo giorno del mese in cui si puo compilare'],
      ['Chiusura al giorno', 5, 'Ultimo giorno del mese in cui si puo compilare'],
      ['Codice ferie', 'L', 'Codice scritto nei fogli Servizio'],
      ['URL app web', '', 'URL della distribuzione "App web" (finisce con /exec)'],
      URL_MINIAPP_RIGA,
      SEDE_RIGA,
      ASSENTI_RIGA,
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
    titoloSezione_(imp.getRange(riga, 1).setValue('TELEGRAM FERIE: chi puo usare il bot (gli ID si riempiono da soli)'));
    intestazione_(imp.getRange(riga + 1, 1, 1, 3).setValues([['Nome (come nei fogli Servizio)', 'ID Telegram', 'Nome su Telegram']]));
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
    ss.toast('Valori copiati in Impostazioni: ora puoi eliminare i fogli "Regole ferie" e "Telegram ferie".', nomeTurno_(), 10);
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
function idScrivi_(i, col, valori) { tabellaId_().offset(i, col, 1, valori.length).setValues([valori.map(testo_)]); }   // nomi da Telegram: sempre testo
function idSvuota_(i) {
  const id = String(tabellaId_().offset(i, 1).getDisplayValue()).trim();
  if (id) CacheService.getScriptCache().removeAll(['nome' + id, 'membro' + id]);   // la Mini App non lo riconosce piu subito
  tabellaId_().offset(i, 0, 1, 3).clearContent(); tabellaId_().offset(i, 3).setValue(false);
}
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
function menuPersonale_(chat, id, sempre) {
  const url = urlMiniApp_(id);
  if (!url) return;
  // una chiamata a Telegram in meno per ogni messaggio: si rifa solo se l'indirizzo e cambiato (o ogni 6 ore)
  const cache = CacheService.getScriptCache(), k = 'menu' + chat;
  if (!sempre && cache.get(k) === url) return;
  const r = tg_('setChatMenuButton', { chat_id: Number(chat), menu_button: { type: 'web_app', text: 'Ferie', web_app: { url: url } } });
  if (r.ok) cache.put(k, url, 21600);
}

/** Rifa il bottone "Ferie" di tutti gli iscritti (dopo un cambio di indirizzo della Mini App). */
function menuPerTutti_() {
  idRighe_().filter(x => x.nome && /^\d+$/.test(x.id)).forEach(x => { try { menuPersonale_(x.id, x.id, true); } catch (err) {} });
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
    .addItem('Ferie: pubblica nel canale il bottone di registrazione', 'pubblicaRegistrazione');
  // in produzione niente prove dal menu (scrivono nel canale pubblico o aprono le ferie fuori dai giorni):
  // provaAvvisoFerie, provaPromemoriaFerie, apriFeriePerProva / chiudiProvaFerie, programmaFerieDal1al10 /
  // annullaCambioRegoleFerie restano eseguibili dall'editor di Apps Script.
}

/** Dall'editor: per provare il bot e la Mini App fuori dai giorni di compilazione. Vale per tutti, per 2 ore. */
function apriFeriePerProva() {
  PropertiesService.getScriptProperties().setProperty('FERIE_PROVA_FINO', String(Date.now() + 2 * 3600000));
  try { SpreadsheetApp.getActive().toast('Compilazione ferie aperta per 2 ore (prova). Le L messe sono vere: toglile se non servono.', nomeTurno_(), 10); } catch (e) {}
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
 * lo stato del webhook ADESSO (ultimo errore di Telegram), e poi prova a rispondere a /ferie come se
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
var BOT_LOCK_ = null;
function doPost(e) {
  if (e && e.parameter && e.parameter.api) return apiMiniApp_(e);   // pagina ferie su Cloudflare
  const ok = HtmlService.createHtmlOutput('ok').setTitle('gtvf-bot');   // il titolo serve al controllo completo
  const p = PropertiesService.getScriptProperties();
  const segreto = p.getProperty('WEBHOOK_SEGRETO');
  if (!segreto || !e || !e.parameter || e.parameter.s !== segreto || !e.postData) return ok;
  let u;
  try { u = JSON.parse(e.postData.contents); } catch (err) { return ok; }
  if (!u || typeof u.update_id !== 'number') return ok;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return ok;
  BOT_LOCK_ = lock;   // un invio lungo da /invia lo lascia prima di partire, cosi il bot continua a rispondere
  try {
    const ultimo = Number(p.getProperty('TG_ULTIMO_UPDATE') || 0);
    if (u.update_id <= ultimo) return ok;   // gia fatto
    p.setProperty('TG_ULTIMO_UPDATE', String(u.update_id));
    // un messaggio vecchio di ore (rimasto in coda) non deve far partire risposte fuori tempo
    const quando = (u.message || u.channel_post || {}).date;
    if (quando && Date.now() / 1000 - quando > 3600) return ok;
    if (u.chat_member) nuovoMembro_(u.chat_member);
    else if (u.callback_query) {
      const dato = String(u.callback_query.data || '');
      if (dato.indexOf('n|') === 0) tastoNome_(u.callback_query);
      else if (dato.indexOf('a|') === 0) tastoInvia_(u.callback_query);
      else if (dato.indexOf('r|') === 0) tastoRichiesta_(u.callback_query);
      else if (dato.indexOf('c|') === 0) tastoControllo_(u.callback_query);
      else tastoFerie_(u.callback_query);
    }
    else {
      const m = u.message || u.channel_post;
      if (m && m.chat && m.chat.type === 'private') messaggioPrivato_(m);
      else if (m && gestisciAvviso_(m)) { /* /avviso */ }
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

function nonMembro_() { return 'Questo bot e solo per chi e iscritto al canale del ' + nomeTurno_() + '.'; }

function messaggioPrivato_(m) {
  if (!m.from) return;
  if (!membroCanale_(m.from.id)) { tg_('sendMessage', { chat_id: m.chat.id, text: nonMembro_() }); return; }
  registraId_(m.from);
  if (comandoAdmin_(m)) return;
  const nome = nomeDaTelegram_(m.from.id);
  if (!nome) { scegliNome_(m.chat.id, m.text); return; }
  menuPersonale_(m.chat.id, m.from.id);
  if (/^\/start\s+reg\b/i.test(String(m.text || ''))) {
    tg_('sendMessage', { chat_id: m.chat.id, text: '✅ Sei gia registrato come ' + nome + '. Non serve fare altro: ' +
      'quando si apre la compilazione delle ferie trovi il bottone nel canale (oppure scrivi /ferie).' });
    return;
  }
  // qualunque messaggio (anche "Avvia" dal bottone del canale) mostra i turni
  mostraFerie_(m.chat.id, nome, null, m.from.id);
}


/**
 * REGISTRAZIONE
 * Il canale puo essere pubblico, quindi l'elenco dei nomi non si mostra a chiunque:
 * la persona scrive il proprio cognome, tocca il suo nome tra quelli che corrispondono,
 * e un admin approva (Approva / Rifiuta in chat privata). Solo dopo l'ID finisce nella tabella.
 * Senza admin nella tabella (prima installazione) il collegamento e diretto, come prima.
 */
function scegliNome_(chat, testo) {
  const t = String(testo || '').trim();
  const righe = idRighe_();
  const collegati = {};
  righe.forEach(x => { if (x.nome && x.id) collegati[x.nome] = true; });
  const liberi = righe.filter(x => x.nome && !x.id && !collegati[x.nome]);
  if (!liberi.length) {
    tg_('sendMessage', { chat_id: chat, text: 'Non trovo nomi da collegare. Chiedi al capo turno di controllare la tabella Telegram in Impostazioni.' });
    return;
  }
  const cerca = t.charAt(0) === '/' ? '' : t.toLowerCase().replace(/\s+/g, ' ');
  if (cerca.length < 3) {
    tg_('sendMessage', { chat_id: chat, text: 'Registrazione: scrivi qui il tuo cognome (come nel foglio dei turni). Si fa una volta sola.' });
    return;
  }
  const trovati = liberi.filter(x => x.nome.toLowerCase().indexOf(cerca) >= 0).slice(0, 8);
  if (!trovati.length) {
    tg_('sendMessage', { chat_id: chat, text: 'Non trovo "' + t.slice(0, 40) + '" tra i nomi da collegare. Controlla e riscrivi il cognome, oppure chiedi al capo turno.' });
    return;
  }
  tg_('sendMessage', { chat_id: chat, text: 'Tocca il tuo nome:',
    reply_markup: { inline_keyboard: trovati.map(x => [{ text: x.nome, callback_data: 'n|' + x.i }]) } });
}

/** Richieste di registrazione in attesa: { "<riga>": { id, nick, ts } }. */
function richieste_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('RICHIESTE_REG') || '{}'); } catch (e) { return {}; } }
function salvaRichieste_(r) {
  const ora = Date.now();
  Object.keys(r).forEach(k => { if (ora - r[k].ts > 7 * 86400000) delete r[k]; });   // dopo 7 giorni scadono
  PropertiesService.getScriptProperties().setProperty('RICHIESTE_REG', JSON.stringify(r));
}

/** Tocco sul proprio nome: chiede l'approvazione agli admin (o collega subito se non ci sono admin). */
function tastoNome_(q) {
  const risposta = t => tg_('answerCallbackQuery', { callback_query_id: q.id, text: t || '' });
  if (!q.message || q.message.chat.type !== 'private') return risposta();
  if (!membroCanale_(q.from.id)) return risposta(nonMembro_());
  const chat = q.message.chat.id;
  const gia = nomeDaTelegram_(q.from.id);
  if (gia) { mostraFerie_(chat, gia, q.message.message_id, q.from.id); return risposta(); }
  const righe = idRighe_(), i = Number(String(q.data).slice(2));
  const r = righe[i];
  if (!r) return risposta('Nome non valido.');
  if (!r.nome || r.id || righe.some(x => x.nome === r.nome && x.id)) {
    tg_('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: 'Questo nome e gia collegato. Se sei tu, avvisa il capo turno.' });
    return risposta();
  }
  const admin = admin_();
  const cache = CacheService.getScriptCache(), kr = 'reg' + q.from.id;
  if (admin.length && cache.get(kr)) return risposta('Richiesta gia inviata: aspetta la risposta di un admin.');
  if (!admin.length) { collegaNome_(i, r.nome, q.from, chat, q.message.message_id); return risposta('Registrato come ' + r.nome); }
  cache.put(kr, '1', 600);   // al massimo una richiesta ogni 10 minuti per persona
  tg_('editMessageText', { chat_id: chat, message_id: q.message.message_id,
    text: 'Richiesta inviata: un admin deve confermare che sei ' + r.nome + '. Ti scrivo qui appena fatto.' });
  // il messaggio di ogni admin si ricorda, cosi quando uno risponde si chiude per tutti
  const msg = {};
  admin.forEach(a => {
    const x = tg_('sendMessage', { chat_id: a, parse_mode: 'HTML',
      text: '<b>Richiesta di registrazione</b>\nNome nel foglio: <b>' + esc_(r.nome) + '</b>\nTelegram: ' + esc_(nickTelegram_(q.from)) + ' (ID ' + q.from.id + ')',
      reply_markup: { inline_keyboard: [[{ text: 'Approva', callback_data: 'r|s|' + i + '|' + q.from.id }, { text: 'Rifiuta', callback_data: 'r|n|' + i + '|' + q.from.id }]] } });
    if (x && x.ok && x.result) msg[a] = x.result.message_id;
  });
  const rich = richieste_(), prima = rich[String(i)];
  if (prima && prima.msg) Object.keys(prima.msg).forEach(a => tg_('editMessageText', { chat_id: a, message_id: prima.msg[a],
    text: 'Richiesta chiusa: sostituita da una nuova richiesta per lo stesso nome.' }));
  rich[String(i)] = { id: String(q.from.id), nick: nickTelegram_(q.from), ts: Date.now(), msg: msg };
  salvaRichieste_(rich);
  log_('Bot', 'INFO', r.nome, '', '', 'Richiesta di registrazione da ' + nickTelegram_(q.from) + ' (' + q.from.id + ')');
  risposta('Richiesta inviata');
}

/** Collega l'ID Telegram alla riga i e manda alla persona il riepilogo. */
function collegaNome_(i, nome, utente, chat, idMessaggio) {
  const righe = idRighe_();
  idScrivi_(i, 1, [String(utente.id), nickTelegram_(utente)]);
  // svuota la riga senza nome creata quando era entrato nel canale
  righe.forEach(x => { if (x.i !== i && !x.nome && x.id === String(utente.id)) idSvuota_(x.i); });
  registra_(nome, '', '', 'Collegato a Telegram: ' + nickTelegram_(utente) + ' (' + utente.id + ')');
  menuPersonale_(chat, utente.id);
  const testo = '✅ Registrato come ' + nome + '. Quando si apre la compilazione delle ferie trovi il bottone nel canale (oppure scrivi /ferie).';
  if (idMessaggio) tg_('editMessageText', { chat_id: chat, message_id: idMessaggio, text: testo });
  else tg_('sendMessage', { chat_id: chat, text: testo });
  mostraFerie_(chat, nome, null, utente.id);   // il riepilogo con il bottone del calendario
}

/** Approva / Rifiuta di un admin: "r|s|<riga>|<id>" o "r|n|<riga>|<id>". */
function tastoRichiesta_(q) {
  const risposta = t => tg_('answerCallbackQuery', { callback_query_id: q.id, text: t || '' });
  if (!q.message || q.message.chat.type !== 'private') return risposta();
  if (!eAdmin_(q.from.id)) return risposta('Riservato agli admin.');
  const p = String(q.data).split('|'), si = p[1] === 's', i = Number(p[2]), id = p[3];
  const rich = richieste_(), r = rich[String(i)];
  const righe = idRighe_(), riga = righe[i];
  // chiude la richiesta sul messaggio di questo admin e su quello di tutti gli altri
  const chiude = t => {
    const dove = Object.assign({}, (r && r.msg) || {});
    dove[String(q.message.chat.id)] = q.message.message_id;
    Object.keys(dove).forEach(a => tg_('editMessageText', { chat_id: a, message_id: dove[a], parse_mode: 'HTML', text: t }));
  };
  if (!r || r.id !== id || !riga) {
    tg_('editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: 'Richiesta non piu valida (gia gestita o scaduta).' });
    return risposta();
  }
  delete rich[String(i)];
  salvaRichieste_(rich);
  const chi = esc_(nomeAdmin_(q.from));
  if (!si) {
    tg_('sendMessage', { chat_id: id, text: 'La registrazione come ' + riga.nome + ' non e stata confermata. Se e un errore, parla con il capo turno.' });
    chiude('<b>Richiesta chiusa: rifiutata</b> da ' + chi + '\n' + esc_(riga.nome) + ' · ' + esc_(r.nick));
    log_('Bot', 'INFO', riga.nome, '', '', 'Registrazione rifiutata per ' + r.nick + ' (' + id + ')');
    return risposta('Rifiutata');
  }
  if (riga.id || righe.some(x => x.nome === riga.nome && x.id)) { chiude('<b>Richiesta chiusa</b>\nIl nome ' + esc_(riga.nome) + ' e gia collegato a un altro Telegram.'); return risposta(); }
  collegaNome_(i, riga.nome, { id: Number(id), first_name: r.nick }, id, null);
  chiude('<b>Richiesta chiusa: approvata</b> da ' + chi + '\n' + esc_(riga.nome) + ' · ' + esc_(r.nick));
  return risposta('Approvata');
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
    text: '<b>Registrazione al bot del ' + nomeTurno_() + '</b>\n' +
      'Serve <b>una volta sola</b> per poter poi compilare le ferie da Telegram.\n' +
      'Tocca il bottone, poi <b>Avvia</b> nella chat del bot e scrivi il tuo cognome. Un admin conferma e sei dentro.',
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

/* ---------- promemoria di chiusura e cambio delle regole programmato ---------- */

/** Ultimo giorno di compilazione nel mese di d (la chiusura non va oltre la fine del mese). */
function giornoChiusura_(rg, d) { return Math.min(rg.chiusura, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()); }

/**
 * Dal controllo orario, nel canale:
 *  - il giorno prima della chiusura, dalle 7: "domani si chiude";
 *  - l'ultimo giorno, dalle 7: "oggi e l'ultimo giorno";
 *  - appena finita la compilazione (il primo controllo dopo mezzanotte): "chiusa, da ora chiedi a un admin".
 * Ognuno una volta sola al mese. Fermi se c'e un cambio di regole programmato non ancora fatto.
 */
function promemoriaFerie_() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('CAMBIO_REGOLE_FERIE')) return;
  const rg = regole_(), oggi = new Date(), h = Number(Utilities.formatDate(oggi, TZ, 'H'));
  const una = (nome, d) => {   // true la prima volta in quel mese
    const k = 'FERIE_' + nome, v = Utilities.formatDate(d, TZ, 'yyyy-MM');
    if (p.getProperty(k) === v) return false;
    p.setProperty(k, v);
    return true;
  };
  const chiude = giornoChiusura_(rg, oggi), g = oggi.getDate();
  if (h >= 7 && chiude > rg.apertura) {
    if (g === chiude - 1 && chiude - 1 > rg.apertura && una('VIGILIA', oggi)) inviaPromemoriaFerie_(rg, oggi, 'vigilia');
    if (g === chiude && una('ULTIMO', oggi)) inviaPromemoriaFerie_(rg, oggi, 'ultimo');
  }
  const ieri = new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() - 1);
  if (ieri.getDate() === giornoChiusura_(rg, ieri) && ieri.getDate() >= rg.apertura && una('CHIUSA', ieri)) inviaPromemoriaFerie_(rg, ieri, 'chiusa');
}

/** Il messaggio nel canale. quando = un giorno del mese di compilazione. */
function inviaPromemoriaFerie_(rg, quando, tipo) {
  const d = new Date(quando.getFullYear(), quando.getMonth() + rg.mesiAvanti, 1);
  if (!foglioDi_(d)) return;   // il mese non c'e nel file: niente da compilare
  const mese = NOMI_MESI[d.getMonth()] + ' ' + d.getFullYear();
  const fine = Utilities.formatDate(new Date(quando.getFullYear(), quando.getMonth(), giornoChiusura_(rg, quando)), TZ, 'd/MM');
  const msg = { chat_id: chatGruppo_(), parse_mode: 'HTML' };
  if (tipo === 'chiusa') {
    msg.text = '<b>Ferie di ' + mese + ': compilazione chiusa</b>\n' +
      'Da ora le ferie di ' + NOMI_MESI[d.getMonth()] + ' non si mettono piu dal bot: per aggiungerne o toglierne contatta un admin.';
    msg.disable_notification = true;   // arriva poco dopo mezzanotte: senza suono
  } else {
    const me = tg_('getMe', {});
    if (!me.ok) throw new Error('getMe: ' + JSON.stringify(me));
    msg.text = tipo === 'vigilia'
      ? '<b>Ferie di ' + mese + ': domani si chiude</b>\nSi compilano fino a domani ' + fine + ' compreso. Se non l\'hai ancora fatto, tocca il bottone.'
      : '<b>Ferie di ' + mese + ': oggi e l\'ultimo giorno</b>\nSi compilano fino a stasera (' + fine + '). Dopo, per aggiungerne serve un admin.';
    msg.reply_markup = { inline_keyboard: [[{ text: '📅 Compila le ferie', url: 'https://t.me/' + me.result.username + '?start=ferie' }]] };
  }
  tg_('sendMessage', msg);
  log_('Bot', 'INFO', 'Promemoria ferie', '', '', tipo + ' · ' + mese);
  // l'ultimo giorno, subito dopo: la situazione provvisoria, cosi ci si accorda per tempo sui turni affollati
  if (tipo === 'ultimo') try { inviaRiepilogoFerie_(rg, d); } catch (err) { console.error('Riepilogo ferie: ' + err); log_('Bot', 'ERRORE', 'Riepilogo ferie', '', '', String(err)); }
}

/**
 * Situazione provvisoria delle ferie del mese d (il giorno di chiusura, alle 07:00, nel canale):
 * per ogni turno con assenti (L, LP, SP) chi c'e. Da quanti assenti scatta il pallino giallo, il turno e segnato.
 */
function testoRiepilogoFerie_(rg, d) {
  const dati = datiMese_({ mese: d.getMonth(), anno: d.getFullYear() }, true);
  if (!dati) return '';
  const assenti = CODICI_ASSENTI_(rg), righe = [];
  let pieni = 0;
  dati.date.forEach((x, c) => {
    if (!x || !x.tipo) return;
    const chi = dati.squadra.filter(p => assenti.indexOf((dati.codici[p.riga] || [])[c] || '') >= 0)
      .map(p => esc_(nomeBreve_(p.nome)) + ' <i>' + esc_(dati.codici[p.riga][c]) + '</i>');
    if (!chi.length) return;
    const pieno = rg.soglia && chi.length >= rg.soglia;
    if (pieno) pieni++;
    righe.push((pieno ? '⚠️ ' : '') + '<b>' + x.sett + ' ' + x.giorno + ' ' + (x.tipo === 'D' ? 'Diurno' : 'Notte') + '</b> (' + chi.length + ')  ' + chi.join(', '));
  });
  const mese = NOMI_MESI[d.getMonth()] + ' ' + d.getFullYear();
  if (!righe.length) return '<b>Ferie di ' + mese + ': situazione provvisoria</b>\nPer ora nessuno in ferie o in salto.';
  let testo = '<b>Ferie di ' + mese + ': situazione provvisoria</b>\n<i>Ferie (' + esc_(rg.codice) + ', LP) e salti (SP) messi finora. ' +
    'Si cambia fino a stasera: se un turno è affollato, accordatevi.' + (pieni ? ' ⚠️ = ' + rg.soglia + ' o più assenti.' : '') + '</i>\n\n' + righe.join('\n');
  if (testo.length > 4000) testo = testo.slice(0, 3990) + '\n…';
  return testo;
}
function inviaRiepilogoFerie_(rg, d) {
  const testo = testoRiepilogoFerie_(rg, d);
  if (!testo) return;
  const r = tg_('sendMessage', { chat_id: chatGruppo_(), parse_mode: 'HTML', text: testo, disable_web_page_preview: true });
  if (!r.ok) throw new Error(JSON.stringify(r));
  log_('Bot', 'INFO', 'Riepilogo ferie', '', '', NOMI_MESI[d.getMonth()] + ' ' + d.getFullYear());
}
/** Dall'editor: manda ora nel canale la situazione provvisoria del mese in compilazione (o del prossimo). */
function inviaRiepilogoFerie() {
  const rg = regole_(), oggi = new Date();
  inviaRiepilogoFerie_(rg, new Date(oggi.getFullYear(), oggi.getMonth() + rg.mesiAvanti, 1));
}

function provaPromemoriaFerie() { ['vigilia', 'ultimo', 'chiusa'].forEach(t => inviaPromemoriaFerie_(regole_(), new Date(), t)); }

/**
 * Menu / editor: dal primo giorno del mese prossimo le ferie si compilano dal 1 al 10 per il mese successivo
 * (Mesi avanti 1, Chiusura 10). Fino ad allora resta tutto com'e (il mese che si sta compilando resta aperto)
 * e i promemoria di chiusura sono fermi. Per altri valori cambia la riga qui sotto prima di eseguirla.
 */
function programmaFerieDal1al10() {
  const oggi = new Date(), dal = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 1);
  PropertiesService.getScriptProperties().setProperty('CAMBIO_REGOLE_FERIE', JSON.stringify({
    dal: Utilities.formatDate(dal, TZ, 'yyyy-MM-dd'), valori: { 'Mesi avanti': 1, 'Apertura dal giorno': 1, 'Chiusura al giorno': 10 } }));
  const msg = 'Dal ' + Utilities.formatDate(dal, TZ, 'd/MM/yyyy') + ': ferie dal 1 al 10 di ogni mese, per il mese successivo.';
  try { SpreadsheetApp.getActive().toast(msg, 'Ferie', 8); } catch (err) {}
  console.log(msg);
}
function annullaCambioRegoleFerie() { PropertiesService.getScriptProperties().deleteProperty('CAMBIO_REGOLE_FERIE'); }

/** Dal controllo orario: se e arrivato il giorno, scrive i nuovi valori in Impostazioni (FerieRegole). */
function cambioRegoleFerie_() {
  const p = PropertiesService.getScriptProperties(), c = p.getProperty('CAMBIO_REGOLE_FERIE');
  if (!c) return;
  const x = JSON.parse(c);
  if (Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd') < x.dal) return;
  const rng = SpreadsheetApp.getActive().getRangeByName('FerieRegole');
  if (!rng) return;
  const v = rng.getValues();
  v.forEach((r, i) => { const k = String(r[0]).trim(); if (k in x.valori) rng.getCell(i + 1, 2).setValue(x.valori[k]); });
  p.deleteProperty('CAMBIO_REGOLE_FERIE');
  REGOLE_LETTE = null;
  log_('Bot', 'INFO', 'Regole ferie cambiate', '', '', JSON.stringify(x.valori));
  admin_().forEach(a => tg_('sendMessage', { chat_id: a, text: 'Regole ferie aggiornate come programmato: ' +
    Object.keys(x.valori).map(k => k + ' ' + x.valori[k]).join(', ') + '.' }));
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
  if (!membroCanale_(q.from.id)) return risposta(nonMembro_());
  const nome = nomeDaTelegram_(q.from.id);
  if (!nome) return risposta('Non sei abilitato.');
  mostraFerie_(q.message.chat.id, nome, q.message.message_id, q.from.id);
  risposta('Usa il bottone 📅 Apri il calendario');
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
    miniApp: String(r['URL Mini App'] || '').trim(),   // pagina ferie (Cloudflare Pages)
    sede: String(r['Nome sede'] || '').trim(),          // es. "Distaccamento di ...": email, pagina ferie
    soglia: num(ASSENTI_RIGA[0], 5),                    // pallino giallo nella pagina ferie da questo numero di assenti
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
function turniMese_(m, nome, rg, dati) {
  dati = dati || datiMese_(m, true);
  if (!dati) return null;
  const io = dati.squadra.find(p => p.nome === nome);
  if (!io) return null;
  const codici = dati.codici[io.riga], turni = [], assenti = CODICI_ASSENTI_(rg);
  dati.date.forEach((d, c) => {
    if (!d || !d.tipo) return;
    const mio = codici[c] || '';
    // gli altri della squadra gia assenti in quel turno (ferie e salti): per il pallino giallo
    // e chi sono (tieni premuto sul giorno nella pagina): nome breve e codice
    const chi = dati.squadra.filter(p => p.riga !== io.riga && assenti.indexOf((dati.codici[p.riga] || [])[c] || '') >= 0)
      .map(p => ({ n: nomeBreve_(p.nome), c: dati.codici[p.riga][c] }));
    turni.push({ g: d.g, giorno: d.giorno, sett: d.sett, tipo: d.tipo,
      stato: mio === rg.codice ? 'ferie' : mio ? 'occupato' : 'libero', info: mio, altri: chi.length, chi: chi });
  });
  return turni;
}


/* =====================================================================
 * MINI APP DELLE FERIE
 * La pagina e statica (cartella telegram-ferie-mini-app del repository, su Cloudflare Pages) e non contiene dati.
 * Il bot la apre con l'indirizzo  <URL Mini App>?api=<questa app web>&u=<ID Telegram>&k=<firma>
 * e la pagina chiede tutto qui, con POST a /exec?api=1 (apiMiniApp_).
 * Chi sei: la firma k (calcolata solo da questo script con WEBAPP_SEGRETO) oppure i dati firmati di Telegram
 * (initData, controllati con il token del bot). Nessuno puo toccare i turni di un altro.
 *
 * Velocita: ogni chiamata legge il mese con UNA lettura del foglio, tenuta 2 minuti in CacheService;
 * chi sei (iscritto al canale, nome) resta in cache 1 ora / 10 minuti. Le scritture rileggono sempre il foglio.
 * La pagina mostra subito l'ultimo stato visto e salva i tocchi in gruppo, senza far aspettare.
 * ===================================================================== */

/** Righe aggiunte nel tempo alla tabella delle regole ferie di Impostazioni. */
const URL_MINIAPP_RIGA = ['URL Mini App', '', 'Indirizzo della pagina ferie, es. https://telegram-ferie-mini-app.pages.dev/turno-b-sede/ (vedi la documentazione)'];
const SEDE_RIGA = ['Nome sede', '', 'Es. "Distaccamento di ...": in fondo alle email e in cima alla pagina ferie'];
const ASSENTI_RIGA = ['Avviso dal numero di assenti', 5, 'Pagina ferie: pallino giallo su un turno chiesto quando gli assenti (ferie L, LP e salti SP) arrivano a questo numero. E solo un avviso, non blocca nulla'];
/** Codici che contano come assenti per il pallino giallo. */
const CODICI_ASSENTI_ = rg => [rg.codice, 'LP', 'SP'];

/** Aggiunge sotto le regole ferie le righe che mancano (usa le righe vuote sotto la tabella). */
function rigaMiniApp_() {
  [URL_MINIAPP_RIGA, SEDE_RIGA, ASSENTI_RIGA].forEach(riga => {
    const ss = SpreadsheetApp.getActive(), rng = ss.getRangeByName('FerieRegole');
    if (!rng) return;
    if (rng.getValues().some(x => String(x[0]).trim() === riga[0])) return;
    const sh = rng.getSheet(), sotto = sh.getRange(rng.getLastRow() + 1, rng.getColumn(), 1, 3);
    if (sotto.getValues()[0].some(v => v !== '')) sh.insertRowAfter(rng.getLastRow());
    sotto.setValues([riga]);
    ss.setNamedRange('FerieRegole', sh.getRange(rng.getRow(), rng.getColumn(), rng.getNumRows() + 1, rng.getNumColumns()));
  });
  REGOLE_LETTE = null;
}

/** Indirizzo personale della Mini App per quell'ID Telegram, o '' se mancano gli indirizzi in Impostazioni. */
function urlMiniApp_(id) {
  const rg = regole_();
  if (!id || !/\/exec$/.test(rg.url) || !/^https:\/\/[^\s?#]+$/.test(rg.miniApp)) return '';
  return rg.miniApp + '?api=' + encodeURIComponent(rg.url) + '&u=' + encodeURIComponent(String(id)) + '&k=' + firmaMiniApp_(id);
}

/** Firma dell'ID con il codice segreto dello script (creato la prima volta). */
function firmaMiniApp_(id) {
  const p = PropertiesService.getScriptProperties();
  let segreto = p.getProperty('WEBAPP_SEGRETO');
  if (!segreto) { segreto = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('WEBAPP_SEGRETO', segreto); }
  return Utilities.computeHmacSha256Signature('miniapp|' + String(id), segreto)
    .map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('').slice(0, 40);
}

/**
 * GET dell'app web: non serve piu la pagina (sta su Cloudflare). Chi apre un vecchio bottone trova qui
 * il collegamento al calendario. Il titolo "Ferie Turno D" serve al controllo completo.
 */
function doGet(e) {
  const q = (e && e.parameter) || {}, rg = regole_();
  const u = /^\d{1,15}$/.test(String(q.u || '')) ? String(q.u) : '';
  const k = /^[0-9a-f]{40}$/.test(String(q.k || '')) ? String(q.k) : '';
  let corpo = '<p>Apri il calendario dal bot del ' + esc_(nomeTurno_()) + ': scrivi <b>/ferie</b> al bot.</p>';
  if (u && k && firmaMiniApp_(u) === k && urlMiniApp_(u)) {
    corpo = '<p><a style="display:inline-block;padding:12px 20px;background:#2481cc;color:#fff;border-radius:10px;text-decoration:none" target="_top" href="' +
      esc_(urlMiniApp_(u)) + '">📅 Apri il calendario</a></p>';
  }
  return HtmlService.createHtmlOutput('<div style="font:16px sans-serif;text-align:center;margin-top:40px">' + corpo + '</div>')
    .setTitle('Ferie ' + nomeTurno_())
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Chiamate della pagina ferie: POST a /exec?api=1, corpo testo JSON
 * { azione: 'stato' | 'imposta' | 'tocca' | 'ping', u, k, initData, fresco, lista: [{ g, ferie, v }], g, via }.
 * Risposta JSON (ContentService: la puo leggere anche una pagina di un altro sito).
 * via = 'cf': la richiesta arriva dallo strato veloce di Cloudflare, che ha gia risposto alla persona:
 * se il foglio rifiuta qualcosa, il bot glielo scrive in chat.
 */
function apiMiniApp_(e) {
  let r;
  try {
    const d = JSON.parse((e.postData && e.postData.contents) || '{}');
    const acc = { u: /^\d{1,15}$/.test(String(d.u || '')) ? String(d.u) : '',
                  k: /^[0-9a-f]{40}$/.test(String(d.k || '')) ? String(d.k) : '',
                  initData: String(d.initData || '').slice(0, 4096) };
    // indirizzo personale con firma giusta: solo a lui si puo scrivere in chat dei tocchi persi
    const firmato = !!(acc.u && acc.k && firmaMiniApp_(acc.u) === acc.k);
    if (d.azione === 'ping') r = { ok: true };
    else if (d.azione === 'abbandona') {
      // lo strato veloce ha smesso di riprovare (foglio fermo troppo a lungo): lo si dice alla persona
      if (d.via === 'cf' && firmato) avvisaRifiuti_(acc.u, ['Non sono riuscito a salvare ' + (Number(d.n) || 1) + ' tocchi nel foglio (il foglio non rispondeva).']);
      r = { ok: true };
    }
    else {
      let nome;
      try { nome = utenteMiniApp_(acc); }
      catch (err) { nome = null; r = { errore: String(err && err.message || err), accesso: true }; }   // non riconosciuto: definitivo
      if (r) { /* errore di accesso */ }
      else if (d.prova && d.azione !== 'stato') r = { errore: 'Pagina di prova: non scrive nel foglio.', definitivo: true };   // /prova degli admin
      else if (d.azione === 'imposta') r = impostaFerie_(nome, Array.isArray(d.lista) ? d.lista.slice(0, 62) : []);
      else if (d.azione === 'tocca') r = impostaFerie_(nome, [{ g: String(d.g || ''), ferie: null }]);   // pagina vecchia
      else r = statoMiniApp_(nome, !!d.fresco);
      if (d.via === 'cf' && d.azione === 'imposta' && firmato) {
        if (r.rifiuti && r.rifiuti.length) avvisaRifiuti_(acc.u, r.rifiuti);
        else if (r.errore && !r.riprova) avvisaRifiuti_(acc.u, [r.errore]);   // rifiuto definitivo di tutti i tocchi
      }
    }
  } catch (err) {
    r = { errore: String(err && err.message || err), riprova: true };   // errore imprevisto (tempo scaduto, servizio Google): si riprova
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

/** Lo strato veloce aveva gia detto "salvato": se il foglio rifiuta, lo si dice alla persona in chat. */
function avvisaRifiuti_(id, rifiuti) {
  try {
    tg_('sendMessage', { chat_id: Number(id), parse_mode: 'HTML',
      text: '⚠️ <b>Ferie non salvate nel foglio</b>\n' + rifiuti.map(esc_).join('\n') + '\nRiapri il calendario per vedere com\'e adesso.' });
  } catch (err) {}
}

/**
 * Chi apre la pagina: dall'indirizzo personale (u + firma k) oppure dai dati firmati di Telegram (initData).
 * Restituisce il nome come nei fogli Servizio.
 */
function utenteMiniApp_(acc) {
  acc = acc || {};
  let id = '';
  const u = String(acc.u || ''), k = String(acc.k || '');
  if (u && k) {
    if (firmaMiniApp_(u) !== k) throw new Error('Indirizzo non valido: apri il calendario dal bot (scrivi /ferie).');
    id = u;
  } else if (acc.initData) {
    id = String(idDaInitData_(acc.initData));
  } else {
    throw new Error('Apri il calendario dal bot su Telegram (scrivi /ferie al bot).');
  }
  const cache = CacheService.getScriptCache(), kn = 'nome' + id;
  let nome = cache.get(kn);
  if (!nome) {
    if (!membroCanale_(id)) throw new Error(nonMembro_());
    nome = nomeDaTelegram_(id);
    if (!nome) throw new Error('Prima registrati: scrivi /start al bot e poi il tuo cognome. Quando un admin conferma, riapri il calendario.');
    cache.put(kn, nome, 600);
  }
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
  if (!firma || !dati.user) throw new Error('Apri il calendario dal bot su Telegram.');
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

/** Tutto quello che serve alla pagina per disegnare il mese. fresco = rilegge il foglio (bottone Aggiorna). */
function statoMiniApp_(nome, fresco, dati) {
  const rg = regole_(), m = meseAperto_(rg, new Date());
  if (!m) return { nome: nome, errore: 'Il mese da compilare non c\'e ancora nel file. Avvisa il capo turno.' };
  const turni = turniMese_(m, nome, rg, dati || datiMese_(m, fresco));
  if (!turni) return { nome: nome, errore: 'Non trovo "' + nome + '" nel foglio ' + nomeFoglio_(m.anno, m.mese) + '. Avvisa il capo turno.' };
  const primo = new Date(m.anno, m.mese, 1);
  return {
    nome: nome, turno: nomeTurno_(), sede: rg.sede,
    mese: NOMI_MESI[m.mese], anno: m.anno, chiave: m.anno + '-' + (m.mese + 1),
    giorni: new Date(m.anno, m.mese + 1, 0).getDate(),
    inizioSett: (primo.getDay() + 6) % 7,   // 0 = lunedi
    aperto: m.aperto, prova: m.prova,
    apertura: rg.apertura, chiusura: rg.chiusura,
    fine: m.fine, prossima: m.prossima,
    codice: rg.codice,
    soglia: rg.soglia,
    turni: turni,
    inFerie: turni.filter(t => t.stato === 'ferie').length,
  };
}

/**
 * Mette (ferie = true) o toglie (false) il codice ferie nei turni della lista; ferie = null inverte.
 * Una sola lettura del foglio, poi solo le celle che cambiano. Restituisce lo stato e i messaggi.
 */
function impostaFerie_(nome, lista) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { errore: 'Il foglio e occupato, riprova tra poco.', riprova: true };
  try {
    const rg = regole_(), m = meseAperto_(rg, new Date());
    if (!m) return { errore: 'Il mese da compilare non c\'e ancora nel file.', definitivo: true };
    const dati = datiMese_(m, true);
    const stato = () => statoMiniApp_(nome, false, dati);
    if (!m.aperto) { const s = stato(); s.messaggio = 'Compilazione chiusa per questo mese.'; s.rifiuti = lista.length ? [s.messaggio] : []; return s; }
    const io = dati.squadra.find(p => p.nome === nome);
    if (!io) { const s = stato(); s.errore = s.errore || 'Non trovo "' + nome + '" nel foglio.'; s.definitivo = true; return s; }
    const sh = foglioMese_(m.anno, m.mese), riga = dati.codici[io.riga], msg = [], rifiuti = [];
    const cache = CacheService.getScriptCache();
    let messi = 0, tolti = 0;
    lista.forEach(x => {
      const c = dati.date.findIndex(d => d && d.g === String(x.g));
      if (c < 0) { msg.push('Turno non trovato.'); return; }
      // tocchi arrivati in disordine dallo strato veloce: vale il piu recente (v = ora del tocco)
      const v = Number(x.v) || 0, kv = 'fv' + io.riga + '|' + x.g;
      if (v) { if (v < Number(cache.get(kv) || 0)) return; cache.put(kv, String(v), 21600); }
      const ora = riga[c], d = dati.date[c], vuole = x.ferie === null ? ora !== rg.codice : !!x.ferie;
      if (ora && ora !== rg.codice) {
        const t = d.giorno + ': c\'e ' + ora + ', si cambia solo nel foglio.';
        msg.push(t);
        if (vuole) rifiuti.push(d.sett + ' ' + d.giorno + ' ' + NOMI_MESI[m.mese] + ': c\'e ' + ora + '.');
        return;
      }
      if (vuole === (ora === rg.codice)) return;   // gia cosi
      const data = new Date(m.anno, m.mese, d.giorno), cella = sh.getRange(io.riga, 4 + c);
      if (vuole) cella.setValue(rg.codice); else cella.clearContent();
      riga[c] = vuole ? rg.codice : '';
      if (vuole) messi++; else tolti++;
      registra_(nome, data, d.tipo, (vuole ? 'Messa ' : 'Tolta ') + rg.codice + ' (Mini App)');
    });
    SpreadsheetApp.flush();
    salvaDatiMese_(m, dati);
    const s = stato();
    if (messi || tolti) msg.unshift('Salvato: ' + [messi ? messi + ' ' + rg.codice + ' messe' : '', tolti ? tolti + ' ' + rg.codice + ' tolte' : ''].filter(String).join(', ') + '.');
    s.messaggio = msg.join(' ');
    s.rifiuti = rifiuti;
    return s;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Il mese con UNA lettura del foglio Servizio (C3:AH25): date con D/N, squadra, codici.
 * Tenuto 2 minuti in cache (le modifiche a mano nel foglio si vedono al massimo dopo 2 minuti, o con Aggiorna).
 */
function datiMese_(m, fresco) {
  const cache = CacheService.getScriptCache(), chiave = 'mese' + m.anno + '-' + m.mese;
  if (!fresco) {
    const c = cache.get(chiave);
    if (c) { try { return JSON.parse(c); } catch (err) {} }
  }
  const sh = foglioMese_(m.anno, m.mese);
  if (!sh) return null;
  const v = sh.getRange(3, 3, RIGA_PRIMA + RIGHE_SQUADRA - 3, 32).getValues();   // C3:AH25
  const date = v[0].slice(1).map(d => {
    if (!(d instanceof Date) || d.getMonth() !== m.mese) return null;
    const pos = posizione_(d);
    return { g: giorno_(d), giorno: d.getDate(), sett: GIORNI_BREVI[d.getDay()], tipo: pos === 2 ? 'D' : pos === 3 ? 'N' : '' };
  });
  const squadra = [], codici = {};
  for (let i = RIGA_PRIMA - 3; i < v.length; i++) {
    const nome = String(v[i][0]).trim();
    if (!nome || nome === '0') continue;
    squadra.push({ nome: nome, riga: i + 3 });
    codici[i + 3] = v[i].slice(1).map(x => String(x).trim().replace(/^0$/, ''));
  }
  const dati = { date: date, squadra: squadra, codici: codici };
  salvaDatiMese_(m, dati);
  return dati;
}
function salvaDatiMese_(m, dati) {
  try { CacheService.getScriptCache().put('mese' + m.anno + '-' + m.mese, JSON.stringify(dati), 120); } catch (err) {}
}
