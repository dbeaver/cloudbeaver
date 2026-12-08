/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, observable, runInAction } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { AiModelDiscoverySource } from '@cloudbeaver/core-sdk';

import type { AIEnginePropertiesResource, AIProfileModel } from '../../AIEnginePropertiesResource.js';

type LoadModels = AIEnginePropertiesResource['loadModels'];

interface ModelRequest {
  engineId: string;
  profileId?: string;
  source?: AiModelDiscoverySource | null;
  refresh?: boolean;
}

interface AIProfileModelsState {
  models: AIProfileModel[] | null;
  isLoading: boolean;
  reset(): void;
  load(request: ModelRequest): Promise<void>;
}

export function createAIProfileModelsState(loadModels: LoadModels, onError: (error: any) => void): AIProfileModelsState {
  let generation = 0;
  return {
    models: null,
    isLoading: false,
    reset() {
      generation++;
      this.models = null;
      this.isLoading = false;
    },
    async load({ engineId, profileId, source, refresh = false }: ModelRequest): Promise<void> {
      if (!engineId || (!refresh && source != null && source !== AiModelDiscoverySource.Catalog)) {
        return;
      }

      const request = ++generation;
      this.isLoading = true;

      try {
        const models = await loadModels(engineId, profileId, refresh);

        if (request === generation) {
          runInAction(() => {
            this.models = models.toSorted((a, b) => a.id.localeCompare(b.id));
          });
        }
      } catch (error) {
        if (refresh && request === generation) {
          onError(error);
        }
      } finally {
        if (request === generation) {
          runInAction(() => {
            this.isLoading = false;
          });
        }
      }
    },
  };
}

export function useAIProfileModels(loadModels: LoadModels, onError: (error: any) => void): AIProfileModelsState {
  return useObservableRef(
    () => createAIProfileModelsState(loadModels, onError),
    { models: observable.ref, isLoading: observable, reset: action.bound, load: action.bound },
    false,
  );
}
