'use strict';
/* Werkbank mobil: arbeitet immer offline und gleicht ab, sobald der Büro-PC erreichbar ist.
   Läuft als Android-App (Capacitor) und im Browser. */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = iso => iso ? iso.split('-').reverse().join('.') : '';
const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const wt = iso => WT[new Date(iso + 'T12:00').getDay()];
const fmtStd = n => (Math.round(n * 100) / 100).toLocaleString('de-DE');
const z2 = n => String(n).padStart(2, '0');
const isoDatum = d => `${d.getFullYear()}-${z2(d.getMonth() + 1)}-${z2(d.getDate())}`;
const hhmm = d => `${z2(d.getHours())}:${z2(d.getMinutes())}`;
const heute = () => isoDatum(new Date());
const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const NATIV = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

function stundenAus(von, bis, pause) {
  if (!von || !bis) return 0;
  const m = s => { const [h, mi] = s.split(':').map(Number); return h * 60 + mi; };
  let d = m(bis) - m(von);
  if (d < 0) d += 1440;
  return Math.round(Math.max(0, d - (Number(pause) || 0)) / 60 * 100) / 100;
}

/* ---------- Lokaler Speicher ---------- */
const ls = {
  get(k, def = null) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* voll oder gesperrt */ } }
};

/* Warteschlange in IndexedDB (Fotos sind zu groß für localStorage) */
const queue = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('werkbank', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('ops', { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('ops', mode);
      const res = fn(t.objectStore('ops'));
      t.oncomplete = () => resolve(res && 'result' in res ? res.result : undefined);
      t.onerror = () => reject(t.error);
    });
  };
  return {
    add: op => tx('readwrite', s => s.put(op)),
    all: async () => ((await tx('readonly', s => s.getAll())) || []).sort((a, b) => a.seq - b.seq),
    remove: ids => tx('readwrite', s => ids.forEach(id => s.delete(id)))
  };
})();

/* ---------- Zustand ---------- */
let cfg = ls.get('wb_cfg', { server: '', token: '', name: '' });
let cache = ls.get('wb_cache', null);         // letzter Stand vom Büro
let stempel = ls.get('wb_stempel', null);     // laufende Stempeluhr auf diesem Handy
let ops = [];                                 // Kopie der Warteschlange für die Anzeige
let sync = { laeuft: false, online: null, zuletzt: ls.get('wb_sync', null), fehler: '' };
let tab = 'heute';
let projektOffen = null;
let unteransicht = null; // 'bericht' oder 'aufmass' innerhalb eines Projekts
let timerInt = null;
let seq = Date.now();

// Alte Anmeldung aus der Browser-Version übernehmen
if (!cfg.token && localStorage.getItem('wb_token')) {
  cfg.token = localStorage.getItem('wb_token');
  cfg.name = localStorage.getItem('wb_name') || '';
  ls.set('wb_cfg', cfg);
}

const basis = () => NATIV ? cfg.server.replace(/\/+$/, '') : '';

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

