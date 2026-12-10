/* Legge una fattura elettronica (XML o XML firmato .p7m) e la trasforma in un oggetto semplice.
   Non scrive nulla sulla pagina e non usa la rete. */
(function (g) {
  'use strict';

  // ---------- Dal file al testo ----------

  // Un elemento ASN.1: tipo, inizio e fine del contenuto, posizione del successivo.
  function leggiElemento(b, pos) {
    if (pos + 2 > b.length) throw new Error('firma incompleta');
    const tag = b[pos];
    let len = b[pos + 1];
    let start = pos + 2;
    if (len === 0x80) { // lunghezza non dichiarata: finisce con due zeri
      let p = start;
      while (!(b[p] === 0 && b[p + 1] === 0)) p = leggiElemento(b, p).next;
      return { tag, start, end: p, next: p + 2 };
    }
    if (len > 0x80) {
      const n = len & 0x7f;
      len = 0;
      for (let i = 0; i < n; i++) len = len * 256 + b[start + i];
      start += n;
    }
    if (!(start + len <= b.length)) throw new Error('firma incompleta');
    return { tag, start, end: start + len, next: start + len };
  }

  function figli(b, el) {
    const out = [];
    for (let p = el.start; p < el.end;) { const f = leggiElemento(b, p); out.push(f); p = f.next; }
    return out;
  }

  function pezzi(b, el) {
    return el.tag & 0x20 ? figli(b, el).flatMap((f) => pezzi(b, f)) : [b.subarray(el.start, el.end)];
  }

  function unisci(parti) {
    const out = new Uint8Array(parti.reduce((s, p) => s + p.length, 0));
    let i = 0;
    for (const p of parti) { out.set(p, i); i += p.length; }
    return out;
  }

  // Toglie la busta della firma digitale. NON verifica la firma: lo fa già il Sistema di Interscambio.
  function estraiP7m(bytes) {
    if (bytes[0] !== 0x30) { // a volte il file è in base64
      const testo = new TextDecoder('latin1').decode(bytes).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
      bytes = Uint8Array.from(atob(testo), (c) => c.charCodeAt(0));
    }
    const busta = figli(bytes, leggiElemento(bytes, 0));       // tipo, [0] SignedData
    const firmato = figli(bytes, figli(bytes, busta[1])[0]);   // versione, algoritmi, contenuto, ...
    const contenuto = figli(bytes, firmato[2]);                // tipo, [0] dati
    return unisci(pezzi(bytes, contenuto[1]));
  }

  function testoDaFile(buffer, nome) {
    let bytes = new Uint8Array(buffer);
    if (/\.p7m$/i.test(nome)) {
      try { bytes = estraiP7m(bytes); } catch (e) { throw new Error('non riesco ad aprire il file firmato'); }
    }
    const inizio = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
    const enc = (inizio.match(/encoding=["']([\w-]+)["']/i) || [])[1] || 'utf-8';
    let dec;
    try { dec = new TextDecoder(enc); } catch (e) { dec = new TextDecoder('utf-8'); }
    return dec.decode(bytes);
  }

  // ---------- Dal testo alla fattura ----------

  const tutti = (n, nome) => (n ? [...n.children].filter((c) => c.localName === nome) : []);
  const nodo = (n, percorso) => percorso.split('/').reduce((x, nome) => tutti(x, nome)[0], n);
  const testo = (n, percorso) => { const x = nodo(n, percorso); return x ? x.textContent.trim() : ''; };
  const numero = (n, percorso) => { const t = testo(n, percorso); return t === '' || isNaN(+t) ? null : +t; };
  const cent = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
  const giorno = (t) => (/^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null);

  function piuGiorni(data, n) {
    const d = new Date(data + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const distanza = (da, a) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(da + 'T00:00:00Z')) / 864e5);

  function soggetto(n) {
    const an = nodo(n, 'DatiAnagrafici');
    const paese = testo(an, 'IdFiscaleIVA/IdPaese').toUpperCase();
    const codice = testo(an, 'IdFiscaleIVA/IdCodice').toUpperCase();
    const cf = testo(an, 'CodiceFiscale').toUpperCase();
    const nome = testo(an, 'Anagrafica/Denominazione')
      || [testo(an, 'Anagrafica/Nome'), testo(an, 'Anagrafica/Cognome')].filter(Boolean).join(' ');
    const id = codice ? paese + codice : cf;
    return { id, paese: paese || 'IT', nome: nome || id || 'Senza nome' };
  }

  function leggiCorpo(corpo, fornitore, cliente, file) {
    const gen = nodo(corpo, 'DatiGenerali/DatiGeneraliDocumento');
    const data = giorno(testo(gen, 'Data'));
    const num = testo(gen, 'Numero');
    if (!gen || !data || !num) throw new Error('mancano numero o data della fattura');

    const riepiloghi = tutti(nodo(corpo, 'DatiBeniServizi'), 'DatiRiepilogo').map((r) => ({
      aliquota: numero(r, 'AliquotaIVA') || 0,
      imponibile: numero(r, 'ImponibileImporto') || 0,
      imposta: numero(r, 'Imposta') || 0,
      arrotondamento: numero(r, 'Arrotondamento') || 0,
      split: testo(r, 'EsigibilitaIVA') === 'S',
    }));
    const somma = (f) => cent(riepiloghi.reduce((s, r) => s + f(r), 0));
    const imponibile = somma((r) => r.imponibile);
    const imposta = somma((r) => r.imposta);
    const calcolato = somma((r) => r.imponibile + r.imposta + r.arrotondamento);
    const dichiarato = numero(gen, 'ImportoTotaleDocumento');

    const rate = tutti(corpo, 'DatiPagamento').flatMap((p) => tutti(p, 'DettaglioPagamento')).map((d) => {
      const rif = giorno(testo(d, 'DataRiferimentoTerminiPagamento')) || data;
      const gg = numero(d, 'GiorniTerminiPagamento');
      return {
        scadenza: giorno(testo(d, 'DataScadenzaPagamento')) || (gg !== null ? piuGiorni(rif, gg) : null),
        importo: numero(d, 'ImportoPagamento') || 0,
        modalita: testo(d, 'ModalitaPagamento'),
        iban: testo(d, 'IBAN').replace(/\s+/g, '').toUpperCase(),
      };
    });

    const tipo = testo(gen, 'TipoDocumento');
    const totale = dichiarato !== null ? dichiarato : calcolato;
    return {
      id: [fornitore.id, tipo, num, data, totale.toFixed(2)].join('|'),
      file, fornitore, cliente, tipo, numero: num, data,
      divisa: testo(gen, 'Divisa') || 'EUR',
      totale, dichiarato, calcolato, imponibile, imposta,
      impostaSplit: somma((r) => (r.split ? r.imposta : 0)),
      ritenuta: cent(tutti(gen, 'DatiRitenuta').reduce((s, r) => s + (numero(r, 'ImportoRitenuta') || 0), 0)),
      bollo: numero(gen, 'DatiBollo/ImportoBollo') || 0,
      rate,
      notaCredito: tipo === 'TD04' || tipo === 'TD08',
      // Documenti che il cliente manda a se stesso (reverse charge, acquisti esteri): niente da pagare.
      integrazione: ['TD16', 'TD17', 'TD18', 'TD19', 'TD20', 'TD21', 'TD22', 'TD23', 'TD27', 'TD28', 'TD29'].includes(tipo),
    };
  }

  // Un file può contenere più fatture: restituisce sempre un elenco.
  function leggiXml(xml, file) {
    const doc = new DOMParser().parseFromString(xml.replace(/^﻿/, ''), 'application/xml');
    const radice = doc.documentElement;
    if (!radice || doc.getElementsByTagName('parsererror').length) throw new Error('il file XML è rovinato o incompleto');
    if (radice.localName === 'FatturaElettronicaSemplificata') throw new Error('è una fattura semplificata, formato non ancora gestito');
    if (radice.localName !== 'FatturaElettronica') throw new Error('non è una fattura elettronica');
    const testa = nodo(radice, 'FatturaElettronicaHeader');
    const corpi = tutti(radice, 'FatturaElettronicaBody');
    if (!testa || !corpi.length) throw new Error('la fattura è incompleta');
    const fornitore = soggetto(nodo(testa, 'CedentePrestatore'));
    const cliente = soggetto(nodo(testa, 'CessionarioCommittente'));
    return corpi.map((c) => leggiCorpo(c, fornitore, cliente, file));
  }

  g.Lettore = { testoDaFile, leggiXml, piuGiorni, distanza, cent };
})(globalThis);
