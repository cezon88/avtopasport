import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const outDir = resolve(root, 'www');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

cpSync(resolve(root, 'index.html'), resolve(outDir, 'index.html'));
cpSync(resolve(root, 'passport.html'), resolve(outDir, 'passport.html'));
cpSync(resolve(root, 'manifest.webmanifest'), resolve(outDir, 'manifest.webmanifest'));
cpSync(resolve(root, 'sw.js'), resolve(outDir, 'sw.js'));
cpSync(resolve(root, 'src'), resolve(outDir, 'src'), { recursive: true });

console.log('www/ paketi uğurla hazırlandı.');
