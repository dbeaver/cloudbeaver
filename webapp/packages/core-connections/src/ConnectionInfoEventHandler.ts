/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import {
  type ISessionEvent,
  ServerEventId,
  type SessionEventId,
  SessionEventSource,
  SessionEventTopic,
  TopicEventHandler,
} from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { CbDatasourceEvent as IConnectionInfoEvent } from '@cloudbeaver/core-sdk';

export type { IConnectionInfoEvent };
export type DatasourceRecoveryTarget = Pick<IConnectionInfoEvent, 'projectId' | 'dataSourceIds'>;

interface IDatasourceRetirement {
  readonly session: EffectSession;
  readonly current: () => boolean;
  readonly retire: (event: IConnectionInfoEvent) => boolean;
  readonly recover: (target?: DatasourceRecoveryTarget) => void;
}

interface IDatasourceIngress {
  readonly current: () => EffectSession | undefined;
  readonly captureCompatibility: () => () => boolean;
  readonly missed: (event: IConnectionInfoEvent, session: EffectSession | undefined, compatibilityCurrent: () => boolean) => void;
}

interface IDatasourceDelivery {
  readonly binding: IDatasourceRetirement;
  readonly compatibilityCurrent: () => boolean;
}

@injectable(() => [SessionEventSource])
export class ConnectionInfoEventHandler extends TopicEventHandler<IConnectionInfoEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  private ingress?: IDatasourceIngress;
  private retirement?: IDatasourceRetirement;
  private readonly deliveries = new WeakMap<IConnectionInfoEvent, IDatasourceDelivery>();
  private readonly missedTargets = new WeakMap<EffectSession, Map<string, Set<string>>>();

  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbDatasource, sessionEventSource, true);
  }

  map(event: ISessionEvent): IConnectionInfoEvent {
    return event as IConnectionInfoEvent;
  }

  arm(
    current: IDatasourceIngress['current'],
    captureCompatibility: IDatasourceIngress['captureCompatibility'],
    missed: IDatasourceIngress['missed'],
  ): () => void {
    if (this.ingress) {
      throw new Error('Datasource ingress is already armed');
    }

    const ingress = { current, captureCompatibility, missed };
    this.ingress = ingress;
    let release: () => void;

    try {
      release = this.acquireDemand();
    } catch (error) {
      this.ingress = undefined;
      throw error;
    }

    return () => {
      if (this.ingress === ingress) {
        release();
        this.ingress = undefined;
      }
    };
  }

  bindRetirement(
    session: EffectSession,
    current: () => boolean,
    retire: IDatasourceRetirement['retire'],
    recover: IDatasourceRetirement['recover'],
  ): () => void {
    if (this.retirement?.current()) {
      throw new Error('Datasource retirement is already bound');
    }

    const binding = { session, current, retire, recover };
    this.retirement = binding;
    const pending = this.missedTargets.get(session);

    for (const [projectId, ids] of pending ?? []) {
      recover({ projectId, dataSourceIds: [...ids] });
    }

    this.missedTargets.delete(session);

    return () => {
      if (this.retirement === binding) {
        this.retirement = undefined;
      }
    };
  }

  receivingSession(event: IConnectionInfoEvent, fallback: () => EffectSession | undefined): EffectSession | undefined {
    const ingress = this.ingress;
    const delivery = this.deliveries.get(event);

    if (!delivery) {
      return ingress ? undefined : fallback();
    }

    const { binding } = delivery;

    return ingress && this.retirement === binding && binding.session === ingress.current() && binding.current() && delivery.compatibilityCurrent()
      ? binding.session
      : undefined;
  }

  protected override prepareDelivery(event: IConnectionInfoEvent): () => boolean {
    const ingress = this.ingress;
    const session = ingress?.current();
    const compatibilityCurrent = ingress?.captureCompatibility() ?? (() => true);

    return () => this.admitDelivery(event, ingress, session, compatibilityCurrent);
  }

  private admitDelivery(
    event: IConnectionInfoEvent,
    ingress: IDatasourceIngress | undefined,
    session: EffectSession | undefined,
    compatibilityCurrent: () => boolean,
  ): boolean {
    if (
      event.id !== ServerEventId.CbDatasourceCreated &&
      event.id !== ServerEventId.CbDatasourceDeleted &&
      event.id !== ServerEventId.CbDatasourceUpdated
    ) {
      return true;
    }

    this.deliveries.delete(event);

    if (!ingress) {
      return !this.ingress;
    }

    const binding = this.retirement;
    const current = () =>
      this.ingress === ingress && this.retirement === binding && binding?.session === session && session === ingress.current() && binding?.current();

    try {
      if (binding && current() && binding.retire(event) && current()) {
        this.deliveries.set(event, { binding, compatibilityCurrent });
        return true;
      }
    } catch (error) {
      console.error(error);
    }

    if (this.ingress === ingress) {
      const successor = this.retirement;
      const bound = successor && successor.session === ingress.current() && successor.current();

      try {
        if (bound) {
          successor.recover(successor.session === session ? event : undefined);
        }

        if (session?.active && session === ingress.current() && (!bound || successor.session !== session)) {
          const pending = this.missedTargets.get(session) ?? new Map<string, Set<string>>();
          const ids = pending.get(event.projectId) ?? new Set<string>();

          for (const id of event.dataSourceIds) {
            ids.add(id);
          }

          pending.set(event.projectId, ids);
          this.missedTargets.set(session, pending);
        }
      } catch (error) {
        console.error(error);
      }

      try {
        ingress.missed(event, session, compatibilityCurrent);
      } catch (error) {
        console.error(error);
      }
    }

    return false;
  }
}
