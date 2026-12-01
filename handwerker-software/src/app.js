'use strict';

/* =========================================================
   Grundlagen
   ========================================================= */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clone = o => JSON.parse(JSON.stringify(o));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = s => esc(s).replace(/\n/g, '<br>');
const eurFmt = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const numFmt = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
const qtyIn = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3, useGrouping: false });
const eur = n => eurFmt.format(round2(n));
const fmtNum = n => numFmt.format(round2(n));
const todayIso = () => isoDate(new Date());
function isoDate(d) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
function addDays(iso, days) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return isoDate(d);
}
function mondayOf(iso) {
  const d = new Date(iso + 'T12:00:00');
  const wd = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - wd);
  return isoDate(d);
}
const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

/* =========================================================
   Daten
   ========================================================= */
const DEFAULT_DB = () => ({
  version: 1,
  kunden: [],
  projekte: [],
  artikel: [
    { id: uid(), nummer: 'L-001', typ: 'Lohn', bezeichnung: 'Arbeitsstunde Geselle', einheit: 'Std', preis: 58, mwst: 19 },
    { id: uid(), nummer: 'L-002', typ: 'Lohn', bezeichnung: 'Arbeitsstunde Meister', einheit: 'Std', preis: 72, mwst: 19 },
    { id: uid(), nummer: 'L-003', typ: 'Lohn', bezeichnung: 'Anfahrtspauschale', einheit: 'pauschal', preis: 35, mwst: 19 },
    { id: uid(), nummer: 'M-001', typ: 'Material', bezeichnung: 'Kleinmaterial', einheit: 'pauschal', preis: 15, mwst: 19 }
  ],
  belege: [],
  zeiten: [],
  termine: [],
  settings: {
    firma: '', inhaber: '', strasse: '', plz: '', ort: '', telefon: '', email: '', web: '',
    steuernummer: '', ustid: '', bank: '', iban: '', bic: '', logo: '',
    kleinunternehmer: false,
    mwst: 19,
    zahlungsziel: 14,
    angebotGueltig: 30,
    stundensatz: 58,
    eRechnungFormat: 'zugferd',
    mitarbeiter: ['Inhaber'],
    nummern: {
      kunde: { prefix: 'K', next: 1001, stellen: 4 },
      projekt: { prefix: 'P-{JJJJ}-', next: 1, stellen: 3 },
      angebot: { prefix: 'AN-{JJJJ}-', next: 1, stellen: 4 },
      rechnung: { prefix: 'RE-{JJJJ}-', next: 1, stellen: 4 }
    },
    texte: {
      angebotEinleitung: 'Sehr geehrte Damen und Herren,\nvielen Dank für Ihre Anfrage. Gerne bieten wir Ihnen folgende Leistungen an:',
      angebotSchluss: 'Wir freuen uns auf Ihren Auftrag. Bei Fragen erreichen Sie uns jederzeit.\n\nMit freundlichen Grüßen',
      rechnungEinleitung: 'Sehr geehrte Damen und Herren,\nfür die ausgeführten Arbeiten erlauben wir uns, wie folgt zu berechnen:',
      rechnungSchluss: 'Bitte überweisen Sie den Rechnungsbetrag ohne Abzug bis zum {FAELLIG} auf unser unten genanntes Konto.\n\nVielen Dank für Ihren Auftrag.\nMit freundlichen Grüßen'
    },
    mahnung: {
      frist: 7,
      gebuehr1: 0, gebuehr2: 2.5, gebuehr3: 2.5,
      text1: 'Sehr geehrte Damen und Herren,\n\nsicher haben Sie unsere Rechnung {NUMMER} vom {DATUM} über {BETRAG} übersehen. Die Zahlung war am {FAELLIG} fällig.\n\nBitte überweisen Sie den offenen Betrag bis zum {FRIST} auf unser unten genanntes Konto. Sollten Sie die Zahlung bereits veranlasst haben, betrachten Sie dieses Schreiben bitte als gegenstandslos.\n\nMit freundlichen Grüßen',
      text2: 'Sehr geehrte Damen und Herren,\n\nauf unsere Zahlungserinnerung zur Rechnung {NUMMER} vom {DATUM} haben wir bisher keinen Zahlungseingang festgestellt.\n\nBitte überweisen Sie den unten aufgeführten Gesamtbetrag bis zum {FRIST}.\n\nMit freundlichen Grüßen',
      text3: 'Sehr geehrte Damen und Herren,\n\ntrotz Zahlungserinnerung und Mahnung ist die Rechnung {NUMMER} vom {DATUM} weiterhin offen.\n\nWir fordern Sie letztmalig auf, den unten aufgeführten Gesamtbetrag bis zum {FRIST} zu überweisen. Nach Ablauf dieser Frist geben wir die Forderung ohne weitere Ankündigung an ein Inkassounternehmen beziehungsweise in das gerichtliche Mahnverfahren ab. Die dadurch entstehenden Kosten gehen zu Ihren Lasten.\n\nMit freundlichen Grüßen'
    }
  }
});

let db;
let saveTimer;
let saveSeq = 0;
let saving = false;
let pendingRender = false;

/* Speichern: der Hauptprozess führt den Stand mit der Datei zusammen (Mehrplatzbetrieb) */
function persist() {
  saveSeq++;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
}
async function flush() {
  if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 120); return; }
  saving = true;
  const seq = saveSeq;
  try {
    const merged = await window.api.save(db);
    if (seq === saveSeq && merged) applyRemote(merged);
  } catch (e) {
    alert('Speichern fehlgeschlagen: ' + e.message);
  } finally {
    saving = false;
  }
}
/* Änderungen von anderen PCs oder der mobilen App übernehmen */
function applyRemote(data) {
  const before = JSON.stringify(db);
  db = mergeDefaults(mergeDb(db, data));
  if (JSON.stringify(db) === before) return;
  refreshView();
}
function refreshView() {
  const active = document.activeElement;
  if ($('.modal-bg') || (active && active.id === 'search') || state.view === 'einstellungen') { pendingRender = true; return; }
  const top = $('#view').scrollTop;
  render();
  $('#view').scrollTop = top;
}
function mergeDefaults(data) {
  const d = DEFAULT_DB();
  const out = Object.assign({}, d, data);
  out.settings = Object.assign({}, d.settings, data.settings || {});
  out.settings.nummern = Object.assign({}, d.settings.nummern, out.settings.nummern || {});
  out.settings.texte = Object.assign({}, d.settings.texte, out.settings.texte || {});
  out.settings.mahnung = Object.assign({}, d.settings.mahnung, out.settings.mahnung || {});
  out.settings.datev = Object.assign({}, DATEV_DEFAULT, out.settings.datev || {});
  out.settings.mobil = Object.assign({ aktiv: false, port: 8765, pins: {} }, out.settings.mobil || {});
  for (const k of SAMMLUNGEN) if (!Array.isArray(out[k])) out[k] = [];
  if (!out.geloescht) out.geloescht = {};
  return out;
}
const byId = (col, id) => db[col].find(x => x.id === id);
function upsert(col, obj) {
  obj._ts = Date.now();
  const i = db[col].findIndex(x => x.id === obj.id);
  if (i >= 0) db[col][i] = obj; else db[col].push(obj);
  persist();
}
function touch(obj) { obj._ts = Date.now(); }
function touchSettings() { db.settings._ts = Date.now(); persist(); }
function remove(col, id) {
  db[col] = db[col].filter(x => x.id !== id);
  db.geloescht[id] = Date.now();
  persist();
}
function nextNumber(kind, dateIso) {
  const n = db.settings.nummern[kind];
  const year = (dateIso || todayIso()).slice(0, 4);
  const r = window.api.nextNumber(kind, year, n.next);
  if (!r || r.fehler) {
    const msg = r?.fehler || 'Nummernvergabe fehlgeschlagen.';
    alert(msg);
    throw new Error(msg);
  }
  n.next = r.next;
  return r.nummer;
}

/* Namen und Anzeige */
function kundeName(k) {
  if (!k) return '';
  const person = [k.vorname, k.nachname].filter(Boolean).join(' ');
  return k.firma || person || '(ohne Name)';
}
const kundeById = id => byId('kunden', id);
const projektById = id => byId('projekte', id);
function kundeAdresse(k) {
  if (!k) return [];
  const lines = [];
  if (k.firma) lines.push(k.firma);
  const person = [k.anrede, k.vorname, k.nachname].filter(Boolean).join(' ');
  if (person) lines.push(k.firma ? 'z. Hd. ' + person : person);
  if (k.strasse) lines.push(k.strasse);
  if (k.plz || k.ort) lines.push([k.plz, k.ort].filter(Boolean).join(' '));
  return lines;
}

/* =========================================================
   Belegberechnung
   ========================================================= */
function belegStatus(b) {
  if (b.typ === 'rechnung' && b.status === 'Offen' && b.faellig && b.faellig < todayIso()) return 'Überfällig';
  if (b.typ === 'angebot' && b.status === 'Versendet' && b.gueltigBis && b.gueltigBis < todayIso()) return 'Abgelaufen';
  return b.status;
}
function badge(status) {
  const cls = {
    Bezahlt: 'ok', Angenommen: 'ok', Abgeschlossen: 'ok', Abgerechnet: 'ok',
    Offen: 'info', Versendet: 'info', 'In Arbeit': 'info', Geplant: 'info',
    Überfällig: 'bad', Abgelehnt: 'bad', Storniert: 'bad', Abgelaufen: 'warn', Unterschrieben: 'ok', 'Ohne Unterschrift': 'warn', 'Im Angebot': 'ok',
    Zahlungserinnerung: 'warn', Mahnung: 'bad', 'Letzte Mahnung': 'bad',
    Entwurf: '', Anfrage: 'warn'
  }[status] ?? '';
  return `<span class="badge ${cls}">${esc(status)}</span>`;
}

/* =========================================================
   Modal und Formulare
   ========================================================= */
function modal({ title, body, foot = '', wide = false }) {
  const root = $('#modal-root');
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `
    <div class="modal ${wide ? 'wide' : ''}" role="dialog">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="small" data-close>Schließen</button></div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
    </div>`;
  root.appendChild(bg);
  const close = () => {
    bg.remove();
    if (pendingRender && !$('.modal-bg')) { pendingRender = false; render(); }
  };
  $('[data-close]', bg).addEventListener('click', close);
  bg.addEventListener('mousedown', e => { if (e.target === bg) bg._down = true; });
  bg.addEventListener('mouseup', e => { if (e.target === bg && bg._down) close(); bg._down = false; });
  const first = $('input:not([type=hidden]):not([disabled]), select, textarea', bg);
  // Cursor nur setzen, wenn noch kein Feld im Fenster aktiv ist
  if (first) setTimeout(() => { if (!bg.contains(document.activeElement)) first.focus(); }, 30);
  return { el: bg, close };
}

function fieldHtml(f, value) {
  const span = `f-${f.span || 6}`;
  const id = 'f_' + f.key;
  const v = value ?? '';
  if (f.type === 'checkbox') {
    return `<div class="${span} check"><input type="checkbox" id="${id}" data-key="${f.key}" ${v ? 'checked' : ''}><label for="${id}" style="margin:0">${esc(f.label)}</label></div>`;
  }
  let input;
  if (f.type === 'select') {
    const opts = (typeof f.options === 'function' ? f.options() : f.options)
      .map(o => (typeof o === 'string' ? { value: o, label: o } : o))
      .map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
    input = `<select id="${id}" data-key="${f.key}">${opts}</select>`;
  } else if (f.type === 'textarea') {
    input = `<textarea id="${id}" data-key="${f.key}" rows="${f.rows || 3}">${esc(v)}</textarea>`;
  } else {
    const val = f.type === 'number' && v !== '' ? String(v).replace('.', ',') : v;
    input = `<input id="${id}" data-key="${f.key}" type="${f.type === 'number' ? 'text' : (f.type || 'text')}" ${f.type === 'number' ? 'inputmode="decimal" data-num="1"' : ''} value="${esc(val)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}>`;
  }
  return `<div class="${span}"><label for="${id}">${esc(f.label)}</label>${input}</div>`;
}

function readFields(el, target = {}) {
  for (const inp of $$('[data-key]', el)) {
    const k = inp.dataset.key;
    if (inp.type === 'checkbox') target[k] = inp.checked;
    else if (inp.dataset.num) target[k] = num(inp.value);
    else target[k] = inp.value.trim();
  }
  return target;
}

function openForm({ title, fields, value = {}, onSave, onDelete, extraFoot = '' }) {
  const body = `<div class="form">${fields.map(f => fieldHtml(f, value[f.key])).join('')}</div>`;
  const foot = `<div>${onDelete ? '<button class="danger" data-del>Löschen</button>' : ''}${extraFoot}</div>
    <div class="right"><button data-cancel>Abbrechen</button><button class="primary" data-save>Speichern</button></div>`;
  const m = modal({ title, body, foot });
  $('[data-cancel]', m.el).addEventListener('click', m.close);
  const save = () => {
    const obj = readFields(m.el, clone(value));
    const res = onSave(obj);
    if (res !== false) { m.close(); render(); }
  };
  $('[data-save]', m.el).addEventListener('click', save);
  m.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) save(); });
  if (onDelete) $('[data-del]', m.el).addEventListener('click', () => {
    if (confirm('Wirklich löschen?')) { onDelete(); m.close(); render(); }
  });
  return m;
}

const kundenOptions = (leer = '(kein Kunde)') => [{ value: '', label: leer }, ...db.kunden
  .slice().sort((a, b) => kundeName(a).localeCompare(kundeName(b)))
  .map(k => ({ value: k.id, label: `${kundeName(k)} (${k.nummer})` }))];
const projektOptions = (kundeId, leer = '(kein Projekt)') => [{ value: '', label: leer }, ...db.projekte
  .filter(p => !kundeId || p.kundeId === kundeId)
  .slice().sort((a, b) => (b.nummer || '').localeCompare(a.nummer || ''))
  .map(p => ({ value: p.id, label: `${p.nummer} ${p.titel}` }))];
const mitarbeiterOptions = () => db.settings.mitarbeiter.length ? db.settings.mitarbeiter : ['Inhaber'];

/* =========================================================
   Router
   ========================================================= */
const state = {
  view: 'dashboard',
  search: {},
  filter: {},
  weekStart: mondayOf(todayIso()),
  zeitMonat: todayIso().slice(0, 7)
};
const VIEWS = {
  dashboard: { title: 'Übersicht', render: renderDashboard },
  kunden: { title: 'Kunden', render: renderKunden },
  artikel: { title: 'Leistungen & Material', render: renderArtikel },
  projekte: { title: 'Projekte', render: renderProjekte },
  termine: { title: 'Termine', render: renderTermine },
  plantafel: { title: 'Plantafel', render: renderPlantafel },
  zeiten: { title: 'Zeiterfassung', render: renderZeiten },
  angebote: { title: 'Angebote', render: () => renderBelege('angebot') },
  rechnungen: { title: 'Rechnungen', render: () => renderBelege('rechnung') },
  einstellungen: { title: 'Einstellungen', render: renderEinstellungen }
};
function go(view) { state.view = view; render(); $('#view').scrollTop = 0; }
function render() {
  const v = VIEWS[state.view];
  $('#view-title').textContent = v.title;
  $('#view-actions').innerHTML = '';
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === state.view));
  $('#brand-firma').textContent = db.settings.firma || 'Handwerker-Software';
  pendingRender = false;
  v.render();
}
function actions(btns) {
  const el = $('#view-actions');
  el.innerHTML = '';
  for (const b of btns) {
    const btn = document.createElement('button');
    btn.textContent = b.label;
    if (b.primary) btn.className = 'primary';
    btn.addEventListener('click', b.onClick);
    el.appendChild(btn);
  }
}
function searchBar(key, placeholder, extra = '') {
  return `<div class="toolbar"><input type="search" id="search" placeholder="${esc(placeholder)}" value="${esc(state.search[key] || '')}">${extra}</div>`;
}
function bindSearch(key, rerender) {
  const s = $('#search');
  if (!s) return;
  s.addEventListener('input', () => {
    state.search[key] = s.value;
    const pos = s.selectionStart;
    rerender();
    const s2 = $('#search');
    s2.focus();
    s2.setSelectionRange(pos, pos);
  });
}
const matches = (q, ...vals) => !q || vals.join(' ').toLowerCase().includes(q.toLowerCase());
function bindRows(handler) {
  $$('#view tr[data-id]').forEach(tr => tr.addEventListener('click', () => handler(tr.dataset.id)));
}

/* =========================================================
   Übersicht
   ========================================================= */
