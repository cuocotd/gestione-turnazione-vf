/* Pagina di installazione: spunte salvate in locale, prova del collegamento all'app web, firma PNG -> base64. */
(function () {
  'use strict';

  /* ---------- spunte ---------- */
  var CHIAVE = 'gtvf-installa';
  var salvate = {};
  try { salvate = JSON.parse(localStorage.getItem(CHIAVE) || '{}'); } catch (e) {}
  var caselle = document.querySelectorAll('.spunte input[type=checkbox]');
  caselle.forEach(function (c, i) {
    var k = c.closest('.spunte').getAttribute('data-gruppo') + i;
    c.checked = !!salvate[k];
    c.closest('li').classList.toggle('fatto', c.checked);
    c.addEventListener('change', function () {
      salvate[k] = c.checked;
      c.closest('li').classList.toggle('fatto', c.checked);
      try { localStorage.setItem(CHIAVE, JSON.stringify(salvate)); } catch (e) {}
    });
  });
  document.getElementById('azzera').addEventListener('click', function () {
    salvate = {};
    try { localStorage.removeItem(CHIAVE); } catch (e) {}
    caselle.forEach(function (c) { c.checked = false; c.closest('li').classList.remove('fatto'); });
  });

  /* ---------- indirizzo della pagina ferie per questo turno ---------- */
  var campoTurno = document.getElementById('turno'), campoSede = document.getElementById('sede');
  var outUrl = document.getElementById('url-miniapp'), copiaUrl = document.getElementById('copia-url');
  function slug(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }
  function aggiornaUrl() {
    var t = slug(campoTurno.value), s = slug(campoSede.value);
    if (!t) { outUrl.textContent = '—'; copiaUrl.disabled = true; return; }
    outUrl.textContent = location.origin + '/turno-' + t + (s ? '-' + s : '') + '/';
    copiaUrl.disabled = false;
  }
  campoTurno.addEventListener('input', aggiornaUrl);
  campoSede.addEventListener('input', aggiornaUrl);
  copiaUrl.addEventListener('click', function () {
    if (navigator.clipboard) navigator.clipboard.writeText(outUrl.textContent).then(function () { copiaUrl.textContent = 'Copiato ✓'; });
  });

  /* ---------- prova del collegamento ---------- */
  var RE_API = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  var esitoPing = document.getElementById('esito-ping');
  function esito(el, testo, ok) { el.textContent = testo; el.className = 'esito ' + (ok ? 'ok' : 'err'); }
  document.getElementById('ping').addEventListener('click', function () {
    var api = document.getElementById('api').value.trim();
    if (!RE_API.test(api)) { esito(esitoPing, 'L\'indirizzo deve essere https://script.google.com/macros/s/.../exec', false); return; }
    esito(esitoPing, 'Provo…', true);
    var t0 = Date.now();
    fetch(api + '?api=1', { method: 'POST', body: '{"azione":"ping"}', headers: { 'Content-Type': 'text/plain;charset=utf-8' } })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (r && r.ok) esito(esitoPing, '✓ Collegamento riuscito in ' + (Date.now() - t0) + ' ms. Il bot può aprire la pagina ferie.', true);
        else esito(esitoPing, 'Risponde, ma non come previsto: hai pubblicato una Nuova versione con il codice aggiornato?', false);
      })
      .catch(function () {
        esito(esitoPing, 'Nessuna risposta. Controlla: deployment "App web", accesso "Chiunque", e una Nuova versione pubblicata.', false);
      });
  });

  /* ---------- firma: immagine -> PNG in bianco e nero (1 bit) -> base64 ---------- */
  var LARGH = 380, ALT = 160, MAX_TESTO = 9000;   // una proprieta script tiene al massimo 9 KB
  var tela = document.getElementById('anteprima'), ctx = tela.getContext('2d');
  var info = document.getElementById('info-firma'), uscita = document.getElementById('base64');
  var bottoneCopia = document.getElementById('copia');
  var immagine = null;

  document.getElementById('file-firma').addEventListener('change', function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    var lettore = new FileReader();
    lettore.onload = function () {
      var img = new Image();
      img.onload = function () { immagine = img; prepara(); };
      img.onerror = function () { esito(info, 'Non riesco a leggere questa immagine.', false); };
      img.src = lettore.result;
    };
    lettore.readAsDataURL(f);
  });
  document.getElementById('soglia').addEventListener('input', function () { if (immagine) prepara(); });

  function prepara() {
    var soglia = Number(document.getElementById('soglia').value);
    // 1. immagine intera in grigio, con la soglia: dove c'e inchiostro?
    var w0 = Math.min(immagine.naturalWidth, 2000), h0 = Math.round(immagine.naturalHeight * w0 / immagine.naturalWidth);
    var c0 = document.createElement('canvas'); c0.width = w0; c0.height = h0;
    var x0 = c0.getContext('2d');
    x0.fillStyle = '#fff'; x0.fillRect(0, 0, w0, h0);
    x0.drawImage(immagine, 0, 0, w0, h0);
    var d0 = x0.getImageData(0, 0, w0, h0).data;
    var minX = w0, minY = h0, maxX = -1, maxY = -1;
    for (var y = 0; y < h0; y++) for (var x = 0; x < w0; x++) {
      var i = (y * w0 + x) * 4;
      if (0.299 * d0[i] + 0.587 * d0[i + 1] + 0.114 * d0[i + 2] < soglia) {
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) { esito(info, 'Non trovo la firma: alza la soglia del nero.', false); return; }
    // 2. ritaglio con un po' di margine, ridotto per stare in 380 x 160
    var m = 8; minX = Math.max(0, minX - m); minY = Math.max(0, minY - m); maxX = Math.min(w0 - 1, maxX + m); maxY = Math.min(h0 - 1, maxY + m);
    var rw = maxX - minX + 1, rh = maxY - minY + 1, k = Math.min(LARGH / rw, ALT / rh, 1);
    var w = Math.max(1, Math.round(rw * k)), h = Math.max(1, Math.round(rh * k));
    tela.width = w; tela.height = h;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c0, minX, minY, rw, rh, 0, 0, w, h);
    // 3. bianco e nero puro
    var dati = ctx.getImageData(0, 0, w, h), p = dati.data, bit = new Uint8Array(w * h);
    for (var j = 0; j < w * h; j++) {
      var nero = 0.299 * p[j * 4] + 0.587 * p[j * 4 + 1] + 0.114 * p[j * 4 + 2] < soglia;
      bit[j] = nero ? 0 : 1;
      p[j * 4] = p[j * 4 + 1] = p[j * 4 + 2] = nero ? 0 : 255; p[j * 4 + 3] = 255;
    }
    ctx.putImageData(dati, 0, 0);
    png1bit(w, h, bit).then(function (b64) {
      uscita.value = b64;
      var ok = b64.length <= MAX_TESTO;
      bottoneCopia.disabled = !ok;
      esito(info, ok ? '✓ ' + w + ' × ' + h + ' pixel, ' + b64.length + ' caratteri. Copia il testo e incollalo nella proprietà script FIRMA_PNG.'
        : 'Troppo grande (' + b64.length + ' caratteri, massimo ' + MAX_TESTO + '): abbassa la soglia o usa una foto più pulita.', ok);
    }).catch(function (e) { esito(info, 'Questo browser non riesce a creare il PNG (' + e.message + '). Prova con Chrome o Firefox aggiornati.', false); });
  }

  bottoneCopia.addEventListener('click', function () {
    uscita.select();
    (navigator.clipboard ? navigator.clipboard.writeText(uscita.value) : Promise.reject())
      .then(function () { esito(info, '✓ Copiato. Apps Script → ⚙️ Impostazioni progetto → Proprietà script → FIRMA_PNG.', true); })
      .catch(function () { document.execCommand('copy'); });
  });

  /* PNG in scala di grigi a 1 bit (0 = nero, 1 = bianco), compresso con CompressionStream (zlib). */
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function blocco(tipo, dati) {
    var out = new Uint8Array(12 + dati.length), v = new DataView(out.buffer);
    v.setUint32(0, dati.length);
    for (var i = 0; i < 4; i++) out[4 + i] = tipo.charCodeAt(i);
    out.set(dati, 8);
    v.setUint32(8 + dati.length, crc32(out.subarray(4, 8 + dati.length)));
    return out;
  }
  function png1bit(w, h, bit) {
    if (typeof CompressionStream === 'undefined') return Promise.reject(new Error('CompressionStream mancante'));
    var perRiga = Math.ceil(w / 8), grezzo = new Uint8Array((perRiga + 1) * h);
    for (var y = 0; y < h; y++) {
      var base = y * (perRiga + 1);   // byte di filtro 0, poi i pixel
      for (var x = 0; x < w; x++) if (bit[y * w + x]) grezzo[base + 1 + (x >> 3)] |= 0x80 >> (x & 7);
    }
    var flusso = new Blob([grezzo]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Response(flusso).arrayBuffer().then(function (z) {
      var ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
      v.setUint32(0, w); v.setUint32(4, h); ihdr[8] = 1; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
      var parti = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), blocco('IHDR', ihdr), blocco('IDAT', new Uint8Array(z)), blocco('IEND', new Uint8Array(0))];
      var tot = parti.reduce(function (a, b) { return a + b.length; }, 0), png = new Uint8Array(tot), o = 0;
      parti.forEach(function (b) { png.set(b, o); o += b.length; });
      var s = ''; for (var i = 0; i < png.length; i += 0x8000) s += String.fromCharCode.apply(null, png.subarray(i, i + 0x8000));
      return btoa(s);
    });
  }
})();
