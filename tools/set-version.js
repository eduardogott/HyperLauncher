// Sets the app version everywhere it is stored:  npm run set-version 0.1.1
// (tauri.conf.json reads it from package.json.) Then add the CHANGELOG.md entry.
const fs = require('fs');
const path = require('path');

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Usage: npm run set-version <MAJOR.MINOR.PATCH>   e.g. npm run set-version 0.1.1');
  process.exit(1);
}
const root = path.resolve(__dirname, '..');

function editJson(file, change) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) return;
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  change(data);
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
  console.log('updated', file);
}

editJson('package.json', (d) => { d.version = version; });
editJson('package-lock.json', (d) => {
  d.version = version;
  if (d.packages && d.packages['']) d.packages[''].version = version;
});

const cargo = path.join(root, 'src-tauri', 'Cargo.toml');
const text = fs.readFileSync(cargo, 'utf8');
fs.writeFileSync(cargo, text.replace(/^version = ".*"$/m, `version = "${version}"`));
console.log('updated src-tauri/Cargo.toml');

const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
if (!changelog.includes(`## ${version} `)) {
  const d = new Date();
  const date = [d.getDate(), d.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('/') + '/' + d.getFullYear();
  console.log(`\nNow add the entry to CHANGELOG.md:\n\n## ${version} — ${date}\n- …`);
}