async function api(path, body, timeout = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(basis() + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(cfg.token ? { Authorization: 'Bearer ' + cfg.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401 && !['login', 'mitarbeiter', 'ping'].includes(path)) {
      const e = new Error(json.fehler || 'Bitte neu anmelden.'); e.abgemeldet = true; throw e;
    }
    if (!res.ok) { const e = new Error(json.fehler || 'Fehler ' + res.status); e.server = true; throw e; }
    return json;
  } catch (e) {
    if (e.name === 'AbortError' || e instanceof TypeError) { const x = new Error('Büro nicht erreichbar'); x.offline = true; throw x; }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- Abgleich ---------- */
async function eintragen(op) {
  op.id = op.id || uid();
  op.seq = ++seq;
  op.erstellt = new Date().toISOString();
  await queue.add(op);
  ops = await queue.all();
  render();
  abgleichen();
}

async function abgleichen(manuell) {
  if (sync.laeuft || !cfg.token) return;
  sync.laeuft = true;
  zeigeStatus();
  try {
    let daten = null;
    ops = await queue.all();
    // Fotos einzeln senden, alles andere in Paketen
    const pakete = [];
    let paket = [];
    for (const op of ops) {
      if (op.typ === 'foto') { if (paket.length) pakete.push(paket); pakete.push([op]); paket = []; }
      else { paket.push(op); if (paket.length >= 50) { pakete.push(paket); paket = []; } }
    }
    if (paket.length) pakete.push(paket);
    for (const p of pakete) {
      const r = await api('sync', { ops: p.map(({ seq: _s, erstellt: _e, ...rest }) => rest) }, p[0].typ === 'foto' ? 60000 : 15000);
      await queue.remove(r.verarbeitet);
      if (r.fehler && r.fehler.length) {
        // Vom Büro abgelehnte Einträge (zum Beispiel gelöschtes Projekt) nicht endlos wiederholen
        await queue.remove(r.fehler.map(f => f.id));
        toast(`${r.fehler.length} Eintrag nicht übernommen: ${r.fehler[0].fehler}`);
      }
      daten = r.daten;
    }
    if (!daten) daten = await api('daten');
    cache = daten;
    ls.set('wb_cache', cache);
    // Stempeluhr, die im Büro oder auf einem anderen Gerät beendet wurde, hier nicht weiterlaufen lassen
    if (stempel && stempel.gemeldet && !cache.stempel) { stempel = null; ls.set('wb_stempel', null); }
    sync.online = true;
    sync.fehler = '';
    sync.zuletzt = new Date().toISOString();
    ls.set('wb_sync', sync.zuletzt);
    if (manuell) toast('Abgeglichen');
  } catch (e) {
    sync.online = false;
    sync.fehler = e.message;
    if (e.abgemeldet) { abmelden(true); toast(e.message); }
    else if (manuell) toast(e.offline ? 'Büro nicht erreichbar. Deine Einträge bleiben gespeichert.' : e.message);
  } finally {
    sync.laeuft = false;
    ops = await queue.all();
    if (cfg.token) render();
  }
}

function zeigeStatus() {
  const el = $('#status');
  if (!el) return;
  el.hidden = !cfg.token;
  const n = ops.length;
  const zeit = sync.zuletzt ? new Date(sync.zuletzt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'noch nie';
  let text;
  let art = 'aus';
  if (sync.laeuft) { text = 'Gleiche mit dem Büro ab'; art = 'laeuft'; }
  else if (sync.online) { text = n ? `${n} ${n === 1 ? 'Eintrag wartet' : 'Einträge warten'}` : `Alles abgeglichen · ${zeit}`; art = n ? 'warten' : 'ok'; }
  else { text = `Offline · ${n ? `${n} ${n === 1 ? 'Eintrag wartet' : 'Einträge warten'}` : 'nichts offen'} · Stand ${zeit}`; art = n ? 'warten' : 'aus'; }
  el.className = 'status ' + art;
  el.innerHTML = `<span class="dot"></span><span>${esc(text)}</span><span class="jetzt">Jetzt abgleichen</span>`;
}

/* ---------- Ansicht aus Büro-Stand plus offenen Einträgen ---------- */
function ansicht() {
  const d = cache ? JSON.parse(JSON.stringify(cache)) : { projekte: [], termine: [], zeiten: [], stempel: null, name: cfg.name, firma: 'Werkbank' };
  const offenStop = ops.some(o => o.typ === 'stempelStop');
  d.stempelAktiv = stempel || (offenStop ? null : d.stempel);
  for (const o of ops) {
    if (o.typ === 'zeit' || o.typ === 'stempelStop') {
      d.zeiten.unshift({ id: o.id, datum: o.datum, von: o.von, bis: o.bis, pause: o.pause, stunden: stundenAus(o.von, o.bis, o.pause), taetigkeit: o.taetigkeit, projektId: o.projektId, wartet: true });
    }
    const p = d.projekte.find(x => x.id === o.projektId);
    if (p && o.typ === 'notiz') p.notizen = `${p.notizen ? p.notizen + '\n' : ''}[${fmtDate(o.datum)} ${cfg.name}] ${o.text}  (wartet)`;
    if (p && o.typ === 'foto') { p.fotos = (p.fotos || 0) + 1; p.fotosWarten = (p.fotosWarten || 0) + 1; }
    if (p && o.typ === 'bericht') (p.berichte = p.berichte || []).unshift({ id: o.id, datum: o.datum, mitarbeiter: cfg.name, arbeiten: o.arbeiten, unterzeichner: o.unterzeichner, wartet: true });
    if (p && o.typ === 'aufmass') (p.aufmasse = p.aufmasse || []).unshift({ id: o.id, datum: o.datum, titel: o.titel, zeilen: o.zeilen.length, wartet: true });
  }
  d.zeiten.sort((a, b) => (b.datum + b.von).localeCompare(a.datum + a.von));
  return d;
}

/* ---------- Einrichtung und Anmeldung ---------- */
function kopf(firma, name) {
  $('#firma').textContent = firma || 'Werkbank';
  $('#wer').textContent = name || '';
  $('#logout').hidden = !cfg.token;
  $('#tabs').hidden = !cfg.token;
}

function zeigeVerbinden(msg) {
  kopf('Werkbank', '');
  $('#status').hidden = true;
  $('#app').innerHTML = `
    <div class="card">
      <h3>Mit dem Büro verbinden</h3>
      <p class="muted">Einmalig im Firmen-WLAN. Die Adresse steht in Werkbank auf dem Büro-PC unter Einstellungen, Karte "Mitarbeiter und mobile App".</p>
      <label>Adresse des Büro-PCs</label>
      <input id="srv" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="z. B. 192.168.1.20" value="${esc(cfg.server.replace(/^https?:\/\//, '').replace(/:8765$/, ''))}">
      <button class="btn primary" id="verb">Verbinden</button>
      <div class="err" id="err">${esc(msg || '')}</div>
    </div>`;
  const los = async () => {
    let v = $('#srv').value.trim();
    if (!v) return;
    if (!/^https?:\/\//.test(v)) v = 'http://' + v;
    if (!/:\d+(\/|$)/.test(v.replace(/^https?:\/\//, ''))) v = v.replace(/\/+$/, '') + ':8765';
    cfg.server = v;
    $('#verb').disabled = true;
    $('#verb').textContent = 'Verbinde...';
    try {
      await api('ping', null, 5000);
      ls.set('wb_cfg', cfg);
      zeigeLogin();
    } catch (e) {
      $('#verb').disabled = false;
      $('#verb').textContent = 'Verbinden';
      $('#err').textContent = e.offline ? 'Keine Verbindung. Bist du im Firmen-WLAN, und läuft Werkbank auf dem Büro-PC?' : e.message;
    }
  };
  $('#verb').onclick = los;
  $('#srv').addEventListener('keydown', e => { if (e.key === 'Enter') los(); });
}

async function zeigeLogin(msg) {
  kopf('Werkbank', '');
  $('#status').hidden = true;
  let liste;
  try { liste = await api('mitarbeiter'); } catch (e) {
    if (NATIV) return zeigeVerbinden(e.offline ? 'Büro nicht erreichbar. Zum ersten Anmelden brauchst du das Firmen-WLAN.' : e.message);
    $('#app').innerHTML = `<div class="card center">${esc(e.message)}<button class="btn" id="retry">Erneut versuchen</button></div>`;
    $('#retry').onclick = () => zeigeLogin();
    return;
  }
  kopf(liste.firma, '');
  const android = !NATIV && /Android/i.test(navigator.userAgent);
  let apk = false;
  if (android) { try { apk = (await api('ping')).apk; } catch { /* egal */ } }
  $('#app').innerHTML = `
    ${apk ? '<a class="btn primary" href="/werkbank.apk" style="margin:0 0 12px">Android-App installieren (arbeitet auch offline)</a>' : ''}
    <div class="card">
      <h3>Anmelden</h3>
      ${liste.mitarbeiter.length ? `
      <label>Name</label>
      <select id="name">${liste.mitarbeiter.map(n => `<option ${n === cfg.name ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <label>PIN</label>
      <input id="pin" class="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8">
      <button class="btn primary" id="go">Anmelden</button>
      <div class="err" id="err">${esc(msg || '')}</div>` : '<p class="muted">Im Büro ist noch keinem Mitarbeiter eine PIN zugeordnet. Das geht in Werkbank unter Einstellungen.</p>'}
      ${NATIV ? '<button class="btn" id="anders">Anderen Büro-PC wählen</button>' : ''}
    </div>`;
  if ($('#anders')) $('#anders').onclick = () => zeigeVerbinden();
  const go = $('#go');
  if (!go) return;
  const login = async () => {
    try {
      const r = await api('login', { name: $('#name').value, pin: $('#pin').value });
      cfg.token = r.token;
      cfg.name = r.name;
      ls.set('wb_cfg', cfg);
      await abgleichen();
      render();
    } catch (e) { $('#err').textContent = e.message; }
  };
  go.onclick = login;
  $('#pin').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
}

async function abmelden(erzwungen) {
  if (!erzwungen && ops.length && !confirm(`${ops.length} Einträge sind noch nicht im Büro. Beim Abmelden bleiben sie auf dem Handy und gehen beim nächsten Anmelden mit. Trotzdem abmelden?`)) return;
  if (!erzwungen) { try { await api('logout', {}); } catch { /* offline */ } }
  cfg.token = '';
  ls.set('wb_cfg', cfg);
  zeigeLogin();
}

/* ---------- Ansichten ---------- */
function render() {
  clearInterval(timerInt);
  if (!cfg.token) return;
  const d = ansicht();
  kopf(d.firma, cfg.name);
  zeigeStatus();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (projektOffen && unteransicht === 'bericht') return renderBericht(d, projektOffen);
  if (projektOffen && unteransicht === 'aufmass') return renderAufmass(d, projektOffen);
  if (projektOffen) return renderProjekt(d, projektOffen);
  if (tab === 'heute') renderHeute(d);
  if (tab === 'projekte') renderProjekte(d);
  if (tab === 'zeiten') renderZeiten(d);
}

const projektOptions = (d, sel, leer = 'ohne Projekt') => `<option value="">${leer}</option>` +
  d.projekte.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.titel)} · ${esc(p.kunde)}</option>`).join('');
const projektName = (d, id) => d.projekte.find(p => p.id === id)?.titel || '';

function renderHeute(d) {
  const st = d.stempelAktiv;
  const termine = d.termine || [];
  $('#app').innerHTML = `
    <div class="card">
      ${st ? `
        <div class="muted">Arbeit läuft${st.projektId ? ' auf ' + esc(projektName(d, st.projektId)) : ''}</div>
        <div class="timer" id="timer">0:00:00</div>
        <div class="muted" style="text-align:center">seit ${new Date(st.start).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</div>
        <label>Pause (Minuten)</label><input id="pause" inputmode="numeric" value="0">
        <label>Was hast du gemacht?</label><textarea id="taet"></textarea>
        <button class="btn stop" id="stop">Arbeit beenden</button>`
      : `
        <h3>Stempeluhr</h3>
        <label>Projekt</label><select id="proj">${projektOptions(d, termine.find(t => t.datum === heute())?.projektId || '')}</select>
        <button class="btn primary" id="start">Arbeit beginnen</button>
        <button class="btn" id="nachtragen">Zeit nachtragen</button>`}
    </div>
    <h2>Termine</h2>
    <div class="card list">${termine.length ? termine.map(t => `
      <div class="item ${t.projektId ? 'click' : ''}" data-p="${t.projektId || ''}">
        <div><b>${wt(t.datum)} ${fmtDate(t.datum)}</b> ${esc(t.von || '')}${t.bis ? ' bis ' + esc(t.bis) : ''}<br>${esc(t.titel)}
          ${t.projektId ? `<br><span class="muted">${esc(projektName(d, t.projektId))}</span>` : ''}${t.notiz ? `<br><span class="muted">${esc(t.notiz)}</span>` : ''}</div>
        ${t.datum === heute() ? '<span class="badge ok">heute</span>' : ''}
      </div>`).join('') : '<div class="muted">Keine Termine in den nächsten 14 Tagen.</div>'}</div>`;
  if (st) {
    const t0 = new Date(st.start).getTime();
    const tick = () => {
      const s = Math.max(0, Math.floor((Date.now() - t0) / 1000));
      const el = $('#timer');
      if (el) el.textContent = `${Math.floor(s / 3600)}:${z2(Math.floor(s / 60) % 60)}:${z2(s % 60)}`;
    };
    tick();
    timerInt = setInterval(tick, 1000);
    $('#stop').onclick = async () => {
      const start = new Date(st.start);
      const ende = new Date();
      const op = { typ: 'stempelStop', datum: isoDatum(start), von: hhmm(start), bis: hhmm(ende), pause: Number($('#pause').value) || 0, projektId: st.projektId || '', taetigkeit: $('#taet').value };
      stempel = null;
      ls.set('wb_stempel', null);
      if (stundenAus(op.von, op.bis, op.pause) <= 0) toast('Unter einer Minute, keine Zeit gespeichert');
      else toast(`${fmtStd(stundenAus(op.von, op.bis, op.pause))} Std gespeichert`);
      await eintragen(op);
    };
  } else {
    $('#start').onclick = async () => {
      const id = uid();
      stempel = { id, projektId: $('#proj').value, start: new Date().toISOString(), gemeldet: false };
      ls.set('wb_stempel', stempel);
      toast('Los geht\'s');
      await eintragen({ id, typ: 'stempelStart', projektId: stempel.projektId, start: stempel.start });
      if (stempel) { stempel.gemeldet = true; ls.set('wb_stempel', stempel); }
    };
    $('#nachtragen').onclick = () => renderNachtragen(d);
  }
  document.querySelectorAll('.item.click').forEach(el => { el.onclick = () => { projektOffen = el.dataset.p; render(); }; });
}

function renderNachtragen(d) {
  clearInterval(timerInt);
  $('#app').innerHTML = `
    <button class="back" id="back">‹ Zurück</button>
    <div class="card">
      <h3>Zeit nachtragen</h3>
      <label>Datum</label><input id="datum" type="date" value="${heute()}">
      <div class="row"><div><label>Beginn</label><input id="von" type="time" value="07:00"></div><div><label>Ende</label><input id="bis" type="time" value="16:00"></div></div>
      <label>Pause (Minuten)</label><input id="pause" inputmode="numeric" value="30">
      <label>Projekt</label><select id="proj">${projektOptions(d, '')}</select>
      <label>Tätigkeit</label><textarea id="taet"></textarea>
      <button class="btn primary" id="save">Speichern</button>
    </div>`;
  $('#back').onclick = () => render();
  $('#save').onclick = async () => {
    const op = { typ: 'zeit', datum: $('#datum').value, von: $('#von').value, bis: $('#bis').value, pause: Number($('#pause').value) || 0, projektId: $('#proj').value, taetigkeit: $('#taet').value };
    if (!op.datum || !stundenAus(op.von, op.bis, op.pause)) { toast('Bitte Datum, Beginn und Ende prüfen.'); return; }
    tab = 'zeiten';
    toast('Zeit gespeichert');
    await eintragen(op);
  };
}

function renderProjekte(d) {
  $('#app').innerHTML = `<div class="card list">${d.projekte.length ? d.projekte.map(p => `
    <div class="item click" data-p="${p.id}">
      <div><b>${esc(p.titel)}</b><br><span class="muted">${esc(p.kunde)}<br>${esc(p.adresse)}</span></div>
      <span class="badge">${esc(p.status)}</span>
    </div>`).join('') : '<div class="muted">Keine aktiven Projekte. Neue Projekte erscheinen nach dem nächsten Abgleich im Büro.</div>'}</div>`;
  document.querySelectorAll('.item.click').forEach(el => { el.onclick = () => { projektOffen = el.dataset.p; render(); }; });
}

function renderProjekt(d, id) {
  const p = d.projekte.find(x => x.id === id);
  if (!p) { projektOffen = null; return render(); }
  // Eingaben behalten, falls die Ansicht während eines Abgleichs neu zeichnet
  const alt = { notiz: $('#notiz')?.value || '', fnotiz: $('#fnotiz')?.value || '', datei: $('#foto')?.files?.[0] || null };
  if ($('#app').dataset.projekt === id && $('#foto')) { aktualisiereProjektZahlen(p); return; }
  const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.adresse);
  $('#app').dataset.projekt = id;
  $('#app').innerHTML = `
    <button class="back" id="back">‹ Zurück</button>
    <div class="card">
      <h3>${esc(p.titel)}</h3>
      <div class="muted">${esc(p.nummer || '')} · ${esc(p.status)}</div>
      <p><b>${esc(p.kunde)}</b><br>${esc(p.adresse)}</p>
      ${p.adresse ? `<a class="btn small" href="${maps}" target="_blank" rel="noopener">Navigation</a>` : ''}
      ${p.telefon ? `<a class="btn small" href="tel:${esc(p.telefon.replace(/[^\d+]/g, ''))}">Anrufen</a>` : ''}
    </div>
    <div class="card">
      <h3>Bericht und Aufmaß</h3>
      <div class="row"><button class="btn primary" id="zuBericht" style="margin-top:6px">Arbeitsbericht</button><button class="btn" id="zuAufmass" style="margin-top:6px">Aufmaß</button></div>
      <div id="formliste" class="list"></div>
    </div>
    <div class="card">
      <h3>Foto aufnehmen</h3>
      <input id="foto" type="file" accept="image/*" capture="environment">
      <label>Notiz zum Foto</label><input id="fnotiz" placeholder="optional" value="${esc(alt.fnotiz)}">
      <button class="btn primary" id="fsend">Foto speichern</button>
      <div class="muted" style="margin-top:8px" id="fzahl"></div>
    </div>
    <div class="card">
      <h3>Notizen</h3>
      <div class="notes" id="notes"></div>
      <label>Neue Notiz</label><textarea id="notiz" placeholder="z. B. Material fehlt, Kunde wünscht Rückruf">${esc(alt.notiz)}</textarea>
      <button class="btn" id="nsend">Notiz speichern</button>
    </div>`;
  aktualisiereProjektZahlen(p);
  $('#zuBericht').onclick = () => { unteransicht = 'bericht'; delete $('#app').dataset.projekt; render(); window.scrollTo(0, 0); };
  $('#zuAufmass').onclick = () => { unteransicht = 'aufmass'; delete $('#app').dataset.projekt; render(); window.scrollTo(0, 0); };
  $('#back').onclick = () => { projektOffen = null; delete $('#app').dataset.projekt; render(); };
  $('#nsend').onclick = async () => {
    const text = $('#notiz').value.trim();
    if (!text) return;
    $('#notiz').value = '';
    toast('Notiz gespeichert');
    await eintragen({ typ: 'notiz', projektId: id, text, datum: heute() });
  };
  $('#fsend').onclick = async () => {
    const file = $('#foto').files[0];
    if (!file) { toast('Bitte zuerst ein Foto aufnehmen.'); return; }
    $('#fsend').disabled = true;
    try {
      const bild = await verkleinern(file, 1600);
      const notiz = $('#fnotiz').value;
      $('#foto').value = '';
      $('#fnotiz').value = '';
      toast('Foto gespeichert');
      await eintragen({ typ: 'foto', projektId: id, bild, notiz, datum: heute() });
    } catch (e) {
      toast(e.message);
    } finally {
      const b = $('#fsend'); if (b) b.disabled = false;
    }
  };
}

function aktualisiereProjektZahlen(p) {
  const f = $('#fzahl');
  if (f) f.textContent = `${p.fotos || 0} Fotos im Projekt${p.fotosWarten ? `, davon ${p.fotosWarten} noch auf dem Handy` : ''}`;
  const n = $('#notes');
  if (n) n.innerHTML = esc(p.notizen) || '<span class="muted">Noch keine Notizen.</span>';
  const fl = $('#formliste');
  if (fl) {
    const eintraege = [
      ...(p.berichte || []).map(b => ({ datum: b.datum, text: `Arbeitsbericht ${esc(b.mitarbeiter || '')}${b.unterzeichner ? ', unterschrieben von ' + esc(b.unterzeichner) : ''}`, wartet: b.wartet })),
      ...(p.aufmasse || []).map(a => ({ datum: a.datum, text: `Aufmaß "${esc(a.titel)}", ${a.zeilen} Zeilen`, wartet: a.wartet }))
    ].sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
    fl.innerHTML = eintraege.map(e => `<div class="item"><div><b>${fmtDate(e.datum)}</b> ${e.text}</div>${e.wartet ? '<span class="badge warn">auf dem Handy</span>' : '<span class="badge ok">im Büro</span>'}</div>`).join('');
  }
}

/* ---------- Arbeitsbericht mit Unterschrift ---------- */
function renderBericht(d, id) {
  const p = d.projekte.find(x => x.id === id);
  if (!p) { projektOffen = null; unteransicht = null; return render(); }
  if ($('#app').dataset.form === 'bericht-' + id) return; // Formular offen lassen, während im Hintergrund abgeglichen wird
  const key = 'wb_entwurf_bericht_' + id;
  const std = d.zeiten.filter(z => z.datum === heute() && z.projektId === id).reduce((s, z) => s + z.stunden, 0);
  const e = ls.get(key, { datum: heute(), stunden: std ? String(std).replace('.', ',') : '', arbeiten: '', material: '', unterzeichner: '' });
  $('#app').dataset.form = 'bericht-' + id;
  $('#app').innerHTML = `<div id="bform">
    <button class="back" id="back">‹ Zurück</button>
    <div class="card">
      <h3>Arbeitsbericht</h3>
      <div class="muted">${esc(p.titel)} · ${esc(p.kunde)}</div>
      <div class="row"><div><label>Datum</label><input id="b_datum" type="date" value="${esc(e.datum)}"></div><div><label>Stunden</label><input id="b_stunden" inputmode="decimal" value="${esc(e.stunden)}"></div></div>
      <label>Ausgeführte Arbeiten</label><textarea id="b_arbeiten" rows="4" placeholder="z. B. Therme in Betrieb genommen, Abgasmessung durchgeführt">${esc(e.arbeiten)}</textarea>
      <label>Verwendetes Material, eine Zeile je Teil</label><textarea id="b_material" rows="3" placeholder="2 Stk Eckventil 1/2 Zoll">${esc(e.material)}</textarea>
    </div>
    <div class="card">
      <h3>Unterschrift des Kunden</h3>
      <label>Name in Druckbuchstaben</label><input id="b_name" value="${esc(e.unterzeichner)}">
      <label>Hier unterschreiben</label>
      <canvas id="sig" class="sig"></canvas>
      <button class="btn small" id="sigweg">Unterschrift löschen</button>
      <p class="muted" style="font-size:13px">Mit der Unterschrift bestätigt der Kunde die aufgeführten Arbeiten und das Material.</p>
      <button class="btn primary" id="b_save">Bericht speichern</button>
    </div></div>`;
  const merken = () => ls.set(key, { datum: $('#b_datum').value, stunden: $('#b_stunden').value, arbeiten: $('#b_arbeiten').value, material: $('#b_material').value, unterzeichner: $('#b_name').value });
  $('#bform').addEventListener('input', merken);
  const sig = unterschriftFeld($('#sig'));
  $('#sigweg').onclick = () => sig.leeren();
  const zurueck = () => { unteransicht = null; delete $('#app').dataset.form; render(); };
  $('#back').onclick = zurueck;
  $('#b_save').onclick = async () => {
    const arbeiten = $('#b_arbeiten').value.trim();
    if (!arbeiten) { toast('Bitte die ausgeführten Arbeiten eintragen.'); return; }
    const leer = sig.leer();
    if (!leer && !$('#b_name').value.trim()) { toast('Bitte den Namen des Kunden eintragen.'); return; }
    if (leer && !confirm('Ohne Unterschrift speichern?')) return;
    const op = {
      typ: 'bericht', projektId: id, datum: $('#b_datum').value || heute(),
      stunden: Number(String($('#b_stunden').value).replace(',', '.')) || 0,
      arbeiten, material: $('#b_material').value.trim(), unterzeichner: $('#b_name').value.trim(),
      unterschrift: leer ? '' : sig.bild(), unterschriebenAm: leer ? null : new Date().toISOString()
    };
    ls.set(key, null);
    toast('Bericht gespeichert');
    unteransicht = null;
    delete $('#app').dataset.form;
    await eintragen(op);
  };
}

/* Zeichenfeld für die Unterschrift (Finger oder Stift) */
function unterschriftFeld(canvas) {
  const ratio = 2;
  const breite = canvas.clientWidth || 300;
  const hoehe = 180;
  canvas.width = breite * ratio;
  canvas.height = hoehe * ratio;
  canvas.style.height = hoehe + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#111827';
  let zeichnet = false, striche = 0, last = null;
  const pos = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); zeichnet = true; last = pos(e); ctx.beginPath(); ctx.arc(last.x, last.y, 1, 0, Math.PI * 2); ctx.fillStyle = '#111827'; ctx.fill(); striche++; });
  canvas.addEventListener('pointermove', e => { if (!zeichnet) return; e.preventDefault(); const p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; });
  const ende = () => { zeichnet = false; };
  canvas.addEventListener('pointerup', ende);
  canvas.addEventListener('pointercancel', ende);
  return {
    leer: () => striche === 0,
    leeren: () => { ctx.clearRect(0, 0, breite, hoehe); striche = 0; },
    bild: () => {
      // Auf weißem Grund und halber Auflösung speichern, das spart Platz
      const c = document.createElement('canvas');
      c.width = breite; c.height = hoehe;
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, breite, hoehe);
      x.drawImage(canvas, 0, 0, breite, hoehe);
      return c.toDataURL('image/png');
    }
  };
}

/* ---------- Aufmaß ---------- */
const n0 = v => { const x = Number(String(v ?? '').replace(',', '.')); return isFinite(x) ? x : 0; };
function aufmassZeile(z) {
  const masse = [z.l, z.b, z.h].map(n0).filter(v => v > 0);
  const anzahl = String(z.anzahl ?? '').trim() === '' ? 1 : n0(z.anzahl);
  const menge = Math.round(masse.reduce((m, v) => m * v, anzahl) * 1000) / 1000;
  return { menge: z.abzug ? -menge : menge, einheit: ['Stk', 'm', 'm²', 'm³'][masse.length] };
}
function renderAufmass(d, id) {
  const p = d.projekte.find(x => x.id === id);
  if (!p) { projektOffen = null; unteransicht = null; return render(); }
  if ($('#app').dataset.form === 'aufmass-' + id) return;
  const key = 'wb_entwurf_aufmass_' + id;
  const e = ls.get(key, { titel: '', notiz: '', zeilen: [{ bezeichnung: '', ort: '', anzahl: '', l: '', b: '', h: '', abzug: false }] });
  $('#app').dataset.form = 'aufmass-' + id;
  const zeileHtml = (z, i) => `
    <div class="am" data-i="${i}">
      <div class="row"><div style="flex:2"><label>Bezeichnung</label><input data-f="bezeichnung" value="${esc(z.bezeichnung)}" placeholder="z. B. Wandfliesen"></div><div><label>Ort</label><input data-f="ort" value="${esc(z.ort)}" placeholder="Bad"></div></div>
      <div class="row am-masse">
        <div><label>Anzahl</label><input data-f="anzahl" inputmode="decimal" value="${esc(z.anzahl)}" placeholder="1"></div>
        <div><label>Länge m</label><input data-f="l" inputmode="decimal" value="${esc(z.l)}"></div>
        <div><label>Breite m</label><input data-f="b" inputmode="decimal" value="${esc(z.b)}"></div>
        <div><label>Höhe m</label><input data-f="h" inputmode="decimal" value="${esc(z.h)}"></div>
      </div>
      <div class="am-fuss"><label class="chk"><input type="checkbox" data-f="abzug" ${z.abzug ? 'checked' : ''}> Abzug (Tür, Fenster)</label><b class="am-erg"></b><button class="btn small" data-weg>Entfernen</button></div>
    </div>`;
  const zeichnen = () => {
    $('#app').innerHTML = `<div id="aform">
      <button class="back" id="back">‹ Zurück</button>
      <div class="card">
        <h3>Aufmaß</h3>
        <div class="muted">${esc(p.titel)} · ${esc(p.kunde)}</div>
        <label>Titel</label><input id="a_titel" value="${esc(e.titel)}" placeholder="z. B. Bad OG">
      </div>
      <div class="card" id="zeilen">${e.zeilen.map(zeileHtml).join('')}</div>
      <button class="btn" id="a_plus" style="margin:0 0 12px">+ Zeile</button>
      <div class="card"><h3>Summen</h3><div id="a_summen" class="list"></div>
        <label>Notiz</label><textarea id="a_notiz" rows="2">${esc(e.notiz)}</textarea>
        <button class="btn primary" id="a_save">Aufmaß speichern</button></div></div>`;
    rechnen();
    $('#back').onclick = () => { unteransicht = null; delete $('#app').dataset.form; render(); };
    $('#a_plus').onclick = () => { lesen(); e.zeilen.push({ bezeichnung: '', ort: e.zeilen.at(-1)?.ort || '', anzahl: '', l: '', b: '', h: '', abzug: false }); ls.set(key, e); zeichnen(); const z = document.querySelectorAll('.am'); z[z.length - 1].querySelector('input').focus(); };
    $('#zeilen').addEventListener('click', ev => { if (ev.target.hasAttribute('data-weg')) { lesen(); e.zeilen.splice(Number(ev.target.closest('.am').dataset.i), 1); if (!e.zeilen.length) e.zeilen.push({ bezeichnung: '', ort: '', anzahl: '', l: '', b: '', h: '', abzug: false }); ls.set(key, e); zeichnen(); } });
    $('#aform').addEventListener('input', () => { lesen(); ls.set(key, e); rechnen(); });
    $('#aform').addEventListener('change', () => { lesen(); ls.set(key, e); rechnen(); });
    $('#a_save').onclick = async () => {
      lesen();
      const zeilen = e.zeilen.filter(z => z.bezeichnung.trim());
      if (!zeilen.length) { toast('Bitte mindestens eine Zeile mit Bezeichnung eintragen.'); return; }
      ls.set(key, null);
      toast('Aufmaß gespeichert');
      unteransicht = null;
      delete $('#app').dataset.form;
      await eintragen({ typ: 'aufmass', projektId: id, datum: heute(), titel: e.titel.trim() || 'Aufmaß', notiz: e.notiz.trim(), zeilen });
    };
  };
  const lesen = () => {
    e.titel = $('#a_titel').value; e.notiz = $('#a_notiz').value;
    document.querySelectorAll('.am').forEach(el => {
      const z = e.zeilen[Number(el.dataset.i)];
      el.querySelectorAll('[data-f]').forEach(inp => { z[inp.dataset.f] = inp.type === 'checkbox' ? inp.checked : inp.value; });
    });
  };
  const rechnen = () => {
    const summen = new Map();
    document.querySelectorAll('.am').forEach(el => {
      const z = e.zeilen[Number(el.dataset.i)];
      const r = aufmassZeile(z);
      el.querySelector('.am-erg').textContent = z.bezeichnung.trim() || r.menge ? `${fmtStd(r.menge)} ${r.einheit}` : '';
      if (!z.bezeichnung.trim()) return;
      const k = z.bezeichnung.trim() + ' (' + r.einheit + ')';
      summen.set(k, (summen.get(k) || 0) + r.menge);
    });
    $('#a_summen').innerHTML = [...summen].map(([k, v]) => `<div class="item"><span>${esc(k)}</span><b>${fmtStd(v)}</b></div>`).join('') || '<div class="muted">Noch keine Zeilen.</div>';
  };
  zeichnen();
}

/* Fotos vor dem Speichern verkleinern (spart Speicher und Übertragung) */
function verkleinern(file, max) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const f = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * f);
      c.height = Math.round(img.height * f);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Bild nicht lesbar.'));
    img.src = url;
  });
}

function renderZeiten(d) {
  const z = d.zeiten;
  const mo = new Date(); mo.setDate(mo.getDate() - ((mo.getDay() + 6) % 7));
  const woche = isoDatum(mo);
  const sumWoche = z.filter(x => x.datum >= woche).reduce((s, x) => s + x.stunden, 0);
  const sumMonat = z.filter(x => x.datum.slice(0, 7) === heute().slice(0, 7)).reduce((s, x) => s + x.stunden, 0);
  $('#app').innerHTML = `
    <div class="row">
      <div class="card"><div class="muted">Diese Woche</div><div style="font-size:24px;font-weight:700">${fmtStd(sumWoche)} Std</div></div>
      <div class="card"><div class="muted">Dieser Monat</div><div style="font-size:24px;font-weight:700">${fmtStd(sumMonat)} Std</div></div>
    </div>
    <button class="btn" id="nachtragen" style="margin:0 0 12px">Zeit nachtragen</button>
    <div class="card list">${z.length ? z.map(x => `
      <div class="item"><div><b>${wt(x.datum)} ${fmtDate(x.datum)}</b> ${esc(x.von)} bis ${esc(x.bis)}<br>
        <span class="muted">${esc(projektName(d, x.projektId) || 'ohne Projekt')}${x.taetigkeit ? ' · ' + esc(x.taetigkeit) : ''}</span></div>
        <div style="text-align:right;white-space:nowrap"><b>${fmtStd(x.stunden)} h</b>${x.wartet ? '<br><span class="badge warn">auf dem Handy</span>' : x.abgerechnet ? '<br><span class="badge ok">abgerechnet</span>' : ''}</div></div>`).join('')
      : '<div class="muted">Keine Zeiten in den letzten 31 Tagen.</div>'}</div>`;
  $('#nachtragen').onclick = () => renderNachtragen(d);
}

/* ---------- Start ---------- */
document.querySelectorAll('#tabs button').forEach(b => {
  b.onclick = () => {
    tab = b.dataset.tab;
    projektOffen = null;
    unteransicht = null;
    delete $('#app').dataset.projekt;
    delete $('#app').dataset.form;
    render();
    window.scrollTo(0, 0);
  };
});
$('#logout').onclick = () => abmelden(false);
$('#status').onclick = () => abgleichen(true);
window.addEventListener('online', () => abgleichen());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') abgleichen(); });
// Regelmäßig versuchen: alle 30 Sekunden, solange Einträge warten, sonst alle 2 Minuten
let letzterVersuch = 0;
setInterval(() => {
  const abstand = ops.length ? 30e3 : 120e3;
  if (Date.now() - letzterVersuch >= abstand) { letzterVersuch = Date.now(); abgleichen(); }
}, 10e3);

(async () => {
  try { ops = await queue.all(); } catch { ops = []; }
  // Angemeldet: sofort mit dem gespeicherten Stand arbeiten, Abgleich läuft im Hintergrund
  if (cfg.token) { render(); abgleichen(); return; }
  if (NATIV && !cfg.server) zeigeVerbinden(); else zeigeLogin();
})();
