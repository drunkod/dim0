import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const pinned = 'a7166636f322498cc531cdf36bf0a0da2dafb422';
const tree = '8bec839b3edb7fcb53ad56af6bb8db272dee97ee';
const file = 'research/personal-page-sprint/page-jazz-v2-client.mjs';
const sha = '3bd3b3bdc503801f5d3a9c3c74906f211a67728d8fe8941f57319fb883c83cea';
const digest = value => createHash('sha256').update(value).digest('hex');
const fromHere = name => fileURLToPath(new URL(name, import.meta.url));
const [mode, arg, output] = process.argv.slice(2);
if (mode === '--build' && arg) {
  const git = (...args) => execFileSync('git', ['-C', resolve(arg), ...args]);
  if (git('rev-parse', pinned + '^{tree}').toString().trim() !== tree) throw Error('Wrong #428 tree');
  const source = git('show', pinned + ':' + file);
  if (digest(source) !== sha || source.toString().includes('</script')) throw Error('Wrong or non-embeddable bridge');
  const template = await readFile(fromHere('MOUNTED-BROWSER.template.html'), 'utf8');
  if (template.split('@@DIM0_BRIDGE_SOURCE@@').length !== 2) throw Error('Missing source marker');
  const html = template.replace('@@DIM0_BRIDGE_SOURCE@@\n', () => source.toString());
  const target = output ? resolve(output) : fromHere('page-mounted-browser.html');
  await writeFile(target, html);
  console.log(JSON.stringify({ commit: pinned, tree, sourceSha256: sha, artifactSha256: digest(html), output: target }));
} else if (mode === '--serve') {
  const target = arg ? resolve(arg) : fromHere('page-mounted-browser.html');
  const html = await readFile(target);
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
  });
  server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
} else throw Error('Usage: node MOUNTED-BROWSER.mjs --build LOCAL_REPO [OUTPUT] | --serve [HTML]');
