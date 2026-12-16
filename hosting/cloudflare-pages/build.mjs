import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const adjacentRoot = resolve(import.meta.dirname, '../..');
const root = resolve(process.argv[2] ?? adjacentRoot);
const source = join(root, 'backend/public/site');
const out = resolve(import.meta.dirname, 'dist');
const pages = ['index.html', 'organize.html', 'sponsors.html', 'space.html', 'install.html', 'site.css', 'legacy.css', 'site.js'];
const text = pages.map(name => readFileSync(join(source, name), 'utf8')).join('\n');
const files = pages.map(name => [join(source, name), name]);
for (const dir of ['fonts', 'img']) for (const name of readdirSync(join(source, dir))) {
  if (text.includes(`${dir}/${name}`) && /\.(woff2|webp|jpg)$/.test(name)) files.push([join(source, dir, name), `${dir}/${name}`]);
}
files.push([join(root, 'backend/public/app.js'), 'assets/walk-web.js']);
for (const name of ['_worker.js', '_routes.json', '_headers', '_redirects', '404.html']) files.push([join(import.meta.dirname, name), name]);
const allowed = new Set(files.map(([, name]) => name));
function inspect(directory, prefix = '') {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name), relative = prefix + name, stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw Error('Unexpected link in build output: ' + relative);
    if (stat.isDirectory()) inspect(path, relative + '/');
    else if (!stat.isFile() || !allowed.has(relative)) throw Error('Unexpected build output: ' + relative);
  }
}
if (existsSync(out)) inspect(out);
mkdirSync(out, { recursive: true });
for (const [from, name] of files) {
  if (!lstatSync(from).isFile()) throw Error('Source is not a regular file: ' + name);
  const target = join(out, name);
  mkdirSync(resolve(target, '..'), { recursive: true });
  cpSync(from, target);
}
console.log(`Built ${files.length} approved files in ${out}`);
