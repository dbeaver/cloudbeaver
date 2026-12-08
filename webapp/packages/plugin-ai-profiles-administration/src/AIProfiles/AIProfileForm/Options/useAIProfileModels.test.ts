/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

//@ts-nocheck
import { describe, expect, it, vi } from 'vitest';

import { AiModelDiscoverySource } from '@cloudbeaver/core-sdk';

import { createAIProfileModelsState } from './useAIProfileModels.js';

describe('AI profile model suggestions', () => {
  it.each([AiModelDiscoverySource.Endpoint, AiModelDiscoverySource.Manual])('ignores catalog results after switching to %s', async source => {
    const pending = Promise.withResolvers();
    const loadModels = vi.fn(() => pending.promise);
    const state = createAIProfileModelsState(loadModels, vi.fn());
    const previous = state.load({ engineId: 'openai', source: AiModelDiscoverySource.Catalog });
    expect(state.isLoading).toBe(true);

    state.reset();
    await state.load({ engineId: 'another-engine', source });
    expect(state.isLoading).toBe(false);

    pending.resolve([{ id: 'old-model', features: ['chat'] }]);
    await previous;
    expect(state.models).toBeNull();
    expect(loadModels).toHaveBeenCalledTimes(1);
  });

  it('keeps the last suggestions when a manual refresh fails', async () => {
    const model = { id: 'cached-model', features: ['chat'] };
    const error = new Error('Refresh failed');
    const loadModels = vi.fn().mockResolvedValueOnce([model]).mockRejectedValueOnce(error);
    const onError = vi.fn();
    const state = createAIProfileModelsState(loadModels, onError);
    const request = { engineId: 'openai', source: AiModelDiscoverySource.Catalog };

    await state.load(request);
    await state.load({ ...request, refresh: true });

    expect(state.models).toEqual([model]);
    expect(state.isLoading).toBe(false);
    expect(onError).toHaveBeenCalledWith(error);
  });
});
