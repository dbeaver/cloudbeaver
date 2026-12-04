/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build, type Manifest } from 'vite';
import { manualChunks } from '../lib/manualChunks.js';

const main = 'packages/product-test/index.html';
const complete = 'packages/product-test/complete.html';
const failed = 'packages/product-test/failed.html';
const fixture = {
  [main]: '<script type="module" src="./main.js"></script>',
  [complete]: '<script type="module" src="./complete.js"></script>',
  [failed]: '<script type="module" src="./failed.js"></script>',
  'packages/product-test/complete.js': 'import "../plugin-companion/lib/callback.js"; console.log("Success");',
  'packages/product-test/failed.js': 'import "../plugin-companion/lib/callback.js"; console.log("Failure");',
  'packages/plugin-companion/lib/callback.js': 'console.log("Callback");',
  'packages/product-test/main.js': `
    import { start } from '../core-test/lib/start.js';
    import english from '../core-test/lib/locales/en.js';
    console.log(start, english);
    globalThis.openPanel = () => import('../plugin-test/lib/panel.js');
    globalThis.openFeature = () => import('../plugin-feature/lib/viewer.js');
    globalThis.moreEnglish = () => import('../plugin-test/lib/locales/en.js');
    globalThis.german = () => import('../core-test/lib/locales/de.js');
  `,
  'packages/core-test/lib/start.js': 'export const start = "startup";',
  'packages/core-test/lib/feature.js': 'export const feature = "lazy dependency";',
  'packages/core-test/lib/locales/en.js': 'export default "core English";',
  'packages/core-test/lib/locales/de.js': 'export default "core German";',
  'packages/plugin-test/lib/locales/en.js': 'export default "plugin English";',
  'packages/plugin-test/lib/panel.js': `
    import { start } from '../../core-test/lib/start.js';
    import { feature } from '../../core-test/lib/feature.js';
    export const panel = () => start + feature;
  `,
  'packages/plugin-feature/lib/viewer.js': `
    import { feature } from '../../core-test/lib/feature.js';
    import { payload } from './payload.js';
    export const viewer = () => payload + feature;
  `,
  'packages/plugin-feature/lib/payload.js': `export const payload = '${'x'.repeat(256 * 1024)}';`,
};

let root: string | undefined;
let manifest: Manifest;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'cloudbeaver-chunks-'));

  for (const [file, source] of Object.entries(fixture)) {
    const path = join(root, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
  }

  await build({
    configFile: false,
    root,
    plugins: [manualChunks()],
    logLevel: 'error',
    build: {
      manifest: true,
      rolldownOptions: {
        input: { main: join(root, main), complete: join(root, complete), failed: join(root, failed) },
      },
    },
  });

  manifest = JSON.parse(await readFile(join(root, 'dist/.vite/manifest.json'), 'utf8'));
});

after(async () => {
  if (root) {
    await rm(root, { recursive: true, force: true });
  }
});

function staticFiles(entry: string, files = new Set<string>()): Set<string> {
  const chunk = manifest[entry];
  assert.ok(chunk, `Expected a manifest entry for ${entry}`);

  if (!files.has(chunk.file)) {
    files.add(chunk.file);

    for (const dependency of chunk.imports ?? []) {
      staticFiles(dependency, files);
    }
  }

  return files;
}

test('keeps dependencies behind a dynamic import out of the initial graph', () => {
  const startup = [...staticFiles(main)].join('\n');
  assert.match(startup, /^assets\/core-/m);
  assert.doesNotMatch(startup, /^assets\/(?:core|plugins)-async-/m);

  const panel = [...staticFiles('packages/plugin-test/lib/panel.js')].join('\n');
  assert.match(panel, /^assets\/core-async-/m);
  assert.match(panel, /^assets\/plugins-async-/m);
  assert.doesNotMatch(panel, /^assets\/feature-/m);

  const viewer = manifest['packages/plugin-feature/lib/viewer.js'];
  assert.match(viewer.file, /^assets\/feature-/);
  assert.doesNotMatch(startup, /^assets\/feature-/m);
});

test('groups translations by language', async () => {
  const startup = [...staticFiles(main)].join('\n');
  assert.match(startup, /^assets\/locales\/en-/m);
  assert.doesNotMatch(startup, /^assets\/locales\/de-/m);

  assert.match(manifest['packages/core-test/lib/locales/de.js'].file, /^assets\/locales\/de-/);

  const english = Object.values(manifest).filter(chunk => chunk.file.startsWith('assets/locales/en-'));
  const englishFiles = new Set(english.map(chunk => chunk.file));
  assert.equal(englishFiles.size, 1);
  const [file] = englishFiles;
  assert.ok(root && file && staticFiles(main).has(file));
  const translations = await readFile(join(root, 'dist', file), 'utf8');
  assert.match(translations, /core English/);
  assert.match(translations, /plugin English/);
});

test('keeps secondary entries outside the application chunks', () => {
  const application = staticFiles(main);
  const buildRuntime = /^assets\/(?:modulepreload-polyfill|rolldown-runtime)-/;

  for (const entry of [complete, failed]) {
    const sharedFiles = [...staticFiles(entry)].filter(file => application.has(file) && !buildRuntime.test(file));
    assert.deepEqual(sharedFiles, []);
  }
});