function renderDashboard() {
  actions([
    { label: 'Neuer Kunde', onClick: () => editKunde() },
    { label: 'Neues Projekt', onClick: () => editProjekt() },
    { label: 'Neues Angebot', onClick: () => openBeleg(null, { typ: 'angebot' }) },
    { label: 'Neue Rechnung', primary: true, onClick: () => openBeleg(null, { typ: 'rechnung' }) }
  ]);
  const jahr = todayIso().slice(0, 4);
  const monat = todayIso().slice(0, 7);
  const rechnungen = db.belege.filter(b => b.typ === 'rechnung');
  const offen = rechnungen.filter(b => b.status === 'Offen');
  const ueberfaellig = offen.filter(b => belegStatus(b) === 'Überfällig');
  const umsatzJahr = rechnungen.filter(b => b.status === 'Bezahlt' && (b.bezahltAm || b.datum).startsWith(jahr)).reduce((s, b) => s + calc(b).netto, 0);
  const offenSumme = offen.reduce((s, b) => s + calc(b).brutto, 0);
  const angeboteOffen = db.belege.filter(b => b.typ === 'angebot' && b.status === 'Versendet');
  const stundenMonat = db.zeiten.filter(z => z.datum.startsWith(monat)).reduce((s, z) => s + z.stunden, 0);
  const termine = db.termine.filter(t => t.datum >= todayIso() && t.datum <= addDays(todayIso(), 7))
    .sort((a, b) => (a.datum + a.von).localeCompare(b.datum + b.von)).slice(0, 10);
  const aktiv = db.projekte.filter(p => ['Geplant', 'In Arbeit'].includes(p.status));

  $('#view').innerHTML = `
    <div class="grid kpis">
      <div class="card kpi"><div class="label">Umsatz ${jahr} (netto, bezahlt)</div><div class="value">${eur(umsatzJahr)}</div></div>
      <div class="card kpi"><div class="label">Offene Forderungen (${offen.length})</div><div class="value">${eur(offenSumme)}</div></div>
      <div class="card kpi"><div class="label">Überfällige Rechnungen</div><div class="value" style="color:${ueberfaellig.length ? 'var(--bad)' : 'inherit'}">${ueberfaellig.length}</div></div>
      <div class="card kpi"><div class="label">Offene Angebote (${angeboteOffen.length})</div><div class="value">${eur(angeboteOffen.reduce((s, b) => s + calc(b).netto, 0))}</div></div>
      <div class="card kpi"><div class="label">Stunden diesen Monat</div><div class="value">${qtyFmt.format(round2(stundenMonat))}</div></div>
    </div>
    <div class="grid two">
      <div class="card"><h3>Offene Rechnungen</h3>
        ${offen.length ? offen.sort((a, b) => (a.faellig || '').localeCompare(b.faellig || '')).map(b => `
          <div class="list-row click" data-beleg="${b.id}" style="cursor:pointer">
            <span>${esc(b.nummer)} · ${esc(kundeName(kundeById(b.kundeId)))}<br><span class="muted">fällig ${fmtDate(b.faellig)}</span></span>
            <span style="text-align:right">${eur(calc(b).brutto)}<br>${badge(belegStatus(b))}</span>
          </div>`).join('') : '<div class="muted">Keine offenen Rechnungen.</div>'}
      </div>
      <div class="card"><h3>Termine der nächsten 7 Tage</h3>
        ${termine.length ? termine.map(t => `
          <div class="list-row click" data-termin="${t.id}" style="cursor:pointer">
            <span><b>${WOCHENTAGE[(new Date(t.datum + 'T12:00').getDay() + 6) % 7]} ${fmtDate(t.datum)}</b> ${esc(t.von)}${t.bis ? ' bis ' + esc(t.bis) : ''}<br>${esc(t.titel)}</span>
            <span class="muted" style="text-align:right">${esc(t.mitarbeiter || '')}<br>${esc(projektById(t.projektId)?.titel || '')}</span>
          </div>`).join('') : '<div class="muted">Keine Termine geplant.</div>'}
      </div>
      ${db.stempel.length ? `<div class="card"><h3>Gerade auf der Baustelle</h3>${db.stempel.map(st => `
          <div class="list-row"><span><b>${esc(st.mitarbeiter)}</b><br><span class="muted">${esc(projektById(st.projektId)?.titel || 'ohne Projekt')}</span></span>
          <span class="muted">seit ${new Date(st.start).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</span></div>`).join('')}</div>` : ''}
      <div class="card"><h3>Aktive Projekte</h3>
        ${aktiv.length ? aktiv.map(p => `
          <div class="list-row click" data-projekt="${p.id}" style="cursor:pointer">
            <span>${esc(p.nummer)} · ${esc(p.titel)}<br><span class="muted">${esc(kundeName(kundeById(p.kundeId)))}</span></span>
            <span>${badge(p.status)}</span>
          </div>`).join('') : '<div class="muted">Keine aktiven Projekte.</div>'}
      </div>
      <div class="card"><h3>Erste Schritte</h3>
        <div class="list-row"><span>1. Firmendaten, Bankverbindung und Logo eintragen</span><button class="small" data-go="einstellungen">Öffnen</button></div>
        <div class="list-row"><span>2. Leistungen und Material anlegen</span><button class="small" data-go="artikel">Öffnen</button></div>
        <div class="list-row"><span>3. Kunden erfassen</span><button class="small" data-go="kunden">Öffnen</button></div>
        <div class="list-row"><span>4. Projekt anlegen und Angebot schreiben</span><button class="small" data-go="projekte">Öffnen</button></div>
      </div>
    </div>`;
  $$('[data-beleg]').forEach(e => e.addEventListener('click', () => openBeleg(e.dataset.beleg)));
  $$('[data-termin]').forEach(e => e.addEventListener('click', () => editTermin(byId('termine', e.dataset.termin))));
  $$('[data-projekt]').forEach(e => e.addEventListener('click', () => openProjekt(e.dataset.projekt)));
  $$('[data-go]').forEach(e => e.addEventListener('click', () => go(e.dataset.go)));
}

/* =========================================================
   Kunden
   ========================================================= */
const KUNDE_FIELDS = [
  { key: 'nummer', label: 'Kundennummer', span: 2 },
  { key: 'typ', label: 'Kundenart', type: 'select', options: ['Privat', 'Gewerbe', 'Öffentlich'], span: 2 },
  { key: 'anrede', label: 'Anrede', type: 'select', options: ['', 'Herr', 'Frau', 'Familie', 'Firma'], span: 2 },
  { key: 'firma', label: 'Firma', span: 6 },
  { key: 'vorname', label: 'Vorname', span: 3 },
  { key: 'nachname', label: 'Nachname', span: 3 },
  { key: 'strasse', label: 'Straße und Hausnummer', span: 6 },
  { key: 'plz', label: 'PLZ', span: 2 },
  { key: 'ort', label: 'Ort', span: 4 },
  { key: 'telefon', label: 'Telefon', span: 2 },
  { key: 'mobil', label: 'Mobil', span: 2 },
  { key: 'email', label: 'E-Mail', type: 'email', span: 2 },
  { key: 'ustid', label: 'USt-IdNr.', span: 2 },
  { key: 'zahlungsziel', label: 'Zahlungsziel (Tage, leer = Standard)', type: 'number', span: 2 },
  { key: 'land', label: 'Land (ISO, leer = DE)', span: 2, placeholder: 'DE' },
  { key: 'leitwegId', label: 'Leitweg-ID (nur öffentliche Auftraggeber)', span: 3 },
  { key: 'debitor', label: 'Debitorennummer DATEV (leer = automatisch)', span: 3 },
  { key: 'notizen', label: 'Notizen', type: 'textarea', span: 6 }
];
function editKunde(k, after) {
  const isNew = !k;
  const value = k ? clone(k) : { id: uid(), typ: 'Privat', nummer: '(automatisch)' };
  openForm({
    title: isNew ? 'Neuer Kunde' : kundeName(k),
    fields: KUNDE_FIELDS,
    value,
    onSave: obj => {
      if (!obj.firma && !obj.nachname) { alert('Bitte Firma oder Nachname eintragen.'); return false; }
      if (!obj.nummer || obj.nummer === '(automatisch)') obj.nummer = nextNumber('kunde');
      if (obj.zahlungsziel === 0) obj.zahlungsziel = '';
      upsert('kunden', obj);
      toast('Kunde gespeichert');
      if (after) after(obj);
    },
    onDelete: isNew ? null : () => {
      if (db.belege.some(b => b.kundeId === k.id) || db.projekte.some(p => p.kundeId === k.id)) {
        alert('Der Kunde hat Projekte oder Belege und bleibt deshalb erhalten.');
        return;
      }
      remove('kunden', k.id);
    }
  });
}
function renderKunden() {
  actions([
    { label: 'CSV-Export', onClick: exportKundenCsv },
    { label: 'Neuer Kunde', primary: true, onClick: () => editKunde() }
  ]);
  const q = state.search.kunden || '';
  const list = db.kunden.filter(k => matches(q, k.nummer, k.firma, k.vorname, k.nachname, k.ort, k.telefon, k.email))
    .sort((a, b) => kundeName(a).localeCompare(kundeName(b)));
  $('#view').innerHTML = searchBar('kunden', 'Kunden suchen (Name, Ort, Telefon, E-Mail)') + (list.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Nr.</th><th>Name</th><th>Art</th><th>Adresse</th><th>Kontakt</th><th class="num">Umsatz</th></tr></thead>
      <tbody>${list.map(k => {
        const ums = db.belege.filter(b => b.kundeId === k.id && b.typ === 'rechnung' && ['Offen', 'Bezahlt'].includes(b.status)).reduce((s, b) => s + calc(b).netto, 0);
        return `<tr class="click" data-id="${k.id}">
          <td>${esc(k.nummer)}</td>
          <td><b>${esc(kundeName(k))}</b>${k.firma && k.nachname ? `<br><span class="muted">${esc([k.vorname, k.nachname].join(' '))}</span>` : ''}</td>
          <td>${esc(k.typ)}</td>
          <td>${esc(k.strasse)}<br>${esc([k.plz, k.ort].filter(Boolean).join(' '))}</td>
          <td>${esc(k.telefon || k.mobil)}<br><span class="muted">${esc(k.email)}</span></td>
          <td class="num">${eur(ums)}</td></tr>`;
      }).join('')}</tbody></table></div>` : `<div class="card empty">Noch keine Kunden. Lege deinen ersten Kunden an.</div>`);
  bindSearch('kunden', renderKunden);
  bindRows(id => editKunde(kundeById(id)));
}
function csv(rows) {
  return rows.map(r => r.map(v => {
    const s = String(v ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');
}
async function exportKundenCsv() {
  const rows = [['Nummer', 'Art', 'Firma', 'Anrede', 'Vorname', 'Nachname', 'Straße', 'PLZ', 'Ort', 'Telefon', 'Mobil', 'E-Mail', 'USt-IdNr.']];
  db.kunden.forEach(k => rows.push([k.nummer, k.typ, k.firma, k.anrede, k.vorname, k.nachname, k.strasse, k.plz, k.ort, k.telefon, k.mobil, k.email, k.ustid]));
  const p = await window.api.saveText(csv(rows), 'kunden.csv', 'csv');
  if (p) toast('Export gespeichert');
}

/* =========================================================
   Leistungen und Material
   ========================================================= */
function editArtikel(a) {
  const isNew = !a;
  openForm({
    title: isNew ? 'Neuer Artikel' : a.bezeichnung,
    fields: [
      { key: 'nummer', label: 'Artikelnummer', span: 2 },
      { key: 'typ', label: 'Art', type: 'select', options: ['Lohn', 'Material', 'Sonstiges'], span: 2 },
      { key: 'einheit', label: 'Einheit', span: 2, placeholder: 'Std, Stk, m, m², pauschal' },
      { key: 'bezeichnung', label: 'Bezeichnung', span: 6 },
      { key: 'beschreibung', label: 'Langtext (erscheint im Beleg)', type: 'textarea', span: 6 },
      { key: 'ek', label: 'Einkaufspreis netto', type: 'number', span: 2 },
      { key: 'preis', label: 'Verkaufspreis netto', type: 'number', span: 2 },
      { key: 'mwst', label: 'MwSt. %', type: 'number', span: 2 }
    ],
    value: a ? clone(a) : { id: uid(), typ: 'Material', einheit: 'Stk', mwst: db.settings.mwst },
    onSave: obj => {
      if (!obj.bezeichnung) { alert('Bitte eine Bezeichnung eintragen.'); return false; }
      upsert('artikel', obj);
      toast('Artikel gespeichert');
    },
    onDelete: isNew ? null : () => remove('artikel', a.id)
  });
}
function renderArtikel() {
  actions([{ label: 'Datanorm importieren', onClick: datanormDialog }, { label: 'Neuer Artikel', primary: true, onClick: () => editArtikel() }]);
  const q = state.search.artikel || '';
  const typ = state.filter.artikelTyp || '';
  const list = db.artikel.filter(a => (!typ || a.typ === typ) && matches(q, a.nummer, a.bezeichnung, a.beschreibung))
    .sort((a, b) => (a.nummer || '').localeCompare(b.nummer || ''));
  $('#view').innerHTML = searchBar('artikel', 'Leistung oder Material suchen', `
    <select id="f-typ"><option value="">Alle Arten</option>${['Lohn', 'Material', 'Sonstiges'].map(t => `<option ${t === typ ? 'selected' : ''}>${t}</option>`).join('')}</select>`) + (list.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Nr.</th><th>Bezeichnung</th><th>Art</th><th>Einheit</th><th class="num">EK netto</th><th class="num">VK netto</th><th class="num">Aufschlag</th><th class="num">MwSt.</th></tr></thead>
      <tbody>${list.slice(0, 300).map(a => `<tr class="click" data-id="${a.id}">
        <td>${esc(a.nummer)}</td><td><b>${esc(a.bezeichnung)}</b>${a.beschreibung ? `<br><span class="muted">${esc(a.beschreibung.slice(0, 90))}</span>` : ''}</td>
        <td>${esc(a.typ)}</td><td>${esc(a.einheit)}</td>
        <td class="num">${a.ek ? eur(a.ek) : ''}</td><td class="num">${eur(a.preis)}</td>
        <td class="num">${a.ek ? Math.round((a.preis / a.ek - 1) * 100) + ' %' : ''}</td><td class="num">${a.mwst} %</td></tr>`).join('')}
      </tbody></table></div>${list.length > 300 ? `<p class="muted">${list.length} Artikel gefunden, angezeigt werden die ersten 300. Grenze die Suche ein.</p>` : ''}` : `<div class="card empty">Keine Artikel gefunden.</div>`);
  bindSearch('artikel', renderArtikel);
  $('#f-typ').addEventListener('change', e => { state.filter.artikelTyp = e.target.value; renderArtikel(); });
  bindRows(id => editArtikel(byId('artikel', id)));
}

/* =========================================================
   Projekte
   ========================================================= */
