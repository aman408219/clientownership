// Must be imported before any server code: it reads these globals while loading.
type Encoding = 'utf8' | 'hex';

export class BrowserBuffer extends Uint8Array {
  static fromText(text: string, encoding: Encoding = 'utf8'): BrowserBuffer {
    if (encoding === 'hex') {
      return new BrowserBuffer((text.match(/../g) ?? []).map((byte) => parseInt(byte, 16)));
    }
    return new BrowserBuffer(new TextEncoder().encode(text));
  }

  toString(encoding?: string): string {
    if (encoding === 'hex') {
      return Array.from(this, (byte) => byte.toString(16).padStart(2, '0')).join('');
    }
    if (encoding === 'base64url') {
      return btoa(String.fromCharCode(...this))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    }
    return new TextDecoder().decode(this);
  }
}

Object.assign(globalThis, {
  Buffer: { from: BrowserBuffer.fromText },
  process: { env: {}, cwd: () => '' },
});
