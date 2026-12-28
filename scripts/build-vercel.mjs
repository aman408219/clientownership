// Packages dist/ and the Express API for Vercel (Build Output API v3).
// https://vercel.com/docs/build-output-api/v3
import { build } from 'esbuild';
import fs from 'node:fs';

const out = '.vercel/output';
const fn = `${out}/functions/api.func`;
const writeJson = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(fn, { recursive: true });
fs.cpSync('dist', `${out}/static`, { recursive: true });

await build({
  entryPoints: ['server/vercel.ts'],
  outfile: `${fn}/index.js`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['pg-native'],
});

writeJson(`${fn}/package.json`, { type: 'commonjs' });
writeJson(`${fn}/.vc-config.json`, {
  runtime: 'nodejs22.x',
  handler: 'index.js',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  maxDuration: 60,
});
writeJson(`${out}/config.json`, {
  version: 3,
  routes: [
    { src: '^/api(?:/.*)?$', dest: '/api' },
    { handle: 'filesystem' },
    { src: '/.*', dest: '/index.html' },
  ],
});

console.log(`Vercel output written to ${out}`);
