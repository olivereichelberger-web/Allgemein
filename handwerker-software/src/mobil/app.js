'use strict';
/* Werkbank mobil: Stempeluhr, Zeiten, Termine, Projekte, Fotos und Notizen */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = iso => iso ? iso.split('-').reverse().join('.') : '';
const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const wt = iso => WT[new Date(iso + 'T12:00').getDay()];
const fmtStd = n => (Math.round(n * 100) / 100).toLocaleString('de-DE');
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* privat */ } }
};

let token = store.get('wb_token');
let data = null;
let tab = 'heute';
let projektOffen = null;
let timerInt = null;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

async function api(path, body) {
  const res = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({ fehler: 'Keine Verbindung zu Werkbank.' }));
  if (res.status === 401 && path !== 'login') { token = null; store.set('wb_token', null); showLogin(); throw new Error(json.fehler); }
  if (!res.ok) throw new Error(json.fehler || 'Fehler');
  return json;
}

/* ---------- Anmeldung ---------- */
async function showLogin(msg) {
  $('#tabs').hidden = true;
  $('#logout').hidden = true;
  $('#wer').textContent = '';
  let liste;
  try { liste = await api('mitarbeiter'); } catch (e) {
    $('#app').innerHTML = `<div class="card center">${esc(e.message)}<button class="btn" id="retry">Erneut versuchen</button></div>`;
    $('#retry').onclick = () => showLogin();
    return;
  }
  $('#firma').textContent = liste.firma;
  $('#app').innerHTML = `
    <div class="card">
      <h3>Anmelden</h3>
      ${liste.mitarbeiter.length ? `
      <label>Name</label>
      <select id="name">${liste.mitarbeiter.map(n => `<option ${n === store.get('wb_name') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <label>PIN</label>
      <input id="pin" class="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8">
      <button class="btn primary" id="go">Anmelden</button>
      <div class="err" id="err">${esc(msg || '')}</div>` : '<p class="muted">Im Büro ist noch keinem Mitarbeiter eine PIN zugeordnet. Das geht in Werkbank unter Einstellungen.</p>'}
    </div>`;
  const go = $('#go');
  if (!go) return;
  const login = async () => {
    try {
      const r = await api('login', { name: $('#name').value, pin: $('#pin').value });
      token = r.token;
      store.set('wb_token', token);
      store.set('wb_name', r.name);
      await laden();
    } catch (e) { $('#err').textContent = e.message; }
  };
  go.onclick = login;
  $('#pin').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
}

async function laden() {
  data = await api('daten');
  $('#firma').textContent = data.firma;
  $('#wer').textContent = data.name;
  $('#logout').hidden = false;
  $('#tabs').hidden = false;
  render();
}

/* ---------- Ansichten ---------- */
function render() {
  clearInterval(timerInt);
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (projektOffen) return renderProjekt(projektOffen);
  if (tab === 'heute') renderHeute();
  if (tab === 'projekte') renderProjekte();
  if (tab === 'zeiten') renderZeiten();
  window.scrollTo(0, 0);
}

const projektOptions = (sel, leer = 'ohne Projekt') => `<option value="">${leer}</option>` +
  data.projekte.map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.titel)} · ${esc(p.kunde)}</option>`).join('');
const projektName = id => data.projekte.find(p => p.id === id)?.titel || '';

function renderHeute() {
  const st = data.stempel;
  const termine = data.termine;
  $('#app').innerHTML = `
    <div class="card">
      ${st ? `
        <div class="muted">Arbeit läuft${st.projektId ? ' auf ' + esc(projektName(st.projektId)) : ''}</div>
        <div class="timer" id="timer">0:00:00</div>
        <div class="muted" style="text-align:center">seit ${new Date(st.start).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</div>
        <label>Pause (Minuten)</label><input id="pause" inputmode="numeric" value="0">
        <label>Was hast du gemacht?</label><textarea id="taet"></textarea>
        <button class="btn stop" id="stop">Arbeit beenden</button>`
      : `
        <h3>Stempeluhr</h3>
        <label>Projekt</label><select id="proj">${projektOptions(termine.find(t => t.datum === data.heute)?.projektId || '')}</select>
        <button class="btn primary" id="start">Arbeit beginnen</button>
        <button class="btn" id="nachtragen">Zeit nachtragen</button>`}
    </div>
    <h2>Termine</h2>
    <div class="card list">${termine.length ? termine.map(t => `
      <div class="item ${t.projektId ? 'click' : ''}" data-p="${t.projektId || ''}">
        <div><b>${wt(t.datum)} ${fmtDate(t.datum)}</b> ${esc(t.von || '')}${t.bis ? ' bis ' + esc(t.bis) : ''}<br>${esc(t.titel)}
          ${t.projektId ? `<br><span class="muted">${esc(projektName(t.projektId))}</span>` : ''}${t.notiz ? `<br><span class="muted">${esc(t.notiz)}</span>` : ''}</div>
        ${t.datum === data.heute ? '<span class="badge ok">heute</span>' : ''}
      </div>`).join('') : '<div class="muted">Keine Termine in den nächsten 14 Tagen.</div>'}</div>`;
  if (st) {
    const t0 = new Date(st.start).getTime();
    const tick = () => {
      const s = Math.max(0, Math.floor((Date.now() - t0) / 1000));
      $('#timer').textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };
    tick();
    timerInt = setInterval(tick, 1000);
    $('#stop').onclick = async () => {
      try {
        data = await api('stempel/stop', { pause: Number($('#pause').value) || 0, taetigkeit: $('#taet').value });
        toast('Zeit gespeichert');
        render();
      } catch (e) { toast(e.message); }
    };
  } else {
    $('#start').onclick = async () => {
      try { data = await api('stempel/start', { projektId: $('#proj').value }); toast('Los geht\'s'); render(); } catch (e) { toast(e.message); }
    };
    $('#nachtragen').onclick = () => renderNachtragen();
  }
  document.querySelectorAll('.item.click').forEach(el => { el.onclick = () => { projektOffen = el.dataset.p; render(); }; });
}

function renderNachtragen() {
  clearInterval(timerInt);
  $('#app').innerHTML = `
    <button class="back" id="back">‹ Zurück</button>
    <div class="card">
      <h3>Zeit nachtragen</h3>
      <label>Datum</label><input id="datum" type="date" value="${data.heute}">
      <div class="row"><div><label>Beginn</label><input id="von" type="time" value="07:00"></div><div><label>Ende</label><input id="bis" type="time" value="16:00"></div></div>
      <label>Pause (Minuten)</label><input id="pause" inputmode="numeric" value="30">
      <label>Projekt</label><select id="proj">${projektOptions('')}</select>
      <label>Tätigkeit</label><textarea id="taet"></textarea>
      <button class="btn primary" id="save">Speichern</button>
    </div>`;
  $('#back').onclick = () => render();
  $('#save').onclick = async () => {
    try {
      data = await api('zeit', { datum: $('#datum').value, von: $('#von').value, bis: $('#bis').value, pause: Number($('#pause').value) || 0, projektId: $('#proj').value, taetigkeit: $('#taet').value });
      toast('Zeit gespeichert');
      tab = 'zeiten';
      render();
    } catch (e) { toast(e.message); }
  };
}

function renderProjekte() {
  $('#app').innerHTML = `<div class="card list">${data.projekte.length ? data.projekte.map(p => `
    <div class="item click" data-p="${p.id}">
      <div><b>${esc(p.titel)}</b><br><span class="muted">${esc(p.kunde)}<br>${esc(p.adresse)}</span></div>
      <span class="badge">${esc(p.status)}</span>
    </div>`).join('') : '<div class="muted">Keine aktiven Projekte.</div>'}</div>`;
  document.querySelectorAll('.item.click').forEach(el => { el.onclick = () => { projektOffen = el.dataset.p; render(); }; });
}

function renderProjekt(id) {
  const p = data.projekte.find(x => x.id === id);
  if (!p) { projektOffen = null; return render(); }
  const maps = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.adresse);
  $('#app').innerHTML = `
    <button class="back" id="back">‹ Zurück</button>
    <div class="card">
      <h3>${esc(p.titel)}</h3>
      <div class="muted">${esc(p.nummer)} · ${esc(p.status)}</div>
      <p><b>${esc(p.kunde)}</b><br>${esc(p.adresse)}</p>
      ${p.adresse ? `<a class="btn small" href="${maps}" target="_blank" rel="noopener">Navigation</a>` : ''}
      ${p.telefon ? `<a class="btn small" href="tel:${esc(p.telefon.replace(/[^\d+]/g, ''))}">Anrufen</a>` : ''}
    </div>
    <div class="card">
      <h3>Foto aufnehmen</h3>
      <input id="foto" type="file" accept="image/*" capture="environment">
      <label>Notiz zum Foto</label><input id="fnotiz" placeholder="optional">
      <button class="btn primary" id="fsend">Foto hochladen</button>
      <div class="muted" style="margin-top:8px">${p.fotos} Fotos im Projekt</div>
    </div>
    <div class="card">
      <h3>Notizen</h3>
      <div class="notes">${esc(p.notizen) || '<span class="muted">Noch keine Notizen.</span>'}</div>
      <label>Neue Notiz</label><textarea id="notiz" placeholder="z. B. Material fehlt, Kunde wünscht Rückruf"></textarea>
      <button class="btn" id="nsend">Notiz speichern</button>
    </div>`;
  $('#back').onclick = () => { projektOffen = null; render(); };
  $('#nsend').onclick = async () => {
    const text = $('#notiz').value.trim();
    if (!text) return;
    try { data = await api('notiz', { projektId: id, text }); toast('Notiz gespeichert'); render(); } catch (e) { toast(e.message); }
  };
  $('#fsend').onclick = async () => {
    const file = $('#foto').files[0];
    if (!file) { toast('Bitte zuerst ein Foto aufnehmen.'); return; }
    $('#fsend').disabled = true;
    $('#fsend').textContent = 'Lade hoch...';
    try {
      const bild = await verkleinern(file, 1600);
      data = await api('foto', { projektId: id, bild, notiz: $('#fnotiz').value });
      toast('Foto gespeichert');
      render();
    } catch (e) {
      toast(e.message);
      $('#fsend').disabled = false;
      $('#fsend').textContent = 'Foto hochladen';
    }
  };
}

/* Fotos vor dem Hochladen verkleinern (spart WLAN und Speicherplatz) */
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

function renderZeiten() {
  const z = data.zeiten;
  const woche = (() => {
    const d = new Date(data.heute + 'T12:00');
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  })();
  const sumWoche = z.filter(x => x.datum >= woche).reduce((s, x) => s + x.stunden, 0);
  const sumMonat = z.filter(x => x.datum.slice(0, 7) === data.heute.slice(0, 7)).reduce((s, x) => s + x.stunden, 0);
  $('#app').innerHTML = `
    <div class="row">
      <div class="card"><div class="muted">Diese Woche</div><div style="font-size:24px;font-weight:700">${fmtStd(sumWoche)} Std</div></div>
      <div class="card"><div class="muted">Dieser Monat</div><div style="font-size:24px;font-weight:700">${fmtStd(sumMonat)} Std</div></div>
    </div>
    <button class="btn" id="nachtragen" style="margin:0 0 12px">Zeit nachtragen</button>
    <div class="card list">${z.length ? z.map(x => `
      <div class="item"><div><b>${wt(x.datum)} ${fmtDate(x.datum)}</b> ${esc(x.von)} bis ${esc(x.bis)}<br>
        <span class="muted">${esc(projektName(x.projektId) || 'ohne Projekt')}${x.taetigkeit ? ' · ' + esc(x.taetigkeit) : ''}</span></div>
        <div style="text-align:right;white-space:nowrap"><b>${fmtStd(x.stunden)} h</b>${x.abgerechnet ? '<br><span class="badge ok">abgerechnet</span>' : ''}</div></div>`).join('')
      : '<div class="muted">Keine Zeiten in den letzten 31 Tagen.</div>'}</div>`;
  $('#nachtragen').onclick = () => renderNachtragen();
}

/* ---------- Start ---------- */
document.querySelectorAll('#tabs button').forEach(b => {
  b.onclick = async () => {
    tab = b.dataset.tab;
    projektOffen = null;
    try { data = await api('daten'); } catch { /* offline: alter Stand */ }
    render();
  };
});
$('#logout').onclick = async () => {
  try { await api('logout', {}); } catch { /* egal */ }
  token = null;
  store.set('wb_token', null);
  showLogin();
};
document.addEventListener('visibilitychange', async () => {
  // Nicht neu zeichnen, solange ein Formular oder die Kamera offen ist
  if (projektOffen || $('#datum')) return;
  if (document.visibilityState === 'visible' && token && data) {
    try { data = await api('daten'); render(); } catch { /* offline */ }
  }
});
if (token) laden().catch(() => showLogin()); else showLogin();
