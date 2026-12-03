import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { argon2id } from '@noble/hashes/argon2';

const ARGON_TIME_COST = 2;
const ARGON_MEMORY_KIB = 16384; // 16 MiB (OWASP recommended minimum for Argon2id)
const ARGON_PARALLELISM = 1;
const ARGON_KEY_LEN = 32;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = argon2id(password, salt, {
    t: ARGON_TIME_COST,
    m: ARGON_MEMORY_KIB,
    p: ARGON_PARALLELISM,
    dkLen: ARGON_KEY_LEN,
  });
  const saltHex = Buffer.from(salt).toString('hex');
  const hashHex = Buffer.from(derived).toString('hex');
  return `$argon2id$v=19$m=${ARGON_MEMORY_KIB},t=${ARGON_TIME_COST},p=${ARGON_PARALLELISM}$${saltHex}$${hashHex}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const parts = storedHash.split('$').filter(Boolean);
    // Formato: argon2id $ v=19 $ m=...,t=...,p=... $ saltHex $ hashHex
    if (parts.length !== 5 || parts[0] !== 'argon2id') {
      return false;
    }
    const paramsPart = parts[2];
    const saltHex = parts[3];
    const expectedHex = parts[4];

    const paramMap = Object.fromEntries(
      paramsPart.split(',').map((kv) => {
        const [k, v] = kv.split('=');
        return [k, Number(v)];
      }),
    );

    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = Buffer.from(
      argon2id(password, salt, {
        t: paramMap.t || ARGON_TIME_COST,
        m: paramMap.m || ARGON_MEMORY_KIB,
        p: paramMap.p || ARGON_PARALLELISM,
        dkLen: expected.length,
      }),
    );

    if (actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

function getEncryptionKey(): Buffer {
  const hex =
    process.env.TOTP_ENCRYPTION_KEY ||
    '4f8a9b2c1d3e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcd';
  const buf = Buffer.from(hex, 'hex');
  if (buf.length === 32) return buf;
  return createHash('sha256').update(hex).digest();
}

export function encryptSecret(plainText: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  const key = getEncryptionKey();
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
