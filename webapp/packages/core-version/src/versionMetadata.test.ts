/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test } from 'vitest';

import { getLatestVersion, getVersionReleaseNotes, normalizeVersions } from './versionMetadata.js';

const release = {
  number: '26.2.0',
  date: '2026-11-01',
  releaseNotes: 'Base release',
};

const patches = [
  { patchNumber: 2, releaseNotes: 'Second patch' },
  { patchNumber: 10, releaseNotes: 'Tenth patch' },
  { patchNumber: 1, releaseNotes: 'First patch' },
];

describe('normalizeVersions', () => {
  test('expands patches into releases without changing the feed', () => {
    const feed = [{ ...release, patches }];
    const versions = normalizeVersions(feed);

    expect(versions.map(version => version.number)).toEqual(['26.2.0', '26.2.0.2', '26.2.0.10', '26.2.0.1']);
    expect(versions[2]).toEqual({ number: '26.2.0.10', date: '', releaseNotes: 'Tenth patch' });
    expect(feed[0]?.patches).toEqual(patches);
    expect(feed[0]?.number).toBe('26.2.0');
  });

  test('keeps legacy feeds and empty patch lists compatible', () => {
    expect(normalizeVersions([release])).toEqual([release]);
    expect(normalizeVersions([{ ...release, patches: [] }])).toEqual([{ ...release, patches: [] }]);
  });

  test('preserves patch dates when supplied and leaves undated patches empty', () => {
    const versions = normalizeVersions([
      {
        ...release,
        patches: [
          { patchNumber: 1, date: '2026-11-02', releaseNotes: 'Dated patch' },
          { patchNumber: 2, releaseNotes: 'Undated patch' },
        ],
      },
    ]);

    expect(getVersionReleaseNotes(versions, '26.2.0.2').map(version => ({ number: version.number, date: version.date }))).toEqual([
      { number: '26.2.0.2', date: '' },
      { number: '26.2.0.1', date: '2026-11-02' },
      { number: '26.2.0', date: '2026-11-01' },
    ]);
  });

  test('ignores invalid versions and patch numbers', () => {
    const versions = normalizeVersions([
      { ...release, number: 'invalid' },
      {
        ...release,
        patches: [
          ...patches,
          ...[0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, 202611131559].map(patchNumber => ({ patchNumber, releaseNotes: 'Invalid' })),
        ],
      },
    ]);

    expect(versions.map(version => version.number)).toEqual(['26.2.0', '26.2.0.2', '26.2.0.10', '26.2.0.1']);
  });
});

describe('getLatestVersion', () => {
  test('uses the advertised release and its highest patch rather than a newer unadvertised release', () => {
    const versions = normalizeVersions([
      { ...release, patches },
      { ...release, number: '26.3.0', patches: [{ patchNumber: 1, releaseNotes: 'Newer release patch' }] },
    ]);

    expect(getLatestVersion(versions, '26.2.0')?.number).toBe('26.2.0.10');
    expect(getLatestVersion(versions, '26.3.0')?.number).toBe('26.3.0.1');
  });

  test('preserves the advertised release when there are no patches', () => {
    expect(getLatestVersion([release, { ...release, number: '26.3.0' }], '26.2.0')).toEqual(release);
  });

  test('does not infer a latest release when the advertised version is absent', () => {
    expect(getLatestVersion([release], null)).toBeUndefined();
    expect(getLatestVersion([release], '26.3.0')).toBeUndefined();
  });
});

describe('getVersionReleaseNotes', () => {
  const versions = normalizeVersions([
    { ...release, patches },
    { ...release, number: '26.1.0' },
  ]);

  test('includes all preceding patch notes and the base release, newest first', () => {
    expect(getVersionReleaseNotes(versions, '26.2.0.10').map(version => version.releaseNotes)).toEqual([
      'Tenth patch',
      'Second patch',
      'First patch',
      'Base release',
    ]);
  });

  test('excludes later patches and other releases when an older patch is selected', () => {
    expect(getVersionReleaseNotes(versions, '26.2.0.1').map(version => version.number)).toEqual(['26.2.0.1', '26.2.0']);
    expect(getVersionReleaseNotes(versions, '26.2.0').map(version => version.number)).toEqual(['26.2.0']);
  });
});
