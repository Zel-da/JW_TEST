// 내려받기 파일을 무작위 열쇠로 암호화해 file.bin 으로 만든다. 저장소는 공개라서 원본과 파일 이름은 절대 올리지 않는다.
//   PREP_ADMIN='관리자 비밀번호' node tools/pack-file.mjs "파일 경로"   → 그다음 build.mjs 실행
// - dl.html#열쇠 : 열쇠가 든 주소(QR)로 열면 바로 받는다. 주소의 # 뒤는 서버로 전송되지 않는다.
// - 사이트 안: 열쇠를 관리자 비밀번호로 한 번 더 잠가 두고, 관리자 비밀번호를 넣었을 때만 푼다.
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, pbkdf2Sync, createHash, createCipheriv } from 'node:crypto';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), path = process.argv[2], pw = process.env.PREP_ADMIN;
if (!pw || !path) { console.error('PREP_ADMIN 과 파일 경로가 필요합니다.'); process.exit(1); }
const seal = (key, b) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()]); };
const key = randomBytes(32), part = randomBytes(32), data = readFileSync(path), name = Buffer.from(basename(path).normalize('NFC'));
const head = Buffer.alloc(2); head.writeUInt16BE(name.length);
writeFileSync(join(ROOT, 'file.bin'), seal(key, Buffer.concat([head, name, data])));   // [이름 길이][이름][내용]
const lock = createHash('sha256').update(part).update(pbkdf2Sync(pw, 'admin-file-v1', 200000, 32, 'sha256')).digest();
writeFileSync(join(ROOT, 'src', '.file.json'), JSON.stringify({ part: part.toString('base64'), info: seal(lock, Buffer.from(JSON.stringify({ name: name.toString(), size: data.length, key: key.toString('base64url') }))).toString('base64') }));
writeFileSync(join(ROOT, 'src', '.file-link.txt'), 'https://zel-da.github.io/JW_TEST/dl.html#' + key.toString('base64url'));
console.log('file.bin 생성', data.length);
