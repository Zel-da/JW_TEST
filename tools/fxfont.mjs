// 채점 연출에 쓰는 글꼴(모두 OFL)을 실제로 쓰는 글자만 추려 src/js/fx-font.js 에 내장한다.
// 연출 문구(src/js/fx.js)를 바꿨을 때만 다시 실행: node --use-system-ca tools/fxfont.mjs
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const JS = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'js');
const src = readdirSync(JS).filter(f => f.endsWith('.js') && f !== 'fx-font.js').map(f => [f, readFileSync(join(JS, f), 'utf8')]);
const fx = src.find(x => x[0] === 'fx.js')[1].replace(/^\s*\/\/.*$/gm, '');
const shorts = src.flatMap(x => [...x[1].matchAll(/short"?:\s*['"]([^'"]+)/g)].map(m => m[1])).join('');
const pick = (s, re) => [...new Set(s.match(re) || [])].sort().join('');
const ascii = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const F = [
  ['FxEn', 'Cinzel:wght@900', ascii + '—?'],
  ['FxJa', 'Dela+Gothic+One', pick(fx, /[\u3000-\u30ff\u4e00-\u9fff]/g)],
  ['FxKo', 'Black+Han+Sans', pick(fx + shorts, /[\uac00-\ud7a3]/g) + '0123456789.,!%/()·… '],
  ['FxNum', 'Russo+One', '0123456789.,%…']
];
const UA = { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' } };
let out = '// tools/fxfont.mjs 가 만든 파일. Cinzel · Dela Gothic One · Black Han Sans · Russo One (SIL Open Font License)\n';
for (const [name, fam, text] of F) {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${fam}&text=${encodeURIComponent(text)}`, UA)).text();
  const urls = [...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]);
  if (urls.length !== 1) throw new Error(`${name}: 글꼴 주소 ${urls.length}개\n${css.slice(0, 300)}`);
  const b = Buffer.from(await (await fetch(urls[0], UA)).arrayBuffer());
  if (b.toString('latin1', 0, 4) !== 'wOF2') throw new Error(name + ': woff2 아님');
  out += `document.fonts.add(new FontFace('${name}', 'url(data:font/woff2;base64,${b.toString('base64')})', { weight: '100 900' }));\n`;
  console.log(name, [...text].length + '자', Math.round(b.length / 1024) + 'KB');
}
out += "['FxEn', 'FxJa', 'FxKo', 'FxNum'].forEach(f => document.fonts.load('16px ' + f, { FxEn: 'A', FxJa: '神', FxKo: '합', FxNum: '0' }[f]).catch(() => {}));\n";
writeFileSync(join(JS, 'fx-font.js'), out);
