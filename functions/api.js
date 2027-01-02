/*
 * Strato veloce della pagina ferie (Cloudflare Pages Functions + database D1). FACOLTATIVO.
 *
 * Perche: ogni chiamata ad Apps Script impiega 1,5-5 secondi (avvio dello script, redirect di Google).
 * Qui la pagina riceve la risposta in circa 0,1 s da Cloudflare, e il foglio viene aggiornato subito dopo,
 * in sottofondo. Il foglio resta l'unica verita: se rifiuta un turno, la pagina si corregge e il bot
 * avvisa la persona.
 *
 * Come funziona (POST /api, corpo JSON come quello che la pagina manderebbe ad Apps Script, piu "api"):
 *  - stato:   risponde con l'ultimo mese visto per quella persona (tabella "stato"); con attendi/fresco
 *             chiede ad Apps Script e salva la risposta.
 *  - imposta: controlla i tocchi sull'ultimo mese visto, risponde subito, mette i tocchi in coda
 *             (tabella "coda") e li manda ad Apps Script. Se Apps Script non risponde, la coda riprova
 *             alla prossima apertura della pagina di chiunque nello stesso turno.
 *
 * Si attiva solo se:
 *  - il progetto Pages ha un database D1 collegato con nome variabile DB, e
 *  - l'indirizzo /exec del foglio e nella variabile API_VELOCI (uno o piu indirizzi, separati da spazi o virgole).
 * Altrimenti risponde 404 e la pagina chiama Apps Script direttamente.
 *
 * Sicurezza:
 *  - parla solo con gli indirizzi /exec scritti in API_VELOCI: per qualunque altro indirizzo risponde 404
 *    e la pagina chiama il foglio direttamente (nessun inoltro verso app web di altri);
 *  - un mese salvato si legge solo con lo stesso indirizzo personale firmato (u + k) che Apps Script
 *    ha gia accettato: la chiave della riga e SHA-256(api|u|k);
 *  - un mese salvato si mostra senza chiedere al foglio solo se il foglio lo ha confermato da meno di 12 ore;
 *    se il foglio non riconosce piu la persona (tolta dal bot o dal canale) la sua copia si cancella subito;
 *  - le righe vecchie (7 giorni) si cancellano da sole.
 *
 * Coda: un tocco si toglie dalla coda solo se il foglio lo ha salvato o lo ha rifiutato per sempre
 * (in quel caso il bot lo scrive alla persona). Errori temporanei (foglio occupato, tempo scaduto) = si riprova;
 * dopo TENTATIVI_MAX tentativi si smette, la copia si cancella e il foglio avvisa la persona.
 */

