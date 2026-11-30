/* DATEV Buchungsstapel im Format EXTF 700 (Kategorie 21, Version 13) */
(function (root, factory) {
  const core = typeof module === 'object' && module.exports ? require('./core.js') : root;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';
  const { calc, round2 } = core;

  const KONTEN = {
    SKR03: { erloes19: '8400', erloes7: '8300', erloes0: '8200', erloesKU: '8195', bank: '1200' },
    SKR04: { erloes19: '4400', erloes7: '4300', erloes0: '4200', erloesKU: '4185', bank: '1800' }
  };

  const DATEV_DEFAULT = {
    beraterNr: '', mandantNr: '', kontenrahmen: 'SKR03', sachkontenlaenge: 4, wjBeginn: 1,
    debitorStart: 10000, ...KONTEN.SKR03
  };

  const q = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const betrag = n => round2(Math.abs(n)).toFixed(2).replace('.', ',');
  const ttmm = iso => iso ? iso.slice(8, 10) + iso.slice(5, 7) : '';
  const kurz = (s, n) => String(s ?? '').replace(/[\r\n;]+/g, ' ').slice(0, n);

  function debitorNr(k, cfg) {
    if (k?.debitor) return String(k.debitor);
    const n = parseInt(String(k?.nummer || '').replace(/\D/g, ''), 10) || 0;
    return String(Number(cfg.debitorStart || 10000) + n);
  }

  function erloesKonto(b, rate, cfg) {
    if (b.kleinunternehmer) return cfg.erloesKU;
    if (rate >= 19) return cfg.erloes19;
    if (rate >= 7) return cfg.erloes7;
    return cfg.erloes0;
  }

  /* Liefert die Buchungszeilen ohne Kopf, zum Prüfen und Anzeigen */
  function datevBuchungen(db, von, bis, mitZahlungen = true) {
    const cfg = { ...DATEV_DEFAULT, ...(db.settings.datev || {}) };
    const out = [];
    const kunden = new Map(db.kunden.map(k => [k.id, k]));
    const rechnungen = db.belege.filter(b => b.typ === 'rechnung' && b.nummer && b.status !== 'Entwurf');
    for (const b of rechnungen) {
      const k = kunden.get(b.kundeId);
      const name = k ? (k.firma || [k.vorname, k.nachname].filter(Boolean).join(' ')) : '';
      // Stornierte Originalrechnungen bleiben gebucht, die Stornogutschrift bucht gegen.
      if (b.datum >= von && b.datum <= bis) {
        const c = calc(b);
        for (const g of c.gruppen) {
          const brutto = round2(g.basis + g.betrag);
          if (!brutto) continue;
          out.push({
            umsatz: brutto, sh: brutto >= 0 ? 'S' : 'H',
            konto: debitorNr(k, cfg), gegenkonto: erloesKonto(b, g.rate, cfg),
            datum: b.datum, beleg: b.nummer, text: kurz(`${name} ${b.betreff || ''}`.trim(), 60)
          });
        }
      }
      if (mitZahlungen && b.status === 'Bezahlt' && b.bezahltAm && b.bezahltAm >= von && b.bezahltAm <= bis) {
        const brutto = calc(b).brutto;
        out.push({
          umsatz: brutto, sh: brutto >= 0 ? 'S' : 'H',
          konto: cfg.bank, gegenkonto: debitorNr(k, cfg),
          datum: b.bezahltAm, beleg: b.nummer, text: kurz(`Zahlung ${name}`, 60)
        });
      }
    }
    return out.sort((a, b) => (a.datum + a.beleg).localeCompare(b.datum + b.beleg));
  }

  function datevExport(db, von, bis, mitZahlungen = true, jetzt = new Date()) {
    const cfg = { ...DATEV_DEFAULT, ...(db.settings.datev || {}) };
    const z = n => String(n).padStart(2, '0');
    const stamp = `${jetzt.getFullYear()}${z(jetzt.getMonth() + 1)}${z(jetzt.getDate())}${z(jetzt.getHours())}${z(jetzt.getMinutes())}${z(jetzt.getSeconds())}000`;
    const jahr = von.slice(0, 4);
    const wjMonat = Number(cfg.wjBeginn) || 1;
    const wj = `${Number(von.slice(5, 7)) < wjMonat ? Number(jahr) - 1 : jahr}${z(wjMonat)}01`;
    const kopf = [
      q('EXTF'), 700, 21, q('Buchungsstapel'), 13, stamp, '', q('RE'), q(''), q(''),
      cfg.beraterNr || '', cfg.mandantNr || '', wj, Number(cfg.sachkontenlaenge) || 4,
      von.replace(/-/g, ''), bis.replace(/-/g, ''), q(kurz(`Werkbank ${von} bis ${bis}`, 30)), q(''),
      1, 0, 0, q('EUR'), '', q(''), '', '', q(cfg.kontenrahmen === 'SKR04' ? '04' : '03'), '', '', q(''), q('')
    ].join(';');
    const spalten = [
      'Umsatz (ohne Soll/Haben-Kz)', 'Soll/Haben-Kennzeichen', 'WKZ Umsatz', 'Kurs', 'Basis-Umsatz', 'WKZ Basis-Umsatz',
      'Konto', 'Gegenkonto (ohne BU-Schlüssel)', 'BU-Schlüssel', 'Belegdatum', 'Belegfeld 1', 'Belegfeld 2', 'Skonto', 'Buchungstext'
    ].join(';');
    const zeilen = datevBuchungen(db, von, bis, mitZahlungen).map(r => [
      betrag(r.umsatz), q(r.sh), q('EUR'), '', '', q(''),
      r.konto, r.gegenkonto, q(''), ttmm(r.datum), q(kurz(r.beleg, 36)), q(''), '', q(r.text)
    ].join(';'));
    return { text: [kopf, spalten, ...zeilen].join('\r\n') + '\r\n', anzahl: zeilen.length };
  }

  return { datevExport, datevBuchungen, DATEV_KONTEN: KONTEN, DATEV_DEFAULT, datevDebitorNr: debitorNr };
});
