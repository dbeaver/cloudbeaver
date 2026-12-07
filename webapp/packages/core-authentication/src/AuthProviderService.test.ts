/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may not use this file except in compliance with the License.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { AUTH_PROVIDER_LOCAL_V2_ID, prepareLocalPassword } from './AuthProviderService.js';

describe('prepareLocalPassword', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('preserves legacy MD5 without requiring Web Crypto', async () => {
    vi.stubGlobal('crypto', undefined);

    await expect(prepareLocalPassword(AUTH_PROVIDER_LOCAL_ID, 'test password')).resolves.toBe('2AAA8335FD030E054A98E3B2C5852B34');
  });

  it('produces a versioned SHA-256 prehash compatible with the server', async () => {
    const expectedDigest = 'b2ff050e4026c36f40bb194cc2ddd07174935695446efecf66a84e2eb040e5a6';
    const bytes = Uint8Array.from(expectedDigest.match(/../g)!, byte => Number.parseInt(byte, 16));
    const digest = vi.fn().mockResolvedValue(bytes.buffer);
    vi.stubGlobal('crypto', { subtle: { digest } });

    await expect(prepareLocalPassword(AUTH_PROVIDER_LOCAL_V2_ID, 'test password')).resolves.toBe(`v2:${expectedDigest}`);
    expect(digest).toHaveBeenCalledExactlyOnceWith('SHA-256', new TextEncoder().encode('CloudBeaver local-v2\0test password'));
  });

  it('does not fall back to MD5 or plaintext if Web Crypto is unavailable', async () => {
    vi.stubGlobal('crypto', undefined);

    await expect(prepareLocalPassword(AUTH_PROVIDER_LOCAL_V2_ID, 'test password')).rejects.toHaveProperty('name', 'NotSupportedError');
  });
});
