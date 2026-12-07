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
import { createAtom } from 'mobx';

import { aiEngineCatalog, captureAIEngineRead, type IAIEngineRead } from './aiEngineCatalog.js';

@injectable(() => [EffectCompatibilityBootstrap, SessionExpireService])
export class AIEngineCatalogAccess extends Bootstrap {
  private readonly observation = createAtom('AI engine catalog status');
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
      const session = application.current!;
      const stop = session.registry.subscribe(
        aiEngineCatalog,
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

  capture(): IAIEngineRead {
    const application = this.runtime.applicationIfInitialized;
    const session = application?.current;

    if (!application || !session?.active || this.sessionExpireService.expired) {
      throw new Error('The AI engine catalog session is unavailable');
    }

    return captureAIEngineRead(session, () => application.current === session && !this.sessionExpireService.expired);
  }

  isLoaded(): boolean {
    return this.snapshot()?.loaded === true;
  }

  isOutdated(): boolean {
    return this.snapshot()?.fresh !== true;
  }

  protected override dispose(): void {
    this.release?.();
  }

  private snapshot() {
    this.observation.reportObserved();
    const session = this.runtime.applicationIfInitialized?.current;

    return session?.active && !this.sessionExpireService.expired ? session.registry.get(aiEngineCatalog) : undefined;
  }
}