const RE_API = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
const ETA_FRESCA = 30 * 1000;          // un mese visto da meno di 30 s non si richiede al foglio
const TENTATIVI_MAX = 40;
const VALIDO_PER = 12 * 3600 * 1000;   // oltre, il mese salvato non si mostra senza rileggere il foglio
const CONSERVA = 7 * 86400000;         // righe piu vecchie: via
// errori del foglio che non passano riprovando (accesso tolto, persona non trovata, mese chiuso)
const RE_DEFINITIVO = /non valido|registrati|iscritto|canale|calendario dal bot|accesso|sessione scaduta|non trovo|non c'e ancora|pagina di prova/i;
let schemaPronto = false;

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  let d;
  try { d = await request.json(); } catch (e) { return json({ errore: 'Richiesta non valida.' }, 400); }
  const api = String(d.api || '');
  if (!RE_API.test(api)) return json({ errore: 'Indirizzo del foglio non valido.' }, 400);

  const corpo = {
    azione: String(d.azione || ''),
    u: /^\d{1,15}$/.test(String(d.u || '')) ? String(d.u) : '',
    k: /^[0-9a-f]{40}$/.test(String(d.k || '')) ? String(d.k) : '',
    initData: String(d.initData || '').slice(0, 4096),
  };
  if (d.fresco) corpo.fresco = true;
  if (d.prova) corpo.prova = true;   // pagina di prova degli admin: solo lettura (controllo qui sotto e nel foglio)
  if (Array.isArray(d.lista)) corpo.lista = d.lista.slice(0, 62).map(x => ({ g: String(x && x.g || ''), ferie: !!(x && x.ferie) }));

  const attivo = !!env.DB && elenco(env.API_VELOCI).includes(api);   // strato veloce acceso per questo foglio
  // indirizzo non nostro (o strato spento): niente inoltro, la pagina chiama il foglio direttamente
  if (!attivo) {
    if (corpo.azione === 'ping') return json({ veloce: false, database: !!env.DB });
    return json({ errore: 'Strato veloce non attivo per questo foglio.' }, 404);
  }
  if (corpo.azione === 'ping') {
    try { const r = await origine(api, corpo); r.veloce = attivo; r.database = !!env.DB; return json(r); }
    catch (e) { return json({ errore: 'Il foglio non risponde (' + e.message + ').', veloce: attivo, database: !!env.DB }, 502); }
  }
  if (!corpo.u || !corpo.k) {
    // passacarte: la richiesta continua anche se la persona chiude la pagina
    const p = origine(api, corpo);
    ctx.waitUntil(p.catch(() => {}));
    try { return json(await p); } catch (e) { return json({ errore: 'Il foglio non risponde (' + e.message + ').' }, 502); }
  }

  const db = env.DB;
  await schema(db);
  const chiave = await sha256(api + '|' + corpo.u + '|' + corpo.k);
  if (Math.random() < 0.02) ctx.waitUntil(pulizia(db));

  // pagina di prova (/prova degli admin): solo lettura, niente coda e niente stato salvato con tocchi finti
  if (corpo.prova && corpo.azione !== 'stato') return json({ errore: 'Pagina di prova: non scrive nel foglio.' });
  if (corpo.azione === 'imposta') return imposta(ctx, db, api, chiave, corpo);
  return stato(ctx, db, api, chiave, corpo, !!(d.attendi || d.fresco));
}

/* ---------- azioni ---------- */

async function stato(ctx, db, api, chiave, corpo, attendi) {
  const riga = await db.prepare('SELECT json, ts FROM stato WHERE k = ?').bind(chiave).first();
  const inCoda = await contaCoda(db, chiave);
  if (riga && !attendi && Date.now() - riga.ts < VALIDO_PER) {
    ctx.waitUntil(svuota(db, api, chiave, corpo).catch(() => {}));
    ctx.waitUntil(riprovaAltri(db, api, chiave).catch(() => {}));
    return json(veloceDa(riga, inCoda));
  }
  // dal foglio: prima i tocchi in coda (cosi il foglio li ha gia), poi lo stato
  if (inCoda) { try { await svuota(db, api, chiave, corpo); } catch (e) {} }
  try {
    const s = await origine(api, { azione: 'stato', u: corpo.u, k: corpo.k, initData: '', fresco: !!corpo.fresco });
    if (s && !s.errore && Array.isArray(s.turni) && !(await contaCoda(db, chiave))) await salva(db, chiave, api, s);
    if (s && s.errore && definitivo(s)) await dimentica(db, chiave);   // non piu riconosciuto: niente copia e niente coda
    s.inSospeso = await contaCoda(db, chiave);
    s._veloce = true; s.fresco = true;   // appena letto dal foglio
    return json(s);
  } catch (e) {
    if (riga && Date.now() - riga.ts < VALIDO_PER) { const s = veloceDa(riga, inCoda); s.avviso = 'Il foglio non risponde: vedi l\'ultimo stato salvato.'; return json(s); }
    return json({ errore: 'Il foglio non risponde (' + e.message + '). Riprova tra poco.' }, 502);
  }
}

