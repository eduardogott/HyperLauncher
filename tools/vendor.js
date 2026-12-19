// Copies third-party browser files from node_modules into src/vendor, where the page loads
// them from (there is no bundler). Run after updating them: npm run vendor
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const files = [
  ['node_modules/hls.js/dist/hls.light.min.js', 'src/vendor/hls.light.min.js'],
  ['node_modules/hls.js/LICENSE', 'src/vendor/hls.js.LICENSE'],
];
fs.mkdirSync(path.join(root, 'src/vendor'), { recursive: true });
for (const [from, to] of files) {
  fs.copyFileSync(path.join(root, from), path.join(root, to));
  console.log(`${from} -> ${to}`);
}
