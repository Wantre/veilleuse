import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('jeu', { recursive: true });
await build({ entryPoints: ['src/main.js'], bundle: true, format: 'iife', minify: true, target: 'es2020', outfile: 'jeu/game.js', legalComments: 'eof', logLevel: 'warning' });
cpSync('src/static/index.html', 'jeu/index.html');
cpSync('src/static/style.css', 'jeu/style.css');
for (const f of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'apercu.jpg']) cpSync('src/static/' + f, 'jeu/' + f);
console.log('build ok');
