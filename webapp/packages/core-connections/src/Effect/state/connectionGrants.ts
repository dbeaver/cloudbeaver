/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { projectDirectoryState } from '@cloudbeaver/core-projects';
import { EAdminPermission, serverSessionState } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { sessionReadinessRevision } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Effect, type Scope } from 'effect';
import { Atom, type AtomRegistry } from 'effect/reactivity';
import {
  type ConnectionGrants,
  ConnectionGrantRejected,
  ConnectionGrantSaveFailed,
  directGrantIds,
  type GrantChange,
  type GrantTarget,
} from '../domain/ConnectionGrants.js';
import { captureSessionReadFence } from './ConnectionReadContinuity.js';
import {
  captureConnectionAdmission,
  captureConnectionLifetime,
  connectionMetadataAccess,
  connectionWork,
  flushConnectionInvalidations,
} from './connectionInventory.js';
import { connectionRowIdentity } from './ConnectionRows.js';

const grants = Atom.make<ConnectionGrants['Service'] | null>(null).pipe(Atom.keepAlive);
const revision = Atom.make(0).pipe(Atom.keepAlive);

export function initializeConnectionGrants(
  service: ConnectionGrants['Service'],
): Effect.Effect<void, never, Scope.Scope | AtomRegistry.AtomRegistry> {
  return Effect.acquireRelease(Atom.set(grants, service), () => Atom.set(grants, null));
}

export function globalGrantProject(session: EffectSession): string | undefined {
  const directory = session.active && session.registry.get(projectDirectoryState);
  return directory ? session.registry.get(directory.projects).find(project => project.global)?.id : undefined;
}

function captureGrants(session: EffectSession, target: GrantTarget, touched: readonly string[], attached: () => boolean) {
  const { registry } = session;
  const lifetime = captureConnectionLifetime(session);
  const service = session.active && registry.get(grants);
  const server = session.active && registry.get(serverSessionState);
  const projects = session.active && registry.get(projectDirectoryState);

  if (!service || !server || !projects) {
    return undefined;
  }

  const permission = registry.get(server.permissions.revision);
  const readiness = registry.get(sessionReadinessRevision);
  const fence = captureSessionReadFence(session);
  const projectId = target.kind === 'connection' ? target.key.projectId : target.projectId;
  const project = registry.get(projects.projects).find(row => row.id === projectId && row.global);
  const keys = target.kind === 'connection' ? [target.key] : touched.map(connectionId => ({ projectId, connectionId }));
  const targets = keys.map(key => ({
    admission: captureConnectionAdmission(session, key),
    access: connectionMetadataAccess(connectionRowIdentity(key)),
  }));

  const current = () => {
    if (
      !lifetime.current() ||
      !attached() ||
      !fence.current() ||
      !project ||
      registry.get(projectDirectoryState) !== projects ||
      !registry.get(projects.projects).includes(project) ||
      registry.get(grants) !== service ||
      registry.get(serverSessionState) !== server ||
      registry.get(server.permissions.revision) !== permission ||
      registry.get(sessionReadinessRevision) !== readiness
    ) {
      return false;
    }

    const snapshot = registry.get(server.permissions.snapshot);

    return (
      !snapshot.outdated &&
      !snapshot.synchronizationRequired &&
      snapshot.grants.includes(EAdminPermission.admin) &&
      targets.every(({ admission, access }) => admission.current() && !registry.get(access).blocked)
    );
  };

  const enter = () => {
    if (!current()) {
      throw new ConnectionGrantRejected({ reason: 'Superseded' });
    }
  };

  const check = Effect.try({ try: enter, catch: cause => cause });
  const read = session.run(
    Effect.gen(function* readFreshGrants() {
      yield* check;
      const before = registry.get(revision);
      const rows = yield* Effect.raceFirst(service.read(target, touched), fence.interrupted);
      yield* check;
      const isCurrent = () => current() && registry.get(revision) === before;

      if (!isCurrent()) {
        return yield* new ConnectionGrantRejected({ reason: 'Superseded' });
      }

      return { rows, isCurrent };
    }).pipe(Effect.provideService(GraphQLRequestAdmission, { enter })),
  );

  return { service, read, enter, check };
}

export function readConnectionGrants(
  session: EffectSession,
  target: GrantTarget,
  touched: readonly string[],
  attached: () => boolean,
): Effect.Effect<
  {
    readonly rows: Effect.Success<ReturnType<ConnectionGrants['Service']['read']>>;
    readonly isCurrent: () => boolean;
  },
  unknown
> {
  const scope = captureGrants(session, target, [...new Set(touched)], attached);
  return scope?.read ?? Effect.fail(new ConnectionGrantRejected({ reason: 'Access' }));
}

export function saveConnectionGrants(
  session: EffectSession,
  target: GrantTarget,
  edit: {
    readonly revoke: readonly string[];
    readonly grant: readonly string[];
    readonly isCurrent: () => boolean;
    readonly acknowledge: (change: GrantChange) => void;
  },
): Effect.Effect<void, unknown> {
  const revoke = [...new Set(edit.revoke)];
  const grant = [...new Set(edit.grant)];

  if (!revoke.length && !grant.length) {
    return Effect.void;
  }

  const scope = captureGrants(session, target, [...revoke, ...grant], edit.isCurrent);

  if (!scope) {
    return Effect.fail(new ConnectionGrantRejected({ reason: 'Access' }));
  }

  const { registry } = session;
  const { lane } = registry.get(connectionWork(session));

  return lane.schedule(
    Effect.gen(function* reconcileGrants() {
      const { rows } = yield* scope.read;
      const confirmed = new Set(directGrantIds(target, rows));
      const completed: GrantChange[] = [];

      return yield* Effect.gen(function* applyChanges() {
        for (const [change, ids] of [
          ['revoke', revoke],
          ['grant', grant],
        ] as const) {
          if (!ids.length) {
            continue;
          }

          yield* scope.check;
          const pending = ids.filter(id => confirmed.has(id) === (change === 'revoke'));

          if (pending.length) {
            yield* scope.service
              .change(target, { change, ids: pending })
              .pipe(Effect.provideService(GraphQLRequestAdmission, { enter: scope.enter }));

            if (session.active) {
              registry.update(revision, n => n + 1);
            }
          }

          const result = { change, ids };
          completed.push(result);
          yield* scope.check;
          yield* Effect.try({ try: () => edit.acknowledge(result), catch: cause => cause });
        }
      }).pipe(Effect.mapError(cause => (completed.length ? new ConnectionGrantSaveFailed(completed, cause) : cause)));
    }),
    () => flushConnectionInvalidations(session, lane),
  );
}
