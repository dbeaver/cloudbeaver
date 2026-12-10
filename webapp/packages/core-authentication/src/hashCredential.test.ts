/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test, vi } from 'vitest';

import { hashCredential } from './hashCredential.js';

describe('hashCredential', () => {
  test('prehashes the exact UTF-8 password as lowercase SHA-256 without SubtleCrypto', () => {
    vi.stubGlobal('crypto', {});

    try {
      expect(hashCredential(' pässwörd🔒 ', 'passwordDigest')).toBe('10b15da3b75fab5e01a331fb6ae08fae108943143898e63dd06649b9867dee1d');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test('preserves the uppercase MD5 wire format for legacy local passwords', () => {
    expect(hashCredential('pässwörd🔒', 'hash')).toBe('BD77BFA25E958F2D9E0164E4C97B708C');
  });

  test('does not change unhashed credentials', () => {
    expect(hashCredential('identity', 'none')).toBe('identity');
    expect(hashCredential('unhashed', 'plain')).toBe('unhashed');
  });
});
