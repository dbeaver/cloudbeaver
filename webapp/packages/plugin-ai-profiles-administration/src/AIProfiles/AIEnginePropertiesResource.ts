/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { runInAction } from 'mobx';

import { CachedMapResource, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { EAdminPermission, type SessionPermissionsResource } from '@cloudbeaver/core-root';
import type { AiEngineConfig, AiModelInfo, GraphQLService, IObjectPropertyInfo } from '@cloudbeaver/core-sdk';

export const MODEL_PROPERTY_ID = 'model';
export const CONTEXT_WINDOW_SIZE_PROPERTY_ID = 'contextWindowSize';
export const TEMPERATURE_PROPERTY_ID = 'temperature';

export class AIEnginePropertiesResource extends CachedMapResource<string, IObjectPropertyInfo[]> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super(() => new Map(), []);

    const stopRequirement = sessionPermissionsResource.subscribeRequirement(this, EAdminPermission.admin);
    const stopOutdate = sessionPermissionsResource.subscribeOutdate(this);
    this.releaseListeners = () => {
      stopOutdate();
      stopRequirement();
    };
  }

  async loadProperties(engineId: string, profileId?: string, settings?: AiEngineConfig): Promise<IObjectPropertyInfo[]> {
    const { properties } = await this.graphQLService.sdk.getEngineProperties({ engineId, profileId, settings });
    return properties;
  }

  async loadModels(engineId: string, profileId?: string, settings?: AiEngineConfig): Promise<AiModelInfo[]> {
    const { models } = await this.graphQLService.sdk.getEngineModels({ engineId, profileId, settings });
    return models;
  }

  protected async loader(originalKey: ResourceKeySimple<string>): Promise<Map<string, IObjectPropertyInfo[]>> {
    await ResourceKeyUtils.forEachAsync(originalKey, async engineId => {
      const { properties } = await this.graphQLService.sdk.getEngineProperties({ engineId });

      runInAction(() => {
        this.set(engineId, properties);
      });
    });

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}
