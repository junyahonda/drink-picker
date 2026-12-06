import { cp, mkdir, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

const files = [
  'index.html',
  'styles.css',
  'app.js',
  'favicon.svg',
  'manifest.webmanifest',
  'CNAME',
];

for (const file of files) {
  await cp(file, `dist/${file}`);
}

await cp('data', 'dist/data', { recursive: true });
await cp('lib', 'dist/lib', { recursive: true });
