/* Fatture inventate, calcolate a partire da oggi così la demo non invecchia.
   Sono veri file XML: passano dallo stesso lettore dei file caricati.
   Partite IVA e IBAN sono fittizi (banca 99999, inesistente). */
(function (g) {
  'use strict';
  const { piuGiorni, cent } = g.Lettore;

  function iban(conto) {
    const bban = 'X9999999999' + String(conto).padStart(12, '0');
    let resto = 0;
    for (const c of bban + 'IT00') for (const x of String(parseInt(c, 36))) resto = (resto * 10 + +x) % 97;
    return 'IT' + String(98 - resto).padStart(2, '0') + bban;
  }

  const S = (n, nome) => ({ piva: '99999990' + String(n).padStart(3, '0'), nome });
  const IO = S(1, 'Bottega Esempio Srl');
  const TRASPORTI = S(11, 'Trasporti Esempio Srl');
  const CARTA = S(12, 'Carta e Toner Demo Srl');
  const ENERGIA = S(13, 'Energia Prova Spa');
  const STUDIO = S(14, 'Studio Consulenza Modello');
  const PULIZIE = S(15, 'Pulizie Campione Snc');
  const SOFTWARE = S(16, 'Software Fittizio Srl');
  const ARREDI = S(17, 'Arredi Inventati Srl');
  const CLIENTI = [S(21, 'Hotel Esempio Spa'), S(22, 'Ristorante Demo Srl'), S(23, 'Libreria Prova Snc'), S(24, 'Palestra Campione Srl')];

  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const anagrafica = (s) => `<DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>${s.piva}</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>${esc(s.nome)}</Denominazione></Anagrafica>`;
  const sede = '<Sede><Indirizzo>Via Inventata 1</Indirizzo><CAP>38122</CAP><Comune>Trento</Comune><Provincia>TN</Provincia><Nazione>IT</Nazione></Sede>';

  // o: da, a, numero, data, netto, giorni, conto, tipo, ritenuta, rate, descrizione
  function xml(o) {
    const iva = cent(o.netto * 0.22);
    const totale = cent(o.netto + iva);
    const ritenuta = o.ritenuta ? cent(o.netto * 0.2) : 0;
    const rate = o.rate || [{ giorni: o.giorni, importo: cent(totale - ritenuta) }];
    const n = (x) => x.toFixed(2);
    return `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">
<FatturaElettronicaHeader>
<DatiTrasmissione><IdTrasmittente><IdPaese>IT</IdPaese><IdCodice>${o.da.piva}</IdCodice></IdTrasmittente><ProgressivoInvio>1</ProgressivoInvio><FormatoTrasmissione>FPR12</FormatoTrasmissione><CodiceDestinatario>0000000</CodiceDestinatario></DatiTrasmissione>
<CedentePrestatore>${anagrafica(o.da)}<RegimeFiscale>RF01</RegimeFiscale></DatiAnagrafici>${sede}</CedentePrestatore>
<CessionarioCommittente>${anagrafica(o.a)}</DatiAnagrafici>${sede}</CessionarioCommittente>
</FatturaElettronicaHeader>
<FatturaElettronicaBody>
<DatiGenerali><DatiGeneraliDocumento><TipoDocumento>${o.tipo || 'TD01'}</TipoDocumento><Divisa>EUR</Divisa><Data>${o.data}</Data><Numero>${esc(o.numero)}</Numero>${ritenuta ? `<DatiRitenuta><TipoRitenuta>RT02</TipoRitenuta><ImportoRitenuta>${n(ritenuta)}</ImportoRitenuta><AliquotaRitenuta>20.00</AliquotaRitenuta><CausalePagamento>A</CausalePagamento></DatiRitenuta>` : ''}<ImportoTotaleDocumento>${n(totale)}</ImportoTotaleDocumento></DatiGeneraliDocumento></DatiGenerali>
<DatiBeniServizi><DettaglioLinee><NumeroLinea>1</NumeroLinea><Descrizione>${esc(o.descrizione)}</Descrizione><PrezzoUnitario>${n(o.netto)}</PrezzoUnitario><PrezzoTotale>${n(o.netto)}</PrezzoTotale><AliquotaIVA>22.00</AliquotaIVA>${ritenuta ? '<Ritenuta>SI</Ritenuta>' : ''}</DettaglioLinee>
<DatiRiepilogo><AliquotaIVA>22.00</AliquotaIVA><ImponibileImporto>${n(o.netto)}</ImponibileImporto><Imposta>${n(iva)}</Imposta><EsigibilitaIVA>I</EsigibilitaIVA></DatiRiepilogo></DatiBeniServizi>
${o.tipo === 'TD04' ? '' : `<DatiPagamento><CondizioniPagamento>${rate.length > 1 ? 'TP01' : 'TP02'}</CondizioniPagamento>${rate.map((r) => `<DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento><DataScadenzaPagamento>${piuGiorni(o.data, r.giorni)}</DataScadenzaPagamento><ImportoPagamento>${n(r.importo)}</ImportoPagamento><IBAN>${iban(o.conto)}</IBAN></DettaglioPagamento>`).join('')}</DatiPagamento>
`}</FatturaElettronicaBody>
</p:FatturaElettronica>`;
  }

  function crea(oggi) {
    const g = (n) => piuGiorni(oggi, n);
    const v = [];
    const ricevuta = (da, conto, giorni, descrizione, righe) => righe.forEach(([quando, numero, netto, extra]) => {
      v.push({ da, a: IO, conto, giorni, descrizione, data: g(quando), numero: String(numero), netto, ...extra });
    });

    // Conto sostituito e pagamento urgente: la truffa classica
    ricevuta(TRASPORTI, 1111, 30, 'Trasporto merci', [
      [-186, 41, 520], [-155, 53, 575], [-125, 66, 498], [-94, 79, 610], [-64, 90, 540], [-33, 104, 587],
      [-3, 118, 1640, { conto: 987654, giorni: 7 }]]);
    // Stessa fattura mandata due volte con il numero scritto in modo diverso
    ricevuta(CARTA, 2222, 30, 'Cancelleria e toner', [
      [-102, 287, 214.5], [-55, 331, 168.9], [-12, 372, 296.4], [-6, `FT-0372/${g(-6).slice(0, 4)}`, 296.4]]);
    // Bolletta fuori scala
    ricevuta(ENERGIA, 3333, 20, 'Fornitura energia elettrica', [
      [-160, 'E1022', 311.2], [-130, 'E1187', 298.75], [-99, 'E1340', 334.1], [-69, 'E1502', 322.6], [-38, 'E1671', 345.9], [-8, 'E1833', 1184.3]]);
    // Casi regolari che NON devono far scattare avvisi: ritenuta d'acconto e canone fisso
    ricevuta(STUDIO, 4444, 30, 'Consulenza contabile', [
      [-150, 12, 600, { ritenuta: true }], [-60, 19, 600, { ritenuta: true }], [-15, 24, 600, { ritenuta: true }]]);
    ricevuta(PULIZIE, 5555, 30, 'Servizio di pulizia, canone mensile', [
      [-135, 60, 380], [-105, 71, 380], [-74, 83, 380], [-44, 95, 380], [-13, 107, 380]]);
    // Rate che superano il totale
    ricevuta(SOFTWARE, 6666, 30, 'Licenze gestionale', [
      [-200, 'A/31', 900], [-20, 'A/58', 900, { rate: [{ giorni: 30, importo: 549 }, { giorni: 60, importo: 594 }] }]]);
    // Primo acquisto
    ricevuta(ARREDI, 7777, 60, 'Scaffalature magazzino', [[-5, 9, 2150]]);

    const [hotel, ristorante, libreria, palestra] = CLIENTI;
    [[hotel, -128, 1, 1850], [ristorante, -110, 2, 940], [libreria, -96, 3, 420], [hotel, -80, 4, 2100],
      [palestra, -71, 5, 1320], [ristorante, -52, 6, 1080], [libreria, -41, 7, 365], [hotel, -22, 8, 2480],
      [palestra, -14, 9, 760], [ristorante, -4, 10, 1150]].forEach(([a, quando, numero, netto]) => {
      v.push({ da: IO, a, conto: 8888, giorni: 30, descrizione: 'Fornitura prodotti', data: g(quando), numero: `${numero}/V`, netto });
    });
    v.push({ da: IO, a: hotel, conto: 8888, tipo: 'TD04', descrizione: 'Reso merce', data: g(-18), numero: '1/NC', netto: 180 });

    const file = v.map((o, i) => ({ nome: `IT${o.da.piva}_${String(i + 1).padStart(5, '0')}.xml`, xml: xml(o) }));
    // In fattura non c'è scritto se è stata pagata: nella demo lo stabiliamo noi.
    const aperte = new Set(['5/V', '6/V', '7/V']);
    const saldata = (r) => r.scadenza !== null && r.scadenza < oggi && !aperte.has(r.fattura.numero);
    return { file, saldata, azienda: 'IT' + IO.piva };
  }

  g.Demo = { crea, xml, iban, S };
})(globalThis);
