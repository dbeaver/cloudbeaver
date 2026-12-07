/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionExecutionContexts } from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ServerEventId } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetTransactionCountGraphQLGroup } from '@cloudbeaver/core-sdk/effect/sql';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

import {
  SessionTransactionCounts,
  sessionTransactionCounts,
  type TransactionCountAddress,
  type TransactionCountTarget,
} from './SessionTransactionCounts.js';
import { TransactionLogCountEventHandler } from './TransactionLogCountEventHandler.js';

const client = GraphQLClient.make(GetTransactionCountGraphQLGroup);

@injectable(() => [EffectCompatibilityBootstrap, ConnectionExecutionContexts, TransactionLogCountEventHandler])
export class TransactionLogCountBootstrap extends Bootstrap {
  private stopObservingSession?: () => void;
  private releaseCurrent?: () => void;
  private disposed = false;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly contexts: ConnectionExecutionContexts,
    private readonly events: TransactionLogCountEventHandler,
  ) {
    super();
  }

  override register(): void {
    const application = this.runtime.application;

    this.stopObservingSession ??= application.registry.subscribe(
      application.session,
      result => {
        if (result._tag === 'Success' && !result.waiting && this.isCurrent(result.value)) {
          this.install(result.value);
        }
      },
      { immediate: true },
    );
  }

  protected override dispose(): void {
    this.disposed = true;
    this.stopObservingSession?.();
    this.releaseCurrent?.();
  }

  private resolve(session: EffectSession, address: TransactionCountAddress): TransactionCountTarget | undefined {
    const { contextId, projectId, connectionId } = address;
    const context = this.contexts.get(contextId, session);

    if (context?.projectId !== projectId || context?.connectionId !== connectionId) {
      return undefined;
    }

    const identity = this.contexts.identity(contextId, session);

    return identity ? { projectId, connectionId, contextId, identity } : undefined;
  }

  private isCurrent(session: EffectSession): boolean {
    return !this.disposed && session.active && this.contexts.current === session;
  }

  private install(session: EffectSession): void {
    const { registry } = session;

    if (registry.get(sessionTransactionCounts)) {
      return;
    }

    session.registerIngress(
      Effect.acquireRelease(
        Effect.sync(() => {
          const counts = this.createSession(session);
          let released = false;
          const release = () => {
            if (released) {
              return;
            }

            released = true;

            if (this.releaseCurrent === release) {
              this.releaseCurrent = undefined;
            }

            try {
              if (session.active && registry.get(sessionTransactionCounts) === counts) {
                registry.set(sessionTransactionCounts, null);
              }
            } finally {
              counts.retire();
            }
          };

          this.releaseCurrent = release;

          return { counts, release };
        }),
        ({ release }) => Effect.sync(release),
      ).pipe(Effect.tap(({ counts }) => Effect.sync(() => registry.set(sessionTransactionCounts, counts)))),
    );
  }

  private createSession(session: EffectSession): SessionTransactionCounts {
    const counts: SessionTransactionCounts = new SessionTransactionCounts(
      session,
      () => this.isCurrent(session),
      address => this.resolve(session, address),
      ({ projectId, connectionId, contextId }, enter, signal) => {
        const transport = session.registry.get(sessionGraphQLTransport);

        if (!transport) {
          return Promise.reject(new Error('The transaction count session has no GraphQL transport'));
        }

        const request = client.pipe(
          Effect.flatMap(api => api.getTransactionCount({ projectId, connectionId, contextId })),
          Effect.map(({ info }) => info.count),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, {
            enter() {
              if (session.registry.get(sessionGraphQLTransport) !== transport) {
                throw new Error('The transaction count transport was superseded');
              }

              enter();
            },
          }),
          Effect.filterOrFail(
            () => session.active && session.registry.get(sessionGraphQLTransport) === transport,
            () => new Error('The transaction count transport was superseded'),
          ),
        );

        return Effect.runPromise(session.run(request), { signal });
      },
      () => {
        const remove = (ids: readonly string[]) => counts.removeContexts(ids);
        const stop = this.events.onEvent(ServerEventId.CbTransactionCount, event => {
          if (this.isCurrent(session) && Number.isInteger(event.transactionalCount)) {
            const target = this.resolve(session, event);

            if (target) {
              counts.invalidate(target);
            }
          }
        });

        this.contexts.onRemoved.addHandler(remove);

        const cleanup = () => {
          stop();
          this.contexts.onRemoved.removeHandler(remove);
        };

        try {
          const release = this.events.acquireDemand();
          return () => {
            cleanup();
            release();
          };
        } catch (error) {
          cleanup();
          throw error;
        }
      },
    );

    return counts;
  }
}