const PROJEKT_STATUS = ['Anfrage', 'Geplant', 'In Arbeit', 'Abgeschlossen', 'Abgerechnet'];
function editProjekt(p, preset = {}, after) {
  const isNew = !p;
  openForm({
    title: isNew ? 'Neues Projekt' : `${p.nummer} ${p.titel}`,
    fields: [
      { key: 'titel', label: 'Projektbezeichnung', span: 4, placeholder: 'z. B. Badsanierung EG' },
      { key: 'status', label: 'Status', type: 'select', options: PROJEKT_STATUS, span: 2 },
      { key: 'kundeId', label: 'Kunde', type: 'select', options: () => kundenOptions('(bitte wählen)'), span: 6 },
      { key: 'baustelle', label: 'Baustellenadresse (leer = Kundenadresse)', span: 6 },
      { key: 'start', label: 'Beginn', type: 'date', span: 3 },
      { key: 'ende', label: 'Ende', type: 'date', span: 3 },
      { key: 'notizen', label: 'Notizen, Aufmaß, Absprachen', type: 'textarea', rows: 5, span: 6 }
    ],
    value: p ? clone(p) : { id: uid(), status: 'Anfrage', ...preset },
    onSave: obj => {
      if (!obj.titel) { alert('Bitte eine Projektbezeichnung eintragen.'); return false; }
      if (!obj.kundeId) { alert('Bitte einen Kunden wählen.'); return false; }
      if (!obj.nummer) obj.nummer = nextNumber('projekt');
      upsert('projekte', obj);
      toast('Projekt gespeichert');
      if (after) after(obj);
    },
    onDelete: isNew ? null : () => {
      if (db.belege.some(b => b.projektId === p.id)) { alert('Das Projekt hat Belege und bleibt deshalb erhalten.'); return; }
      remove('projekte', p.id);
    }
  });
}
function renderProjekte() {
  actions([{ label: 'Neues Projekt', primary: true, onClick: () => editProjekt() }]);
  const q = state.search.projekte || '';
  const st = state.filter.projektStatus ?? 'aktiv';
  const list = db.projekte.filter(p => {
    if (st === 'aktiv' && ['Abgeschlossen', 'Abgerechnet'].includes(p.status)) return false;
    if (st && st !== 'aktiv' && p.status !== st) return false;
    const k = kundeById(p.kundeId);
    return matches(q, p.nummer, p.titel, kundeName(k), p.baustelle, k?.ort);
  }).sort((a, b) => (b.nummer || '').localeCompare(a.nummer || ''));
  $('#view').innerHTML = searchBar('projekte', 'Projekt suchen', `
    <select id="f-st"><option value="aktiv" ${st === 'aktiv' ? 'selected' : ''}>Nur aktive</option><option value="" ${st === '' ? 'selected' : ''}>Alle</option>
    ${PROJEKT_STATUS.map(s => `<option ${s === st ? 'selected' : ''}>${s}</option>`).join('')}</select>`) + (list.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Nr.</th><th>Projekt</th><th>Kunde</th><th>Zeitraum</th><th class="num">Stunden</th><th class="num">Angeboten</th><th class="num">Berechnet</th><th>Status</th></tr></thead>
      <tbody>${list.map(p => {
        const k = kundeById(p.kundeId);
        const std = db.zeiten.filter(z => z.projektId === p.id).reduce((s, z) => s + z.stunden, 0);
        const ang = db.belege.filter(b => b.projektId === p.id && b.typ === 'angebot' && b.status !== 'Abgelehnt').reduce((s, b) => s + calc(b).netto, 0);
        const re = db.belege.filter(b => b.projektId === p.id && b.typ === 'rechnung' && ['Offen', 'Bezahlt'].includes(b.status)).reduce((s, b) => s + calc(b).netto, 0);
        return `<tr class="click" data-id="${p.id}">
          <td>${esc(p.nummer)}</td><td><b>${esc(p.titel)}</b><br><span class="muted">${esc(p.baustelle || [k?.strasse, k?.ort].filter(Boolean).join(', '))}</span></td>
          <td>${esc(kundeName(k))}</td><td>${fmtDate(p.start)}${p.ende ? '<br>' + fmtDate(p.ende) : ''}</td>
          <td class="num">${qtyFmt.format(round2(std))}</td><td class="num">${ang ? eur(ang) : ''}</td><td class="num">${re ? eur(re) : ''}</td><td>${badge(p.status)}</td></tr>`;
      }).join('')}</tbody></table></div>` : `<div class="card empty">Keine Projekte gefunden.</div>`);
  bindSearch('projekte', renderProjekte);
  $('#f-st').addEventListener('change', e => { state.filter.projektStatus = e.target.value; renderProjekte(); });
  bindRows(openProjekt);
}

function openProjekt(id) {
  const p = projektById(id);
  if (!p) return;
  const k = kundeById(p.kundeId);
  const belege = db.belege.filter(b => b.projektId === id).sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  const zeiten = db.zeiten.filter(z => z.projektId === id).sort((a, b) => b.datum.localeCompare(a.datum));
  const offeneZeiten = zeiten.filter(z => !z.rechnungId);
  const termine = db.termine.filter(t => t.projektId === id).sort((a, b) => a.datum.localeCompare(b.datum));
  const fotos = db.fotos.filter(f => f.projektId === id).sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  const berichte = db.berichte.filter(x => x.projektId === id).sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  const aufmasse = db.aufmasse.filter(x => x.projektId === id).sort((a, b) => (b.datum || '').localeCompare(a.datum || ''));
  const stdSum = zeiten.reduce((s, z) => s + z.stunden, 0);
  const stdOffen = offeneZeiten.reduce((s, z) => s + z.stunden, 0);
  const body = `
    <div class="grid two" style="margin-bottom:16px">
      <div>
        <div class="muted">Kunde</div><b>${esc(kundeName(k))}</b><br>${kundeAdresse(k).slice(1).map(esc).join('<br>')}
        <br>${[k?.telefon || k?.mobil, k?.email].filter(Boolean).map(esc).join(' · ')}
      </div>
      <div>
        <div class="muted">Status</div>${badge(p.status)}
        <div class="muted" style="margin-top:8px">Baustelle</div>${esc(p.baustelle || 'Kundenadresse')}
        <div class="muted" style="margin-top:8px">Zeitraum</div>${fmtDate(p.start) || 'offen'} bis ${fmtDate(p.ende) || 'offen'}
      </div>
    </div>
    ${p.notizen ? `<div class="card" style="margin-bottom:16px;white-space:pre-wrap">${esc(p.notizen)}</div>` : ''}
    <div class="section-title">Belege</div>
    ${belege.length ? `<div class="table-wrap"><table><thead><tr><th>Nummer</th><th>Art</th><th>Datum</th><th>Betreff</th><th class="num">Netto</th><th>Status</th></tr></thead><tbody>
      ${belege.map(b => `<tr class="click" data-beleg="${b.id}"><td>${esc(b.nummer || 'Entwurf')}</td><td>${b.typ === 'angebot' ? 'Angebot' : 'Rechnung'}${b.art && b.art !== 'Rechnung' ? ' (' + esc(b.art) + ')' : ''}</td><td>${fmtDate(b.datum)}</td><td>${esc(b.betreff)}</td><td class="num">${eur(calc(b).netto)}</td><td>${badge(belegStatus(b))}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="muted">Noch keine Belege.</div>'}
    <div class="section-title">Arbeitszeiten (${qtyFmt.format(round2(stdSum))} Std, davon ${qtyFmt.format(round2(stdOffen))} Std nicht abgerechnet)</div>
    ${zeiten.length ? `<div class="table-wrap"><table><thead><tr><th>Datum</th><th>Mitarbeiter</th><th>Tätigkeit</th><th class="num">Stunden</th><th>Status</th></tr></thead><tbody>
      ${zeiten.slice(0, 30).map(z => `<tr class="click" data-zeit="${z.id}"><td>${fmtDate(z.datum)}</td><td>${esc(z.mitarbeiter)}</td><td>${esc(z.taetigkeit)}</td><td class="num">${qtyFmt.format(z.stunden)}</td><td>${z.rechnungId ? badge('Abgerechnet') : badge('Offen')}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="muted">Noch keine Zeiten erfasst.</div>'}
    <div class="section-title">Arbeitsberichte und Aufmaße</div>
    ${berichte.length || aufmasse.length ? `<div class="table-wrap"><table><thead><tr><th>Datum</th><th>Art</th><th>Inhalt</th><th>Von</th><th>Status</th></tr></thead><tbody>
      ${berichte.map(x => `<tr class="click" data-bericht="${x.id}"><td>${fmtDate(x.datum)}</td><td>Arbeitsbericht</td><td>${esc(x.arbeiten.slice(0, 70))}${x.arbeiten.length > 70 ? '…' : ''}</td><td>${esc(x.mitarbeiter)}</td><td>${x.unterschrift ? badge('Unterschrieben') : badge('Ohne Unterschrift')}${x.rechnungId ? ' ' + badge('Abgerechnet') : ''}</td></tr>`).join('')}
      ${aufmasse.map(x => `<tr class="click" data-aufmass="${x.id}"><td>${fmtDate(x.datum)}</td><td>Aufmaß</td><td>${esc(x.titel)}, ${x.zeilen.length} Zeilen</td><td>${esc(x.mitarbeiter)}</td><td>${x.angebotId ? badge('Im Angebot') : badge('Offen')}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="muted">Noch keine Berichte oder Aufmaße. Sie kommen über die mobile App oder über "Aufmaß erfassen".</div>'}
    <div class="section-title">Fotos (${fotos.length})</div>
    <div class="fotos" id="fotos">${fotos.length ? fotos.map(f => `<figure data-foto="${f.id}"><div class="ph"></div><figcaption>${fmtDate(f.datum)} ${esc(f.mitarbeiter || '')}${f.notiz ? '<br>' + esc(f.notiz) : ''}</figcaption></figure>`).join('') : '<div class="muted">Noch keine Fotos. Fotos kommen über die mobile App oder über "Fotos hinzufügen".</div>'}</div>
    <div class="section-title">Termine</div>
    ${termine.length ? termine.map(t => `<div class="list-row click" data-termin="${t.id}" style="cursor:pointer"><span>${fmtDate(t.datum)} ${esc(t.von)} · ${esc(t.titel)}</span><span class="muted">${esc(t.mitarbeiter || '')}</span></div>`).join('') : '<div class="muted">Keine Termine.</div>'}
  `;
  const foot = `<div><button data-a="edit">Projekt bearbeiten</button> <button data-a="fotos">Fotos hinzufügen</button> <button data-a="aufmass">Aufmaß erfassen</button></div>
    <div class="right">
      <button data-a="termin">Termin</button>
      <button data-a="zeit">Zeit erfassen</button>
      <button data-a="abrechnen" ${stdOffen ? '' : 'disabled'}>Zeiten abrechnen</button>
      <button data-a="angebot">Neues Angebot</button>
      <button class="primary" data-a="rechnung">Neue Rechnung</button>
    </div>`;
  const m = modal({ title: `${p.nummer} ${p.titel}`, body, foot, wide: true });
  const on = (a, fn) => $(`[data-a="${a}"]`, m.el).addEventListener('click', fn);
  on('edit', () => { m.close(); editProjekt(p, {}, () => openProjekt(id)); });
  on('termin', () => { m.close(); editTermin(null, { projektId: id, datum: todayIso() }, () => openProjekt(id)); });
  on('zeit', () => { m.close(); editZeit(null, { projektId: id }, () => openProjekt(id)); });
  on('angebot', () => { m.close(); openBeleg(null, { typ: 'angebot', projektId: id, kundeId: p.kundeId, betreff: p.titel }); });
  on('rechnung', () => { m.close(); openBeleg(null, { typ: 'rechnung', projektId: id, kundeId: p.kundeId, betreff: p.titel }); });
  on('abrechnen', () => { m.close(); zeitenAbrechnen(id); });
  on('aufmass', () => { m.close(); openAufmass(null, id); });
  $$('[data-bericht]', m.el).forEach(e => e.addEventListener('click', () => { m.close(); openBericht(e.dataset.bericht); }));
  $$('[data-aufmass]', m.el).forEach(e => e.addEventListener('click', () => { m.close(); openAufmass(e.dataset.aufmass); }));
  on('fotos', async () => {
    const neu = await window.api.fotosAdd(id);
    if (!neu.length) return;
    neu.forEach(f => upsert('fotos', { ...f, datum: todayIso(), mitarbeiter: 'Büro', notiz: '' }));
    m.close(); openProjekt(id);
  });
  if (fotos.length) window.api.fotosGet(fotos).then(list => {
    for (const { id: fid, src } of list) {
      const fig = $(`[data-foto="${fid}"]`, m.el);
      if (!fig) continue;
      fig.querySelector('.ph').outerHTML = src ? `<img src="${src}" alt="">` : '<div class="ph">Datei fehlt</div>';
      const f = fotos.find(x => x.id === fid);
      fig.addEventListener('click', () => window.api.fotoOpen(f));
      fig.addEventListener('contextmenu', e => {
        e.preventDefault();
        if (confirm('Foto löschen?')) { window.api.fotoDelete(f); remove('fotos', f.id); m.close(); openProjekt(id); }
      });
    }
  });
  $$('[data-beleg]', m.el).forEach(e => e.addEventListener('click', () => { m.close(); openBeleg(e.dataset.beleg); }));
  $$('[data-zeit]', m.el).forEach(e => e.addEventListener('click', () => { m.close(); editZeit(byId('zeiten', e.dataset.zeit), {}, () => openProjekt(id)); }));
  $$('[data-termin]', m.el).forEach(e => e.addEventListener('click', () => { m.close(); editTermin(byId('termine', e.dataset.termin), {}, () => openProjekt(id)); }));
}

/* =========================================================
   Termine
   ========================================================= */
function editTermin(t, preset = {}, after) {
  const isNew = !t;
  openForm({
    title: isNew ? 'Neuer Termin' : t.titel,
    fields: [
      { key: 'titel', label: 'Titel', span: 6, placeholder: 'z. B. Aufmaß, Montage, Abnahme' },
      { key: 'datum', label: 'Datum', type: 'date', span: 2 },
      { key: 'von', label: 'Von', type: 'time', span: 2 },
      { key: 'bis', label: 'Bis', type: 'time', span: 2 },
      { key: 'projektId', label: 'Projekt', type: 'select', options: () => projektOptions(), span: 4 },
      { key: 'mitarbeiter', label: 'Mitarbeiter', type: 'select', options: () => ['', ...mitarbeiterOptions()], span: 2 },
      { key: 'ort', label: 'Ort (leer = Baustelle)', span: 6 },
      { key: 'notiz', label: 'Notiz', type: 'textarea', span: 6 }
    ],
    value: t ? clone(t) : { id: uid(), datum: todayIso(), von: '08:00', bis: '', ...preset },
    onSave: obj => {
      if (!obj.titel || !obj.datum) { alert('Bitte Titel und Datum eintragen.'); return false; }
      upsert('termine', obj);
      toast('Termin gespeichert');
      if (after) setTimeout(after, 0);
    },
    onDelete: isNew ? null : () => remove('termine', t.id)
  });
}
function renderTermine() {
  actions([
    { label: 'Vorige Woche', onClick: () => { state.weekStart = addDays(state.weekStart, -7); renderTermine(); } },
    { label: 'Heute', onClick: () => { state.weekStart = mondayOf(todayIso()); renderTermine(); } },
    { label: 'Nächste Woche', onClick: () => { state.weekStart = addDays(state.weekStart, 7); renderTermine(); } },
    { label: 'Neuer Termin', primary: true, onClick: () => editTermin() }
  ]);
  const ma = state.filter.terminMa || '';
  const days = [...Array(7)].map((_, i) => addDays(state.weekStart, i));
  const kw = isoWeek(state.weekStart);
  $('#view').innerHTML = `
    <div class="toolbar"><b style="font-size:15px">KW ${kw} · ${fmtDate(days[0])} bis ${fmtDate(days[6])}</b>
      <select id="f-ma" style="margin-left:auto"><option value="">Alle Mitarbeiter</option>${mitarbeiterOptions().map(m => `<option ${m === ma ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
    <div class="week">${days.map((d, i) => {
      const list = db.termine.filter(t => t.datum === d && (!ma || t.mitarbeiter === ma)).sort((a, b) => (a.von || '').localeCompare(b.von || ''));
      return `<div class="day ${d === todayIso() ? 'today' : ''}">
        <div class="day-head"><span>${WOCHENTAGE[i]}</span><b>${d.slice(8)}.${d.slice(5, 7)}.</b></div>
        <div class="day-body">${list.map(t => {
          const p = projektById(t.projektId);
          return `<div class="appt" data-t="${t.id}"><div class="t">${esc(t.von)}${t.bis ? ' bis ' + esc(t.bis) : ''}</div>${esc(t.titel)}${p ? `<div class="muted">${esc(p.titel)}</div>` : ''}${t.mitarbeiter ? `<div class="muted">${esc(t.mitarbeiter)}</div>` : ''}</div>`;
        }).join('')}<div class="day-add" data-add="${d}">+ Termin</div></div></div>`;
    }).join('')}</div>`;
  $('#f-ma').addEventListener('change', e => { state.filter.terminMa = e.target.value; renderTermine(); });
  $$('[data-t]').forEach(e => e.addEventListener('click', () => editTermin(byId('termine', e.dataset.t))));
  $$('[data-add]').forEach(e => e.addEventListener('click', () => editTermin(null, { datum: e.dataset.add, mitarbeiter: ma })));
}
function isoWeek(iso) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

/* =========================================================
   Zeiterfassung
   ========================================================= */
function editZeit(z, preset = {}, after) {
  const isNew = !z;
  const value = z ? clone(z) : { id: uid(), datum: todayIso(), von: '07:00', bis: '16:00', pause: 30, mitarbeiter: mitarbeiterOptions()[0], ...preset };
  if (z?.rechnungId) { alert('Diese Zeit ist bereits abgerechnet und lässt sich nicht mehr ändern.'); return; }
  const m = openForm({
    title: isNew ? 'Arbeitszeit erfassen' : 'Arbeitszeit bearbeiten',
    fields: [
      { key: 'datum', label: 'Datum', type: 'date', span: 2 },
      { key: 'mitarbeiter', label: 'Mitarbeiter', type: 'select', options: mitarbeiterOptions, span: 4 },
      { key: 'von', label: 'Beginn', type: 'time', span: 2 },
      { key: 'bis', label: 'Ende', type: 'time', span: 2 },
      { key: 'pause', label: 'Pause (Minuten)', type: 'number', span: 2 },
      { key: 'projektId', label: 'Projekt', type: 'select', options: () => projektOptions(), span: 6 },
      { key: 'taetigkeit', label: 'Tätigkeit', type: 'textarea', rows: 2, span: 6 }
    ],
    value,
    onSave: obj => {
      obj.stunden = stundenAus(obj.von, obj.bis, obj.pause);
      if (!obj.stunden) { alert('Bitte Beginn und Ende prüfen.'); return false; }
      upsert('zeiten', obj);
      toast(`${qtyFmt.format(obj.stunden)} Std gespeichert`);
      if (after) setTimeout(after, 0);
    },
    onDelete: isNew ? null : () => remove('zeiten', z.id)
  });
  const info = document.createElement('div');
  info.className = 'f-6 muted';
  const upd = () => {
    const o = readFields(m.el, {});
    info.textContent = `Arbeitszeit: ${qtyFmt.format(stundenAus(o.von, o.bis, o.pause))} Stunden`;
  };
  $('.form', m.el).appendChild(info);
  m.el.addEventListener('input', upd);
  upd();
}
function renderZeiten() {
  actions([
    { label: 'CSV-Export', onClick: exportZeitenCsv },
    { label: 'Zeit erfassen', primary: true, onClick: () => editZeit() }
  ]);
  const list = zeitenGefiltert();
  const sum = list.reduce((s, z) => s + z.stunden, 0);
  const perMa = {};
  list.forEach(z => { perMa[z.mitarbeiter] = (perMa[z.mitarbeiter] || 0) + z.stunden; });
  const ma = state.filter.zeitMa || '';
  const pr = state.filter.zeitProjekt || '';
  $('#view').innerHTML = `
    <div class="toolbar">
      <input type="month" id="f-monat" value="${state.zeitMonat}" style="width:auto">
      <select id="f-ma"><option value="">Alle Mitarbeiter</option>${mitarbeiterOptions().map(m => `<option ${m === ma ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
      <select id="f-pr">${projektOptions('', 'Alle Projekte').map(o => `<option value="${o.value}" ${o.value === pr ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
    </div>
    <div class="grid kpis">
      <div class="card kpi"><div class="label">Summe Stunden</div><div class="value">${qtyFmt.format(round2(sum))}</div></div>
      ${Object.entries(perMa).map(([n, s]) => `<div class="card kpi"><div class="label">${esc(n)}</div><div class="value">${qtyFmt.format(round2(s))}</div></div>`).join('')}
    </div>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Datum</th><th>Mitarbeiter</th><th>Projekt</th><th>Zeit</th><th class="num">Pause</th><th class="num">Stunden</th><th>Tätigkeit</th><th>Status</th></tr></thead>
      <tbody>${list.map(z => `<tr class="click" data-id="${z.id}">
        <td>${WOCHENTAGE[(new Date(z.datum + 'T12:00').getDay() + 6) % 7]} ${fmtDate(z.datum)}</td><td>${esc(z.mitarbeiter)}</td>
        <td>${esc(projektById(z.projektId)?.titel || '')}</td><td>${esc(z.von)} bis ${esc(z.bis)}</td>
        <td class="num">${z.pause ? z.pause + ' min' : ''}</td><td class="num">${qtyFmt.format(z.stunden)}</td>
        <td>${esc(z.taetigkeit)}${z.quelle === 'mobil' ? ' <span class="badge info">mobil</span>' : ''}</td><td>${z.rechnungId ? badge('Abgerechnet') : badge('Offen')}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card empty">Keine Zeiten im gewählten Zeitraum.</div>`}`;
  $('#f-monat').addEventListener('change', e => { state.zeitMonat = e.target.value || todayIso().slice(0, 7); renderZeiten(); });
  $('#f-ma').addEventListener('change', e => { state.filter.zeitMa = e.target.value; renderZeiten(); });
  $('#f-pr').addEventListener('change', e => { state.filter.zeitProjekt = e.target.value; renderZeiten(); });
  bindRows(id => editZeit(byId('zeiten', id)));
}
function zeitenGefiltert() {
  const ma = state.filter.zeitMa || '';
  const pr = state.filter.zeitProjekt || '';
  return db.zeiten.filter(z => z.datum.startsWith(state.zeitMonat) && (!ma || z.mitarbeiter === ma) && (!pr || z.projektId === pr))
    .sort((a, b) => (b.datum + b.von).localeCompare(a.datum + a.von));
}
async function exportZeitenCsv() {
  const rows = [['Datum', 'Mitarbeiter', 'Projekt', 'Beginn', 'Ende', 'Pause (min)', 'Stunden', 'Tätigkeit', 'Abgerechnet']];
  zeitenGefiltert().forEach(z => rows.push([fmtDate(z.datum), z.mitarbeiter, projektById(z.projektId)?.titel || '', z.von, z.bis, z.pause, String(z.stunden).replace('.', ','), z.taetigkeit, z.rechnungId ? 'ja' : 'nein']));
  const p = await window.api.saveText(csv(rows), `zeiten-${state.zeitMonat}.csv`, 'csv');
  if (p) toast('Export gespeichert');
}
function zeitenAbrechnen(projektId) {
  const p = projektById(projektId);
  const offen = db.zeiten.filter(z => z.projektId === projektId && !z.rechnungId).sort((a, b) => a.datum.localeCompare(b.datum));
  if (!offen.length) return;
  const positionen = offen.map(z => ({
    id: uid(), art: 'Lohn',
    bezeichnung: `Arbeitszeit ${z.mitarbeiter} am ${fmtDate(z.datum)}${z.taetigkeit ? ': ' + z.taetigkeit : ''}`,
    menge: z.stunden, einheit: 'Std', preis: db.settings.stundensatz, mwst: db.settings.mwst
  }));
  openBeleg(null, { typ: 'rechnung', projektId, kundeId: p.kundeId, betreff: p.titel, positionen, zeitIds: offen.map(z => z.id) });
}

/* =========================================================
   Angebote und Rechnungen
   ========================================================= */
const ANGEBOT_STATUS = ['Entwurf', 'Versendet', 'Angenommen', 'Abgelehnt'];
const RECHNUNG_STATUS = ['Entwurf', 'Offen', 'Bezahlt', 'Storniert'];
const RECHNUNG_ARTEN = ['Rechnung', 'Abschlagsrechnung', 'Schlussrechnung', 'Gutschrift'];

function newBeleg(preset) {
  const s = db.settings;
  const typ = preset.typ;
  const k = kundeById(preset.kundeId);
  const ziel = num(k?.zahlungsziel) || s.zahlungsziel;
  return {
    id: uid(), typ, nummer: '', status: 'Entwurf', art: typ === 'rechnung' ? 'Rechnung' : '',
    datum: todayIso(), kundeId: '', projektId: '', betreff: '',
    leistungVon: '', leistungBis: '',
    gueltigBis: typ === 'angebot' ? addDays(todayIso(), s.angebotGueltig) : '',
    zahlungsziel: ziel,
    einleitung: typ === 'angebot' ? s.texte.angebotEinleitung : s.texte.rechnungEinleitung,
    schluss: typ === 'angebot' ? s.texte.angebotSchluss : s.texte.rechnungSchluss,
    kleinunternehmer: !!s.kleinunternehmer,
    positionen: [],
    ...preset
  };
}

function renderBelege(typ) {
  const isA = typ === 'angebot';
  const key = typ;
  const st = state.filter[key] || '';
  actions([
    ...(isA ? [] : [{ label: 'Mahnliste', onClick: mahnliste }, { label: 'DATEV-Export', onClick: datevDialog }, { label: 'Rechnungsausgangsbuch (CSV)', onClick: exportRechnungenCsv }]),
    { label: isA ? 'Neues Angebot' : 'Neue Rechnung', primary: true, onClick: () => openBeleg(null, { typ }) }
  ]);
  const q = state.search[key] || '';
  const statusList = isA ? [...ANGEBOT_STATUS, 'Abgelaufen'] : [...RECHNUNG_STATUS, 'Überfällig'];
  const list = db.belege.filter(b => b.typ === typ)
    .filter(b => !st || belegStatus(b) === st)
    .filter(b => matches(q, b.nummer, b.betreff, kundeName(kundeById(b.kundeId)), projektById(b.projektId)?.titel))
    .sort((a, b) => (b.datum + b.nummer).localeCompare(a.datum + a.nummer));
  const sums = list.reduce((s, b) => { const c = calc(b); s.n += c.netto; s.b += c.brutto; return s; }, { n: 0, b: 0 });
  $('#view').innerHTML = searchBar(key, isA ? 'Angebot suchen' : 'Rechnung suchen', `
    <select id="f-st"><option value="">Alle Status</option>${statusList.map(s => `<option ${s === st ? 'selected' : ''}>${s}</option>`).join('')}</select>`) + (list.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Nummer</th><th>Datum</th><th>Kunde</th><th>Betreff</th>${isA ? '<th>Gültig bis</th>' : '<th>Fällig</th>'}<th class="num">Netto</th><th class="num">Brutto</th><th>Status</th></tr></thead>
      <tbody>${list.map(b => {
        const c = calc(b);
        return `<tr class="click" data-id="${b.id}">
          <td>${esc(b.nummer || 'Entwurf')}${b.art && b.art !== 'Rechnung' ? `<br><span class="muted">${esc(b.art)}</span>` : ''}</td><td>${fmtDate(b.datum)}</td>
          <td>${esc(kundeName(kundeById(b.kundeId)))}</td><td>${esc(b.betreff)}</td>
          <td>${fmtDate(isA ? b.gueltigBis : b.faellig)}</td>
          <td class="num">${eur(c.netto)}</td><td class="num">${eur(c.brutto)}</td><td>${badge(belegStatus(b))}${b.status === 'Offen' && (b.mahnungen || []).length ? ' ' + badge(MAHNSTUFEN[b.mahnungen.length]) : ''}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><th colspan="5">Summe (${list.length})</th><th class="num">${eur(sums.n)}</th><th class="num">${eur(sums.b)}</th><th></th></tr></tfoot>
    </table></div>` : `<div class="card empty">${isA ? 'Keine Angebote gefunden.' : 'Keine Rechnungen gefunden.'}</div>`);
  bindSearch(key, () => renderBelege(typ));
  $('#f-st').addEventListener('change', e => { state.filter[key] = e.target.value; renderBelege(typ); });
  bindRows(id => openBeleg(id));
}

async function exportRechnungenCsv() {
  const rows = [['Rechnungsnummer', 'Art', 'Datum', 'Kundennummer', 'Kunde', 'Betreff', 'Netto', 'MwSt', 'Brutto', 'Status', 'Fällig', 'Bezahlt am']];
  db.belege.filter(b => b.typ === 'rechnung' && b.nummer).sort((a, b) => a.nummer.localeCompare(b.nummer)).forEach(b => {
    const c = calc(b);
    const k = kundeById(b.kundeId);
    rows.push([b.nummer, b.art, fmtDate(b.datum), k?.nummer, kundeName(k), b.betreff, fmtNum(c.netto), fmtNum(c.mwst), fmtNum(c.brutto), belegStatus(b), fmtDate(b.faellig), fmtDate(b.bezahltAm)]);
  });
  const p = await window.api.saveText(csv(rows), `rechnungsausgangsbuch-${todayIso()}.csv`, 'csv');
  if (p) toast('Export gespeichert');
}

function datevDialog() {
  const heute = todayIso();
  const vorMonat = addDays(heute.slice(0, 8) + '01', -1);
  const value = { von: vorMonat.slice(0, 8) + '01', bis: vorMonat, zahlungen: true };
  const m = openForm({
    title: 'DATEV-Export (Buchungsstapel)',
    fields: [
      { key: 'von', label: 'Von', type: 'date', span: 3 },
      { key: 'bis', label: 'Bis', type: 'date', span: 3 },
      { key: 'zahlungen', label: 'Zahlungseingänge mitbuchen (Bank an Debitor)', type: 'checkbox' }
    ],
    value,
    onSave: obj => {
      if (!obj.von || !obj.bis || obj.von > obj.bis) { alert('Bitte einen gültigen Zeitraum wählen.'); return false; }
      if (obj.von.slice(0, 4) !== obj.bis.slice(0, 4)) { alert('DATEV erwartet einen Zeitraum innerhalb eines Jahres.'); return false; }
      const { text, anzahl } = datevExport(db, obj.von, obj.bis, obj.zahlungen);
      if (!anzahl) { alert('Im gewählten Zeitraum gibt es keine Buchungen.'); return false; }
      window.api.saveText(text, `EXTF_Buchungsstapel_${obj.von}_${obj.bis}.csv`, 'csv', 'cp1252')
        .then(p => { if (p) toast(`${anzahl} Buchungen exportiert`); });
    }
  });
  $('[data-save]', m.el).textContent = 'Exportieren';
  const info = document.createElement('div');
  info.className = 'f-6 muted';
  info.style.fontSize = '12px';
  const d = db.settings.datev;
  info.innerHTML = `Kontenrahmen ${esc(d.kontenrahmen)}, Berater ${esc(d.beraterNr || 'fehlt')}, Mandant ${esc(d.mandantNr || 'fehlt')}. Konten stellst du unter Einstellungen ein. Die Datei liest dein Steuerbüro in DATEV Rechnungswesen über "Buchungsstapel importieren" ein.`;
  $('.form', m.el).appendChild(info);
}

function openBeleg(id, preset) {
  let b = id ? clone(byId('belege', id)) : newBeleg(preset);
  if (!b) return;
  const isA = b.typ === 'angebot';
  const locked = !isA && b.status !== 'Entwurf';
  const dis = locked ? 'disabled' : '';
  const s = db.settings;
  const titel = isA ? (b.nummer ? `Angebot ${b.nummer}` : 'Neues Angebot') : (b.nummer ? `${b.art || 'Rechnung'} ${b.nummer}` : 'Neue Rechnung');

  const body = `
    ${locked ? `<div class="card" style="background:#fff8ec;border-color:#f3d9a8;margin-bottom:14px">Diese Rechnung ist festgeschrieben und lässt sich nicht mehr ändern. Bei Fehlern storniere sie und erstelle eine neue Rechnung.</div>` : ''}
    <div class="form">
      <div class="f-3"><label>Kunde</label><div style="display:flex;gap:6px"><select data-k="kundeId" ${dis}></select>${locked ? '' : '<button class="small" data-a="neukunde" title="Neuen Kunden anlegen">Neu</button>'}</div></div>
      <div class="f-3"><label>Projekt</label><select data-k="projektId" ${dis}></select></div>
      ${!isA ? `<div class="f-2"><label>Rechnungsart</label><select data-k="art" ${dis}>${RECHNUNG_ARTEN.map(a => `<option ${a === b.art ? 'selected' : ''}>${a}</option>`).join('')}</select></div>` : ''}
      <div class="f-4"><label>Betreff</label><input data-k="betreff" value="${esc(b.betreff)}" ${dis}></div>
      <div class="f-2"><label>${isA ? 'Angebotsdatum' : 'Rechnungsdatum'}</label><input type="date" data-k="datum" value="${esc(b.datum)}" ${dis}></div>
      ${isA ? `<div class="f-2"><label>Gültig bis</label><input type="date" data-k="gueltigBis" value="${esc(b.gueltigBis)}"></div>`
          : `<div class="f-2"><label>Leistung von</label><input type="date" data-k="leistungVon" value="${esc(b.leistungVon)}" ${dis}></div>
             <div class="f-2"><label>Leistung bis</label><input type="date" data-k="leistungBis" value="${esc(b.leistungBis)}" ${dis}></div>
             <div class="f-2"><label>Zahlungsziel (Tage)</label><input data-k="zahlungsziel" data-num="1" value="${esc(b.zahlungsziel)}" ${dis}></div>`}
      <div class="f-2"><label>Status</label><input value="${esc(belegStatus(b))}" disabled></div>
      <div class="f-6"><label>Einleitungstext</label><textarea data-k="einleitung" rows="3" ${dis}>${esc(b.einleitung)}</textarea></div>
    </div>
    <div class="section-title">Positionen</div>
    <div class="table-wrap"><table class="pos-table">
      <thead><tr><th class="c-nr">Pos</th><th>Bezeichnung</th><th class="c-art">Art</th><th class="c-menge num">Menge</th><th class="c-einheit">Einheit</th><th class="c-preis num">Einzelpreis</th><th class="c-mwst num">MwSt.</th><th class="c-sum num">Gesamt</th><th class="c-del"></th></tr></thead>
      <tbody id="pos-body"></tbody>
    </table></div>
    ${locked ? '' : `<div class="toolbar" style="margin-top:10px">
      <div class="pick"><input id="artikel-such" placeholder="Artikel aus Katalog suchen (Nummer oder Bezeichnung)" autocomplete="off"><div class="pick-liste" id="artikel-liste" hidden></div></div>
      <button data-a="addpos">Freie Position</button>
      <button data-a="addtext">Textzeile / Titel</button>
    </div>`}
    <div class="totals" id="totals"></div>
    <div class="form" style="margin-top:14px">
      <div class="f-6"><label>Schlusstext ${isA ? '' : '({FAELLIG} wird durch das Fälligkeitsdatum ersetzt)'}</label><textarea data-k="schluss" rows="4" ${dis}>${esc(b.schluss)}</textarea></div>
      <div class="f-6 check"><input type="checkbox" id="ku" data-k="kleinunternehmer" ${b.kleinunternehmer ? 'checked' : ''} ${dis}><label for="ku" style="margin:0">Kleinunternehmer nach § 19 UStG (ohne Umsatzsteuer)</label></div>
    </div>`;

  const footLeft = [];
  if (isA && id) footLeft.push('<button class="danger" data-a="del">Löschen</button>');
  if (!isA && b.status === 'Entwurf' && id) footLeft.push('<button class="danger" data-a="del">Entwurf löschen</button>');
  if (isA && id) footLeft.push('<button data-a="copy">Kopieren</button>');
  if (isA && id && b.status !== 'Abgelehnt') footLeft.push('<button data-a="torechnung">In Rechnung umwandeln</button>');
  const stufe = naechsteMahnstufe(b);
  if (!isA && b.status === 'Offen' && stufe) footLeft.push(`<button data-a="mahnen">${MAHNSTUFEN[stufe]} erstellen</button>`);
  if (!isA && (b.mahnungen || []).length) footLeft.push('<button data-a="mahnverlauf">Mahnverlauf</button>');
  if (!isA && b.nummer && b.status !== 'Entwurf') footLeft.push(`<button data-a="erechnung">${E_RECHNUNG_NAME[eRechnungFormat(kundeById(b.kundeId))]}</button>`);
  if (!isA && ['Offen', 'Bezahlt'].includes(b.status)) footLeft.push('<button class="danger" data-a="storno">Stornieren</button>');

  const statusSel = isA
    ? `<select data-a="status" style="width:auto">${ANGEBOT_STATUS.map(x => `<option ${x === b.status ? 'selected' : ''}>${x}</option>`).join('')}</select>`
    : '';
  const foot = `<div style="display:flex;gap:8px;flex-wrap:wrap">${footLeft.join('')}</div>
    <div class="right">
      ${statusSel}
      <button data-a="print">Drucken</button>
      <button data-a="pdf">PDF</button>
      ${!isA && b.status === 'Entwurf' ? '<button data-a="final">Festschreiben</button>' : ''}
      ${!isA && b.status === 'Offen' ? '<button class="primary" data-a="bezahlt">Als bezahlt markieren</button>' : ''}
      ${locked ? '' : '<button class="primary" data-a="save">Speichern</button>'}
    </div>`;

  const m = modal({ title: titel, body, foot, wide: true });
  const el = m.el;
  let dirty = false;

  /* Kunden und Projekte */
  const selK = $('[data-k="kundeId"]', el);
  const selP = $('[data-k="projektId"]', el);
  const fillKunden = () => { selK.innerHTML = kundenOptions('(bitte wählen)').map(o => `<option value="${o.value}" ${o.value === b.kundeId ? 'selected' : ''}>${esc(o.label)}</option>`).join(''); };
  const fillProjekte = () => { selP.innerHTML = projektOptions(b.kundeId).map(o => `<option value="${o.value}" ${o.value === b.projektId ? 'selected' : ''}>${esc(o.label)}</option>`).join(''); };
  fillKunden(); fillProjekte();
  selK.addEventListener('change', () => {
    b.kundeId = selK.value;
    const k = kundeById(b.kundeId);
    if (k?.zahlungsziel && !locked && !isA) { b.zahlungsziel = num(k.zahlungsziel); const z = $('[data-k="zahlungsziel"]', el); if (z) z.value = b.zahlungsziel; }
    if (b.projektId && projektById(b.projektId)?.kundeId !== b.kundeId) b.projektId = '';
    fillProjekte();
  });
  selP.addEventListener('change', () => {
    b.projektId = selP.value;
    const p = projektById(b.projektId);
    if (p && !b.betreff) { b.betreff = p.titel; $('[data-k="betreff"]', el).value = p.titel; }
  });
  const nk = $('[data-a="neukunde"]', el);
  if (nk) nk.addEventListener('click', () => editKunde(null, k => { b.kundeId = k.id; fillKunden(); fillProjekte(); }));

  /* Kopffelder */
  $$('[data-k]', el).forEach(inp => {
    if (inp === selK || inp === selP) return;
    const ev = inp.tagName === 'SELECT' || inp.type === 'checkbox' || inp.type === 'date' ? 'change' : 'input';
    inp.addEventListener(ev, () => {
      dirty = true;
      const k = inp.dataset.k;
      b[k] = inp.type === 'checkbox' ? inp.checked : inp.dataset.num ? num(inp.value) : inp.value;
      if (k === 'kleinunternehmer') renderTotals();
    });
  });

  /* Positionen */
  const tbody = $('#pos-body', el);
  function posRow(p, i) {
    if (p.art === 'Text') {
      return `<tr data-i="${i}"><td class="c-nr"></td><td colspan="7"><input data-f="bezeichnung" value="${esc(p.bezeichnung)}" placeholder="Titel oder Hinweistext" style="font-weight:600" ${dis}></td>
        <td class="c-del">${locked ? '' : `<button class="small" data-mv="-1" title="nach oben">↑</button><button class="small danger" data-rm title="entfernen">×</button>`}</td></tr>`;
    }
    const nr = b.positionen.slice(0, i + 1).filter(x => x.art !== 'Text').length;
    return `<tr data-i="${i}">
      <td class="c-nr">${nr}</td>
      <td><textarea data-f="bezeichnung" rows="${Math.min(5, Math.max(1, String(p.bezeichnung || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 48)), 0)))}" style="min-height:32px" ${dis}>${esc(p.bezeichnung)}</textarea></td>
      <td class="c-art"><select data-f="art" ${dis}>${['Lohn', 'Material', 'Sonstiges'].map(a => `<option ${a === p.art ? 'selected' : ''}>${a}</option>`).join('')}</select></td>
      <td class="c-menge"><input data-f="menge" data-num="1" value="${esc(qtyIn.format(num(p.menge)))}" style="text-align:right" ${dis}></td>
      <td class="c-einheit"><input data-f="einheit" value="${esc(p.einheit)}" ${dis}></td>
      <td class="c-preis"><input data-f="preis" data-num="1" value="${esc(fmtNum(p.preis))}" style="text-align:right" ${dis}></td>
      <td class="c-mwst"><select data-f="mwst" ${dis}>${[19, 7, 0].map(r => `<option value="${r}" ${num(p.mwst) === r ? 'selected' : ''}>${r} %</option>`).join('')}</select></td>
      <td class="c-sum num" data-sum>${eur(num(p.menge) * num(p.preis))}</td>
      <td class="c-del">${locked ? '' : `<button class="small" data-mv="-1" title="nach oben">↑</button><button class="small danger" data-rm title="entfernen">×</button>`}</td>
    </tr>`;
  }
  function renderPos() {
    tbody.innerHTML = b.positionen.length ? b.positionen.map(posRow).join('') : `<tr><td colspan="9" class="empty">Noch keine Positionen. Füge Artikel aus dem Katalog oder freie Positionen hinzu.</td></tr>`;
    renderTotals();
  }
  function renderTotals() {
    const c = calc(b);
    $('#totals', el).innerHTML = `
      <div><span>Summe netto</span><span>${eur(c.netto)}</span></div>
      ${c.steuern.map(x => `<div><span>zzgl. ${x.rate} % MwSt. auf ${eur(x.basis)}</span><span>${eur(x.betrag)}</span></div>`).join('')}
      <div class="grand"><span>Gesamtbetrag</span><span>${eur(c.brutto)}</span></div>
      ${c.lohnBrutto ? `<div class="muted"><span>davon Lohnanteil brutto (§ 35a EStG)</span><span>${eur(c.lohnBrutto)}</span></div>` : ''}`;
  }
  tbody.addEventListener('input', e => {
    const f = e.target.dataset.f;
    if (!f) return;
    const tr = e.target.closest('tr');
    const p = b.positionen[tr.dataset.i];
    p[f] = e.target.dataset.num ? num(e.target.value) : (f === 'mwst' ? num(e.target.value) : e.target.value);
    dirty = true;
    const sumCell = $('[data-sum]', tr);
    if (sumCell) sumCell.textContent = eur(num(p.menge) * num(p.preis));
    renderTotals();
  });
  tbody.addEventListener('change', e => {
    const f = e.target.dataset.f;
    if (!f) return;
    const p = b.positionen[e.target.closest('tr').dataset.i];
    if (f === 'mwst' || f === 'art') { p[f] = f === 'mwst' ? num(e.target.value) : e.target.value; dirty = true; renderTotals(); }
    if (e.target.dataset.num) e.target.value = f === 'preis' ? fmtNum(p[f]) : qtyIn.format(num(p[f]));
  });
  tbody.addEventListener('click', e => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const i = Number(tr.dataset.i);
    if (e.target.hasAttribute('data-rm')) { b.positionen.splice(i, 1); dirty = true; renderPos(); }
    if (e.target.dataset.mv && i > 0) { const [x] = b.positionen.splice(i, 1); b.positionen.splice(i - 1, 0, x); dirty = true; renderPos(); }
  });
  const such = $('#artikel-such', el);
  if (such) artikelSuche(such, $('#artikel-liste', el), a => {
    b.positionen.push({ id: uid(), art: a.typ, bezeichnung: a.bezeichnung + (a.beschreibung ? '\n' + a.beschreibung : ''), menge: 1, einheit: a.einheit, preis: a.preis, mwst: a.mwst, artikelId: a.id });
    dirty = true;
    renderPos();
  });
  const on = (a, fn) => { const x = $(`[data-a="${a}"]`, el); if (x) x.addEventListener('click', fn); };
  on('addpos', () => { b.positionen.push({ id: uid(), art: 'Lohn', bezeichnung: '', menge: 1, einheit: 'Std', preis: 0, mwst: s.mwst }); dirty = true; renderPos(); $$('textarea[data-f]', tbody).pop()?.focus(); });
  on('addtext', () => { b.positionen.push({ id: uid(), art: 'Text', bezeichnung: '' }); dirty = true; renderPos(); $$('input[data-f]', tbody).pop()?.focus(); });
  renderPos();

  /* Speichern und Aktionen */
  function validate() {
    if (!b.kundeId) { alert('Bitte einen Kunden wählen.'); return false; }
    if (!b.positionen.some(p => p.art !== 'Text')) { alert('Bitte mindestens eine Position eintragen.'); return false; }
    return true;
  }
  function store() {
    if (!locked && !validate()) return false;
    if (!b.nummer && isA) b.nummer = nextNumber('angebot', b.datum);
    if (!isA) b.faellig = addDays(b.datum, num(b.zahlungsziel));
    if (b.berichtId) { const r = byId('berichte', b.berichtId); if (r) { r.rechnungId = b.id; upsert('berichte', r); } delete b.berichtId; }
    if (b.aufmassId) { const am = byId('aufmasse', b.aufmassId); if (am) { am.angebotId = b.id; upsert('aufmasse', am); } delete b.aufmassId; }
    if (b.zeitIds) {
      db.zeiten.forEach(z => { if (b.zeitIds.includes(z.id)) { z.rechnungId = b.id; touch(z); } });
      delete b.zeitIds;
    }
    upsert('belege', b);
    dirty = false;
    return true;
  }
  const closeAndRender = () => { m.close(); render(); };
  on('save', () => { if (store()) { toast('Gespeichert'); closeAndRender(); } });
  on('pdf', async () => {
    if (!locked && !store()) return;
    const html = belegHtml(b, 'pdf');
    const p = await window.api.savePdf(html, pdfName(b));
    if (p) toast('PDF gespeichert');
    if (isA && b.status === 'Entwurf' && confirm('Angebot als versendet markieren?')) { b.status = 'Versendet'; upsert('belege', b); closeAndRender(); openBeleg(b.id); }
  });
  on('print', async () => {
    if (!locked && !store()) return;
    await window.api.print(belegHtml(b, 'print'));
  });
  on('final', () => {
    if (!store()) return;
    if (!confirm('Rechnung festschreiben? Danach erhält sie eine fortlaufende Nummer und lässt sich nicht mehr ändern.')) return;
    b.nummer = nextNumber('rechnung', b.datum);
    b.status = 'Offen';
    b.faellig = addDays(b.datum, num(b.zahlungsziel));
    b.festgeschriebenAm = new Date().toISOString();
    upsert('belege', b);
    if (b.projektId) {
      const p = projektById(b.projektId);
      if (p && b.art !== 'Abschlagsrechnung') { p.status = 'Abgerechnet'; upsert('projekte', p); }
    }
    toast(`Rechnung ${b.nummer} festgeschrieben`);
    m.close(); render(); openBeleg(b.id);
  });
  on('bezahlt', () => {
    const d = prompt('Zahlungseingang am (TT.MM.JJJJ):', fmtDate(todayIso()));
    if (!d) return;
    const [dd, mm, yy] = d.split('.');
    b.bezahltAm = yy && mm && dd ? `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}` : todayIso();
    b.status = 'Bezahlt';
    upsert('belege', b);
    toast('Als bezahlt markiert');
    closeAndRender();
  });
  on('storno', () => {
    if (!confirm('Rechnung stornieren? Es entsteht eine Stornorechnung mit negativen Beträgen.')) return;
    b.status = 'Storniert';
    upsert('belege', b);
    const st = newBeleg({ typ: 'rechnung', kundeId: b.kundeId, projektId: b.projektId });
    Object.assign(st, {
      art: 'Gutschrift', betreff: `Storno zu Rechnung ${b.nummer}`, datum: todayIso(),
      einleitung: `Hiermit stornieren wir die Rechnung ${b.nummer} vom ${fmtDate(b.datum)}.`, schluss: '',
      kleinunternehmer: b.kleinunternehmer, stornoVon: b.id,
      positionen: b.positionen.map(p => ({ ...p, id: uid(), menge: p.art === 'Text' ? p.menge : -num(p.menge) }))
    });
    st.nummer = nextNumber('rechnung', st.datum);
    st.status = 'Storniert';
    st.faellig = st.datum;
    upsert('belege', st);
    db.zeiten.forEach(z => { if (z.rechnungId === b.id) { z.rechnungId = ''; touch(z); } });
    persist();
    toast('Storniert');
    m.close(); render(); openBeleg(st.id);
  });
  on('mahnen', () => { m.close(); mahnen(b.id); });
  on('mahnverlauf', () => {
    alert((b.mahnungen || []).map(x => `${MAHNSTUFEN[x.stufe]} vom ${fmtDate(x.datum)}, Frist ${fmtDate(x.frist)}${num(x.gebuehr) ? ', Gebühr ' + eur(x.gebuehr) : ''}`).join('\n'));
  });
  const eCtx = () => ({ kunde: kundeById(b.kundeId), settings: db.settings, original: b.stornoVon ? byId('belege', b.stornoVon) : null });
  const ePruefen = () => {
    const fehlt = pruefeERechnung(b, eCtx());
    if (fehlt.length) { alert('Für die E-Rechnung fehlen noch Angaben:\n\n' + fehlt.map(x => '• ' + x).join('\n')); return false; }
    return true;
  };
  on('erechnung', async () => {
    if (!ePruefen()) return;
    const format = eRechnungFormat(kundeById(b.kundeId));
    if (format === 'xrechnung') {
      const p = await window.api.saveXRechnung(erzeugeCII(b, eCtx(), 'xrechnung'), pdfName(b).replace(/\.pdf$/, '_XRechnung.xml'));
      if (p) toast('XRechnung gespeichert');
      return;
    }
    const p = await window.api.saveZugferd({
      html: belegHtml(b, 'pdf'), xml: erzeugeCII(b, eCtx(), 'zugferd'),
      fileName: pdfName(b).replace(/\.pdf$/, '_ZUGFeRD.pdf'),
      title: `${b.art || 'Rechnung'} ${b.nummer}`, author: db.settings.firma
    });
    if (p) toast('ZUGFeRD-PDF gespeichert');
  });
  on('del', () => {
    if (!confirm('Beleg löschen?')) return;
    remove('belege', b.id);
    closeAndRender();
  });
  on('copy', () => {
    const c = clone(b);
    Object.assign(c, { id: uid(), nummer: '', status: 'Entwurf', datum: todayIso(), gueltigBis: addDays(todayIso(), s.angebotGueltig) });
    m.close();
    openBeleg(null, c);
  });
  on('torechnung', () => {
    if (dirty && !store()) return;
    const r = newBeleg({ typ: 'rechnung', kundeId: b.kundeId, projektId: b.projektId });
    Object.assign(r, {
      betreff: b.betreff, angebotId: b.id, kleinunternehmer: b.kleinunternehmer,
      einleitung: s.texte.rechnungEinleitung + `\nGrundlage ist unser Angebot ${b.nummer} vom ${fmtDate(b.datum)}.`,
      positionen: clone(b.positionen).map(p => ({ ...p, id: uid() }))
    });
    if (b.status !== 'Angenommen') { b.status = 'Angenommen'; upsert('belege', b); }
    m.close();
    render();
    openBeleg(null, r);
  });
  const ss = $('[data-a="status"]', el);
  if (ss) ss.addEventListener('change', () => { b.status = ss.value; if (b.nummer) { upsert('belege', b); toast('Status geändert'); } });
}

/* E-Rechnung: Format aus den Einstellungen. Behörden (Kunde mit Leitweg-ID) bekommen immer XRechnung. */
function eRechnungFormat(kunde) {
  if (kunde && String(kunde.leitwegId || '').trim()) return 'xrechnung';
  return db.settings.eRechnungFormat === 'xrechnung' ? 'xrechnung' : 'zugferd';
}
const E_RECHNUNG_NAME = { xrechnung: 'XRechnung', zugferd: 'ZUGFeRD-PDF' };

function pdfName(b) {
  const k = kundeById(b.kundeId);
  const base = `${b.typ === 'angebot' ? 'Angebot' : (b.art || 'Rechnung')}_${b.nummer || 'Entwurf'}_${kundeName(k)}`;
  return base.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') + '.pdf';
}

/* =========================================================
   PDF-Vorlage (DIN 5008 angelehnt)
   ========================================================= */
function belegHtml(b, mode, variant) {
  const s = db.settings;
  const k = kundeById(b.kundeId);
  const p = projektById(b.projektId);
  const c = calc(b);
  const isA = b.typ === 'angebot';
  const mahnung = variant && variant.stufe ? variant : null;
  const erinnerung = !!mahnung;
  const titel = mahnung ? MAHNSTUFEN[mahnung.stufe] : isA ? 'Angebot' : (b.art || 'Rechnung');
  const absender = [s.firma, s.strasse, [s.plz, s.ort].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const info = [
    [isA ? 'Angebotsnummer' : 'Rechnungsnummer', b.nummer || 'Entwurf'],
    [isA ? 'Angebotsdatum' : 'Rechnungsdatum', fmtDate(b.datum)],
    ...(mahnung ? [['Datum', fmtDate(mahnung.datum)], ['Zahlbar bis', fmtDate(mahnung.frist)]] : []),
    ['Kundennummer', k?.nummer],
    ...(p ? [['Projekt', p.nummer]] : []),
    ...(!isA && (b.leistungVon || b.leistungBis) ? [['Leistungszeitraum', [fmtDate(b.leistungVon), fmtDate(b.leistungBis)].filter(Boolean).join(' bis ')]] : []),
    ...(!isA && !b.leistungVon && !b.leistungBis ? [['Leistungsdatum', fmtDate(b.datum)]] : []),
    ...(isA && b.gueltigBis ? [['Gültig bis', fmtDate(b.gueltigBis)]] : []),
    ...(!isA ? [['Steuernummer', s.steuernummer], ['USt-IdNr.', s.ustid]] : []),
    ...(k?.ustid ? [['Ihre USt-IdNr.', k.ustid]] : [])
  ].filter(r => r[1]);
  const baustelle = p?.baustelle ? `<div class="bs">Baustelle: ${esc(p.baustelle)}</div>` : '';
  let posNr = 0;
  const rows = b.positionen.map(x => {
    if (x.art === 'Text') return `<tr class="txt"><td></td><td colspan="5"><b>${esc(x.bezeichnung)}</b></td></tr>`;
    posNr++;
    const [first, ...rest] = String(x.bezeichnung || '').split('\n');
    return `<tr><td>${posNr}</td><td>${esc(first)}${rest.length ? `<div class="lt">${nl2br(rest.join('\n'))}</div>` : ''}</td>
      <td class="r">${qtyFmt.format(num(x.menge))}</td><td>${esc(x.einheit)}</td><td class="r">${fmtNum(x.preis)}</td><td class="r">${fmtNum(num(x.menge) * num(x.preis))}</td></tr>`;
  }).join('');
  const schluss = (b.schluss || '').replace('{FAELLIG}', fmtDate(b.faellig || addDays(b.datum, num(b.zahlungsziel))));
  const mahnStand = mahnung ? mahnSumme({ ...b, mahnungen: (b.mahnungen || []).filter(x => x.stufe < mahnung.stufe) }, mahnung.gebuehr) : null;
  const erinnerungText = mahnung ? String(db.settings.mahnung['text' + mahnung.stufe] || '')
    .replaceAll('{NUMMER}', b.nummer).replaceAll('{DATUM}', fmtDate(b.datum)).replaceAll('{BETRAG}', eur(c.brutto))
    .replaceAll('{FAELLIG}', fmtDate(b.faellig)).replaceAll('{FRIST}', fmtDate(mahnung.frist)) : '';
  const mahnTabelle = mahnung ? `<table class="pos" style="width:110mm;margin-top:4mm"><tbody>
      <tr><td>Rechnung ${esc(b.nummer)} vom ${fmtDate(b.datum)}, fällig am ${fmtDate(b.faellig)}</td><td class="r">${eur(mahnStand.offen)}</td></tr>
      ${mahnStand.gebuehren ? `<tr><td>Mahngebühren</td><td class="r">${eur(mahnStand.gebuehren)}</td></tr>` : ''}
      <tr><td><b>Offener Gesamtbetrag</b></td><td class="r"><b>${eur(mahnStand.gesamt)}</b></td></tr></tbody></table>` : '';
  const footerCols = `
    <div><b>${esc(s.firma)}</b><br>${esc(s.inhaber)}${s.inhaber ? '<br>' : ''}${esc(s.strasse)}<br>${esc([s.plz, s.ort].filter(Boolean).join(' '))}</div>
    <div>${s.telefon ? 'Tel. ' + esc(s.telefon) + '<br>' : ''}${s.email ? esc(s.email) + '<br>' : ''}${esc(s.web)}</div>
    <div>${s.steuernummer ? 'St.-Nr. ' + esc(s.steuernummer) + '<br>' : ''}${s.ustid ? 'USt-IdNr. ' + esc(s.ustid) : ''}</div>
    <div>${esc(s.bank)}${s.bank ? '<br>' : ''}${s.iban ? 'IBAN ' + esc(s.iban) + '<br>' : ''}${s.bic ? 'BIC ' + esc(s.bic) : ''}</div>`;

  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(titel)} ${esc(b.nummer)}</title><style>
    @page { size: A4; margin: 10mm 0 14mm 0; }
    * { box-sizing: border-box; }
    body { margin: 0; font: 9.5pt/1.4 "Segoe UI", Arial, sans-serif; color: #1d2433; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { padding: 2mm 18mm 30mm 25mm; position: relative; min-height: 272mm; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; height: 33mm; }
    .logo { max-height: 22mm; max-width: 70mm; }
    .firm { text-align: right; font-size: 9pt; color: #555; }
    .firm b { font-size: 12pt; color: #1d2433; }
    .top { display: flex; justify-content: space-between; height: 55mm; }
    .addr { width: 85mm; padding-top: 5mm; }
    .sender { font-size: 7pt; color: #777; border-bottom: 0.5pt solid #999; padding-bottom: 1mm; margin-bottom: 3mm; white-space: nowrap; overflow: hidden; }
    .info { width: 72mm; font-size: 8.5pt; padding-top: 5mm; }
    .info td { padding: 0.6mm 0; vertical-align: top; } .info td:first-child { color: #666; padding-right: 4mm; white-space: nowrap; }
    h1 { font-size: 15pt; margin: 0 0 1mm; }
    .betreff { font-weight: 600; margin-bottom: 1mm; }
    .bs { color: #555; margin-bottom: 4mm; }
    .text { margin: 4mm 0; white-space: normal; }
    table.pos { width: 100%; border-collapse: collapse; margin-top: 3mm; }
    table.pos th { text-align: left; font-size: 8pt; border-bottom: 1pt solid #1d2433; padding: 1.5mm 1.5mm; background: #f2f3f5; }
    table.pos td { padding: 1.8mm 1.5mm; border-bottom: 0.4pt solid #ddd; vertical-align: top; }
    table.pos tr { page-break-inside: avoid; }
    table.pos .r { text-align: right; white-space: nowrap; }
    table.pos th.r { text-align: right; }
    table.pos tr.txt td { padding-top: 4mm; border-bottom: none; }
    .lt { color: #555; font-size: 8.5pt; margin-top: 0.8mm; }
    .sum { width: 80mm; margin-left: auto; margin-top: 3mm; page-break-inside: avoid; }
    .sum div { display: flex; justify-content: space-between; padding: 0.8mm 0; }
    .sum .g { border-top: 1.2pt solid #1d2433; font-weight: 700; font-size: 11pt; margin-top: 1mm; padding-top: 1.5mm; }
    .hint { font-size: 8.5pt; color: #444; margin-top: 4mm; page-break-inside: avoid; }
    .foot { position: absolute; left: 25mm; right: 18mm; bottom: 10mm; display: flex; justify-content: space-between; gap: 4mm; font-size: 7pt; color: #666; border-top: 0.5pt solid #bbb; padding-top: 2mm; }
    .foot div { flex: 1; }
  </style></head><body><div class="page">
    <div class="head">
      <div>${s.logo ? `<img class="logo" src="${s.logo}">` : ''}</div>
      <div class="firm"><b>${esc(s.firma)}</b><br>${esc(s.strasse)}<br>${esc([s.plz, s.ort].filter(Boolean).join(' '))}<br>${esc(s.telefon)}<br>${esc(s.email)}</div>
    </div>
    <div class="top">
      <div class="addr"><div class="sender">${esc(absender)}</div>${kundeAdresse(k).map(esc).join('<br>')}</div>
      <div class="info"><table>${info.map(([a, v]) => `<tr><td>${esc(a)}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>
    </div>
    <h1>${esc(titel)}${b.nummer ? ' ' + esc(b.nummer) : ''}</h1>
    ${b.betreff ? `<div class="betreff">${esc(b.betreff)}</div>` : ''}
    ${baustelle}
    ${erinnerung ? `<div class="text">${nl2br(erinnerungText)}</div>${mahnTabelle}` : `
    <div class="text">${nl2br(b.einleitung)}</div>
    <table class="pos"><thead><tr><th style="width:9mm">Pos</th><th>Bezeichnung</th><th class="r" style="width:16mm">Menge</th><th style="width:16mm">Einheit</th><th class="r" style="width:23mm">Einzelpreis €</th><th class="r" style="width:25mm">Gesamt €</th></tr></thead>
      <tbody>${rows}</tbody></table>
    <div class="sum">
      <div><span>Summe netto</span><span>${eur(c.netto)}</span></div>
      ${c.steuern.map(x => `<div><span>zzgl. ${x.rate} % USt.</span><span>${eur(x.betrag)}</span></div>`).join('')}
      <div class="g"><span>${isA ? 'Angebotssumme' : 'Rechnungsbetrag'}</span><span>${eur(c.brutto)}</span></div>
    </div>
    ${b.kleinunternehmer ? '<div class="hint">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.</div>' : ''}
    ${c.lohnBrutto && k?.typ === 'Privat' ? `<div class="hint">In ${isA ? 'diesem Angebot' : 'dieser Rechnung'} sind Arbeits-, Fahrt- und Maschinenkosten nach § 35a EStG in Höhe von ${eur(c.lohnBrutto)} (brutto) enthalten.</div>` : ''}
    ${!isA && k?.typ === 'Privat' ? '<div class="hint">Sie sind gesetzlich verpflichtet, diese Rechnung zwei Jahre aufzubewahren (§ 14b UStG).</div>' : ''}
    <div class="text">${nl2br(schluss)}</div>`}
    <div class="foot">${footerCols}</div>
  </div></body></html>`;
}

/* =========================================================
   Mahnwesen
   ========================================================= */
async function mahnen(id) {
  const b = byId('belege', id);
  const stufe = naechsteMahnstufe(b);
  if (!stufe) { alert('Alle drei Mahnstufen sind bereits verschickt.'); return; }
  const mw = db.settings.mahnung;
  const m = { stufe, datum: todayIso(), frist: addDays(todayIso(), num(mw.frist) || 7), gebuehr: num(mw['gebuehr' + stufe]) };
  const p = await window.api.savePdf(belegHtml(b, 'pdf', m), `${MAHNSTUFEN[stufe].replace(/\s/g, '_')}_${b.nummer}.pdf`);
  if (!p) return;
  b.mahnungen = [...(b.mahnungen || []), m];
  upsert('belege', b);
  toast(`${MAHNSTUFEN[stufe]} gespeichert`);
  render();
}

function mahnliste() {
  const heute = todayIso();
  const liste = db.belege.filter(b => b.typ === 'rechnung' && b.status === 'Offen' && b.faellig && b.faellig < heute)
    .map(b => {
      const letzte = (b.mahnungen || []).at(-1);
      const stufe = naechsteMahnstufe(b);
      // Neue Stufe erst, wenn die Frist der letzten abgelaufen ist
      const faellig = !letzte || letzte.frist < heute;
      return { b, letzte, stufe, faellig };
    })
    .sort((x, y) => x.b.faellig.localeCompare(y.b.faellig));
  const body = liste.length ? `<div class="table-wrap"><table><thead><tr><th>Rechnung</th><th>Kunde</th><th>Fällig seit</th><th class="num">Offen</th><th>Letzte Stufe</th><th></th></tr></thead><tbody>
    ${liste.map(({ b, letzte, stufe, faellig }) => `<tr><td>${esc(b.nummer)}</td><td>${esc(kundeName(kundeById(b.kundeId)))}</td>
      <td>${fmtDate(b.faellig)}<br><span class="muted">${Math.round((new Date(heute) - new Date(b.faellig)) / 864e5)} Tage</span></td>
      <td class="num">${eur(mahnSumme(b).gesamt)}</td>
      <td>${letzte ? `${esc(MAHNSTUFEN[letzte.stufe])}<br><span class="muted">Frist ${fmtDate(letzte.frist)}</span>` : '<span class="muted">noch keine</span>'}</td>
      <td>${!stufe ? '<span class="muted">Inkasso oder Mahnbescheid prüfen</span>' : faellig ? `<button class="small primary" data-mahn="${b.id}">${esc(MAHNSTUFEN[stufe])}</button>` : '<span class="muted">Frist läuft</span>'}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Keine überfälligen Rechnungen.</div>';
  const m = modal({ title: 'Mahnliste', body, wide: true });
  $$('[data-mahn]', m.el).forEach(btn => btn.addEventListener('click', async () => { await mahnen(btn.dataset.mahn); m.close(); mahnliste(); }));
}

/* =========================================================
   Artikelsuche (auch für große Datanorm-Kataloge)
   ========================================================= */
function artikelSuche(input, liste, onPick) {
  let treffer = [];
  let aktiv = 0;
  const zeigen = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { liste.hidden = true; return; }
    const worte = q.split(/\s+/);
    treffer = [];
    for (const a of db.artikel) {
      const t = (a.nummer + ' ' + a.bezeichnung).toLowerCase();
      if (worte.every(w => t.includes(w))) { treffer.push(a); if (treffer.length >= 30) break; }
    }
    aktiv = 0;
    liste.innerHTML = treffer.length ? treffer.map((a, i) => `<div class="pick-item ${i === 0 ? 'on' : ''}" data-i="${i}"><span><b>${esc(a.nummer)}</b> ${esc(a.bezeichnung)}</span><span class="muted">${eur(a.preis)} / ${esc(a.einheit)}</span></div>`).join('') : '<div class="pick-item muted">Kein Artikel gefunden</div>';
    liste.hidden = false;
  };
  const waehlen = i => { const a = treffer[i]; if (!a) return; onPick(a); input.value = ''; liste.hidden = true; input.focus(); };
  input.addEventListener('input', zeigen);
  input.addEventListener('keydown', e => {
    if (liste.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      aktiv = Math.max(0, Math.min(treffer.length - 1, aktiv + (e.key === 'ArrowDown' ? 1 : -1)));
      $$('.pick-item', liste).forEach((el, i) => el.classList.toggle('on', i === aktiv));
    }
    if (e.key === 'Enter') { e.preventDefault(); waehlen(aktiv); }
    if (e.key === 'Escape') { e.stopPropagation(); liste.hidden = true; }
  });
  liste.addEventListener('mousedown', e => { const it = e.target.closest('[data-i]'); if (it) { e.preventDefault(); waehlen(Number(it.dataset.i)); } });
  input.addEventListener('blur', () => setTimeout(() => { liste.hidden = true; }, 150));
}

/* =========================================================
   Datanorm-Import
   ========================================================= */
async function datanormDialog() {
  const datei = await window.api.openBinary([{ name: 'Datanorm', extensions: ['001', '002', '003', '004', '005', '006', '007', '008', '009', 'dat', 'txt', 'csv', '*'] }]);
  if (!datei) return;
  const { text, kodierung } = dekodiereDatanorm(Uint8Array.from(atob(datei.base64), c => c.charCodeAt(0)));
  const { artikel, preisAenderungen } = parseDatanorm(text);
  if (!artikel.length) { alert('In der Datei wurden keine Datanorm-Artikelsätze (A-Sätze) gefunden.'); return; }
  const netto = artikel.filter(a => a.preisart === 'netto').length;
  const liste = artikel.length - netto;
  // Rabattgruppen der Artikel mit Listenpreis
  const gruppen = new Map();
  artikel.filter(a => a.preisart !== 'netto').forEach(a => gruppen.set(a.rabattgruppe || '', (gruppen.get(a.rabattgruppe || '') || 0) + 1));
  const merk = db.settings.datanormRabatte || {};
  const gruppenRabatte = el => {
    const r = {};
    $$('[data-rg]', el).forEach(i => { if (i.value.trim() !== '') r[i.dataset.rg] = num(i.value); });
    return r;
  };
  const fields = [
    { key: 'praefix', label: 'Kürzel des Großhändlers (vor der Artikelnummer)', span: 3, placeholder: 'z. B. GC' },
    { key: 'filter', label: 'Nur importieren: Warengruppe, Nummernanfang oder Begriff', span: 3, placeholder: 'leer = alle' },
    ...(liste ? [{ key: 'rabatt', label: 'Rabatt auf Listenpreise ohne eigene Gruppe %', type: 'number', span: 2 }] : []),
    { key: 'aufschlag', label: 'Dein Aufschlag auf den Einkaufspreis %', type: 'number', span: liste ? 2 : 3 },
    { key: 'mwst', label: 'MwSt. %', type: 'number', span: liste ? 2 : 3 },
    { key: 'ersetzen', label: 'Vorhandene Artikel mit gleicher Nummer aktualisieren', type: 'checkbox' }
  ];
  const m = openForm({
    title: `Datanorm-Import: ${datei.name}`,
    fields,
    value: { praefix: '', filter: '', rabatt: 0, aufschlag: 25, mwst: db.settings.mwst, ersetzen: true },
    onSave: o => {
      const rabattGruppen = gruppenRabatte(m.el);
      // Rabatte je Großhändler merken, damit sie beim nächsten Import vorbelegt sind
      db.settings.datanormRabatte = { ...merk, ...Object.fromEntries(Object.entries(rabattGruppen).map(([g, v]) => [(o.praefix || '') + '|' + g, v])) };
      touchSettings();
      const neu = datanormZuArtikel(artikel, { ...o, rabattGruppen });
      if (!neu.length) { alert('Der Filter passt auf keinen Artikel.'); return false; }
      if (neu.length > 20000 && !confirm(`${neu.length} Artikel sind sehr viele. Werkbank wird damit langsamer. Mit einem Filter importierst du nur die Warengruppen, die du brauchst. Trotzdem alle importieren?`)) return false;
      const z = datanormZusammenfuehren(db.artikel, neu, { ersetzen: o.ersetzen, neueId: uid });
      persist();
      alert(`Import fertig: ${z.angelegt} Artikel angelegt, ${z.aktualisiert} aktualisiert.` + (z.nettoBehalten ? `\n${z.nettoBehalten} Artikel behalten deinen Nettopreis, der Katalog hat nur den Listenpreis ergänzt.` : ''));
    }
  });
  $('[data-save]', m.el).textContent = 'Importieren';
  const info = document.createElement('div');
  info.className = 'f-6';
  info.innerHTML = `
    <div class="card soft-info" style="margin-bottom:10px">
      <b>${artikel.length} Artikel gefunden.</b> Zeichensatz ${esc(kodierung)}${preisAenderungen ? `, ${preisAenderungen} Preisänderungen eingerechnet` : ''}.<br>
      ${netto ? `<b>${netto}</b> mit <b>Nettopreis</b>: Das ist dein Einkaufspreis beim Großhändler, der Rabatt steckt schon drin. Werkbank rechnet nur deinen Aufschlag drauf.<br>` : ''}
      ${liste ? `<b>${liste}</b> mit <b>Listenpreis</b>: Werkbank zieht den Rabatt der Rabattgruppe ab und rechnet dann deinen Aufschlag drauf.` : ''}
      ${liste ? '<br>Artikel, für die du schon einen Nettopreis eingelesen hast, behalten ihn.' : ''}
    </div>
    ${liste ? `<div class="section-title" style="margin-top:0">Dein Rabatt je Rabattgruppe (aus deinen Konditionen beim Großhändler)</div>
      <div class="table-wrap" style="max-height:220px;overflow:auto"><table><thead><tr><th>Rabattgruppe</th><th class="num">Artikel</th><th style="width:140px">Rabatt %</th></tr></thead><tbody>
      ${[...gruppen].sort((a, b) => b[1] - a[1]).map(([g, n]) => `<tr><td>${g ? esc(g) : '<span class="muted">ohne Gruppe</span>'}</td><td class="num">${n}</td><td><input data-rg="${esc(g)}" inputmode="decimal" placeholder="allgemein"></td></tr>`).join('')}
      </tbody></table></div>` : ''}
    <div class="section-title">Vorschau</div>
    <div class="table-wrap"><table><thead><tr><th>Nr.</th><th>Bezeichnung</th><th>Preisart</th><th class="num">Datanorm-Preis</th><th class="num">Einkauf</th><th class="num">Verkauf</th></tr></thead><tbody id="dn-vorschau"></tbody></table></div>`;
  $('.form', m.el).appendChild(info);
  const vorschau = () => {
    const o = readFields($('.form', m.el), {});
    const bsp = [...artikel.filter(a => a.preisart === 'netto').slice(0, 3), ...artikel.filter(a => a.preisart !== 'netto').slice(0, 3)];
    const umg = datanormZuArtikel(bsp, { ...o, filter: '', rabattGruppen: gruppenRabatte(m.el) });
    $('#dn-vorschau', m.el).innerHTML = bsp.map((a, i) => `<tr><td>${esc(a.nummer)}</td><td>${esc(a.bezeichnung)}</td><td>${a.preisart === 'netto' ? 'Netto' : 'Liste' + (a.rabattgruppe ? ' · ' + esc(a.rabattgruppe) : '')}</td><td class="num">${eur(a.listenpreis)}</td><td class="num">${eur(umg[i].ek)}</td><td class="num">${eur(umg[i].preis)}</td></tr>`).join('');
  };
  // Gemerkte Rabatte für diesen Großhändler vorbelegen
  const vorbelegen = () => {
    const pr = $('#f_praefix', m.el).value || '';
    $$('[data-rg]', m.el).forEach(i => { const v = merk[pr + '|' + i.dataset.rg]; if (v !== undefined && !i.dataset.manuell) i.value = String(v).replace('.', ','); });
  };
  m.el.addEventListener('input', e => {
    if (e.target.dataset.rg !== undefined) e.target.dataset.manuell = '1';
    if (e.target.id === 'f_praefix') vorbelegen();
    vorschau();
  });
  vorbelegen();
  vorschau();
}

/* =========================================================
   Formulare: Arbeitsbericht und Aufmaß
   ========================================================= */
function formularHtml(titel, p, infos, inhalt) {
  const s = db.settings;
  const k = kundeById(p?.kundeId);
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(titel)}</title><style>
    @page { size: A4; margin: 15mm 18mm 18mm 22mm; }
    body { margin: 0; font: 10pt/1.45 "Segoe UI", Arial, sans-serif; color: #1d2433; }
    .kopf { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5pt solid #e8630a; padding-bottom: 4mm; margin-bottom: 6mm; }
    .kopf img { max-height: 16mm; max-width: 60mm; } .firma { text-align: right; font-size: 8.5pt; color: #555; } .firma b { font-size: 11pt; color: #1d2433; }
    h1 { font-size: 16pt; margin: 0 0 4mm; }
    .info { display: grid; grid-template-columns: 1fr 1fr; gap: 1mm 10mm; margin-bottom: 6mm; font-size: 9.5pt; } .info div span { color: #666; display: inline-block; min-width: 30mm; }
    h2 { font-size: 11pt; margin: 6mm 0 2mm; } .box { border: 0.5pt solid #ccc; border-radius: 2mm; padding: 3mm 4mm; white-space: pre-wrap; min-height: 12mm; }
    table { width: 100%; border-collapse: collapse; } th, td { text-align: left; padding: 1.6mm 2mm; border-bottom: 0.4pt solid #ddd; font-size: 9.5pt; vertical-align: top; } th { background: #f2f3f5; font-size: 8.5pt; } .r { text-align: right; white-space: nowrap; }
    .sig { margin-top: 8mm; display: flex; gap: 12mm; } .sig div { flex: 1; } .sig img { height: 22mm; display: block; } .linie { border-top: 0.6pt solid #1d2433; padding-top: 1mm; font-size: 8.5pt; color: #555; }
    tr { page-break-inside: avoid; }
  </style></head><body>
    <div class="kopf"><div>${s.logo ? `<img src="${s.logo}">` : `<b style="font-size:14pt">${esc(s.firma)}</b>`}</div>
      <div class="firma"><b>${esc(s.firma)}</b><br>${esc(s.strasse)}, ${esc([s.plz, s.ort].filter(Boolean).join(' '))}<br>${esc(s.telefon)} · ${esc(s.email)}</div></div>
    <h1>${esc(titel)}</h1>
    <div class="info">
      <div><span>Kunde</span>${esc(kundeName(k))}</div>
      <div><span>Projekt</span>${esc(p ? p.nummer + ' ' + p.titel : '')}</div>
      <div><span>Baustelle</span>${esc(p?.baustelle || [k?.strasse, [k?.plz, k?.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '))}</div>
      ${infos.map(([a, v]) => `<div><span>${esc(a)}</span>${esc(v)}</div>`).join('')}
    </div>
    ${inhalt}
  </body></html>`;
}

function findeArtikel(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return null;
  return db.artikel.find(a => a.bezeichnung.toLowerCase() === t)
    || db.artikel.find(a => t.includes(a.bezeichnung.toLowerCase()) && a.bezeichnung.length > 3)
    || db.artikel.find(a => a.bezeichnung.toLowerCase().includes(t) && t.length > 3)
    || null;
}

function materialZeilen(text) {
  return String(text || '').split('\n').map(z => z.trim()).filter(Boolean).map(z => {
    const m = z.match(/^([\d.,]+)\s*([A-Za-zÄÖÜäöüß²³]{1,8}\.?)?\s+(.+)$/);
    if (m) return { menge: num(m[1]), einheit: (m[2] || 'Stk').replace(/\.$/, ''), text: m[3] };
    return { menge: 1, einheit: 'Stk', text: z };
  });
}

function openBericht(id) {
  const r = byId('berichte', id);
  if (!r) return;
  const p = projektById(r.projektId);
  const mat = materialZeilen(r.material);
  const body = `
    <div class="grid two" style="margin-bottom:12px">
      <div><div class="muted">Projekt</div><b>${esc(p ? p.nummer + ' ' + p.titel : '')}</b><br>${esc(kundeName(kundeById(p?.kundeId)))}</div>
      <div><div class="muted">Datum, Mitarbeiter, Stunden</div>${fmtDate(r.datum)} · ${esc(r.mitarbeiter)} · ${qtyFmt.format(r.stunden)} Std</div>
    </div>
    <div class="section-title">Ausgeführte Arbeiten</div><div class="card" style="white-space:pre-wrap">${esc(r.arbeiten)}</div>
    <div class="section-title">Material</div>
    ${mat.length ? `<div class="table-wrap"><table><thead><tr><th class="num">Menge</th><th>Einheit</th><th>Material</th><th>Katalog</th></tr></thead><tbody>
      ${mat.map(x => { const a = findeArtikel(x.text); return `<tr><td class="num">${qtyFmt.format(x.menge)}</td><td>${esc(x.einheit)}</td><td>${esc(x.text)}</td><td>${a ? esc(a.nummer) + ' · ' + eur(a.preis) : '<span class="muted">nicht gefunden, Preis 0</span>'}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<div class="muted">Kein Material eingetragen.</div>'}
    <div class="section-title">Unterschrift</div>
    ${r.unterschrift ? `<img src="${r.unterschrift}" style="max-height:110px;border:1px solid var(--line);border-radius:6px;background:#fff"><div class="muted">${esc(r.unterzeichner)}${r.unterschriebenAm ? ', ' + new Date(r.unterschriebenAm).toLocaleString('de-DE') : ''}</div>` : '<div class="muted">Ohne Unterschrift gespeichert.</div>'}`;
  const foot = `<div><button class="danger" data-a="del">Löschen</button></div><div class="right">
    <button data-a="pdf">PDF</button>
    ${r.rechnungId ? `<button data-a="beleg">Rechnung öffnen</button>` : '<button class="primary" data-a="rechnung">In Rechnung übernehmen</button>'}</div>`;
  const m = modal({ title: `Arbeitsbericht vom ${fmtDate(r.datum)}`, body, foot, wide: true });
  const on = (a, fn) => { const x = $(`[data-a="${a}"]`, m.el); if (x) x.addEventListener('click', fn); };
  on('pdf', () => window.api.savePdf(formularHtml('Arbeitsbericht', p, [['Datum', fmtDate(r.datum)], ['Mitarbeiter', r.mitarbeiter], ['Arbeitszeit', qtyFmt.format(r.stunden) + ' Std']], `
    <h2>Ausgeführte Arbeiten</h2><div class="box">${esc(r.arbeiten)}</div>
    <h2>Verwendetes Material</h2>
    ${mat.length ? `<table><thead><tr><th class="r" style="width:20mm">Menge</th><th style="width:20mm">Einheit</th><th>Material</th></tr></thead><tbody>${mat.map(x => `<tr><td class="r">${qtyFmt.format(x.menge)}</td><td>${esc(x.einheit)}</td><td>${esc(x.text)}</td></tr>`).join('')}</tbody></table>` : '<div class="box">keines</div>'}
    <div class="sig"><div>${r.unterschrift ? `<img src="${r.unterschrift}">` : '<div style="height:22mm"></div>'}<div class="linie">Unterschrift Kunde${r.unterzeichner ? ': ' + esc(r.unterzeichner) : ''}${r.unterschriebenAm ? ', ' + new Date(r.unterschriebenAm).toLocaleString('de-DE') : ''}</div></div>
      <div><div style="height:22mm"></div><div class="linie">${esc(r.mitarbeiter)}, ${esc(db.settings.firma)}</div></div></div>`), `Arbeitsbericht_${r.datum}_${(p?.nummer || '').replace(/[^\w-]/g, '')}.pdf`));
  on('del', () => { if (confirm('Arbeitsbericht löschen?')) { remove('berichte', r.id); m.close(); if (p) openProjekt(p.id); } });
  on('beleg', () => { m.close(); openBeleg(r.rechnungId); });
  on('rechnung', () => {
    const s = db.settings;
    const positionen = [{ id: uid(), art: 'Text', bezeichnung: `Arbeitsbericht vom ${fmtDate(r.datum)}` }];
    if (r.stunden) positionen.push({ id: uid(), art: 'Lohn', bezeichnung: `Arbeitszeit ${r.mitarbeiter}\n${r.arbeiten}`, menge: r.stunden, einheit: 'Std', preis: s.stundensatz, mwst: s.mwst });
    for (const x of mat) {
      const a = findeArtikel(x.text);
      positionen.push({ id: uid(), art: 'Material', bezeichnung: a ? a.bezeichnung : x.text, menge: x.menge, einheit: a ? a.einheit : x.einheit, preis: a ? a.preis : 0, mwst: a ? a.mwst : s.mwst, artikelId: a?.id });
    }
    m.close();
    openBeleg(null, { typ: 'rechnung', projektId: r.projektId, kundeId: p?.kundeId || '', betreff: p?.titel || '', leistungVon: r.datum, leistungBis: r.datum, positionen, berichtId: r.id });
  });
}

function openAufmass(id, projektId) {
  const vorhanden = id ? byId('aufmasse', id) : null;
  const a = vorhanden ? clone(vorhanden) : { id: uid(), projektId, datum: todayIso(), titel: '', notiz: '', mitarbeiter: 'Büro', zeilen: [] };
  if (!a.zeilen.length) a.zeilen.push({ bezeichnung: '', ort: '', anzahl: '', l: '', b: '', h: '', abzug: false });
  const p = projektById(a.projektId);
  const body = `
    <div class="form" style="margin-bottom:12px">
      <div class="f-4"><label>Titel</label><input id="am-titel" value="${esc(a.titel)}" placeholder="z. B. Bad OG"></div>
      <div class="f-2"><label>Datum</label><input id="am-datum" type="date" value="${esc(a.datum)}"></div>
    </div>
    <div class="table-wrap"><table class="pos-table"><thead><tr><th>Bezeichnung</th><th style="width:110px">Ort</th><th class="num" style="width:70px">Anzahl</th><th class="num" style="width:80px">Länge m</th><th class="num" style="width:80px">Breite m</th><th class="num" style="width:80px">Höhe m</th><th style="width:60px">Abzug</th><th class="num" style="width:110px">Menge</th><th style="width:36px"></th></tr></thead>
      <tbody id="am-body"></tbody></table></div>
    <div class="toolbar" style="margin-top:8px"><button data-a="plus">+ Zeile</button></div>
    <div class="section-title">Summen für das Angebot</div><div id="am-summen"></div>
    <div class="form" style="margin-top:10px"><div class="f-6"><label>Notiz</label><textarea id="am-notiz" rows="2">${esc(a.notiz)}</textarea></div></div>`;
  const foot = `<div>${vorhanden ? '<button class="danger" data-a="del">Löschen</button>' : ''}</div><div class="right">
    <button data-a="pdf">PDF</button><button data-a="angebot">${a.angebotId ? 'Angebot öffnen' : 'Angebot erstellen'}</button><button class="primary" data-a="save">Speichern</button></div>`;
  const m = modal({ title: `Aufmaß${p ? ' · ' + p.titel : ''}`, body, foot, wide: true });
  const tb = $('#am-body', m.el);
  const zeilen = () => {
    tb.innerHTML = a.zeilen.map((z, i) => `<tr data-i="${i}">
      <td><input data-f="bezeichnung" value="${esc(z.bezeichnung)}" placeholder="z. B. Wandfliesen"></td>
      <td><input data-f="ort" value="${esc(z.ort)}"></td>
      ${['anzahl', 'l', 'b', 'h'].map(f => `<td><input data-f="${f}" value="${esc(z[f])}" style="text-align:right"></td>`).join('')}
      <td style="text-align:center"><input type="checkbox" data-f="abzug" ${z.abzug ? 'checked' : ''} style="width:auto"></td>
      <td class="num" data-erg style="padding-top:11px"></td>
      <td><button class="small danger" data-rm>×</button></td></tr>`).join('');
    rechnen();
  };
  const rechnen = () => {
    $$('tr[data-i]', tb).forEach(tr => { const r = aufmassZeile(a.zeilen[tr.dataset.i]); $('[data-erg]', tr).textContent = `${qtyFmt.format(r.menge)} ${r.einheit}`; });
    const sum = aufmassSummen(a.zeilen);
    $('#am-summen', m.el).innerHTML = sum.length ? `<div class="table-wrap"><table><thead><tr><th>Bezeichnung</th><th class="num">Menge</th><th>Einheit</th><th>Katalog</th></tr></thead><tbody>
      ${sum.map(x => { const k = findeArtikel(x.bezeichnung); return `<tr><td>${esc(x.bezeichnung)}<br><span class="muted">${esc(x.formeln.join(' + '))}</span></td><td class="num">${qtyFmt.format(x.menge)}</td><td>${esc(x.einheit)}</td><td>${k ? esc(k.nummer) + ' · ' + eur(k.preis) : '<span class="muted">nicht gefunden, Preis im Angebot eintragen</span>'}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<div class="muted">Noch keine Zeilen.</div>';
  };
  tb.addEventListener('input', e => {
    const f = e.target.dataset.f; if (!f) return;
    a.zeilen[e.target.closest('tr').dataset.i][f] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    rechnen();
  });
  tb.addEventListener('click', e => { if (e.target.hasAttribute('data-rm')) { a.zeilen.splice(Number(e.target.closest('tr').dataset.i), 1); zeilen(); } });
  const on = (x, fn) => { const el = $(`[data-a="${x}"]`, m.el); if (el) el.addEventListener('click', fn); };
  on('plus', () => { a.zeilen.push({ bezeichnung: '', ort: a.zeilen.at(-1)?.ort || '', anzahl: '', l: '', b: '', h: '', abzug: false }); zeilen(); $$('input[data-f="bezeichnung"]', tb).pop().focus(); });
  const sichern = () => {
    a.titel = $('#am-titel', m.el).value.trim() || 'Aufmaß';
    a.datum = $('#am-datum', m.el).value || todayIso();
    a.notiz = $('#am-notiz', m.el).value.trim();
    a.zeilen = a.zeilen.filter(z => String(z.bezeichnung || '').trim());
    a.zeilen.forEach(z => { const r = aufmassZeile(z); z.menge = r.menge; z.einheit = r.einheit; });
    if (!a.zeilen.length) { alert('Bitte mindestens eine Zeile mit Bezeichnung eintragen.'); return false; }
    upsert('aufmasse', a);
    return true;
  };
  on('save', () => { if (sichern()) { toast('Aufmaß gespeichert'); m.close(); if (p) openProjekt(p.id); } });
  on('del', () => { if (confirm('Aufmaß löschen?')) { remove('aufmasse', a.id); m.close(); if (p) openProjekt(p.id); } });
  on('pdf', () => {
    if (!sichern()) return;
    const sum = aufmassSummen(a.zeilen);
    window.api.savePdf(formularHtml('Aufmaß' + (a.titel ? ': ' + a.titel : ''), p, [['Datum', fmtDate(a.datum)], ['Aufgenommen von', a.mitarbeiter]], `
      <table><thead><tr><th>Bezeichnung</th><th>Ort</th><th>Rechnung</th><th class="r">Menge</th><th>Einheit</th></tr></thead><tbody>
      ${a.zeilen.map(z => { const r = aufmassZeile(z); return `<tr><td>${esc(z.bezeichnung)}</td><td>${esc(z.ort)}</td><td>${z.abzug ? 'abzgl. ' : ''}${esc(r.formel)}</td><td class="r">${qtyFmt.format(r.menge)}</td><td>${esc(r.einheit)}</td></tr>`; }).join('')}
      </tbody></table>
      <h2>Summen</h2><table><tbody>${sum.map(x => `<tr><td>${esc(x.bezeichnung)}</td><td class="r">${qtyFmt.format(x.menge)}</td><td style="width:20mm">${esc(x.einheit)}</td></tr>`).join('')}</tbody></table>
      ${a.notiz ? `<h2>Notiz</h2><div class="box">${esc(a.notiz)}</div>` : ''}`), `Aufmass_${a.datum}_${(p?.nummer || '').replace(/[^\w-]/g, '')}.pdf`);
  });
  on('angebot', () => {
    if (a.angebotId && byId('belege', a.angebotId)) { m.close(); openBeleg(a.angebotId); return; }
    if (!sichern()) return;
    const s = db.settings;
    const positionen = [{ id: uid(), art: 'Text', bezeichnung: `Nach Aufmaß vom ${fmtDate(a.datum)}${a.titel ? ' (' + a.titel + ')' : ''}` }];
    for (const x of aufmassSummen(a.zeilen)) {
      const k = findeArtikel(x.bezeichnung);
      positionen.push({ id: uid(), art: k ? k.typ : 'Lohn', bezeichnung: (k ? k.bezeichnung : x.bezeichnung) + '\nAufmaß: ' + x.formeln.join(' + '), menge: x.menge, einheit: x.einheit, preis: k ? k.preis : 0, mwst: k ? k.mwst : s.mwst, artikelId: k?.id });
    }
    m.close();
    openBeleg(null, { typ: 'angebot', projektId: a.projektId, kundeId: p?.kundeId || '', betreff: p?.titel || '', positionen, aufmassId: a.id });
  });
  zeilen();
}

/* =========================================================
   Plantafel: Mitarbeiter × Tage, Projekte per Ziehen einplanen
   ========================================================= */
function renderPlantafel() {
  actions([
    { label: 'Vorige Woche', onClick: () => { state.weekStart = addDays(state.weekStart, -7); renderPlantafel(); } },
    { label: 'Heute', onClick: () => { state.weekStart = mondayOf(todayIso()); renderPlantafel(); } },
    { label: 'Nächste Woche', onClick: () => { state.weekStart = addDays(state.weekStart, 7); renderPlantafel(); } }
  ]);
  const tage = [...Array(state.plantafelTage || 6)].map((_, i) => addDays(state.weekStart, i));
  const leute = [...mitarbeiterOptions(), ''];
  const projekte = db.projekte.filter(p => ['Anfrage', 'Geplant', 'In Arbeit'].includes(p.status)).sort((a, b) => a.titel.localeCompare(b.titel));
  const minuten = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const ueberschneidung = (liste, t) => liste.some(x => x !== t && x.von && t.von && minuten(x.von) < minuten(t.bis || '23:59') && minuten(t.von) < minuten(x.bis || '23:59'));
  $('#view').innerHTML = `
    <div class="toolbar"><b style="font-size:15px">KW ${isoWeek(state.weekStart)} · ${fmtDate(tage[0])} bis ${fmtDate(tage.at(-1))}</b>
      <label class="check" style="margin-left:auto;font-size:13px;color:var(--ink)"><input type="checkbox" id="pt-so" ${state.plantafelTage === 7 ? 'checked' : ''} style="width:auto"> Sonntag zeigen</label></div>
    <div class="plan">
      <div class="plan-projekte">
        <div class="section-title" style="margin-top:0">Projekte</div>
        <div class="muted" style="font-size:12px;margin-bottom:8px">In ein Feld ziehen, um einen Einsatz zu planen.</div>
        ${projekte.map(p => `<div class="plan-projekt" draggable="true" data-projekt="${p.id}"><b>${esc(p.titel)}</b><span>${esc(kundeName(kundeById(p.kundeId)))}</span>${badge(p.status)}</div>`).join('') || '<div class="muted">Keine aktiven Projekte.</div>'}
      </div>
      <div class="plan-tafel" style="grid-template-columns: 150px repeat(${tage.length}, 1fr)">
        <div class="plan-kopf"></div>
        ${tage.map((d, i) => `<div class="plan-kopf ${d === todayIso() ? 'heute' : ''}">${WOCHENTAGE[i]} <b>${d.slice(8)}.${d.slice(5, 7)}.</b></div>`).join('')}
        ${leute.map(ma => `
          <div class="plan-name">${ma ? esc(ma) : '<span class="muted">Ohne Zuordnung</span>'}<span class="muted">${qtyFmt.format(round2(db.termine.filter(t => (t.mitarbeiter || '') === ma && tage.includes(t.datum)).reduce((s, t) => s + (t.von && t.bis ? (minuten(t.bis) - minuten(t.von)) / 60 : 0), 0)))} Std</span></div>
          ${tage.map(d => {
            const liste = db.termine.filter(t => t.datum === d && (t.mitarbeiter || '') === ma).sort((a, b) => (a.von || '').localeCompare(b.von || ''));
            return `<div class="plan-zelle ${d === todayIso() ? 'heute' : ''}" data-tag="${d}" data-ma="${esc(ma)}">
              ${liste.map(t => `<div class="plan-einsatz ${ueberschneidung(liste, t) ? 'konflikt' : ''}" draggable="true" data-termin="${t.id}" title="${esc(t.titel)}">
                <b>${esc(t.von || '')}${t.bis ? ' bis ' + esc(t.bis) : ''}</b>${esc(t.titel)}${t.projektId && projektById(t.projektId)?.titel !== t.titel ? `<span>${esc(projektById(t.projektId)?.titel || '')}</span>` : ''}</div>`).join('')}
            </div>`;
          }).join('')}`).join('')}
      </div>
    </div>
    <p class="muted" style="font-size:12px">Einsätze lassen sich in ein anderes Feld ziehen. Mit gedrückter Strg-Taste entsteht eine Kopie, zum Beispiel für mehrere Tage. Rot markiert: zeitliche Überschneidung beim selben Mitarbeiter.</p>`;
  $('#pt-so').addEventListener('change', e => { state.plantafelTage = e.target.checked ? 7 : 6; renderPlantafel(); });
  $$('[draggable]').forEach(el => el.addEventListener('dragstart', e => {
    e.dataTransfer.setData('text/plain', JSON.stringify(el.dataset.termin ? { termin: el.dataset.termin } : { projekt: el.dataset.projekt }));
    e.dataTransfer.effectAllowed = 'copyMove';
  }));
  $$('.plan-zelle').forEach(z => {
    z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('ziel'); e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move'; });
    z.addEventListener('dragleave', () => z.classList.remove('ziel'));
    z.addEventListener('drop', e => {
      e.preventDefault();
      z.classList.remove('ziel');
      let d;
      try { d = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
      const datum = z.dataset.tag;
      const ma = z.dataset.ma;
      if (d.projekt) {
        const p = projektById(d.projekt);
        upsert('termine', { id: uid(), titel: p.titel, datum, von: '07:00', bis: '16:00', projektId: p.id, mitarbeiter: ma, ort: '', notiz: '' });
        if (p.status === 'Anfrage') { p.status = 'Geplant'; upsert('projekte', p); }
        toast(`${p.titel} am ${fmtDate(datum)} eingeplant`);
      } else if (d.termin) {
        const t = byId('termine', d.termin);
        if (!t) return;
        if (e.ctrlKey) upsert('termine', { ...clone(t), id: uid(), datum, mitarbeiter: ma });
        else upsert('termine', { ...t, datum, mitarbeiter: ma });
      }
      renderPlantafel();
    });
  });
  $$('.plan-einsatz').forEach(el => el.addEventListener('click', () => editTermin(byId('termine', el.dataset.termin), {}, renderPlantafel)));
  $$('.plan-zelle').forEach(z => z.addEventListener('dblclick', e => { if (e.target === z) editTermin(null, { datum: z.dataset.tag, mitarbeiter: z.dataset.ma }, renderPlantafel); }));
}

/* =========================================================
   Einstellungen
   ========================================================= */
function renderEinstellungen() {
  actions([{ label: 'Speichern', primary: true, onClick: saveEinstellungen }]);
  pendingRender = false;
  const s = db.settings;
  const n = s.nummern;
  const dv = s.datev;
  const mo = s.mobil;
  const f = (key, label, span = 3, type = 'text') => fieldHtml({ key, label, span, type }, s[key]);
  const d = (key, label, span = 2) => `<div class="f-${span}"><label>${esc(label)}</label><input data-dv="${key}" value="${esc(dv[key])}"></div>`;
  $('#view').innerHTML = `
    <div class="grid two">
      <div class="card"><h3>Firma</h3><div class="form" id="set-firma">
        ${f('firma', 'Firmenname', 6)}${f('inhaber', 'Inhaber / Ansprechpartner', 6)}
        ${f('strasse', 'Straße und Hausnummer', 6)}${f('plz', 'PLZ', 2)}${f('ort', 'Ort', 4)}
        ${f('telefon', 'Telefon', 3)}${f('email', 'E-Mail', 3)}${f('web', 'Webseite', 3)}${f('handelsregister', 'Handelsregister (falls vorhanden)', 3)}
      </div></div>
      <div class="card"><h3>Steuer und Bank</h3><div class="form" id="set-bank">
        ${f('steuernummer', 'Steuernummer', 3)}${f('ustid', 'USt-IdNr.', 3)}
        ${f('bank', 'Bank', 6)}${f('iban', 'IBAN', 4)}${f('bic', 'BIC', 2)}
        ${fieldHtml({ key: 'kleinunternehmer', label: 'Kleinunternehmer nach § 19 UStG', type: 'checkbox' }, s.kleinunternehmer)}
        ${fieldHtml({ key: 'mwst', label: 'Standard MwSt. %', type: 'number', span: 2 }, s.mwst)}
        ${fieldHtml({ key: 'zahlungsziel', label: 'Zahlungsziel (Tage)', type: 'number', span: 2 }, s.zahlungsziel)}
        ${fieldHtml({ key: 'angebotGueltig', label: 'Angebot gültig (Tage)', type: 'number', span: 2 }, s.angebotGueltig)}
        ${fieldHtml({ key: 'stundensatz', label: 'Stundensatz für Zeitabrechnung (netto)', type: 'number', span: 3 }, s.stundensatz)}
        ${fieldHtml({ key: 'eRechnungFormat', label: 'Format der E-Rechnung', type: 'select', span: 3, options: [{ value: 'zugferd', label: 'ZUGFeRD-PDF (PDF mit Rechnungsdaten)' }, { value: 'xrechnung', label: 'XRechnung (nur XML-Datei)' }] }, s.eRechnungFormat)}
        <div class="f-6 muted" style="font-size:12px">ZUGFeRD passt für Geschäftskunden: Sie lesen das PDF wie gewohnt, ihre Buchhaltung liest die Daten. Kunden mit Leitweg-ID (Behörden) bekommen immer eine XRechnung.</div>
      </div></div>
      <div class="card"><h3>Logo</h3>
        ${s.logo ? `<img class="logo-prev" src="${s.logo}">` : '<div class="muted" style="margin-bottom:8px">Kein Logo hinterlegt.</div>'}
        <button id="logo-pick">Logo wählen</button> ${s.logo ? '<button id="logo-del" class="danger">Entfernen</button>' : ''}
      </div>
      <div class="card"><h3>Mitarbeiter und mobile App</h3>
        <label>Mitarbeiter, ein Name pro Zeile</label>
        <textarea id="set-ma" rows="4">${esc(s.mitarbeiter.join('\n'))}</textarea>
        <div class="section-title">PIN für die mobile App (4 bis 8 Ziffern, leer = kein Zugang)</div>
        <div class="form" id="set-pins">${s.mitarbeiter.map(m => `<div class="f-3"><label>${esc(m)}</label><input data-pin="${esc(m)}" value="${esc(mo.pins[m] || '')}" inputmode="numeric" maxlength="8"></div>`).join('')}</div>
        <div class="form" style="margin-top:12px">
          <div class="f-4 check"><input type="checkbox" id="mo-aktiv" ${mo.aktiv ? 'checked' : ''}><label for="mo-aktiv" style="margin:0">Mobile App auf diesem PC bereitstellen</label></div>
          <div class="f-2"><label>Port</label><input id="mo-port" value="${esc(mo.port)}"></div>
        </div>
        <div id="mo-status" class="muted" style="margin-top:10px"></div>
      </div>
      <div class="card"><h3>Mehrplatzbetrieb</h3>
        <p class="muted">Lege die Daten in einen gemeinsamen Ordner, zum Beispiel auf ein Netzlaufwerk (Z:\\Werkbank) oder ein NAS. Jeder PC im Büro wählt hier denselben Ordner. Änderungen anderer PCs erscheinen nach wenigen Sekunden.</p>
        <p id="data-path" style="font-size:13px"></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button id="dir-choose" class="primary">Gemeinsamen Ordner wählen</button>
          <button id="dir-reset">Zurück zum lokalen Ordner</button>
          <button id="bk-dir">Datenordner öffnen</button>
        </div>
      </div>
      <div class="card"><h3>DATEV</h3>
        <div class="form" id="set-datev">
          ${d('beraterNr', 'Beraternummer', 2)}${d('mandantNr', 'Mandantennummer', 2)}
          <div class="f-2"><label>Kontenrahmen</label><select data-dv="kontenrahmen">${['SKR03', 'SKR04'].map(x => `<option ${x === dv.kontenrahmen ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
          ${d('sachkontenlaenge', 'Sachkontenlänge', 2)}${d('wjBeginn', 'Beginn Wirtschaftsjahr (Monat)', 2)}${d('debitorStart', 'Debitoren ab', 2)}
          ${d('erloes19', 'Erlöse 19 %')}${d('erloes7', 'Erlöse 7 %')}${d('erloes0', 'Erlöse 0 %')}
          ${d('erloesKU', 'Erlöse § 19 UStG')}${d('bank', 'Bankkonto')}
        </div>
        <p class="muted" style="font-size:12px">Debitorennummer = Debitoren ab + Ziffern der Kundennummer (K1001 wird 11001), falls beim Kunden keine eigene Nummer steht. Stimme die Konten mit deinem Steuerbüro ab.</p>
      </div>
      <div class="card"><h3>Nummernkreise</h3>
        <div class="muted" style="margin-bottom:8px">{JJJJ} wird durch das Jahr ersetzt. Zähler lassen sich nur erhöhen, damit keine Nummer doppelt vergeben wird.</div>
        <div class="form" id="set-nr">
          ${['kunde', 'projekt', 'angebot', 'rechnung'].map(k => `
            <div class="f-2"><label>${k[0].toUpperCase() + k.slice(1)}: Präfix</label><input data-nr="${k}" data-f="prefix" value="${esc(n[k].prefix)}"></div>
            <div class="f-2"><label>Nächste Nummer</label><input data-nr="${k}" data-f="next" value="${n[k].next}"></div>
            <div class="f-2"><label>Stellen</label><input data-nr="${k}" data-f="stellen" value="${n[k].stellen}"></div>`).join('')}
        </div>
      </div>
      <div class="card"><h3>Textvorlagen</h3><div class="form" id="set-txt">
        ${[['angebotEinleitung', 'Angebot Einleitung'], ['angebotSchluss', 'Angebot Schluss'], ['rechnungEinleitung', 'Rechnung Einleitung'], ['rechnungSchluss', 'Rechnung Schluss ({FAELLIG} = Fälligkeit)']]
          .map(([k, l]) => `<div class="f-6"><label>${l}</label><textarea data-t="${k}" rows="3">${esc(s.texte[k])}</textarea></div>`).join('')}
      </div></div>
      <div class="card"><h3>Mahnwesen</h3>
        <div class="form" id="set-mahn">
          ${fieldHtml({ key: 'frist', label: 'Zahlungsfrist je Stufe (Tage)', type: 'number', span: 2 }, s.mahnung.frist)}
          ${fieldHtml({ key: 'gebuehr1', label: 'Gebühr Erinnerung €', type: 'number', span: 2 }, s.mahnung.gebuehr1)}
          ${fieldHtml({ key: 'gebuehr2', label: 'Gebühr Mahnung €', type: 'number', span: 2 }, s.mahnung.gebuehr2)}
          ${fieldHtml({ key: 'gebuehr3', label: 'Gebühr letzte Mahnung €', type: 'number', span: 2 }, s.mahnung.gebuehr3)}
          ${fieldHtml({ key: 'text1', label: 'Text Zahlungserinnerung', type: 'textarea', rows: 3 }, s.mahnung.text1)}
          ${fieldHtml({ key: 'text2', label: 'Text Mahnung', type: 'textarea', rows: 3 }, s.mahnung.text2)}
          ${fieldHtml({ key: 'text3', label: 'Text letzte Mahnung', type: 'textarea', rows: 3 }, s.mahnung.text3)}
        </div>
        <p class="muted" style="font-size:12px">Platzhalter: {NUMMER}, {DATUM}, {BETRAG}, {FAELLIG}, {FRIST}. Mahngebühren dürfen nur tatsächliche Kosten wie Porto und Papier abdecken.</p>
      </div>
      <div class="card"><h3>Datensicherung</h3>
        <p class="muted">Werkbank legt täglich eine automatische Sicherung im Datenordner an (30 Tage). Exportiere zusätzlich regelmäßig eine Sicherung auf einen USB-Stick oder in deine Cloud.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button id="bk-exp" class="primary">Sicherung exportieren</button>
          <button id="bk-imp">Sicherung einspielen</button>
        </div>
      </div>
    </div>`;
  window.api.dataPath().then(p => { $('#data-path').innerHTML = `Aktueller Datenordner: <b>${esc(p.ordner)}</b>${p.lokal ? ' (lokal)' : ' (gemeinsam)'}`; });
  mobilStatusAnzeigen();
  $('#logo-pick').addEventListener('click', async () => {
    const img = await window.api.pickImage();
    if (img) { s.logo = img; touchSettings(); renderEinstellungen(); }
  });
  const ld = $('#logo-del');
  if (ld) ld.addEventListener('click', () => { s.logo = ''; touchSettings(); renderEinstellungen(); });
  $('#bk-exp').addEventListener('click', async () => { if (await window.api.exportBackup(db)) toast('Sicherung gespeichert'); });
  $('#bk-dir').addEventListener('click', () => window.api.openDataFolder());
  $('#bk-imp').addEventListener('click', async () => {
    const data = await window.api.importBackup();
    if (!data) return;
    if (!data.settings || !Array.isArray(data.kunden)) { alert('Die Datei ist keine gültige Werkbank-Sicherung.'); return; }
    if (!confirm('Alle aktuellen Daten werden durch die Sicherung ersetzt. Bei gemeinsamem Ordner gilt das für alle PCs. Fortfahren?')) return;
    clearTimeout(saveTimer);
    data.settings._ts = Date.now();
    db = mergeDefaults(await window.api.replace(mergeDefaults(data)));
    toast('Sicherung eingespielt');
    render();
  });
  $('#dir-choose').addEventListener('click', async () => {
    clearTimeout(saveTimer);
    await flush();
    const data = await window.api.chooseFolder();
    if (!data) return;
    db = mergeDefaults(data);
    toast('Datenordner geändert');
    render();
  });
  $('#dir-reset').addEventListener('click', async () => {
    if (!confirm('Dieser PC arbeitet danach wieder mit einem lokalen Ordner. Der aktuelle Stand wird dorthin übernommen. Fortfahren?')) return;
    clearTimeout(saveTimer);
    await flush();
    db = mergeDefaults(await window.api.resetFolder());
    toast('Lokaler Datenordner aktiv');
    render();
  });
  $('#mo-aktiv').addEventListener('change', () => saveEinstellungen());
}

async function mobilStatusAnzeigen() {
  const el = $('#mo-status');
  if (!el) return;
  const mo = db.settings.mobil;
  const st = await window.api.mobilStatus(!!mo.aktiv, Number(mo.port) || 8765);
  if (!$('#mo-status')) return;
  if (st.fehler) { el.innerHTML = `<span style="color:var(--bad)">${esc(st.fehler)}</span>`; return; }
  if (!st.laeuft) { el.textContent = 'Die mobile App ist ausgeschaltet.'; return; }
  const ohnePin = db.settings.mitarbeiter.filter(m => !mo.pins[m]);
  const adresse = st.adressen[0] ? `${st.adressen[0]}${st.port === 8765 ? '' : ':' + st.port}` : '';
  el.innerHTML = `
    <div style="color:var(--ink)"><b>Läuft.</b> Die Handys gleichen ab, sobald sie im Firmen-WLAN sind. Werkbank muss dafür auf diesem PC geöffnet sein.</div>
    <div style="display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap;margin-top:12px">
      ${st.qrApk ? `<div style="text-align:center"><img src="${st.qrApk}" alt="QR-Code Android-App" style="width:150px;height:150px;border:1px solid var(--line);border-radius:6px"><div style="font-size:12px">Android-App installieren</div></div>` : st.qr ? `<div style="text-align:center"><img src="${st.qr}" alt="QR-Code mobile App" style="width:150px;height:150px;border:1px solid var(--line);border-radius:6px"><div style="font-size:12px">Im Browser öffnen</div></div>` : ''}
      <div style="color:var(--ink);flex:1;min-width:220px">
        ${st.apk ? `<p style="margin-top:0"><b>Android-App:</b> QR-Code mit der Handykamera scannen und die App installieren. Android fragt einmal nach der Erlaubnis für unbekannte Apps.</p>` : ''}
        <p style="margin-top:0"><b>Adresse für die App:</b><br><code style="font-size:18px">${esc(adresse || 'keine Netzwerkverbindung')}</code></p>
        <p class="muted" style="font-size:12px">Diese Adresse tippst du beim ersten Start der App ein. Gib dem PC im Router eine feste IP-Adresse, sonst ändert sie sich nach einem Neustart des Routers.</p>
        <p class="muted" style="font-size:12px">iPhone und andere Handys: im Browser ${st.urls.map(u => `<code>${esc(u)}</code>`).join(' oder ')} öffnen.Beim ersten Start fragt die Windows-Firewall nach, bitte für private Netzwerke zulassen.</p>
        ${ohnePin.length ? `<p style="color:var(--warn)">Ohne PIN und deshalb ohne Zugang: ${ohnePin.map(esc).join(', ')}</p>` : ''}
      </div>
    </div>`;
}

function saveEinstellungen() {
  const s = db.settings;
  readFields($('#set-firma'), s);
  readFields($('#set-bank'), s);
  s.mitarbeiter = $('#set-ma').value.split('\n').map(x => x.trim()).filter(Boolean);
  $$('[data-nr]').forEach(i => {
    const n = s.nummern[i.dataset.nr];
    n[i.dataset.f] = i.dataset.f === 'prefix' ? i.value : Math.max(i.dataset.f === 'next' ? 1 : 0, parseInt(i.value, 10) || 0);
  });
  $$('[data-t]').forEach(t => { s.texte[t.dataset.t] = t.value; });
  $$('[data-dv]').forEach(i => { s.datev[i.dataset.dv] = i.value.trim(); });
  readFields($('#set-mahn'), s.mahnung);
  const pins = {};
  let pinFehler = false;
  $$('[data-pin]').forEach(i => {
    const v = i.value.trim();
    if (!v) return;
    if (!/^\d{4,8}$/.test(v)) pinFehler = true; else pins[i.dataset.pin] = v;
  });
  if (pinFehler) { alert('Eine PIN besteht aus 4 bis 8 Ziffern.'); return; }
  s.mobil.pins = pins;
  s.mobil.aktiv = $('#mo-aktiv').checked;
  s.mobil.port = parseInt($('#mo-port').value, 10) || 8765;
  touchSettings();
  toast('Einstellungen gespeichert');
  render();
}

/* =========================================================
   Start
   ========================================================= */
async function init() {
  const data = await window.api.load();
  db = mergeDefaults(data || DEFAULT_DB());
  if (!data) await window.api.save(db);
  window.api.onExtern(remote => { if (remote) applyRemote(remote); });
  $$('#nav a').forEach(a => a.addEventListener('click', () => go(a.dataset.view)));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { const bgs = $$('.modal-bg'); if (bgs.length) $('[data-close]', bgs[bgs.length - 1]).click(); }
  });
  render();
  if (db.settings.mobil.aktiv) window.api.mobilStatus(true, Number(db.settings.mobil.port) || 8765);
}
init();
