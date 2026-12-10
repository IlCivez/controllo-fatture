// Apri test/index.html con un doppio clic: ogni riga è una prova.
const IO = Demo.S(1, 'Io'), LORO = Demo.S(2, 'Loro');
let n = 0;
const f = (o) => Lettore.leggiXml(Demo.xml({ da: LORO, a: IO, conto: 1, giorni: 30, numero: String(++n), netto: 100 + n, descrizione: 'x', ...o }), 'prova.xml')[0];
const serie = (quante, o) => Array.from({ length: quante }, (_, i) => f({ data: `2026-0${i + 1}-10`, ...o }));
const codici = (lista, x, dec) => Controlli.analizza(lista, dec).get(x.id).map((a) => a.codice + ':' + a.gravita).join(' ');
const cambia = (x, da, a) => { const t = x.replace(da, a); if (t === x) throw new Error('sostituzione non riuscita: ' + da); return t; };
const base = (o) => Demo.xml({ da: LORO, a: IO, conto: 1, giorni: 30, numero: 'Z1', netto: 100, data: '2026-03-10', descrizione: 'x', ...o });
const leggi = (x) => Lettore.leggiXml(x, 'x.xml');
const byte = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const errore = (fn) => { try { fn(); return 'nessun errore'; } catch (e) { return e.message; } };

