/* Gemeinsame Rechenlogik für Oberfläche, E-Rechnung, DATEV und Tests */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Kaufmännisch runden auf Cent, symmetrisch für negative Beträge.
     Der kleine Zuschlag gleicht Gleitkommafehler aus (230,755 wird 230,76). */
  const round2 = n => {
    const v = Number(n) || 0;
    return Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-7) / 100;
  };

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const s = String(v ?? '').trim().replace(/\s/g, '');
    if (!s) return 0;
    // 1.234,56 oder 1234,56 oder 1234.56
    const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
    const n = parseFloat(norm);
    return isNaN(n) ? 0 : n;
  }

  const posSumme = p => round2(num(p.menge) * num(p.preis));

  /* Summen eines Belegs: netto, Steuer je Satz, brutto, Lohnanteil brutto (§ 35a EStG) */
  function calc(b) {
    let netto = 0;
    let lohnBrutto = 0;
    const basis = {};
    for (const p of b.positionen || []) {
      if (p.art === 'Text') continue;
      const sum = posSumme(p);
      netto += sum;
      const rate = b.kleinunternehmer ? 0 : num(p.mwst);
      basis[rate] = (basis[rate] || 0) + sum;
      if (p.art === 'Lohn') lohnBrutto += sum * (1 + rate / 100);
    }
    const gruppen = Object.entries(basis)
      .map(([rate, bas]) => ({ rate: Number(rate), basis: round2(bas), betrag: round2(round2(bas) * Number(rate) / 100) }))
      .sort((a, b2) => b2.rate - a.rate);
    const steuern = gruppen.filter(g => g.rate > 0);
    const mwst = round2(steuern.reduce((s, x) => s + x.betrag, 0));
    netto = round2(netto);
    return { netto, gruppen, steuern, mwst, brutto: round2(netto + mwst), lohnBrutto: round2(lohnBrutto) };
  }

  /* Einheiten nach UN/ECE Recommendation 20 */
  const EINHEITEN = [
    [/^(std|stunde|stunden|h)\.?$/i, 'HUR'],
    [/^(min|minute|minuten)\.?$/i, 'MIN'],
    [/^(tag|tage|tg)\.?$/i, 'DAY'],
    [/^(stk|stück|st|stck)\.?$/i, 'H87'],
    [/^(m|lfm|lfdm|meter)\.?$/i, 'MTR'],
    [/^(m2|m²|qm)$/i, 'MTK'],
    [/^(m3|m³|cbm)$/i, 'MTQ'],
    [/^(km)$/i, 'KMT'],
    [/^(kg)$/i, 'KGM'],
    [/^(t|to|tonne)$/i, 'TNE'],
    [/^(l|liter|ltr)$/i, 'LTR'],
    [/^(psch|pauschal|pausch|pa)\.?$/i, 'LS'],
    [/^(satz|set)$/i, 'SET'],
    [/^(paar|pr)$/i, 'PR']
  ];
  function einheitCode(e) {
    const s = String(e || '').trim();
    for (const [re, code] of EINHEITEN) if (re.test(s)) return code;
    return 'C62';
  }

  /* Zusammenführen zweier Datenstände (Mehrplatzbetrieb).
     Jeder Datensatz trägt _ts (Zeitpunkt der letzten Änderung). Der neuere gewinnt.
     Gelöschte Datensätze stehen mit Zeitpunkt in "geloescht". Zähler der Nummernkreise
     laufen nie rückwärts, damit keine Rechnungsnummer doppelt entsteht. */
  const SAMMLUNGEN = ['kunden', 'projekte', 'artikel', 'belege', 'zeiten', 'termine', 'stempel', 'fotos', 'mobilSync', 'berichte', 'aufmasse'];
  function mergeDb(a, b) {
    if (!a) return b;
    if (!b) return a;
    const out = { ...a, ...b };
    const tomb = { ...(a.geloescht || {}) };
    for (const [id, ts] of Object.entries(b.geloescht || {})) tomb[id] = Math.max(tomb[id] || 0, ts);
    const grenze = Date.now() - 180 * 864e5;
    for (const [id, ts] of Object.entries(tomb)) if (ts < grenze) delete tomb[id];
    out.geloescht = tomb;
    for (const col of SAMMLUNGEN) {
      const map = new Map();
      for (const r of a[col] || []) map.set(r.id, r);
      for (const r of b[col] || []) {
        const alt = map.get(r.id);
        if (!alt || (r._ts || 0) >= (alt._ts || 0)) map.set(r.id, r);
      }
      out[col] = [...map.values()].filter(r => !(tomb[r.id] && tomb[r.id] >= (r._ts || 0)));
    }
    const sa = a.settings || {};
    const sb = b.settings || {};
    const settings = JSON.parse(JSON.stringify((sb._ts || 0) >= (sa._ts || 0) ? sb : sa));
    settings.nummern = settings.nummern || {};
    for (const kind of new Set([...Object.keys(sa.nummern || {}), ...Object.keys(sb.nummern || {})])) {
      const na = sa.nummern?.[kind];
      const nb = sb.nummern?.[kind];
      settings.nummern[kind] = { ...(na || {}), ...(settings.nummern[kind] || nb) };
      settings.nummern[kind].next = Math.max(na?.next || 0, nb?.next || 0, settings.nummern[kind].next || 0);
    }
    out.settings = settings;
    return out;
  }

  function stundenAus(von, bis, pause) {
    if (!von || !bis) return 0;
    const m = s => { const [h, mi] = String(s).split(':').map(Number); return h * 60 + (mi || 0); };
    let diff = m(bis) - m(von);
    if (diff < 0) diff += 24 * 60;
    return round2(Math.max(0, diff - num(pause)) / 60);
  }

  /* Aufmaß: Menge = Anzahl × Länge × Breite × Höhe (nur ausgefüllte Maße).
     Die Einheit folgt aus der Zahl der Maße: keins = Stk, eins = m, zwei = m², drei = m³. */
  function aufmassZeile(z) {
    const masse = [z.l, z.b, z.h].map(num).filter(v => v > 0);
    const anzahl = String(z.anzahl ?? '').trim() === '' ? 1 : num(z.anzahl);
    const menge = Math.round(masse.reduce((m, v) => m * v, anzahl) * 1000) / 1000;
    const einheit = ['Stk', 'm', 'm²', 'm³'][masse.length];
    const formel = [anzahl !== 1 || !masse.length ? String(anzahl).replace('.', ',') : null, ...masse.map(v => String(v).replace('.', ','))].filter(Boolean).join(' × ');
    return { menge: z.abzug ? -menge : menge, einheit, formel };
  }
  /* Fasst gleiche Bezeichnungen zusammen (Abzüge werden verrechnet) */
  function aufmassSummen(zeilen) {
    const map = new Map();
    for (const z of zeilen || []) {
      if (!String(z.bezeichnung || '').trim()) continue;
      const r = aufmassZeile(z);
      const key = z.bezeichnung.trim().toLowerCase() + '|' + r.einheit;
      const e = map.get(key) || { bezeichnung: z.bezeichnung.trim(), einheit: r.einheit, menge: 0, formeln: [] };
      e.menge = Math.round((e.menge + r.menge) * 1000) / 1000;
      e.formeln.push((z.abzug ? 'abzgl. ' : '') + r.formel + (z.ort ? ` (${z.ort})` : ''));
      map.set(key, e);
    }
    return [...map.values()];
  }

  /* Mahnwesen: Stufe 1 Zahlungserinnerung, 2 Mahnung, 3 Letzte Mahnung */
  const MAHNSTUFEN = ['', 'Zahlungserinnerung', 'Mahnung', 'Letzte Mahnung'];
  function naechsteMahnstufe(b) {
    const n = (b.mahnungen || []).length;
    return n >= 3 ? 0 : n + 1;
  }
  function mahnSumme(b, gebuehren) {
    const offen = calc(b).brutto;
    const geb = (b.mahnungen || []).reduce((s, m) => s + num(m.gebuehr), 0) + num(gebuehren || 0);
    return { offen: round2(offen), gebuehren: round2(geb), gesamt: round2(offen + geb) };
  }

  return { round2, num, calc, posSumme, einheitCode, mergeDb, SAMMLUNGEN, stundenAus, aufmassZeile, aufmassSummen, MAHNSTUFEN, naechsteMahnstufe, mahnSumme };
});
