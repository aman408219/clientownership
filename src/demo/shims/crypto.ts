import { scrypt } from '@noble/hashes/scrypt.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { BrowserBuffer } from './globals';

export default {
  randomBytes: (size: number) => crypto.getRandomValues(new BrowserBuffer(size)),
  // Same parameters as Node's scryptSync defaults.
  scryptSync: (password: string, salt: string, dkLen: number) =>
    new BrowserBuffer(scrypt(password, salt, { N: 16384, r: 8, p: 1, dkLen })),
  createHash: (_algorithm: 'sha256') => ({
    update: (text: string) => ({
      digest: (encoding: string) =>
        new BrowserBuffer(sha256(new TextEncoder().encode(text))).toString(encoding),
    }),
  }),
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.every((byte, i) => byte === b[i]),
};
