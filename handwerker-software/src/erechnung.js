/* E-Rechnung nach EN 16931 in UN/CEFACT CII Syntax
   Ziel 'xrechnung': XRechnung 3.0 (eigenständige XML-Datei)
   Ziel 'zugferd'  : ZUGFeRD 2.3 / Factur-X Profil EN 16931 (XML im PDF) */
(function (root, factory) {
  const core = typeof module === 'object' && module.exports ? require('./core.js') : root;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';
  const { round2, num, calc, posSumme, einheitCode } = core;

  const x = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const amt = n => round2(n).toFixed(2);
  const qty = n => (Math.round(Number(n) * 10000) / 10000).toFixed(4);
  const d102 = iso => String(iso || '').replace(/-/g, '');
  const dt = iso => `<udt:DateTimeString format="102">${d102(iso)}</udt:DateTimeString>`;
  const addDays = (iso, days) => {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const KU_GRUND = 'Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG';

  function kundeName(k) {
    if (!k) return '';
    return k.firma || [k.vorname, k.nachname].filter(Boolean).join(' ');
  }

  function typeCode(b) {
    if (b.art === 'Gutschrift') return '381';
    if (b.art === 'Abschlagsrechnung') return '326';
    return '380';
  }

  function kategorie(b, rate) {
    if (b.kleinunternehmer) return 'E';
    if (Number(rate) === 0) return 'Z';
    return 'S';
  }

  /* Prüft die Pflichtangaben und liefert eine Liste fehlender Daten */
  function pruefeERechnung(b, ctx) {
    const s = ctx.settings || {};
    const k = ctx.kunde || {};
    const f = [];
    if (!b.nummer) f.push('Rechnung ist nicht festgeschrieben (keine Rechnungsnummer)');
    if (!s.firma) f.push('Einstellungen: Firmenname');
    if (!s.strasse || !s.plz || !s.ort) f.push('Einstellungen: vollständige Firmenadresse');
    if (!s.inhaber) f.push('Einstellungen: Inhaber / Ansprechpartner');
    if (!s.telefon) f.push('Einstellungen: Telefon');
    if (!s.email) f.push('Einstellungen: E-Mail');
    if (!s.ustid && !s.steuernummer) f.push('Einstellungen: Steuernummer oder USt-IdNr.');
    if (!s.iban) f.push('Einstellungen: IBAN');
    if (!kundeName(k)) f.push('Kunde: Name oder Firma');
    if (!k.plz || !k.ort) f.push('Kunde: PLZ und Ort');
    if (!k.email) f.push('Kunde: E-Mail (Pflicht als elektronische Adresse des Empfängers)');
    if (!(b.positionen || []).some(p => p.art !== 'Text')) f.push('Rechnung: mindestens eine Position');
    return f;
  }

  function erzeugeCII(b, ctx, ziel = 'xrechnung') {
    const s = ctx.settings;
    const k = ctx.kunde;
    const c = calc(b);
    const gutschrift = typeCode(b) === '381';
    const vz = gutschrift && c.netto < 0 ? -1 : 1; // Storno-Gutschrift: Beträge positiv ausweisen
    const land = v => (v || 'DE').toUpperCase();
    const guideline = ziel === 'zugferd'
      ? 'urn:cen.eu:en16931:2017'
      : 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0';
    const faellig = b.faellig || addDays(b.datum, num(b.zahlungsziel));

    let lineNr = 0;
    const lines = (b.positionen || []).filter(p => p.art !== 'Text').map(p => {
      lineNr++;
      const [name, ...rest] = String(p.bezeichnung || 'Position').split('\n');
      const rate = b.kleinunternehmer ? 0 : num(p.mwst);
      const kat = kategorie(b, rate);
      return `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>${lineNr}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>${x(name.trim() || 'Position')}</ram:Name>${rest.join('\n').trim() ? `
        <ram:Description>${x(rest.join('\n').trim())}</ram:Description>` : ''}
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice><ram:ChargeAmount>${amt(num(p.preis))}</ram:ChargeAmount></ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="${einheitCode(p.einheit)}">${qty(num(p.menge) * vz)}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${kat}</ram:CategoryCode>
          <ram:RateApplicablePercent>${amt(rate)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${amt(posSumme(p) * vz)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`;
    }).join('');

    const steuern = c.gruppen.map(g => {
      const kat = kategorie(b, g.rate);
      return `
      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${amt(g.betrag * vz)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>${kat === 'E' ? `
        <ram:ExemptionReason>${x(KU_GRUND)}</ram:ExemptionReason>` : ''}
        <ram:BasisAmount>${amt(g.basis * vz)}</ram:BasisAmount>
        <ram:CategoryCode>${kat}</ram:CategoryCode>
        <ram:RateApplicablePercent>${amt(g.rate)}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>`;
    }).join('');

    // BR-CO-26: ohne USt-IdNr. braucht der Verkäufer eine Kennung (BT-29) oder Registernummer (BT-30)
    const steuerReg = [
      s.ustid ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${x(s.ustid.replace(/\s/g, ''))}</ram:ID></ram:SpecifiedTaxRegistration>` : '',
      s.steuernummer ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${x(s.steuernummer)}</ram:ID></ram:SpecifiedTaxRegistration>` : ''
    ].filter(Boolean).join('\n        ');

    const buyerPerson = [k.vorname, k.nachname].filter(Boolean).join(' ');
    const leistung = b.leistungVon || b.leistungBis
      ? { von: b.leistungVon || b.leistungBis, bis: b.leistungBis || b.leistungVon }
      : null;
    const notes = [];
    if (b.betreff) notes.push(b.betreff);
    if (b.kleinunternehmer) notes.push(KU_GRUND);
    if (c.lohnBrutto && k.typ === 'Privat') notes.push(`Enthaltene Arbeitskosten nach § 35a EStG: ${amt(c.lohnBrutto)} EUR brutto`);

    return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>
    <ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${guideline}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${x(b.nummer)}</ram:ID>
    <ram:TypeCode>${typeCode(b)}</ram:TypeCode>
    <ram:IssueDateTime>${dt(b.datum)}</ram:IssueDateTime>${notes.map(n => `
    <ram:IncludedNote><ram:Content>${x(n)}</ram:Content></ram:IncludedNote>`).join('')}
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${lines}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>${x(k.leitwegId || k.nummer || b.nummer)}</ram:BuyerReference>
      <ram:SellerTradeParty>${!s.ustid ? `
        <ram:ID>${x(s.handelsregister || s.steuernummer)}</ram:ID>` : ''}
        <ram:Name>${x(s.firma)}</ram:Name>${s.handelsregister ? `
        <ram:SpecifiedLegalOrganization><ram:ID>${x(s.handelsregister)}</ram:ID></ram:SpecifiedLegalOrganization>` : ''}
        <ram:DefinedTradeContact>
          <ram:PersonName>${x(s.inhaber)}</ram:PersonName>
          <ram:TelephoneUniversalCommunication><ram:CompleteNumber>${x(s.telefon)}</ram:CompleteNumber></ram:TelephoneUniversalCommunication>
          <ram:EmailURIUniversalCommunication><ram:URIID>${x(s.email)}</ram:URIID></ram:EmailURIUniversalCommunication>
        </ram:DefinedTradeContact>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${x(s.plz)}</ram:PostcodeCode>
          <ram:LineOne>${x(s.strasse)}</ram:LineOne>
          <ram:CityName>${x(s.ort)}</ram:CityName>
          <ram:CountryID>${land(s.land)}</ram:CountryID>
        </ram:PostalTradeAddress>
        <ram:URIUniversalCommunication><ram:URIID schemeID="EM">${x(s.email)}</ram:URIID></ram:URIUniversalCommunication>
        ${steuerReg}
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:ID>${x(k.nummer)}</ram:ID>
        <ram:Name>${x(kundeName(k))}</ram:Name>${k.firma && buyerPerson ? `
        <ram:DefinedTradeContact><ram:PersonName>${x(buyerPerson)}</ram:PersonName></ram:DefinedTradeContact>` : ''}
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${x(k.plz)}</ram:PostcodeCode>
          <ram:LineOne>${x(k.strasse)}</ram:LineOne>
          <ram:CityName>${x(k.ort)}</ram:CityName>
          <ram:CountryID>${land(k.land)}</ram:CountryID>
        </ram:PostalTradeAddress>
        <ram:URIUniversalCommunication><ram:URIID schemeID="EM">${x(k.email)}</ram:URIID></ram:URIUniversalCommunication>${k.ustid ? `
        <ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${x(k.ustid.replace(/\s/g, ''))}</ram:ID></ram:SpecifiedTaxRegistration>` : ''}
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>${leistung ? '' : `
      <ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime>${dt(b.datum)}</ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>`}
    </ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:PaymentReference>${x(b.nummer)}</ram:PaymentReference>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount>
          <ram:IBANID>${x(String(s.iban || '').replace(/\s/g, ''))}</ram:IBANID>
          <ram:AccountName>${x(s.firma)}</ram:AccountName>
        </ram:PayeePartyCreditorFinancialAccount>${s.bic ? `
        <ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>${x(s.bic.replace(/\s/g, ''))}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>` : ''}
      </ram:SpecifiedTradeSettlementPaymentMeans>${steuern}${leistung ? `
      <ram:BillingSpecifiedPeriod>
        <ram:StartDateTime>${dt(leistung.von)}</ram:StartDateTime>
        <ram:EndDateTime>${dt(leistung.bis)}</ram:EndDateTime>
      </ram:BillingSpecifiedPeriod>` : ''}
      <ram:SpecifiedTradePaymentTerms>
        <ram:Description>${x(gutschrift ? 'Der Betrag wird Ihnen erstattet.' : `Zahlbar ohne Abzug bis ${faellig.split('-').reverse().join('.')}`)}</ram:Description>${gutschrift ? '' : `
        <ram:DueDateDateTime>${dt(faellig)}</ram:DueDateDateTime>`}
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${amt(c.netto * vz)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${amt(c.netto * vz)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${amt(c.mwst * vz)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${amt(c.brutto * vz)}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>${amt(c.brutto * vz)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>${ctx.original ? `
      <ram:InvoiceReferencedDocument>
        <ram:IssuerAssignedID>${x(ctx.original.nummer)}</ram:IssuerAssignedID>
        <ram:FormattedIssueDateTime><qdt:DateTimeString format="102">${d102(ctx.original.datum)}</qdt:DateTimeString></ram:FormattedIssueDateTime>
      </ram:InvoiceReferencedDocument>` : ''}
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;
  }

  return { erzeugeCII, pruefeERechnung, eRechnungTypeCode: typeCode };
});
