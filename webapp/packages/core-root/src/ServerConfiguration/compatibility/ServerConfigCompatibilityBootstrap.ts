/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { EffectCompatibilityBootstrap } from '../../Effect/compatibility/EffectCompatibilityBootstrap.js';
import { ServerConfigResource } from '../../ServerConfigResource.js';
import { serverConfigurationState } from '../state/serverConfigurationState.js';

@injectable(() => [EffectCompatibilityBootstrap, ServerConfigResource])
export class ServerConfigCompatibilityBootstrap extends Bootstrap {
  private unsubscribe?: () => void;
  private unsubscribeQuery?: () => void;
  private unsubscribeRevision?: () => void;

  constructor(
    private readonly effectCompatibilityBootstrap: EffectCompatibilityBootstrap,
    private readonly serverConfigResource: ServerConfigResource,
  ) {
    super();
  }

  override load(): void {
    const application = this.effectCompatibilityBootstrap.application;
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeQuery?.();
        this.unsubscribeRevision?.();
        this.serverConfigResource.acceptReset();

        if (result._tag !== 'Success' || !result.value.active || application.current !== result.value) {
          return;
        }

        const session = result.value;
        const state = session.registry.get(serverConfigurationState);

        if (!state) {
          return;
        }

        const isCurrent = () => session.active && !application.isDisposed && application.current === session;
        this.serverConfigResource.bindDisplay({
          result: () => (isCurrent() ? session.registry.get(state.query) : null),
          display: () => (isCurrent() ? session.registry.get(state.display) : null),
          update: value => {
            if (isCurrent()) {
              session.registry.set(state.display, value);
            }
          },
        });

        this.unsubscribeRevision = session.registry.subscribe(state.revision, () => {
          if (isCurrent()) {
            this.serverConfigResource.acceptInvalidation();
          }
        });

        this.unsubscribeQuery = session.registry.subscribe(
          state.query,
          result => {
            if (isCurrent()) {
              this.serverConfigResource.acceptStatus(result._tag === 'Success' && !result.waiting);
            }
          },
          { immediate: true },
        );
      },
      { immediate: true },
    );
  }

  protected override dispose(): void {
    this.unsubscribe?.();
    this.unsubscribeQuery?.();
    this.unsubscribeRevision?.();
    this.serverConfigResource.bindDisplay(undefined);
  }
}
