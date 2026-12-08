import { copyFile, mkdir } from 'node:fs/promises';

const project = new URL('../', import.meta.url);
const assets = new URL('.viperr-assets/', project);
await mkdir(assets, { recursive: true });
for (const file of ['index.html', 'manifest.json', 'sw.js', 'icon.jpg']) {
  try {
    await copyFile(new URL(file, project), new URL(file, assets));
  } catch (error) {
    if (file !== 'icon.jpg' || error.code !== 'ENOENT') throw error;
  }
}
