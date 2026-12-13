// Prints the CHANGELOG.md section of one version, used as the GitHub release text.
// Fails when the tag and package.json disagree, so a release is never mislabelled.
//   node tools/release-notes.js 0.2.0
const fs = require('fs');
const path = require('path');

const version = process.argv[2];
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (version !== pkg.version) {
  console.error(`The tag says ${version} but package.json says ${pkg.version}. Run npm run set-version first.`);
  process.exit(1);
}

const lines = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n').split('\n');
const start = lines.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
if (start < 0) {
  console.error(`CHANGELOG.md has no "## ${version} — DD/MM/YYYY" section.`);
  process.exit(1);
}
let end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
if (end < 0) end = lines.length;
process.stdout.write(lines.slice(start + 1, end).join('\n').trim() + '\n');
