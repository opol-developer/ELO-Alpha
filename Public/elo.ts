import { chacha20poly1305 } from '@noble/ciphers/chacha';
import { randomBytes } from '@noble/ciphers/webcrypto';
import { scryptAsync } from '@noble/hashes/scrypt';

export interface Doc { name: string; data: string; meta?: Record<string, string> } // base64
export interface Vault { docs: Doc[]; settings?: { version: 1; fields: string[] } }
export interface Session { key: Uint8Array; salt: Uint8Array; id: Uint8Array; keyVersion: number }

// magic(4) version(1) keyVersion(4) vaultId(16) salt(16) nonce(12) ciphertext+tag
const MAGIC = new TextEncoder().encode('ELO1');
const HEAD = 53;
const derive = (pw: string, salt: Uint8Array) =>
  scryptAsync(pw.normalize('NFC'), salt, { N: 2 ** 17, r: 8, p: 1, dkLen: 32 });

export async function createSession(pw: string): Promise<Session> {
  if (pw.length < 12) throw new Error('Master Key cần ít nhất 12 ký tự');
  const salt = randomBytes(16);
  return { key: await derive(pw, salt), salt, id: randomBytes(16), keyVersion: 1 };
}

export function seal(v: Vault, s: Session): Uint8Array {
  const head = new Uint8Array(HEAD);
  head.set(MAGIC); head[4] = 1;
  new DataView(head.buffer).setUint32(5, s.keyVersion);
  head.set(s.id, 9); head.set(s.salt, 25);
  const nonce = randomBytes(12);
  head.set(nonce, 41);
  const body = chacha20poly1305(s.key, nonce, head).encrypt(new TextEncoder().encode(JSON.stringify(v)));
  const out = new Uint8Array(HEAD + body.length);
  out.set(head); out.set(body, HEAD);
  return out;
}

export async function open(file: Uint8Array, pw: string): Promise<{ vault: Vault; session: Session }> {
  if (file.length < HEAD + 16 || MAGIC.some((b, i) => file[i] !== b) || file[4] !== 1)
    throw new Error('Không phải file .elo được hỗ trợ');
  const head = file.slice(0, HEAD);
  const salt = head.slice(25, 41);
  const key = await derive(pw, salt);
  try {
    const plain = chacha20poly1305(key, head.slice(41), head).decrypt(file.slice(HEAD));
    return {
      vault: JSON.parse(new TextDecoder().decode(plain)) as Vault,
      session: { key, salt, id: head.slice(9, 25), keyVersion: new DataView(head.buffer).getUint32(5) },
    };
  } catch { throw new Error('Sai Master Key hoặc file đã bị sửa'); }
}
