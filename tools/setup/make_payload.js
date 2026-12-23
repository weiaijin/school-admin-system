/* 与 make_payload.py 等价：把 win-unpacked 压成安装器载荷 payload.zip（node 版，python 不在 PATH 时用）。
   用法：node tools/setup/make_payload.js
   然后：node tools/setup/build_setup.js
*/
const fs = require('fs');
const path = require('path');
const JSZip = require(path.join(__dirname, '..', '..', 'node_modules', 'jszip'));

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'electron', 'dist-release', 'win-unpacked');
const OUT = path.join(ROOT, 'tools', 'setup', 'payload.zip');
const ICO = path.join(ROOT, '榮玲康胶队中小学管理系统.ico');
const ICO_NAME = '学校师生学籍管理系统.ico';

if (!fs.existsSync(SRC)) { console.error('x 找不到 win-unpacked：' + SRC); process.exit(2); }

function walk(dir, base, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, base, out);
    else out.push([path.relative(base, full).split(path.sep).join('/'), full]);
  }
}

(async function () {
  const files = [];
  walk(SRC, SRC, files);
  const zip = new JSZip();
  for (const [rel, full] of files) zip.file(rel, fs.readFileSync(full));
  if (fs.existsSync(ICO)) zip.file(ICO_NAME, fs.readFileSync(ICO));
  const t0 = Date.now();
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  fs.writeFileSync(OUT, buf);
  console.log('files %d, size %.1f MB, %ds', files.length, buf.length / 1024 / 1024, Math.round((Date.now() - t0) / 1000));
})();
