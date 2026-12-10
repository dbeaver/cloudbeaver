/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, observable, runInAction } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { AiModelDiscoverySource } from '@cloudbeaver/core-sdk';

import { AIEnginePropertiesResource, type AIProfileModel } from '../../AIEnginePropertiesResource.js';

interface IModelRequest {
  engineId: string;
  profileId?: string;
  source?: AiModelDiscoverySource | null;
  refresh?: boolean;
}

interface IAIProfileModelsState {
  data: AIProfileModel[] | null;
  isLoading: boolean;
  reset(): void;
  load(request: IModelRequest): Promise<void>;
}

export function useAIProfileModels(): IAIProfileModelsState {
  const aiEnginePropertiesResource = useService(AIEnginePropertiesResource);
  const notificationService = useService(NotificationService);

  return useObservableRef(
    () => ({
      data: null as AIProfileModel[] | null,
      isLoading: false,
      generation: 0,
      reset() {
        this.generation++;
        this.data = null;
        this.isLoading = false;
      },
      async load({ engineId, profileId, source, refresh = false }: IModelRequest): Promise<void> {
        if (!engineId || (!refresh && source != null && source !== AiModelDiscoverySource.Catalog)) {
          return;
        }

        const request = ++this.generation;
        this.isLoading = true;

        try {
          const models = await this.aiEnginePropertiesResource.loadModels(engineId, profileId, refresh);

          if (request === this.generation) {
            runInAction(() => {
              this.data = models.toSorted((a, b) => a.id.localeCompare(b.id));
            });
          }
        } catch (error: any) {
          if (refresh && request === this.generation) {
            this.notificationService.logException(error, 'ai_administration_models_refresh_fail');
          }
        } finally {
          if (request === this.generation) {
            runInAction(() => {
              this.isLoading = false;
            });
          }
        }
      },
    }),
    { data: observable.ref, isLoading: observable.ref, reset: action.bound, load: action.bound },
    { aiEnginePropertiesResource, notificationService },
  );
}
