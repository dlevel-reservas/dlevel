// Un solo build: copia src/ a www/. De www/ salen la web (GitHub Pages) y la app Android (Capacitor).
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = (process.env.APP_VERSION || pkg.version);
rmSync('www', { recursive: true, force: true });
mkdirSync('www', { recursive: true });
cpSync('src', 'www', { recursive: true });
writeFileSync('www/version.json', JSON.stringify({ version, built: new Date().toISOString() }));
const sw = readFileSync('www/sw.js', 'utf8').replace('__VERSION__', version);
writeFileSync('www/sw.js', sw);
writeFileSync('www/.nojekyll', '');
console.log('Build listo: www/ (versión ' + version + ')');
