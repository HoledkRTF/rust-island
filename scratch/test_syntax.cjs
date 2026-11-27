// Extract the inline <script> block from src/index.html and syntax-check it.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', 'src', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const start = html.indexOf('<script>');
const end = html.lastIndexOf('</script>');
if (start === -1 || end === -1 || end < start) {
  console.error('FAIL: could not locate inline <script> block');
  process.exit(1);
}

const code = html.slice(start + '<script>'.length, end);
const offset = html.slice(0, start + '<script>'.length).split('\n').length - 1;

try {
  new vm.Script(code, { filename: 'index.html:inline' });
  console.log(`OK: inline script parsed (${code.split('\n').length} lines, starts at HTML line ${offset + 1})`);
} catch (err) {
  const m = /index\.html:inline:(\d+)/.exec(err.stack || '');
  const line = m ? Number(m[1]) + offset : null;
  console.error('FAIL: syntax error' + (line ? ` near HTML line ${line}` : ''));
  console.error(err.message);
  process.exit(1);
}
