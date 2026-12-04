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
const sso = 'packages/product-test/sso.html';
const ssoError = 'packages/product-test/ssoError.html';
const fixture = {
  [main]: '<script type="module" src="./main.js"></script>',
  [sso]: '<script type="module" src="./sso.ts"></script>',
  [ssoError]: '<script type="module" src="./ssoError.ts"></script>',
  'packages/product-test/sso.ts': 'import "../plugin-sso/lib/callback.js"; console.log("SSO success");',
  'packages/product-test/ssoError.ts': 'import "../plugin-sso/lib/callback.js"; console.log("SSO error");',
  'packages/plugin-sso/lib/callback.js': 'console.log("SSO callback");',
  'packages/product-test/main.js': `
    import { start } from '../core-test/lib/start.js';
    import english from '../core-test/lib/locales/en.js';
    console.log(start, english);
    globalThis.openPanel = () => import('../plugin-test/lib/panel.js');
    globalThis.openMap = () => import('../plugin-gis-viewer/lib/GISViewer.js');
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
  'packages/plugin-gis-viewer/lib/GISViewer.js': 'export const map = "GIS";',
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
        input: { main: join(root, main), sso: join(root, sso), ssoError: join(root, ssoError) },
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
});

test('uses dedicated GIS and language chunks ahead of generic groups', async () => {
  const startup = [...staticFiles(main)].join('\n');
  assert.match(startup, /^assets\/locales\/en-/m);
  assert.doesNotMatch(startup, /^assets\/(?:gis-|locales\/de-)/m);

  assert.match(manifest['packages/plugin-gis-viewer/lib/GISViewer.js'].file, /^assets\/gis-/);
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

test('keeps both SSO pages outside the application chunks', () => {
  const application = staticFiles(main);
  const buildRuntime = /^assets\/(?:modulepreload-polyfill|rolldown-runtime)-/;

  for (const entry of [sso, ssoError]) {
    const sharedFiles = [...staticFiles(entry)].filter(file => application.has(file) && !buildRuntime.test(file));
    assert.deepEqual(sharedFiles, []);
  }
});
