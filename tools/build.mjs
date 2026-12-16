// src/ 의 사이트를 비밀번호로 암호화해서 배포용 index.html 하나로 만든다.
//
//   PowerShell:  $env:PREP_PASSWORD='비밀번호'; node tools/build.mjs
//   Git Bash:    PREP_PASSWORD='비밀번호' node tools/build.mjs
//
// - src/ 는 .gitignore 되어 GitHub에 올라가지 않는다 (원본은 이 컴퓨터에만 있음).
// - 암호화: PBKDF2-SHA256(비밀번호, salt, ITERATIONS) → AES-256-GCM
// - salt 는 src/.salt 에 한 번 만들어 재사용한다. 비밀번호가 같으면 태블릿에 기억된 키가 다음 배포에도 그대로 동작한다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes, webcrypto, createHash, createCipheriv } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const ITERATIONS = 1_000_000;
const { subtle } = webcrypto;

const password = process.env.PREP_PASSWORD;
if (!password) {
  console.error('PREP_PASSWORD 환경변수에 비밀번호를 넣고 실행하세요.');
  process.exit(1);
}

const read = p => readFileSync(join(SRC, p), 'utf8');
const index = read('index.html');
const body = index.match(/<body>([\s\S]*?)<script/)[1];
const scriptSrcs = [...index.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1])
  .filter(p => existsSync(join(SRC, p)) || (console.warn('건너뜀(파일 없음):', p), false))
  // 검증이 끝나지 않은 파일은 PREP_EXCLUDE="js/a.js,js/b.js" 로 빼고 빌드할 수 있다
  .filter(p => !(process.env.PREP_EXCLUDE || '').split(',').includes(p) || (console.warn('제외(검증 대기):', p), false));
const js = scriptSrcs.map(p => `/* ${p} */\n` + read(p));
// 서버 저장(학습 기록 동기화)용 GitHub 토큰: src/.sync-token 또는 PREP_SYNC_TOKEN. 암호문 안에만 들어간다.
const tokenFile = join(SRC, '.sync-token');
const syncToken = (process.env.PREP_SYNC_TOKEN || (existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8') : '')).trim();
if (syncToken) {
  const repo = process.env.PREP_SYNC_REPO || 'Zel-da/JW_TEST_DATA';
  js.unshift(`window.__SYNC__ = ${JSON.stringify({ repo, token: syncToken })};`);
  console.log('서버 저장 연결:', repo);
} else console.warn('서버 저장 토큰 없음: 서버 저장 기능은 꺼진 상태로 빌드');
// 연출 배경음악: src/bgm.m4a 를 무작위 키로 암호화해 bgm.bin 으로 따로 둔다(필요할 때만 내려받음). 키는 암호문 안에만 들어간다.
if (existsSync(join(SRC, 'bgm.m4a'))) {
  const audio = readFileSync(join(SRC, 'bgm.m4a')), hash = createHash('sha256').update(audio).digest('hex'), metaFile = join(SRC, '.bgm.json');
  let meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};
  if (meta.hash !== hash || !existsSync(join(ROOT, 'bgm.bin'))) {
    const k = randomBytes(32), n = randomBytes(12), c = createCipheriv('aes-256-gcm', k, n);
    writeFileSync(join(ROOT, 'bgm.bin'), Buffer.concat([c.update(audio), c.final(), c.getAuthTag()]));
    meta = { hash, key: k.toString('base64'), iv: n.toString('base64'), v: Date.now().toString(36) };
    writeFileSync(metaFile, JSON.stringify(meta));
  }
  js.unshift(`window.__BGM__ = ${JSON.stringify({ url: 'bgm.bin?v=' + meta.v, key: meta.key, iv: meta.iv })};`);
}
// 관리자용 내려받기 파일: tools/pack-file.mjs 로 만든 file.bin 의 정보
if (existsSync(join(SRC, '.file.json')) && existsSync(join(ROOT, 'file.bin'))) js.unshift(`window.__FILE__ = ${readFileSync(join(SRC, '.file.json'), 'utf8')};`);
const css = read('css/style.css');
const site = JSON.stringify({ v: 1, builtAt: new Date().toISOString(), css, body, js });

const saltFile = join(SRC, '.salt');
if (!existsSync(saltFile)) writeFileSync(saltFile, randomBytes(16).toString('base64'));
const saltB64 = readFileSync(saltFile, 'utf8').trim();
const salt = Buffer.from(saltB64, 'base64');
const iv = randomBytes(12);

const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
  base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const ct = Buffer.from(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(site)));

const payload = JSON.stringify({ salt: saltB64, iv: iv.toString('base64'), iter: ITERATIONS, data: ct.toString('base64') });
const loader = readFileSync(join(ROOT, 'tools', 'loader.html'), 'utf8');
writeFileSync(join(ROOT, 'index.html'), loader.replace('__PAYLOAD__', payload));

console.log(`index.html 생성: 스크립트 ${js.length}개, 원본 ${(site.length / 1024).toFixed(0)}KB → 암호문 ${(ct.length / 1024).toFixed(0)}KB`);
