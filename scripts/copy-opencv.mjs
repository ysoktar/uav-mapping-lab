// opencv.js (~10 MB WASM gömülü) depoya eklenmez; npm paketinden public/ altına kopyalanır.
import { copyFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
const src = 'node_modules/@techstark/opencv-js/dist/opencv.js';
const dst = 'public/vendor/opencv.js';
mkdirSync('public/vendor', { recursive: true });
if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) copyFileSync(src, dst);
console.log('opencv.js ->', dst);
