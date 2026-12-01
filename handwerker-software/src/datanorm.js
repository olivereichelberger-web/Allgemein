/* Import von Großhändler-Katalogen im Format Datanorm 4.0 (Artikelsätze A, Preisänderungen P)
   und Datanorm 5 (A-Sätze mit Dezimalpreis). Dateien sind meist in Codepage 850 (DOS) kodiert. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Codepage 850 für die Bytes 0x80 bis 0xFF
  const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';

  function dekodieren(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    // Gültiges UTF-8? Dann so lesen.
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), kodierung: 'UTF-8' };
    } catch { /* weiter */ }
    // Typische DOS-Umlaute (ä ö ü ß) sprechen für Codepage 850, sonst Windows-1252
    let dos = 0, win = 0;
    for (const b of u8) {
      if (b === 0x84 || b === 0x94 || b === 0x81 || b === 0xe1 || b === 0x8e || b === 0x99 || b === 0x9a) dos++;
      if (b === 0xe4 || b === 0xf6 || b === 0xfc || b === 0xdf || b === 0xc4 || b === 0xd6 || b === 0xdc) win++;
    }
    if (dos >= win) {
      let t = '';
      for (const b of u8) t += b < 128 ? String.fromCharCode(b) : CP850[b - 128];
      return { text: t, kodierung: 'CP850' };
    }
    return { text: new TextDecoder('windows-1252').decode(u8), kodierung: 'Windows-1252' };
  }

  const EINHEITEN = { STCK: 'Stk', STK: 'Stk', ST: 'Stk', STÜCK: 'Stk', PCE: 'Stk', M: 'm', MTR: 'm', LFM: 'm', M2: 'm²', QM: 'm²', MTK: 'm²', M3: 'm³', KG: 'kg', L: 'l', LTR: 'l', PAK: 'Pak', PAAR: 'Paar', SATZ: 'Satz', ROL: 'Rolle', ROLLE: 'Rolle', KAR: 'Karton', SET: 'Satz' };
  const einheit = e => EINHEITEN[String(e || '').trim().toUpperCase()] || String(e || '').trim() || 'Stk';
  const PREISEINHEIT = { '0': 1, '1': 10, '2': 100, '3': 1000 };

  function zahl(s, ganzzahlCent) {
    const t = String(s || '').trim();
    if (!t) return 0;
    if (ganzzahlCent && /^-?\d+$/.test(t)) return Number(t) / 100;
    return Number(t.replace(/\./g, '').replace(',', '.')) || 0;
  }

  /* Liefert die Artikel mit Listenpreis je Mengeneinheit */
  function parseDatanorm(text) {
    const artikel = new Map();
    const preise = new Map();
    let version = '';
    for (const roh of text.split(/\r?\n/)) {
      const zeile = roh.replace(/\s+$/, '');
      if (!zeile) continue;
      const f = zeile.split(';');
      const typ = f[0];
      if (typ === 'V') {
        // Vorlaufsatz: Version steht je nach Format an unterschiedlicher Stelle
        const m = zeile.match(/;0?(\d{2});EUR|;(04|05);/);
        version = (m && (m[1] || m[2])) || version;
        continue;
      }
      if (typ === 'A' && f.length >= 10) {
        // A;Kennzeichen;Artikelnummer;Textkennzeichen;Kurztext1;Kurztext2;Preiskennzeichen;Preiseinheit;Mengeneinheit;Preis;Rabattgruppe;Warengruppe;...
        const nr = f[2].trim();
        if (!nr || f[1] === 'L') { if (nr) artikel.delete(nr); continue; }
        const pe = PREISEINHEIT[f[7].trim()] || 1;
        const listenpreis = zahl(f[9], !f[9].includes(',') && !f[9].includes('.')) / pe;
        artikel.set(nr, {
          nummer: nr,
          bezeichnung: [f[4], f[5]].map(x => (x || '').trim()).filter(Boolean).join(' '),
          einheit: einheit(f[8]),
          listenpreis: Math.round(listenpreis * 10000) / 10000,
          preisart: f[6].trim() === '2' ? 'netto' : 'liste',
          rabattgruppe: (f[10] || '').trim(),
          warengruppe: (f[11] || '').trim(),
          preiseinheit: pe
        });
        continue;
      }
      if (typ === 'P' && f[1] === 'A') {
        // P;A;Artikelnummer;Preiskennzeichen;Preis;Rabattkennzeichen;Rabatt1;Rabatt2;Rabatt3 (bis zu 3 Artikel je Zeile)
        for (let i = 2; i + 2 < f.length; i += 7) {
          const nr = (f[i] || '').trim();
          if (!nr) continue;
          preise.set(nr, zahl(f[i + 2], !String(f[i + 2]).includes(',')));
        }
      }
    }
    for (const [nr, p] of preise) {
      const a = artikel.get(nr);
      // Preisänderungen gelten wie der A-Satz je Preiseinheit (1, 10, 100 oder 1000 Stück)
      if (a) a.listenpreis = Math.round(p / a.preiseinheit * 10000) / 10000;
    }
    return { artikel: [...artikel.values()].map(({ preiseinheit: _pe, ...a }) => a), preisAenderungen: preise.size, version };
  }

  /* Umrechnung in Werkbank-Artikel */
  /* Einkaufspreis:
     Nettopreis (Preiskennzeichen 2) ist dein Preis beim Großhändler, der Rabatt steckt schon drin.
     Listenpreis (Preiskennzeichen 1) wird um den Rabatt der Rabattgruppe gemindert,
     ohne Angabe für die Gruppe um den allgemeinen Rabatt. */
  function datanormZuArtikel(liste, { rabatt = 0, rabattGruppen = {}, aufschlag = 0, mwst = 19, praefix = '', filter = '' } = {}) {
    const f = String(filter || '').trim().toLowerCase();
    return liste
      .filter(a => !f || a.bezeichnung.toLowerCase().includes(f) || a.warengruppe.toLowerCase() === f || a.nummer.toLowerCase().startsWith(f))
      .map(a => {
        const gruppe = rabattGruppen[a.rabattgruppe];
        const r = a.preisart === 'netto' ? 0 : (gruppe !== undefined && gruppe !== '' ? Number(gruppe) : Number(rabatt)) || 0;
        const ek = Math.round(a.listenpreis * (1 - r / 100) * 100) / 100;
        return {
          nummer: (praefix ? praefix + '-' : '') + a.nummer,
          typ: 'Material',
          bezeichnung: a.bezeichnung,
          einheit: a.einheit,
          ek,
          preis: Math.round(ek * (1 + Number(aufschlag) / 100) * 100) / 100,
          mwst: Number(mwst),
          quelle: 'Datanorm',
          preisart: a.preisart,
          listenpreis: a.preisart === 'netto' ? undefined : a.listenpreis,
          rabattgruppe: a.rabattgruppe,
          warengruppe: a.warengruppe
        };
      });
  }

  /* Neue Artikel in den Bestand übernehmen.
     Ein Nettopreis (dein Preis beim Großhändler) hat immer Vorrang vor einem Listenpreis:
     Liest du erst die Nettopreise und danach den Katalog mit Listenpreisen ein,
     bleiben die Nettopreise stehen. Der Katalog ergänzt nur Bezeichnung und Listenpreis. */
  function datanormZusammenfuehren(bestand, neu, { ersetzen = true, neueId = () => Math.random().toString(36).slice(2), jetzt = Date.now() } = {}) {
    const index = new Map(bestand.map(a => [a.nummer, a]));
    const z = { angelegt: 0, aktualisiert: 0, nettoBehalten: 0 };
    for (const a of neu) {
      const alt = index.get(a.nummer);
      if (!alt) {
        const n = { id: neueId(), ...a, _ts: jetzt };
        if (n.listenpreis === undefined) delete n.listenpreis;
        bestand.push(n);
        index.set(n.nummer, n);
        z.angelegt++;
        continue;
      }
      if (!ersetzen) continue;
      Object.assign(alt, { bezeichnung: a.bezeichnung, einheit: a.einheit, warengruppe: a.warengruppe, rabattgruppe: a.rabattgruppe, quelle: 'Datanorm', _ts: jetzt });
      if (a.listenpreis !== undefined) alt.listenpreis = a.listenpreis;
      if (alt.preisart === 'netto' && a.preisart !== 'netto') {
        z.nettoBehalten++;
      } else {
        Object.assign(alt, { ek: a.ek, preis: a.preis, preisart: a.preisart });
        z.aktualisiert++;
      }
    }
    return z;
  }

  return { parseDatanorm, datanormZuArtikel, datanormZusammenfuehren, dekodiereDatanorm: dekodieren };
});
