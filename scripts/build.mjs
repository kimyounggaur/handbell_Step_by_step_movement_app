import { cp, mkdir, rm, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destination = path.join(root, 'dist');
await access(path.join(root, 'index.html'));
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(path.join(root, 'public'), destination, { recursive: true });
await cp(path.join(root, 'index.html'), path.join(destination, 'index.html'));
await cp(path.join(root, 'src'), path.join(destination, 'src'), { recursive: true });
console.log('Built static app in dist/');
