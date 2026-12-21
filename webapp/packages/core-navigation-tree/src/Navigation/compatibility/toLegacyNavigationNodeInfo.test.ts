/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNodeInfo } from '@cloudbeaver/core-sdk/effect/navigation';
import { describe, expect, it } from 'vitest';

import { toLegacyNavigationNodeInfo } from './toLegacyNavigationNodeInfo.js';

const node: NavNodeInfo = {
  uri: 'node://project/datasources/sample',
  name: 'Sample',
  plainName: null,
  description: null,
  hasChildren: true,
  nodeType: null,
  icon: null,
  folder: false,
  inline: false,
  navigable: true,
  filtered: false,
  features: ['item'],
  projectId: 'project',
  objectId: null,
  object: { features: ['entity'] },
};

describe('toLegacyNavigationNodeInfo', () => {
  it('does not overwrite optional fields that were not requested', () => {
    const projected = toLegacyNavigationNodeInfo(node);

    expect(projected).not.toHaveProperty('nodeDetails');
    expect(projected).not.toHaveProperty('filter');
    expect(projected.description).toBeUndefined();
  });

  it('preserves the distinction between an omitted and a cleared field', () => {
    const projected = toLegacyNavigationNodeInfo({ ...node, filter: null, nodeDetails: null });

    expect(projected).toHaveProperty('filter', undefined);
    expect(projected).toHaveProperty('nodeDetails', undefined);
  });

  it('gives legacy consumers their own feature and filter arrays', () => {
    const selected = { ...node, filter: { include: ['table'], exclude: null } };
    const projected = toLegacyNavigationNodeInfo(selected);

    projected.features?.push('container');
    projected.object?.features?.push('dataManipulator');
    projected.filter?.include?.push('view');

    expect(selected.features).toEqual(['item']);
    expect(selected.object?.features).toEqual(['entity']);
    expect(selected.filter.include).toEqual(['table']);
    expect(projected.filter?.exclude).toBeUndefined();
  });
});
