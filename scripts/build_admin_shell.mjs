import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../dist/amministrazione/', import.meta.url);
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
if (!/<title>[^<]+<\/title>/i.test(html)) throw new Error('Missing app title');
mkdirSync(dir, {recursive:true});
writeFileSync(new URL('index.html',dir),html
  .replace(/<title>[^<]+<\/title>/i, '<title>Amministrazione | Cima Becco</title>')
  .replace(/<meta\b(?=[^>]*\bname=["']robots["'])[^>]*>\s*/gi,'')
  .replace(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>\s*/gi,'')
  .replace(/<\/head>/i,'<meta name="robots" content="noindex,nofollow"></head>'));
