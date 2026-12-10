/* Pagina: mostra i risultati e raccoglie le decisioni. Tutto resta in memoria e sparisce chiudendo la scheda. */
(function () {
  'use strict';
  const { testoDaFile, leggiXml, distanza, cent } = Lettore;
  const { SOGLIE, GRAVITA, analizza, gravitaMassima, trovaAzienda, scadenzario, ivaPerMese, euro, data } = Controlli;
  const $ = (id) => document.getElementById(id);

  const adesso = new Date();
  const oggi = [adesso.getFullYear(), String(adesso.getMonth() + 1).padStart(2, '0'), String(adesso.getDate()).padStart(2, '0')].join('-');

  const ETICHETTE = { alta: 'Non pagare prima di verificare', media: 'Da controllare', nota: 'Da sapere' };
  let stato;

  // Crea un elemento. I testi delle fatture passano sempre da qui come testo, mai come HTML.
  function h(tag, attr, ...dentro) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attr || {})) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v != null) el.setAttribute(k, v);
    }
    el.append(...dentro.flat(9).filter((x) => x != null && x !== false));
    return el;
  }
  const quante = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;

  // ---------- Dati ----------

  function nuovoStato(demo) {
    return { demo, fatture: [], azienda: null, decisioni: {}, note: {}, saldate: new Set(), verso: 'pagare' };
  }

  function aggiungi(fatture) {
    const presenti = new Set(stato.fatture.map((f) => f.id));
    let ripetute = 0;
    for (const f of fatture) {
      if (presenti.has(f.id)) { ripetute++; continue; }
      presenti.add(f.id);
      stato.fatture.push(f);
    }
    return ripetute;
  }

  function caricaDemo() {
    stato = nuovoStato(true);
    const demo = Demo.crea(oggi);
    aggiungi(demo.file.flatMap((f) => leggiXml(f.xml, f.nome)));
    stato.azienda = demo.azienda;
    for (const r of scadenzario(stato.fatture)) if (demo.saldata(r)) stato.saldate.add(r.chiave);
  }

  async function caricaFile(elenco) {
    const lette = [];
    const errori = [];
    for (const file of elenco) {
      try {
        if (!/\.(xml|p7m)$/i.test(file.name)) throw new Error('servono file .xml o .p7m');
        lette.push(...leggiXml(testoDaFile(await file.arrayBuffer(), file.name), file.name));
      } catch (e) { errori.push(`${file.name}: ${e.message}`); }
    }
    let ripetute = 0;
    if (lette.length) {
      if (stato.demo) stato = nuovoStato(false);
      ripetute = aggiungi(lette);
      const soggetti = trovaAzienda(stato.fatture);
      if (!stato.aziendaScelta) stato.azienda = soggetti[0].id;
      history.replaceState(null, '', '#controlli');
    }
    disegna();
    $('messaggi').replaceChildren(
      lette.length ? h('p', { class: 'esito' }, `${quante(lette.length - ripetute, 'fattura aggiunta', 'fatture aggiunte')}.`
        + (ripetute ? ` Già presenti, non contate due volte: ${ripetute}.` : '')) : '',
      errori.length ? h('div', { class: 'esito errore' }, h('p', {}, h('strong', {}, quante(errori.length, 'file non letto', 'file non letti'))), h('ul', {}, errori.map((e) => h('li', {}, e)))) : '');
  }

  function calcola() {
    const ricevute = stato.fatture.filter((f) => f.cliente.id === stato.azienda);
    const emesse = stato.fatture.filter((f) => f.fornitore.id === stato.azienda && f.cliente.id !== stato.azienda);
    return { ricevute, emesse, avvisi: analizza(ricevute, stato.decisioni) };
  }

  // ---------- Controlli ----------

  function vistaControlli({ ricevute, avvisi }) {
    if (!ricevute.length) return vuoto('Nessuna fattura ricevuta', 'Carica le fatture dei fornitori oppure scegli un’altra azienda qui sopra.');
    const conAvvisi = ricevute.filter((f) => avvisi.get(f.id).length)
      .sort((a, b) => GRAVITA[gravitaMassima(avvisi.get(b.id))] - GRAVITA[gravitaMassima(avvisi.get(a.id))] || b.data.localeCompare(a.data));
    const senza = ricevute.filter((f) => !avvisi.get(f.id).length).sort((a, b) => b.data.localeCompare(a.data));
    const aperte = conAvvisi.filter((f) => !stato.decisioni[f.id] && gravitaMassima(avvisi.get(f.id)) !== 'nota');
    const somma = cent(aperte.filter((f) => f.divisa === 'EUR').reduce((s, f) => s + f.totale, 0));

    return [
      h('div', { class: 'sommario' },
        h('div', {},
          h('h2', {}, aperte.length ? `${quante(aperte.length, 'fattura', 'fatture')} da verificare prima di pagare` : 'Nessuna verifica in sospeso'),
          h('p', {}, aperte.length ? `Valgono ${euro(somma)} su ${quante(ricevute.length, 'documento ricevuto', 'documenti ricevuti')}.` : `${quante(ricevute.length, 'documento controllato', 'documenti controllati')}.`)),
        conAvvisi.length ? h('button', { type: 'button', class: 'btn', onclick: () => esporta(conAvvisi, avvisi) }, 'Esporta registro (CSV)') : null),
      conAvvisi.map((f) => scheda(f, avvisi.get(f.id))),
      senza.length ? h('details', { class: 'senza' },
        h('summary', {}, `${quante(senza.length, 'documento senza avvisi', 'documenti senza avvisi')}`),
        h('div', { class: 'scorri', tabindex: '0', role: 'region', 'aria-label': 'Documenti senza avvisi' }, h('table', {},
          h('thead', {}, h('tr', {}, ['Data', 'Fornitore', 'Numero'].map((t) => h('th', { scope: 'col' }, t)), h('th', { scope: 'col', class: 'num' }, 'Totale'))),
          h('tbody', {}, senza.map((f) => h('tr', {}, h('td', {}, data(f.data)), h('td', {}, f.fornitore.nome), h('td', {}, f.numero + (f.notaCredito ? ' (nota di credito)' : f.integrazione ? ' (integrazione)' : '')), h('td', { class: 'num' }, euro(f.totale, f.divisa)))))))) : null,
    ];
  }

  function scheda(f, avvisi) {
    const gravita = gravitaMassima(avvisi);
    const decisione = stato.decisioni[f.id] || '';
    const i = stato.fatture.indexOf(f);
    const scelta = (valore, testo) => h('label', { class: 'scelta' },
      h('input', { type: 'radio', name: 'd' + i, id: `d${i}${valore}`, checked: decisione === valore, onchange: () => { stato.decisioni[f.id] = valore; disegna(); } }),
      h('span', {}, testo));
    return h('article', { class: `fattura ${gravita}${decisione ? ' decisa' : ''}`, 'aria-labelledby': 't' + i },
      h('header', {},
        h('div', {},
          h('p', { class: 'livello' }, { ok: 'Verificata', blocca: 'Pagamento bloccato' }[decisione] || ETICHETTE[gravita]),
          h('h3', { id: 't' + i }, f.fornitore.nome),
          h('p', { class: 'dati' }, `Fattura ${f.numero} del ${data(f.data)}`)),
        h('p', { class: 'importo' }, euro(f.totale, f.divisa))),
      avvisi.map((a) => h('section', { class: 'avviso' },
        h('div', {}, h('h4', {}, a.titolo), h('p', {}, a.perche), h('p', { class: 'azione' }, h('strong', {}, 'Cosa fare: '), a.azione)),
        a.confronto.length ? h('dl', { class: a.codice.startsWith('iban') ? 'confronto codici' : 'confronto' }, a.confronto.map(([k, v], n) => h('div', {}, h('dt', {}, k), h('dd', {}, a.codice === 'iban-cambiato' && n === 1 ? differenze(a.confronto[0][1], v) : v)))) : null)),
      h('div', { class: 'decisione' },
        h('fieldset', {}, h('legend', {}, 'La tua decisione'), scelta('', 'Da decidere'), scelta('ok', 'Verificata, a posto'), scelta('blocca', 'Pagamento bloccato')),
        h('label', { class: 'nota-campo' }, 'Nota', h('input', { type: 'text', id: 'n' + i, value: stato.note[f.id] || '', maxlength: '200', oninput: (e) => { stato.note[f.id] = e.target.value; } }))));
  }

  // Evidenzia i caratteri dell'IBAN che cambiano.
  function differenze(prima, dopo) {
    const out = [];
    for (let i = 0; i < dopo.length;) {
      const diverso = dopo[i] !== prima[i];
      let j = i;
      while (j < dopo.length && (dopo[j] !== prima[j]) === diverso) j++;
      out.push(diverso ? h('mark', {}, dopo.slice(i, j)) : dopo.slice(i, j));
      i = j;
    }
    return out;
  }

  function esporta(fatture, avvisi) {
    const righe = [['Fornitore', 'Partita IVA', 'Fattura', 'Data', 'Totale', 'Avvisi', 'Decisione', 'Nota', 'Esportato il']];
    const nomi = { ok: 'Verificata, a posto', blocca: 'Pagamento bloccato' };
    for (const f of fatture) {
      righe.push([f.fornitore.nome, f.fornitore.id, f.numero, data(f.data), f.totale.toFixed(2).replace('.', ','),
        avvisi.get(f.id).map((a) => a.titolo).join(', '), nomi[stato.decisioni[f.id]] || 'Da decidere', stato.note[f.id] || '', data(oggi)]);
    }
    // L'apostrofo impedisce a Excel di eseguire come formula un testo scritto da altri.
    const cella = (x) => '"' + String(x).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"';
    const url = URL.createObjectURL(new Blob(['﻿' + righe.map((r) => r.map(cella).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    h('a', { href: url, download: `registro-controlli-${oggi}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- Scadenze ----------

  function vistaScadenze({ ricevute, emesse }) {
    const incassare = stato.verso === 'incassare';
    const tutte = scadenzario(incassare ? emesse : ricevute);
    const bloccata = (r) => !incassare && stato.decisioni[r.fattura.id] === 'blocca';
    const aperte = tutte.filter((r) => !stato.saldate.has(r.chiave));
    const contate = aperte.filter((r) => !bloccata(r) && r.fattura.divisa === 'EUR');
    const gruppi = [
      ['Scadute', (g) => g !== null && g < 0], ['Entro 7 giorni', (g) => g !== null && g >= 0 && g <= 7],
      ['Da 8 a 30 giorni', (g) => g > 7 && g <= 30], ['Oltre 30 giorni', (g) => g > 30], ['Senza data', (g) => g === null],
    ].map(([nome, f]) => [nome, cent(contate.filter((r) => f(r.scadenza ? distanza(oggi, r.scadenza) : null)).reduce((s, r) => s + r.importo, 0))])
      .filter(([nome, v]) => v || nome !== 'Senza data');
    const massimo = Math.max(...gruppi.map((x) => x[1]), 1);
    const totale = cent(gruppi.reduce((s, x) => s + x[1], 0));
    const scadute = aperte.filter((r) => r.scadenza && r.scadenza < oggi && !bloccata(r));
    const verso = (v, testo) => h('label', { class: 'scelta' }, h('input', { type: 'radio', name: 'verso', id: 'v-' + v, checked: stato.verso === v, onchange: () => { stato.verso = v; disegna(); } }), h('span', {}, testo));
    const escluse = aperte.filter(bloccata).length;
    const estere = aperte.filter((r) => r.fattura.divisa !== 'EUR').length;

    return [
      h('div', { class: 'sommario' },
        h('div', {}, h('h2', {}, `${euro(totale)} da ${incassare ? 'incassare' : 'pagare'}`),
          h('p', {}, incassare
            ? (gruppi[0][1] ? `${euro(gruppi[0][1])} sono già scaduti: qui ci sono i clienti da sollecitare.` : 'Nessun cliente in ritardo.')
            : (escluse ? `${quante(escluse, 'rata bloccata nei controlli, non compresa', 'rate bloccate nei controlli, non comprese')} nel totale.` : 'Le fatture che blocchi nei controlli escono da questo totale.'),
          estere ? ` ${quante(estere, 'rata in altra valuta non è compresa', 'rate in altra valuta non sono comprese')}.` : '')),
        h('fieldset', { class: 'verso' }, h('legend', { class: 'nascosto' }, 'Cosa mostrare'), verso('pagare', 'Da pagare'), verso('incassare', 'Da incassare'))),
      tutte.length ? [
        h('dl', { class: 'barre' }, gruppi.map(([nome, v]) => h('div', { class: nome === 'Scadute' ? 'scaduto' : '' }, h('dt', {}, nome),
          h('dd', {}, (() => { const b = h('span', { class: 'barra', 'aria-hidden': 'true' }); b.style.width = (v / massimo * 100) + '%'; return h('span', { class: 'pista' }, b); })(), h('span', { class: 'num' }, euro(v)))))),
        h('div', { class: 'riga-azioni' },
          h('p', {}, 'In fattura non c’è scritto se è stata pagata: indicalo tu con la spunta.'),
          scadute.length > 1 ? h('button', { type: 'button', class: 'btn', onclick: () => { scadute.forEach((r) => stato.saldate.add(r.chiave)); disegna(); } }, `Segna saldate le ${scadute.length} scadute`) : null),
        h('div', { class: 'scorri', tabindex: '0', role: 'region', 'aria-label': 'Elenco scadenze' }, h('table', { class: 'elenco' },
          h('thead', {}, h('tr', {}, ['Saldata', 'Scadenza', incassare ? 'Cliente' : 'Fornitore', 'Fattura', 'Stato'].map((t) => h('th', { scope: 'col' }, t)), h('th', { scope: 'col', class: 'num' }, 'Importo'))),
          h('tbody', {}, [...aperte, ...tutte.filter((r) => stato.saldate.has(r.chiave)).reverse()].map((r) => rigaScadenza(r, incassare, bloccata(r)))))),
      ] : vuoto(incassare ? 'Nessuna fattura emessa' : 'Nessuna fattura ricevuta', 'Carica altri file oppure scegli un’altra azienda qui sopra.'),
    ];
  }

  function rigaScadenza(r, incassare, bloccata) {
    const saldata = stato.saldate.has(r.chiave);
    const gg = r.scadenza ? distanza(oggi, r.scadenza) : null;
    const testo = saldata ? 'Saldata' : bloccata ? 'Bloccata' : gg === null ? 'Senza data' : gg < 0 ? `Scaduta da ${quante(-gg, 'giorno', 'giorni')}` : gg === 0 ? 'Scade oggi' : `Fra ${quante(gg, 'giorno', 'giorni')}`;
    const nome = (incassare ? r.fattura.cliente : r.fattura.fornitore).nome;
    return h('tr', { class: saldata ? 'saldata' : bloccata ? 'bloccata' : gg !== null && gg < 0 ? 'scaduta' : '' },
      h('td', {}, h('label', { class: 'spunta' }, h('input', { type: 'checkbox', id: 's' + r.chiave, checked: saldata, disabled: bloccata, 'aria-label': `Saldata: ${nome}, fattura ${r.fattura.numero}`,
        onchange: (e) => { if (e.target.checked) stato.saldate.add(r.chiave); else stato.saldate.delete(r.chiave); disegna(); } }))),
      h('td', {}, r.scadenza ? data(r.scadenza) : 'n.d.'), h('td', {}, nome),
      h('td', {}, r.fattura.numero + (r.di > 1 ? `, rata ${r.n} di ${r.di}` : '')),
      h('td', { class: 'stato' }, testo), h('td', { class: 'num' }, euro(r.importo, r.fattura.divisa)));
  }

  // ---------- IVA ----------

  function vistaIva({ ricevute, emesse }) {
    const mesi = ivaPerMese(emesse, ricevute);
    if (!mesi.length) return vuoto('Nessun dato', 'Servono fatture in euro emesse o ricevute dall’azienda scelta.');
    const nomeMese = (m) => { const t = new Date(m + '-15').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
    return [
      h('div', { class: 'sommario' }, h('div', {}, h('h2', {}, 'IVA mese per mese'),
        h('p', {}, 'Stima in base alla data delle fatture, al netto delle note di credito. La liquidazione vera dipende da detraibilità, data di ricezione e regime: la fa il commercialista.'))),
      h('div', { class: 'scorri', tabindex: '0', role: 'region', 'aria-label': 'IVA per mese' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Mese'), ['IVA sulle vendite', 'IVA sugli acquisti', 'Differenza'].map((t) => h('th', { scope: 'col', class: 'num' }, t)))),
        h('tbody', {}, mesi.map((m) => h('tr', {}, h('th', { scope: 'row' }, nomeMese(m.mese)), h('td', { class: 'num' }, euro(m.vendite)), h('td', { class: 'num' }, euro(m.acquisti)), h('td', { class: 'num forte' }, euro(cent(m.vendite - m.acquisti)))))))),
      h('p', { class: 'piccolo' }, 'Differenza positiva: IVA da versare. Negativa: credito.'),
    ];
  }

  // ---------- Regole ----------

  function vistaRegole() {
    const s = SOGLIE;
    const regole = [
      ['IBAN diverso dal solito', 'Il conto non è tra quelli già visti o confermati per quel fornitore. L’avviso torna a ogni fattura finché una persona non conferma il nuovo conto.'],
      ['IBAN scritto male', 'Le cifre di controllo, calcolate con la formula standard, non tornano.'],
      ['Possibile doppione', `Stesso fornitore e stesso numero, anche scritto in modo diverso, entro ${s.giorniNumeroUguale} giorni. Oppure stesso importo entro ${s.giorniImportoUguale} giorni.`],
      ['Importo molto più alto del solito', `Oltre ${s.volteImporto.toLocaleString('it-IT')} volte il valore tipico (mediana), se ci sono almeno ${s.storicoImporto} fatture precedenti.`],
      ['Scadenza più vicina del solito', `Meno della metà dei giorni abituali e almeno ${s.giorniInMeno} giorni in meno, se ci sono almeno ${s.storicoTermini} fatture precedenti.`],
      ['Conti che non tornano', `Totale diverso da imponibile più IVA, o rate diverse dal dovuto, oltre ${euro(s.tolleranza)}. Tiene conto di ritenuta, bollo e split payment.`],
    ];
    return [
      h('div', { class: 'sommario' }, h('div', {}, h('h2', {}, 'Regole scritte, non intelligenza artificiale'), h('p', {}, 'Ogni avviso nasce da una regola che si può leggere e contestare. Lo strumento segnala, la decisione resta a una persona.'))),
      h('dl', { class: 'regole' }, regole.map(([t, d]) => h('div', {}, h('dt', {}, t), h('dd', {}, d)))),
      h('h3', {}, 'Cosa non fa'),
      h('ul', { class: 'limiti' }, [
        'Non sa se un IBAN appartiene davvero al fornitore: lo confronta solo con lo storico che hai caricato.',
        'Se la prima fattura caricata è già falsa, la prende come riferimento.',
        'Non verifica la firma digitale e non legge fatture semplificate o archivi ZIP.',
        'Non conserva nulla: chiudendo la pagina si perdono fatture, decisioni e note. Esporta il registro prima di uscire.',
      ].map((t) => h('li', {}, t))),
    ];
  }

  // ---------- Disegno ----------

  const vuoto = (titolo, testo) => h('div', { class: 'vuoto' }, h('h2', {}, titolo), h('p', {}, testo));
  const VISTE = { controlli: vistaControlli, scadenze: vistaScadenze, iva: vistaIva, regole: vistaRegole };
  let ultima = null;

  function disegna() {
    const nome = VISTE[location.hash.slice(1)] ? location.hash.slice(1) : (ultima || 'controlli');
    const fuoco = document.activeElement && document.activeElement.id;
    const aperti = nome === ultima && !!document.querySelector('#vista details[open]');
    ultima = nome;

    document.querySelectorAll('.schede a').forEach((a) => {
      if (a.hash === '#' + nome) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const soggetti = trovaAzienda(stato.fatture);
    const estranee = stato.fatture.filter((f) => f.cliente.id !== stato.azienda && f.fornitore.id !== stato.azienda).length;
    $('origine').replaceChildren(
      stato.demo ? h('p', {}, h('strong', {}, 'Demo con fatture inventate.'), ' Caricane di tue per provarlo davvero.') : h('p', {}, quante(stato.fatture.length, 'fattura caricata', 'fatture caricate') + (estranee ? `, ${estranee} non ${estranee === 1 ? 'riguarda' : 'riguardano'} l’azienda scelta.` : '.')),
      stato.demo ? '' : h('label', {}, 'Azienda ', h('select', { id: 'azienda', onchange: (e) => { stato.azienda = e.target.value; stato.aziendaScelta = true; disegna(); } },
        soggetti.map((s) => h('option', { value: s.id, selected: s.id === stato.azienda }, s.nome)))));
    $('svuota').hidden = stato.demo;
    $('vista').replaceChildren(...[VISTE[nome](calcola())].flat(9).filter(Boolean));
    if (aperti) { const d = document.querySelector('#vista details'); if (d) d.open = true; }
    if (fuoco && $(fuoco)) $(fuoco).focus({ preventScroll: true });
  }

  $('file').addEventListener('change', async (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await caricaFile(f); });
  $('svuota').addEventListener('click', () => { caricaDemo(); $('messaggi').replaceChildren(); disegna(); });
  window.addEventListener('hashchange', () => { if (VISTE[location.hash.slice(1)]) { disegna(); } });
  document.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('trascina'); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('trascina'); });
  document.addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('trascina'); if (e.dataTransfer.files.length) caricaFile([...e.dataTransfer.files]); });

  caricaDemo();
  disegna();
})();
