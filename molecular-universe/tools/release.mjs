// Puts the finished build into the web site that GitHub Pages serves.
//   npm run release
// Replaces docs/molecular-universe of the repository. Look at the changes, then commit and push them.
// Another repository: npm run release -- path/to/repository
import fs from 'fs';
import path from 'path';

const site = path.resolve(process.argv[2] ?? '..');
const docs = path.join(site, 'docs');
if (!fs.existsSync(path.join(docs, 'index.html'))) {
  console.error(`No web site in ${docs}. Give the folder of the repository that holds it.`);
  process.exit(1);
}
const to = path.join(docs, 'molecular-universe');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync('dist', to, { recursive: true });
const files = fs.readdirSync(to, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
const size = files.reduce((s, f) => s + fs.statSync(path.join(f.parentPath, f.name)).size, 0);
console.log(`${files.length} files, ${(size / 1e6).toFixed(1)} MB, copied to ${to}`);
