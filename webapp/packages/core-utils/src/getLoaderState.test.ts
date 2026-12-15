/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it, vi } from 'vitest';

import { getLoaderState } from './getLoaderState.js';

describe('getLoaderState', () => {
  it('preserves the receiver when cancelling and retrying', async () => {
    const resource = {
      cancelled: false,
      isLoaded: () => false,
      isLoading: () => true,
      isError: () => false,
      load: vi.fn(),
      isCancelled() {
        return this.cancelled;
      },
      cancel() {
        this.cancelled = true;
      },
      reload() {
        this.cancelled = false;
      },
    };

    const { cancel, isCancelled, reload } = getLoaderState(resource);
    cancel?.();
    expect(isCancelled?.()).toBe(true);
    await reload?.();
    expect(isCancelled?.()).toBe(false);
  });

  it('lets render profiling inspect the loading props without evaluating resource data', () => {
    const pending = Promise.resolve();
    const reload = vi.fn();
    const resource = {
      get data() {
        throw pending;
      },
      isLoaded: () => false,
      isLoading: () => true,
      isError: () => false,
      load: vi.fn(),
      reload,
    };

    expect(() => Object.entries(resource)).toThrow();

    const state = getLoaderState(resource);

    expect(() => Object.entries(state)).not.toThrow();
    expect(state.isLoading()).toBe(true);

    state.reload?.();

    expect(reload).toHaveBeenCalledOnce();
  });
});