async function imposta(ctx, db, api, chiave, corpo) {
  const riga = await db.prepare('SELECT json, ts FROM stato WHERE k = ?').bind(chiave).first();
  if (!riga || Date.now() - riga.ts >= VALIDO_PER) {
    // mai visto: si passa dal foglio (lento, ma solo la prima volta)
    const s = await origine(api, corpo);
    if (s && !s.errore && Array.isArray(s.turni)) await salva(db, chiave, api, s);
    else if (s && s.errore && definitivo(s)) await dimentica(db, chiave);
    return json(s);
  }
  const s = JSON.parse(riga.json);
  const lista = corpo.lista || [];
  const msg = [];
  if (!s.aperto) { s.messaggio = 'Compilazione chiusa per questo mese.'; return json(veloceDa({ json: JSON.stringify(s), ts: riga.ts }, await contaCoda(db, chiave))); }
  const valide = [];
  for (const x of lista) {
    const t = (s.turni || []).find(y => y.g === x.g);
    if (!t) { msg.push('Turno non trovato.'); continue; }
    if (t.stato === 'occupato') { msg.push(t.giorno + ': c\'e ' + t.info + ', si cambia solo nel foglio.'); continue; }
    t.stato = x.ferie ? 'ferie' : 'libero';
    valide.push({ g: x.g, ferie: x.ferie, v: Date.now() });
  }
  s.inFerie = (s.turni || []).filter(t => t.stato === 'ferie').length;
  if (valide.length) {
    await db.batch([
      db.prepare('INSERT INTO coda (k, api, u, kk, lista, ts) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(chiave, api, corpo.u, corpo.k, JSON.stringify(valide), Date.now()),
      db.prepare('UPDATE stato SET json = ? WHERE k = ?').bind(JSON.stringify(pulito(s)), chiave),
    ]);
    ctx.waitUntil(svuota(db, api, chiave, corpo).catch(() => {}));
  }
  const r = pulito(s);
  r._veloce = true;
  r.inSospeso = await contaCoda(db, chiave);
  if (msg.length) r.messaggio = msg.join(' ');
  return json(r);
}

/* ---------- coda verso il foglio ---------- */

/** Manda al foglio tutti i tocchi in coda di una persona, in una sola richiesta. */
async function svuota(db, api, chiave, corpo) {
  const { results } = await db.prepare('SELECT id, lista, u, kk, tentativi FROM coda WHERE k = ? AND tentativi < ? ORDER BY id')
    .bind(chiave, TENTATIVI_MAX).all();
  if (!results || !results.length) return;
  const ultimo = {};
  for (const r of results) for (const x of JSON.parse(r.lista)) ultimo[x.g] = x;   // vale l'ultimo tocco per turno
  const maxId = results[results.length - 1].id;
  const u = results[0].u, k = results[0].kk;
  let s, errore = null;
  try {
    s = await origine(api, { azione: 'imposta', u: u, k: k, initData: '', via: 'cf', lista: Object.values(ultimo) });
  } catch (e) { errore = e; }
  // temporaneo: foglio che non risponde, risposta illeggibile, foglio occupato, tempo scaduto, errore imprevisto
  if (errore || !s || (s.errore && !definitivo(s))) {
    await db.prepare('UPDATE coda SET tentativi = tentativi + 1 WHERE k = ? AND id <= ?').bind(chiave, maxId).run();
    const peggiore = Math.max(...results.map(r => r.tentativi || 0)) + 1;
    if (peggiore >= TENTATIVI_MAX) await abbandona(db, api, chiave, u, k, Object.keys(ultimo).length);
    if (errore) throw errore;
    return;
  }
  // salvato, oppure rifiutato per sempre (il foglio lo ha gia scritto alla persona): fuori dalla coda
  await db.prepare('DELETE FROM coda WHERE k = ? AND id <= ?').bind(chiave, maxId).run();
  if (s.errore) { await dimentica(db, chiave); return; }   // la copia aveva i tocchi rifiutati: si rilegge dal foglio
  // la risposta del foglio e la verita: la si salva se nel frattempo non sono arrivati altri tocchi
  if (Array.isArray(s.turni) && !(await contaCoda(db, chiave))) await salva(db, chiave, api, s);
}

/** Troppi tentativi: si smette, la copia (con i tocchi mai salvati) si cancella e il foglio avvisa la persona. */
async function abbandona(db, api, chiave, u, k, n) {
  await dimentica(db, chiave);
  try { await origine(api, { azione: 'abbandona', u: u, k: k, initData: '', via: 'cf', n: n }); } catch (e) {}
}

/** Toglie la copia del mese e la coda di una persona. */
async function dimentica(db, chiave) {
  await db.batch([
    db.prepare('DELETE FROM stato WHERE k = ?').bind(chiave),
    db.prepare('DELETE FROM coda WHERE k = ?').bind(chiave),
  ]);
}

/** Errore del foglio che non passa riprovando. */
function definitivo(s) {
  if (!s || !s.errore || s.riprova) return false;
  return !!(s.accesso || s.definitivo) || RE_DEFINITIVO.test(String(s.errore));
}

/** Riprova le code rimaste indietro (foglio lento o fermo) di altre persone dello stesso turno. */
async function riprovaAltri(db, api, chiave) {
  const { results } = await db.prepare(
    'SELECT DISTINCT k FROM coda WHERE api = ? AND k != ? AND ts < ? AND tentativi < ? LIMIT 2'
  ).bind(api, chiave, Date.now() - 20000, TENTATIVI_MAX).all();
  for (const r of results || []) { try { await svuota(db, api, r.k, null); } catch (e) {} }
}

/* ---------- utilita ---------- */

async function origine(api, corpo) {
  const r = await fetch(api + '?api=1', {
    method: 'POST', body: JSON.stringify(corpo), redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    signal: AbortSignal.timeout(25000),
  });
  if (!r.ok) throw new Error('il foglio risponde ' + r.status);
  return r.json();
}

async function schema(db) {
  if (schemaPronto) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS stato (k TEXT PRIMARY KEY, api TEXT, json TEXT, ts INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS coda (id INTEGER PRIMARY KEY AUTOINCREMENT, k TEXT, api TEXT, u TEXT, kk TEXT, lista TEXT, ts INTEGER, tentativi INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS coda_k ON coda (k)'),
  ]);
  schemaPronto = true;
}

async function salva(db, chiave, api, s) {
  await db.prepare('INSERT INTO stato (k, api, json, ts) VALUES (?, ?, ?, ?) ON CONFLICT(k) DO UPDATE SET json = excluded.json, ts = excluded.ts')
    .bind(chiave, api, JSON.stringify(pulito(s)), Date.now()).run();
}

async function contaCoda(db, chiave) {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM coda WHERE k = ? AND tentativi < ?').bind(chiave, TENTATIVI_MAX).first();
  return (r && r.n) || 0;
}

async function pulizia(db) {
  const vecchio = Date.now() - CONSERVA;
  await db.batch([
    db.prepare('DELETE FROM stato WHERE ts < ?').bind(vecchio),
    db.prepare('DELETE FROM coda WHERE ts < ? OR tentativi >= ?').bind(vecchio, TENTATIVI_MAX),
  ]);
}

function veloceDa(riga, inCoda) {
  const s = JSON.parse(riga.json);
  s._veloce = true;
  s.eta = Date.now() - riga.ts;
  s.fresco = s.eta < ETA_FRESCA;
  s.inSospeso = inCoda;
  return s;
}

/** Toglie dallo stato salvato i campi di una singola risposta. */
function pulito(s) {
  const c = Object.assign({}, s);
  delete c.messaggio; delete c.avviso; delete c._veloce; delete c.eta; delete c.fresco; delete c.inSospeso; delete c._seq; delete c.rifiuti;
  return c;
}

function elenco(v) { return String(v || '').split(/[\s,]+/).filter(Boolean); }

async function sha256(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

function json(o, status) {
  return new Response(JSON.stringify(o), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
