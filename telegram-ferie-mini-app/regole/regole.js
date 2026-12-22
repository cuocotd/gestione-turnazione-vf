/* Regole del sistema: filtri, ordinamento e spunte "Verificata" (salvate su questo dispositivo). */
(function () {
  'use strict';
  var R = window.REGOLE || [], TEMI = window.REGOLE_TEMI || [], TIPI = window.REGOLE_TIPI || [];
  var CHIAVE = 'gtvf-regole-verificate';
  var fatte = {};
  try { fatte = JSON.parse(localStorage.getItem(CHIAVE) || '{}') || {}; } catch (e) { fatte = {}; }
  var nomeTema = {}; TEMI.forEach(function (t, i) { nomeTema[t.id] = t.nome; t.i = i; });
  var ordineTema = {}; TEMI.forEach(function (t, i) { ordineTema[t.id] = i; });
  var scelti = { temi: {}, tipi: {} };
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, testo) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo != null) e.textContent = testo;
    return e;
  }
  function salva() { try { localStorage.setItem(CHIAVE, JSON.stringify(fatte)); } catch (e) {} }

  function chip(cont, gruppo, val, etichetta, conta) {
    var b = el('button', 'chip', etichetta);
    b.type = 'button';
    b.appendChild(el('span', 'num', String(conta)));
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', function () {
      if (scelti[gruppo][val]) delete scelti[gruppo][val]; else scelti[gruppo][val] = true;
      b.setAttribute('aria-pressed', scelti[gruppo][val] ? 'true' : 'false');
      disegna();
    });
    cont.appendChild(b);
  }

  /** "08:05 / 20:05" -> 485; testi senza orario in fondo. */
  function minuti(q) {
    var m = /(\d{1,2}):(\d{2})/.exec(q || '');
    return m ? Number(m[1]) * 60 + Number(m[2]) : 99999;
  }

  function passa(x, testo) {
    var nt = Object.keys(scelti.temi).length, np = Object.keys(scelti.tipi).length;
    if (nt && !scelti.temi[x.tema]) return false;
    if (np && !scelti.tipi[x.tipo]) return false;
    if ($('solo-dubbi').checked && !x.nota) return false;
    if ($('nascondi-fatte').checked && fatte[x.id]) return false;
    if (testo) {
      var t = [x.id, x.titolo, x.regola, x.tipo, x.dove, x.quando, x.imp, x.fonte, x.nota, nomeTema[x.tema]].join(' ').toLowerCase();
      return testo.split(/\s+/).every(function (p) { return t.indexOf(p) >= 0; });
    }
    return true;
  }

  function ordina(lista, modo) {
    var cmp = {
      tema: function (a, b) { return ordineTema[a.tema] - ordineTema[b.tema] || a.id.localeCompare(b.id); },
      id: function (a, b) { return a.id.localeCompare(b.id, 'it', { numeric: true }); },
      tipo: function (a, b) { return TIPI.indexOf(a.tipo) - TIPI.indexOf(b.tipo) || ordineTema[a.tema] - ordineTema[b.tema] || a.id.localeCompare(b.id); },
      quando: function (a, b) { return minuti(a.quando) - minuti(b.quando) || (a.quando || '~').localeCompare(b.quando || '~') || a.id.localeCompare(b.id); },
      titolo: function (a, b) { return a.titolo.localeCompare(b.titolo, 'it'); },
      stato: function (a, b) { return (b.nota ? 1 : 0) - (a.nota ? 1 : 0) || (fatte[a.id] ? 1 : 0) - (fatte[b.id] ? 1 : 0) || ordineTema[a.tema] - ordineTema[b.tema] || a.id.localeCompare(b.id); },
    }[modo];
    return lista.slice().sort(cmp);
  }

  function scheda(x) {
    var c = el('article', 'regola' + (fatte[x.id] ? ' fatta' : '') + (x.nota ? ' dubbio' : ''));
    c.id = x.id;
    var testa = el('div', 'testa');
    var spunta = el('label', 'spunta');
    var cb = el('input'); cb.type = 'checkbox'; cb.checked = !!fatte[x.id];
    cb.setAttribute('aria-label', 'Verificata: ' + x.titolo);
    cb.addEventListener('change', function () {
      if (cb.checked) fatte[x.id] = new Date().toISOString().slice(0, 10); else delete fatte[x.id];
      salva(); c.classList.toggle('fatta', cb.checked); contatore();
      if ($('nascondi-fatte').checked || $('ordina').value === 'stato') disegna();
    });
    spunta.appendChild(cb);
    spunta.appendChild(el('span', '', 'Verificata'));
    var tit = el('h3', '');
    tit.appendChild(el('span', 'id', x.id));
    tit.appendChild(document.createTextNode(x.titolo));
    testa.appendChild(tit);
    testa.appendChild(spunta);
    c.appendChild(testa);
    c.appendChild(el('p', 'testo', x.regola));
    var badge = el('div', 'badge');
    badge.appendChild(el('span', 'b tipo t-' + x.tipo.toLowerCase(), x.tipo));
    badge.appendChild(el('span', 'b', x.dove));
    if (x.quando) badge.appendChild(el('span', 'b ora', x.quando));
    if (x.imp) badge.appendChild(el('span', 'b imp', 'Si cambia: ' + x.imp));
    if (x.nota) badge.appendChild(el('span', 'b dubbio', 'Da verificare'));
    c.appendChild(badge);
    if (x.nota) c.appendChild(el('p', 'nota', x.nota));
    var f = el('p', 'fonte'); f.appendChild(document.createTextNode('Dove guardare: ')); f.appendChild(el('code', '', x.fonte));
    c.appendChild(f);
    if (fatte[x.id]) c.appendChild(el('p', 'quando-fatta', 'Verificata il ' + fatte[x.id].split('-').reverse().join('/')));
    return c;
  }

  function contatore() {
    var n = R.filter(function (x) { return fatte[x.id]; }).length;
    $('conteggio').textContent = n + ' di ' + R.length + ' verificate';
    $('barra-verifica').style.width = Math.round(n * 100 / (R.length || 1)) + '%';
  }

  function disegna() {
    var testo = $('cerca').value.trim().toLowerCase(), modo = $('ordina').value;
    var lista = ordina(R.filter(function (x) { return passa(x, testo); }), modo);
    var box = $('elenco'); box.textContent = '';
    $('risultati').textContent = lista.length === R.length ? R.length + ' regole' : lista.length + ' regole su ' + R.length;
    if (!lista.length) { box.appendChild(el('p', 'vuoto', 'Nessuna regola con questi filtri.')); return; }
    if (modo === 'tema') {
      TEMI.forEach(function (t) {
        var del = lista.filter(function (x) { return x.tema === t.id; });
        if (!del.length) return;
        var s = el('section', 'tema'); s.id = 'tema-' + t.id;
        var h = el('h2', '', t.nome);
        var fatteQui = del.filter(function (x) { return fatte[x.id]; }).length;
        h.appendChild(el('span', 'meta', fatteQui + '/' + del.length));
        s.appendChild(h);
        del.forEach(function (x) { s.appendChild(scheda(x)); });
        box.appendChild(s);
      });
    } else {
      lista.forEach(function (x) { var s = scheda(x); s.appendChild(el('p', 'tema-di', nomeTema[x.tema])); box.appendChild(s); });
    }
  }

  TEMI.forEach(function (t) { chip($('chip-temi'), 'temi', t.id, t.nome, R.filter(function (x) { return x.tema === t.id; }).length); });
  TIPI.forEach(function (t) { chip($('chip-tipi'), 'tipi', t, t, R.filter(function (x) { return x.tipo === t; }).length); });
  ['cerca', 'ordina', 'solo-dubbi', 'nascondi-fatte'].forEach(function (id) { $(id).addEventListener(id === 'cerca' ? 'input' : 'change', disegna); });
  $('azzera').addEventListener('click', function () {
    if (!Object.keys(fatte).length) return;
    var b = $('azzera');
    if (b.dataset.conferma !== '1') { b.dataset.conferma = '1'; b.textContent = 'Tocca di nuovo per togliere tutto'; setTimeout(function () { b.dataset.conferma = ''; b.textContent = 'Togli tutte le spunte'; }, 3000); return; }
    fatte = {}; salva(); b.dataset.conferma = ''; b.textContent = 'Togli tutte le spunte'; contatore(); disegna();
  });
  if (location.hash && /^#[A-Z]+-\d+$/.test(location.hash)) $('cerca').value = location.hash.slice(1).toLowerCase();
  contatore();
  disegna();
})();
