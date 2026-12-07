/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionInfoEventHandler, ConnectionReadDemand } from '@cloudbeaver/core-connections';
import { Bootstrap } from '@cloudbeaver/core-di';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { Cause, Effect } from 'effect';

import { identityActivationBindings } from '../composition/identityActivationBindings.js';
import type { IdentityCompatibilitySources } from '../identity/IdentityActivation.js';

interface IDatasourceGap {
  resume?: () => void;
}

export class ProjectConnectionIdentityBootstrap extends Bootstrap {
  private unsubscribe?: () => void;
  private disarmDatasource?: () => void;
  private stopObservingActivationGaps?: () => void;
  private datasourceGap?: IDatasourceGap;
  private retired = false;

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly sources: Omit<IdentityCompatibilitySources, 'connectionDemand' | 'bindDatasourceRetirement' | 'needsDatasourceRecovery'>,
    private readonly connectionDemand: Pick<ConnectionReadDemand, 'retain'>,
    private readonly datasourceEvents: ConnectionInfoEventHandler,
    private readonly observeActivationGaps = false,
  ) {
    super();
  }

  override register(): void {
    if (this.disarmDatasource || this.retired) {
      return;
    }

    const disarmDatasource = this.datasourceEvents.arm(
      () => this.effects.applicationIfInitialized?.current,
      () => this.sources.connectionResource.captureDatasourceCompatibility(),
      (event, session, compatibilityCurrent) => {
        if (this.retired) {
          return;
        }

        this.noteConnectionIngressGap();

        if (session?.active && session === this.effects.applicationIfInitialized?.current && compatibilityCurrent()) {
          this.sources.connectionResource.fenceMissedDatasourceDelivery(session, event);
        }
      },
    );

    try {
      const target = this.effects.applicationIfInitialized?.current;

      if (this.observeActivationGaps && target?.active && target.registry.get(identityActivationBindings)) {
        this.stopObservingActivationGaps = this.sources.connectionResource.observeConnectionActivationGaps(() => this.noteConnectionIngressGap());
      }

      this.disarmDatasource = disarmDatasource;
    } catch (error) {
      try {
        disarmDatasource();
      } finally {
        this.releaseDatasourceGap();
      }

      throw error;
    }
  }

  override load(): void {
    const application = this.effects.application;
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        if (this.retired || result._tag !== 'Success') {
          return;
        }

        const target = result.value;
        const activation = target.registry.get(identityActivationBindings);

        if (!activation) {
          return;
        }

        if (this.stopObservingActivationGaps && this.datasourceGap) {
          this.sources.connectionResource.reflectConnectionReadGap(target);
        }

        const isCurrent = () => !this.retired && target.active && !application.isDisposed && application.current === target;
        const onFailure = (cause: Cause.Cause<unknown>) => {
          if (isCurrent()) {
            console.error(Cause.squash(cause));
          }
        };

        const sources: IdentityCompatibilitySources = {
          ...this.sources,
          connectionDemand: this.connectionDemand.retain(target),
          bindDatasourceRetirement: (current, retire, recover) => this.datasourceEvents.bindRetirement(target, current, retire, recover),
          needsDatasourceRecovery: () => this.datasourceGap !== undefined,
        };

        const onReconciled = () => {
          if (isCurrent()) {
            this.releaseDatasourceGap();
          }
        };

        try {
          const prepared = target.registerIngress(activation.prepare(sources, isCurrent, onFailure, onReconciled));

          void Effect.runPromise(target.activate(prepared.start)).catch(error => {
            if (isCurrent()) {
              console.error(error);
            }
          });
        } catch (error) {
          if (isCurrent()) {
            console.error(error);
          }
        }
      },
      { immediate: true },
    );
  }

  private noteConnectionIngressGap(): void {
    if (this.retired || this.datasourceGap) {
      return;
    }

    const gap: IDatasourceGap = {};
    this.datasourceGap = gap;
    const resume = this.sources.connectionResource.beginConnectionReadGap();

    if (this.datasourceGap === gap) {
      gap.resume = resume;
    } else {
      resume();
    }
  }

  private releaseDatasourceGap(): void {
    const gap = this.datasourceGap;
    this.datasourceGap = undefined;
    gap?.resume?.();
  }

  retire(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    const unsubscribe = this.unsubscribe;
    const disarm = this.disarmDatasource;
    const stopObservingActivationGaps = this.stopObservingActivationGaps;
    this.unsubscribe = undefined;
    this.disarmDatasource = undefined;
    this.stopObservingActivationGaps = undefined;
    const failures: unknown[] = [];

    for (const release of [unsubscribe, stopObservingActivationGaps, disarm, () => this.releaseDatasourceGap()]) {
      try {
        release?.();
      } catch (error) {
        failures.push(error);
      }
    }

    if (failures.length > 0) {
      throw new AggregateError(failures, 'Connection identity registration cleanup failed');
    }
  }

  protected override dispose(): void {
    this.retire();
  }
}
