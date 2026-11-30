const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('node:child_process');
const zlib = require('zlib');
const { PDFDocument, PDFName, StandardFonts } = require('pdf-lib');
const { zugferdPdf } = require('../lib/zugferd.js');
const { erzeugeCII } = require('../src/erechnung.js');
const { settings, kunde, rechnung } = require('./fixtures');

test('ZUGFeRD-PDF enthält factur-x.xml, XMP mit PDF/A-3 und Output Intent', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText('Rechnung RE-2026-0001', { x: 50, y: 780, font: await doc.embedFont(StandardFonts.Helvetica) });
  const xml = erzeugeCII(rechnung, { settings, kunde }, 'zugferd');
  const out = await zugferdPdf(await doc.save(), xml, { title: 'Rechnung RE-2026-0001', author: settings.firma });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-zf-'));
  const f = path.join(dir, 'r.pdf');
  fs.writeFileSync(f, out);
  const liste = execFileSync('pdfdetach', ['-list', f]).toString();
  assert.match(liste, /factur-x\.xml/);
  // Anhang über die PDF-Struktur auslesen und mit der XML vergleichen
  const geladen = await PDFDocument.load(out);
  const names = geladen.catalog.lookup(PDFName.of('Names')).lookup(PDFName.of('EmbeddedFiles')).lookup(PDFName.of('Names'));
  assert.equal(names.lookup(0).decodeText(), 'factur-x.xml');
  const stream = names.lookup(1).lookup(PDFName.of('EF')).lookup(PDFName.of('F'));
  const raw = Buffer.from(stream.getContents());
  const inhalt = stream.dict.get(PDFName.of('Filter')) ? zlib.inflateSync(raw) : raw;
  assert.equal(inhalt.toString('utf8'), xml);

  const s = out.toString('latin1');
  assert.match(s, /\/AFRelationship \/Alternative/);
  assert.match(s, /\/AF \[/);
  assert.match(s, /\/Subtype \/text#2Fxml/);
  assert.match(s, /<pdfaid:part>3<\/pdfaid:part>/);
  assert.match(s, /<fx:ConformanceLevel>EN 16931<\/fx:ConformanceLevel>/);
  assert.match(s, /\/S \/GTS_PDFA1/);
  assert.match(s, /\/ID \[/);
  const info = execFileSync('pdfinfo', [f]).toString();
  assert.match(info, /Title:\s+Rechnung RE-2026-0001/);
});
