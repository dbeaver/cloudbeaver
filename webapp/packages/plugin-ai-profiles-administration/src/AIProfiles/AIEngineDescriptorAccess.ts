/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { retainSessionTopic } from '@cloudbeaver/core-root/Effect/compatibility/retainSessionTopic.js';
import type { IObjectPropertyInfo } from '@cloudbeaver/core-sdk';
import { createAtom } from 'mobx';

import { aiEngineDescriptors, captureAIEngineDescriptors } from './aiEngineDescriptors.js';

export const MODEL_PROPERTY_ID = 'model';
export const CONTEXT_WINDOW_SIZE_PROPERTY_ID = 'contextWindowSize';
export const TEMPERATURE_PROPERTY_ID = 'temperature';

@injectable(() => [EffectCompatibilityBootstrap, SessionExpireService])
export class AIEngineDescriptorAccess extends Bootstrap {
  private readonly observation = createAtom('AI engine property descriptors');
  private release?: () => void;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    super();
  }

  override load(): void {
    const application = this.runtime.application;
    this.release = retainSessionTopic(application, isCurrent => {
      const stop = application.current!.registry.subscribe(
        aiEngineDescriptors,
        () => {
          if (isCurrent()) {
            this.observation.reportChanged();
          }
        },
        { immediate: true },
      );

      return () => {
        stop();
        this.observation.reportChanged();
      };
    });
  }

  capture(): ReturnType<typeof captureAIEngineDescriptors> {
    const application = this.runtime.applicationIfInitialized;
    const session = application?.current;

    if (!application || !session?.active || this.sessionExpireService.expired) {
      throw new Error('The AI engine descriptor session is unavailable');
    }

    return captureAIEngineDescriptors(session, () => application.current === session && !this.sessionExpireService.expired);
  }

  properties(engineId: string): readonly IObjectPropertyInfo[] | undefined {
    this.observation.reportObserved();
    const session = this.runtime.applicationIfInitialized?.current;

    return session?.active && !this.sessionExpireService.expired ? session.registry.get(aiEngineDescriptors).get(engineId) : undefined;
  }

  protected override dispose(): void {
    this.release?.();
  }
}
