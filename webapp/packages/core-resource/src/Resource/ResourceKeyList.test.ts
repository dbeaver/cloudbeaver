/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test } from 'vitest';

import { ResourceKeyList, resourceKeyList } from './ResourceKeyList.js';

describe('resourceKeyList', () => {
  test('preserves all keys in a large list in order', () => {
    const keys = Array.from({ length: 200_000 }, (_, index) => `node/${index}`);
    const list = resourceKeyList(keys);

    expect(list).toBeInstanceOf(ResourceKeyList);
    expect(list.length).toBe(keys.length);
    expect(list.every((key, index) => key === keys[index])).toBe(true);
  });

  test('preserves a single numeric key', () => {
    const list = resourceKeyList([42]);

    expect([...list]).toEqual([42]);
  });
});
