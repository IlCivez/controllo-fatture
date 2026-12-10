// Scrive in esempi/ le fatture inventate della demo, per provare il caricamento. Uso: node test/crea-esempi.js [AAAA-MM-GG]
const fs = require('fs'), path = require('path'), radice = path.join(__dirname, '..');
for (const f of ['lettore', 'controlli', 'demo']) (0, eval)(fs.readFileSync(path.join(radice, 'js', f + '.js'), 'utf8'));
const oggi = process.argv[2] || new Date().toISOString().slice(0, 10);
for (const f of Demo.crea(oggi).file) fs.writeFileSync(path.join(radice, 'esempi', f.nome), f.xml);
