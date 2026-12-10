import { mkdir, writeFile } from 'node:fs/promises';
import { fallbackAssets } from '../src/fallback.js';

const directory = new URL('../public/assets/fallback/', import.meta.url);
await mkdir(directory, { recursive: true });
let count = 0;
for (const [name, svg] of fallbackAssets()) {
  await writeFile(new URL(name, directory), svg);
  count++;
}
console.log('Generated', count, 'offline lesson frames');
