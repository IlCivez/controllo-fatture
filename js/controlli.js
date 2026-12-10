/* Le regole. Ogni avviso dice cosa è strano, perché conta e cosa fare: la decisione resta a una persona.
   Le soglie stanno tutte qui sotto, così si possono discutere e cambiare. */
(function (g) {
  'use strict';
  const { distanza, cent } = g.Lettore;

  const SOGLIE = {
    giorniNumeroUguale: 180,  // stesso numero di fattura entro questi giorni
    giorniImportoUguale: 10,  // stesso importo entro questi giorni
    storicoImporto: 4,        // fatture precedenti necessarie per giudicare l'importo
    volteImporto: 2.5,        // quante volte oltre il valore tipico
    storicoTermini: 3,        // fatture precedenti necessarie per giudicare la scadenza
    giorniInMeno: 15,         // di quanti giorni si accorcia il termine
    tolleranza: 0.05,         // differenze di arrotondamento accettate, in euro
  };
  const GRAVITA = { alta: 3, media: 2, nota: 1 };

  const euro = (x, divisa) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: divisa || 'EUR', useGrouping: 'always' }).format(x);
  const data = (d) => d.split('-').reverse().join('/');

  function ibanValido(iban) {
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
    if (iban.startsWith('IT') && iban.length !== 27) return false;
    let resto = 0;
    for (const c of iban.slice(4) + iban.slice(0, 4)) {
      for (const cifra of String(parseInt(c, 36))) resto = (resto * 10 + +cifra) % 97;
    }
    return resto === 1;
  }

  function mediana(valori) {
    const v = [...valori].sort((a, b) => a - b);
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }

  // "FT-118/2026", "0118" e "118" sono lo stesso numero; "118/A" no, perché può essere un'altra serie.
  function numeroPulito(numero, dataFattura) {
    const anno = dataFattura.slice(0, 4);
    return numero.toUpperCase()
      .replace(/^(FATTURA|FATT|FT|N)(?=[^A-Z])/, '')
      .split(/[^A-Z0-9]+/).filter((p) => p && p !== anno).join('-')
      .replace(/^0+(?=\d)/, '');
  }

  const ibanBonifico = (f) => [...new Set(f.rate.filter((r) => r.modalita === 'MP05' && r.iban).map((r) => r.iban))];
  const primaScadenza = (f) => f.rate.map((r) => r.scadenza).filter(Boolean).sort()[0] || null;
  const termini = (f) => { const s = primaScadenza(f); return s ? distanza(f.data, s) : null; };

  // ---------- Una funzione per controllo ----------

  function controllaIban(f, prima, fidati) {
    const avvisi = [];
    for (const iban of ibanBonifico(f)) {
      if (!ibanValido(iban)) {
        avvisi.push({
          codice: 'iban-errato', gravita: 'alta', titolo: 'IBAN scritto male',
          perche: 'Le cifre di controllo non tornano: il bonifico verrebbe respinto.',
          azione: 'Chiedi al fornitore l’IBAN corretto, usando un contatto che hai già.',
          confronto: [['IBAN in fattura', iban]],
        });
      } else if (fidati.size && !fidati.has(iban)) {
        const soliti = prima.filter((p) => ibanBonifico(p).some((i) => fidati.has(i))).length;
        const solito = [...fidati].pop();
        avvisi.push({
          codice: 'iban-cambiato', gravita: soliti >= 2 ? 'alta' : 'media', titolo: 'IBAN diverso dal solito',
          perche: (soliti === 1 ? 'La fattura precedente usava' : `Le ${soliti} fatture precedenti usavano`)
            + ' un altro conto. Può essere un cambio di banca, oppure una truffa: qualcuno sostituisce l’IBAN per farsi pagare al posto del fornitore.',
          azione: 'Telefona al fornitore a un numero che hai già, non a quello scritto nella fattura o nella mail, e fatti confermare l’IBAN.',
          confronto: [['Conto abituale', solito], ['In questa fattura', iban]],
        });
      }
    }
    return avvisi;
  }

  function controllaDoppione(f, prima) {
    const num = numeroPulito(f.numero, f.data);
    const stessoNumero = prima.find((p) => numeroPulito(p.numero, p.data) === num
      && distanza(p.data, f.data) <= SOGLIE.giorniNumeroUguale);
    if (stessoNumero) {
      const uguale = cent(stessoNumero.totale) === cent(f.totale);
      return [{
        codice: 'doppione', gravita: 'alta', titolo: 'Possibile doppione',
        perche: `Stesso fornitore, stesso numero scritto in modo simile, importo ${uguale ? 'identico' : 'diverso'}. Rischi di pagarla due volte.`,
        azione: 'Confronta le due fatture. Se è un errore, chiedi al fornitore una nota di credito.',
        confronto: [['Già ricevuta', riga(stessoNumero)], ['Questa', riga(f)]],
      }];
    }
    const stessoImporto = prima.find((p) => cent(p.totale) === cent(f.totale)
      && distanza(p.data, f.data) <= SOGLIE.giorniImportoUguale);
    if (stessoImporto) {
      return [{
        codice: 'doppione', gravita: 'media', titolo: 'Stesso importo a pochi giorni',
        perche: 'Il numero è diverso, ma fornitore e importo coincidono. Può essere una fornitura ripetuta o una fattura emessa due volte.',
        azione: 'Controlla che corrispondano a due consegne o servizi distinti.',
        confronto: [['Già ricevuta', riga(stessoImporto)], ['Questa', riga(f)]],
      }];
    }
    return [];
  }
  const riga = (f) => `n. ${f.numero} del ${data(f.data)}, ${euro(f.totale, f.divisa)}`;

  function controllaImporto(f, prima) {
    if (prima.length < SOGLIE.storicoImporto) return [];
    const tipico = mediana(prima.map((p) => p.totale));
    if (tipico <= 0 || f.totale <= tipico * SOGLIE.volteImporto) return [];
    const volte = (f.totale / tipico).toLocaleString('it-IT', { maximumFractionDigits: 1 });
    return [{
      codice: 'importo', gravita: 'media', titolo: 'Importo molto più alto del solito',
      perche: `È ${volte} volte il valore tipico delle ${prima.length} fatture precedenti di questo fornitore.`,
      azione: 'Confronta con l’ordine o con i consumi prima di approvare.',
      confronto: [['Valore tipico', euro(tipico, f.divisa)], ['Questa fattura', euro(f.totale, f.divisa)]],
    }];
  }

  function controllaScadenza(f, prima) {
    const gg = termini(f);
    if (gg === null) return [];
    if (gg < 0) {
      return [{
        codice: 'scadenza', gravita: 'media', titolo: 'Scadenza precedente alla fattura',
        perche: 'La data di pagamento viene prima della data della fattura.',
        azione: 'Può essere un servizio già pagato o un errore: verifica la data con il fornitore.',
        confronto: [['Data fattura', data(f.data)], ['Scadenza', data(primaScadenza(f))]],
      }];
    }
    const storico = prima.map(termini).filter((x) => x !== null && x >= 0);
    if (storico.length < SOGLIE.storicoTermini) return [];
    const solito = Math.round(mediana(storico));
    if (gg >= solito / 2 || solito - gg < SOGLIE.giorniInMeno) return [];
    return [{
      codice: 'scadenza', gravita: 'media', titolo: 'Scadenza più vicina del solito',
      perche: 'Mettere fretta è tipico delle richieste di pagamento false. Può anche essere un cambio di condizioni.',
      azione: 'Controlla le condizioni concordate con il fornitore.',
      confronto: [['Termine abituale', `${solito} giorni`], ['In questa fattura', `${gg} giorni`]],
    }];
  }

  function controllaConti(f) {
    const avvisi = [];
    // Il bollo a volte è compreso nel totale e a volte no: sono corretti entrambi i casi.
    const torna = (a, b) => [0, f.bollo, -f.bollo].some((x) => Math.abs(a - b + x) <= SOGLIE.tolleranza + 1e-9);
    if (f.dichiarato !== null && !torna(f.dichiarato, f.calcolato)) {
      avvisi.push({
        codice: 'conti', gravita: 'media', titolo: 'Il totale non torna',
        perche: 'Imponibile più IVA non dà il totale scritto in fattura.',
        azione: 'Chiedi chiarimenti al fornitore prima di registrarla.',
        confronto: [['Imponibile + IVA', euro(f.calcolato, f.divisa)], ['Totale scritto', euro(f.dichiarato, f.divisa)]],
      });
    }
    const rate = cent(f.rate.reduce((s, r) => s + r.importo, 0));
    const atteso = cent(f.totale - f.ritenuta - f.impostaSplit);
    // Alcuni fornitori indicano il totale lordo anche con la ritenuta: non è un errore da segnalare.
    if (rate > 0 && !torna(rate, atteso) && !torna(rate, f.totale)) {
      avvisi.push({
        codice: 'conti', gravita: 'media', titolo: 'Le rate non danno il totale',
        perche: 'La somma dei pagamenti richiesti è diversa da quanto dovuto secondo la fattura.',
        azione: 'Verifica se c’è un acconto già versato o un errore nelle rate.',
        confronto: [['Dovuto', euro(atteso, f.divisa)], ['Somma delle rate', euro(rate, f.divisa)]],
      });
    }
    return avvisi;
  }

  // ---------- Analisi dell'archivio ----------

  // ricevute: fatture ricevute. decisioni: { idFattura: 'ok' | 'blocca' }.
  // Restituisce una Map idFattura -> avvisi.
  function analizza(ricevute, decisioni) {
    decisioni = decisioni || {};
    const perFornitore = new Map();
    const risultato = new Map();
    const ordinate = [...ricevute].sort((a, b) => a.data.localeCompare(b.data) || a.numero.localeCompare(b.numero, 'it', { numeric: true }));
    for (const f of ordinate) {
      risultato.set(f.id, []);
      if (f.integrazione) continue;
      if (f.notaCredito) { risultato.set(f.id, controllaConti({ ...f, rate: [] })); continue; }
      if (!perFornitore.has(f.fornitore.id)) perFornitore.set(f.fornitore.id, []);
      perFornitore.get(f.fornitore.id).push(f);
    }
    for (const lista of perFornitore.values()) {
      const fidati = new Set(); // conti visti per primi o confermati da una persona
      lista.forEach((f, i) => {
        const prima = lista.slice(0, i);
        const avvisi = [
          ...controllaIban(f, prima, fidati),
          ...controllaDoppione(f, prima),
          ...controllaImporto(f, prima),
          ...controllaScadenza(f, prima),
          ...controllaConti(f),
        ];
        if (lista.length === 1) {
          avvisi.push({
            codice: 'nuovo', gravita: 'nota', titolo: 'Fornitore senza storico',
            perche: 'È l’unica fattura di questo fornitore nell’archivio: non posso confrontare IBAN, importo e scadenza.',
            azione: 'Verifica l’IBAN con una fonte diversa dalla fattura.',
            confronto: [],
          });
        }
        const validi = ibanBonifico(f).filter(ibanValido);
        if ((!fidati.size && decisioni[f.id] !== 'blocca') || decisioni[f.id] === 'ok') validi.forEach((x) => fidati.add(x));
        risultato.set(f.id, avvisi.sort((a, b) => GRAVITA[b.gravita] - GRAVITA[a.gravita]));
      });
    }
    return risultato;
  }

  const gravitaMassima = (avvisi) => avvisi.reduce((m, a) => (GRAVITA[a.gravita] > (GRAVITA[m] || 0) ? a.gravita : m), null);

  // L'azienda è il soggetto che compare in più fatture.
  function trovaAzienda(fatture) {
    const conta = new Map();
    for (const f of fatture) {
      for (const [s, peso] of [[f.cliente, 1.001], [f.fornitore, 1]]) { // a parità vince il cliente
        const c = conta.get(s.id) || { ...s, n: 0 };
        c.n += peso;
        conta.set(s.id, c);
      }
    }
    return [...conta.values()].sort((a, b) => b.n - a.n);
  }

  // Una riga per ogni rata da pagare o da incassare.
  function scadenzario(fatture) {
    return fatture.filter((f) => !f.notaCredito && !f.integrazione).flatMap((f) => {
      const rate = f.rate.length ? f.rate : [{ scadenza: null, importo: cent(f.totale - f.ritenuta - f.impostaSplit), modalita: '', iban: '' }];
      return rate.map((r, i) => ({ chiave: f.id + '#' + i, fattura: f, scadenza: r.scadenza, importo: r.importo || (rate.length === 1 ? f.totale : 0), n: i + 1, di: rate.length }));
    }).sort((a, b) => (a.scadenza || '9999').localeCompare(b.scadenza || '9999'));
  }

  // IVA per mese della data fattura. Le note di credito riducono.
  function ivaPerMese(emesse, ricevute) {
    const mesi = new Map();
    const aggiungi = (f, campo, valore) => {
      if (f.integrazione || f.divisa !== 'EUR') return;
      const m = f.data.slice(0, 7);
      if (!mesi.has(m)) mesi.set(m, { mese: m, vendite: 0, acquisti: 0 });
      mesi.get(m)[campo] = cent(mesi.get(m)[campo] + (f.notaCredito ? -Math.abs(valore) : valore));
    };
    emesse.forEach((f) => aggiungi(f, 'vendite', cent(f.imposta - f.impostaSplit)));
    ricevute.forEach((f) => aggiungi(f, 'acquisti', cent(f.imposta - f.impostaSplit)));
    return [...mesi.values()].sort((a, b) => b.mese.localeCompare(a.mese));
  }

  g.Controlli = { SOGLIE, GRAVITA, analizza, gravitaMassima, ibanValido, numeroPulito, trovaAzienda, scadenzario, ivaPerMese, euro, data };
})(globalThis);
