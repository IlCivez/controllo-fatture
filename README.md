# Controllo fatture

Dice **cosa verificare prima di pagare** una fattura elettronica: IBAN cambiati, doppioni, importi fuori scala, scadenze accorciate, conti che non tornano.

Si apre già con fatture inventate, quindi si può provare subito. Per usarlo con file propri basta caricare gli XML (anche firmati, `.p7m`).

## Il problema

Una truffa comune alle aziende consiste nel sostituire l'IBAN in una fattura vera: chi paga non se ne accorge, perché fornitore e servizio sono quelli di sempre. Confrontare a mano ogni fattura con le precedenti richiede tempo, e sotto scadenza si salta.

## Come funziona

1. Legge le fatture e le raggruppa per fornitore.
2. Confronta ognuna con quelle precedenti.
3. Per ogni anomalia mostra i due valori a confronto, perché conta e cosa fare.
4. La decisione la prende una persona: verificata o bloccata, con una nota.
5. Il registro delle decisioni si esporta in CSV, come traccia del controllo fatto.

Le fatture bloccate escono dal totale da pagare nello **scadenzario**, che mostra anche i clienti in ritardo. C'è poi una stima dell'IVA mese per mese.

Gli avvisi nascono da **regole scritte**, non da un modello di intelligenza artificiale. Si leggono nella scheda "Regole" e le soglie stanno all'inizio di `js/controlli.js`.

## Dati e privacy

I file vengono letti nel browser e non lasciano il computer. La pagina vieta a sé stessa ogni connessione dati (`connect-src 'none'`) e non salva nulla: alla chiusura spariscono anche decisioni e note.

## Limiti

- Non sa a chi appartiene un IBAN: lo confronta solo con lo storico caricato. Se la prima fattura è già falsa, la prende come riferimento.
- Non verifica la firma digitale.
- Non legge fatture semplificate né archivi ZIP.
- L'IVA è indicativa e non sostituisce la liquidazione.
- Finora è stato provato con fatture inventate, non con un archivio aziendale reale.

## Provarlo in locale

Apri `index.html` con un doppio clic: non c'è nulla da installare. Nella cartella `esempi/` ci sono 39 fatture inventate da caricare.

Per le prove automatiche apri `test/index.html`: ogni riga è un caso controllato.

## Come è stato fatto

Progetto di Emiliano Civettini. Il codice è stato scritto da agenti IA sotto la sua supervisione. HTML, CSS e JavaScript senza librerie esterne.

Carattere: [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), licenza SIL Open Font License 1.1.