const prove = [
  ['Legge numero, data, totale e scadenza', () => { const x = leggi(base())[0]; return [x.numero, x.data, x.totale, x.rate[0].scadenza, x.fornitore.nome].join(); }, 'Z1,2026-03-10,122,2026-04-09,Loro'],
  ['Calcola la scadenza dai giorni se manca la data', () => leggi(cambia(base(), /<DataScadenzaPagamento>.*?<\/DataScadenzaPagamento>/, '<GiorniTerminiPagamento>45</GiorniTerminiPagamento>'))[0].rate[0].scadenza, '2026-04-24'],
  ['Legge un file con due fatture', () => { const x = base(); const c = x.match(/<FatturaElettronicaBody>[\s\S]*<\/FatturaElettronicaBody>/)[0]; return leggi(x.replace(c, () => c + c.replace('Z1', 'Z2'))).length; }, 2],
  ['Legge un file firmato .p7m', () => leggi(Lettore.testoDaFile(byte(FIRMATI.der).buffer, 'a.xml.p7m'))[0].fornitore.nome, 'Bottega Esempio Srl'],
  ['Legge un .p7m a blocchi', () => leggi(Lettore.testoDaFile(byte(FIRMATI.ber).buffer, 'a.xml.p7m'))[0].fornitore.nome, 'Bottega Esempio Srl'],
  ['Legge un .p7m in base64', () => leggi(Lettore.testoDaFile(new TextEncoder().encode(FIRMATI.der).buffer, 'a.xml.p7m'))[0].fornitore.nome, 'Bottega Esempio Srl'],
  ['Rispetta la codifica windows-1252', () => { const t = cambia(cambia(base(), 'UTF-8', 'windows-1252'), 'Loro', 'Caffè'); return leggi(Lettore.testoDaFile(Uint8Array.from(t, (c) => c.charCodeAt(0)).buffer, 'a.xml'))[0].fornitore.nome; }, 'Caffè'],
  ['Rifiuta un XML rovinato', () => errore(() => leggi('<a><b></a>')), 'il file XML è rovinato o incompleto'],
  ['Rifiuta un file che non è una fattura', () => errore(() => leggi('<a/>')), 'non è una fattura elettronica'],
  ['Rifiuta un .p7m finto', () => errore(() => Lettore.testoDaFile(new Uint8Array([0x30, 5, 1]).buffer, 'a.p7m')), 'non riesco ad aprire il file firmato'],

  ['Riconosce un IBAN valido (esempio ufficiale)', () => Controlli.ibanValido('IT60X0542811101000000123456'), true],
  ['Riconosce un IBAN estero valido', () => Controlli.ibanValido('DE89370400440532013000'), true],
  ['Riconosce un IBAN con una cifra sbagliata', () => Controlli.ibanValido('IT60X0542811101000000123457'), false],
  ['FT-0118/2026 e 118 sono lo stesso numero', () => Controlli.numeroPulito('FT-0118/2026', '2026-05-01') === Controlli.numeroPulito('118', '2026-05-01'), true],
  ['118 e 118/A sono numeri diversi', () => Controlli.numeroPulito('118/A', '2026-05-01') === Controlli.numeroPulito('118', '2026-05-01'), false],

  ['Fatture regolari: nessun avviso', () => { const s = serie(5); return codici(s, s[4]); }, ''],
  ['IBAN cambiato dopo più fatture: avviso alto', () => { const s = serie(4), x = f({ data: '2026-06-10', conto: 9 }); return codici([...s, x], x); }, 'iban-cambiato:alta'],
  ['IBAN cambiato dopo una sola fattura: avviso medio', () => { const s = serie(1), x = f({ data: '2026-06-10', conto: 9 }); return codici([...s, x], x); }, 'iban-cambiato:media'],
  ['Il conto nuovo viene segnalato anche la volta dopo', () => { const s = serie(4), x = f({ data: '2026-06-10', conto: 9 }), y = f({ data: '2026-07-10', conto: 9 }); return codici([...s, x, y], y); }, 'iban-cambiato:alta'],
  ['Confermato da una persona, non viene più segnalato', () => { const s = serie(4), x = f({ data: '2026-06-10', conto: 9 }), y = f({ data: '2026-07-10', conto: 9 }); return codici([...s, x, y], y, { [x.id]: 'ok' }); }, ''],
  ['Se è bloccata, il conto resta sospetto', () => { const s = serie(4), x = f({ data: '2026-06-10', conto: 9 }), y = f({ data: '2026-07-10', conto: 9 }); return codici([...s, x, y], y, { [x.id]: 'blocca' }); }, 'iban-cambiato:alta'],
  ['IBAN scritto male', () => { const a = serie(1), x = leggi(cambia(base(), /<IBAN>.*?<\/IBAN>/, '<IBAN>IT60X0542811101000000123457</IBAN>'))[0]; return codici([...a, x], x); }, 'iban-errato:alta'],
  ['Stesso numero scritto in due modi', () => { const a = f({ data: '2026-05-01', numero: '118', netto: 50 }), b = f({ data: '2026-05-20', numero: 'FT-118/2026', netto: 50 }); return codici([a, b], b); }, 'doppione:alta'],
  ['Stesso numero un anno dopo: normale', () => { const a = f({ data: '2025-05-01', numero: '118' }), b = f({ data: '2026-05-01', numero: '118' }); return codici([a, b], b); }, ''],
  ['Canone mensile identico: nessun avviso', () => { const s = serie(5, { netto: 380 }); return codici(s, s[4]); }, ''],
  ['Stesso importo dopo pochi giorni', () => { const a = f({ data: '2026-05-01', netto: 50 }), b = f({ data: '2026-05-05', netto: 50 }); return codici([a, b], b); }, 'doppione:media'],
  ['Importo fuori scala', () => { const s = serie(4), x = f({ data: '2026-06-10', netto: 900 }); return codici([...s, x], x); }, 'importo:media'],
  ['Scadenza accorciata', () => { const s = serie(4), x = f({ data: '2026-06-10', giorni: 5 }); return codici([...s, x], x); }, 'scadenza:media'],
  ['Scadenza precedente alla fattura', () => { const s = serie(1), x = f({ data: '2026-06-10', giorni: -5 }); return codici([...s, x], x); }, 'scadenza:media'],
  ['Ritenuta d’acconto: i conti tornano', () => { const s = serie(1), x = f({ data: '2026-06-10', ritenuta: true }); return codici([...s, x], x); }, ''],
  ['Split payment: i conti tornano', () => { const a = serie(1), x = leggi(cambia(cambia(base(), '<EsigibilitaIVA>I<', '<EsigibilitaIVA>S<'), '<ImportoPagamento>122.00', '<ImportoPagamento>100.00'))[0]; return codici([...a, x], x); }, ''],
  ['Rate diverse dal totale', () => { const a = serie(1), x = leggi(cambia(base(), '<ImportoPagamento>122.00', '<ImportoPagamento>212.00'))[0]; return codici([...a, x], x); }, 'conti:media'],
  ['Totale diverso da imponibile più IVA', () => { const a = serie(1), x = leggi(cambia(cambia(base(), '<ImportoTotaleDocumento>122.00', '<ImportoTotaleDocumento>132.00'), '<ImportoPagamento>122.00', '<ImportoPagamento>132.00'))[0]; return codici([...a, x], x); }, 'conti:media'],
  ['Unica fattura del fornitore: solo una nota', () => { const x = f({ data: '2026-06-10' }); return codici([x], x); }, 'nuovo:nota'],

  ['La nota di credito riduce l’IVA e non va pagata', () => { const a = f({ data: '2026-05-01', netto: 100 }), b = f({ data: '2026-05-09', netto: 50, tipo: 'TD04' }); return Controlli.ivaPerMese([], [a, b])[0].acquisti + ' ' + Controlli.scadenzario([a, b]).length; }, '11 1'],
  ['Demo: solo gli avvisi previsti', () => { const d = Demo.crea('2026-12-10'), t = d.file.flatMap((x) => leggi(x.xml)), r = t.filter((x) => x.cliente.id === d.azienda); return [...Controlli.analizza(r)].filter(([, a]) => a.length).map(([id, a]) => r.find((x) => x.id === id).fornitore.nome.split(' ')[0] + '=' + a.map((y) => y.codice)).sort().join(' '); },
    'Arredi=nuovo Carta=doppione Energia=importo Software=conti Trasporti=iban-cambiato,importo,scadenza'],
  ['Demo: stesso esito a ogni fine mese e a cavallo d’anno', () => ['2026-12-31', '2027-01-03', '2027-03-01', '2028-02-29'].map((g) => { const d = Demo.crea(g), t = d.file.flatMap((x) => leggi(x.xml)), r = t.filter((x) => x.cliente.id === d.azienda); return [...Controlli.analizza(r).values()].filter((a) => a.length).length; }).join(), '5,5,5,5'],
];

let rotte = 0;
for (const [nome, fn, atteso] of prove) {
  let avuto;
  try { avuto = fn(); } catch (e) { avuto = 'ERRORE ' + e.message; }
  const bene = avuto === atteso;
  if (!bene) rotte++;
  const li = document.createElement('li');
  li.className = bene ? 'ok' : 'no';
  li.textContent = (bene ? '✓ ' : '✗ ') + nome + (bene ? '' : `. Atteso: ${atteso}. Ottenuto: ${avuto}`);
  document.getElementById('prove').append(li);
}
document.getElementById('esito').textContent = rotte ? `${rotte} prove fallite su ${prove.length}` : `Tutte le ${prove.length} prove superate`;
