/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { activeProjectMembership } from '@cloudbeaver/core-projects';
import type { DataSynchronizationService, SessionEventSource } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { sessionReadinessRevision } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Effect, Exit, RcMap, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { toCompatibleConnection } from '../compatibility/toCompatibleConnection.js';
import { admitConnectionOperation } from './admitConnectionOperation.js';
import { readConnectionSelection } from './connectionDirectoryReads.js';
import { ConnectionListCoverage, type ConnectionListScope } from './ConnectionListCoverage.js';
import {
  type IConnectionReadFence,
  ConnectionReadAwaitingConsent,
  ConnectionReadSuperseded,
  connectionReadContinuity,
  connectionReadSignal,
  captureSessionReadFence,
  isConnectionReadBlocked,
} from './ConnectionReadContinuity.js';
import { ConnectionReadStatuses, connectionReadEpoch, connectionMetadataRevision, connectionReadConsentPending } from './ConnectionReadStatuses.js';
import {
  ConnectionRows,
  connectionRowIdentity,
  invalidateProjectConnections,
  connectionDeleted,
  connectionRowSnapshot,
  projectConnectionRows,
} from './ConnectionRows.js';
import { ConnectionWorkLane } from './ConnectionWorkLane.js';
import { connectionEventsRetained } from './connectionReadDemand.js';

export type DatasourceReceiptKind = 'created' | 'consent' | 'read';

interface IDatasourceReceiptInvalidation {
  readonly kind: DatasourceReceiptKind;
  readonly invalidate: (key: IConnectionInfoParams | undefined, source: 'datasource' | 'row') => void;
}

export function captureDatasourceReceipt(
  session: EffectSession,
  kind: DatasourceReceiptKind,
  matches: (key: IConnectionInfoParams) => boolean,
  active = () => true,
): {
  readonly current: () => boolean;
  readonly release: () => void;
  readonly track: (work: Promise<void>) => void;
  readonly rowInvalidated: () => boolean;
} {
  const lifetime = captureConnectionLifetime(session);
  const { receipts } = session.registry.get(connectionWork(session));
  let superseded: 'datasource' | 'row' | undefined;
  let tracked = 1;
  const release = () => {
    if (--tracked === 0) {
      receipts.delete(receipt);
    }
  };

  const receipt: IDatasourceReceiptInvalidation = {
    kind,
    invalidate: (key, source) => {
      if (superseded !== 'datasource' && (!key || matches(key))) {
        superseded = source;

        if (source === 'datasource') {
          receipts.delete(receipt);
        }
      }
    },
  };

  receipts.add(receipt);

  return {
    current: () => lifetime.current() && active() && !superseded,
    rowInvalidated: () => superseded === 'row',
    release,
    track: work => {
      tracked++;
      void work.then(release, release);
    },
  };
}

export type ConnectionRequest = { readonly kind: 'exact'; readonly keys: readonly IConnectionInfoParams[] } | ConnectionListScope;

export interface IConnectionReadOrigin {
  readonly current: () => boolean;
  readonly forceRead?: true;
}

export interface IConnectionInventoryInputs {
  readonly transport: Pick<SessionEventSource, 'onTransportContinuity' | 'isTransportInterrupted'>;
  readonly activationGap: boolean;
  readonly outdated: (keys: readonly IConnectionInfoParams[]) => void;
  readonly changed: () => void;
  readonly listsChanged: () => void;
  readonly synchronization: Pick<DataSynchronizationService, 'requestSynchronization' | 'resolve'>;
  readonly beforeCreation: (key: IConnectionInfoParams, exists: boolean) => void;
  readonly beforeRemoval: (key: IConnectionInfoParams) => void;
  readonly removalPublished: (key: IConnectionInfoParams) => void;
  readonly creationPublished: (key: IConnectionInfoParams, closed: boolean, current: () => boolean) => void;
  readonly notifyCreated: (connection: DatabaseConnection, receipt: ReturnType<typeof captureDatasourceReceipt>) => Promise<void>;
  readonly commandPublished: (key: IConnectionInfoParams, closed: boolean, current: () => boolean) => void;
  readonly published: (
    request: ConnectionRequest,
    accepted: IConnectionInfoParams[],
    closed: IConnectionInfoParams[],
    current: () => boolean,
  ) => void;
  readonly failed: (request: ConnectionRequest, error: Error) => void;
}

export const connectionInventory = Atom.make<IConnectionInventoryInputs | null>(null).pipe(Atom.keepAlive);

export function captureInventoryContinuity(session: EffectSession): IConnectionReadFence {
  const inputs = session.active && session.registry.get(connectionInventory);

  if (!inputs) {
    throw new ConnectionReadSuperseded('Connection inventory is unavailable');
  }

  return captureSessionReadFence(session);
}

const membership = Atom.make({ ids: [] as string[], revision: 0 }).pipe(Atom.keepAlive);
export const activeConnectionProjects = Atom.map(membership, selection => JSON.stringify(selection.ids));

function readMembership(session: EffectSession) {
  const { registry } = session;
  const previous = registry.get(membership);
  const ids = [...new Set(registry.get(activeProjectMembership).map(project => project.id))].sort();

  if (previous.ids.length === ids.length && previous.ids.every((id, index) => id === ids[index])) {
    return previous;
  }

  const selection = { ids, revision: previous.revision + 1 };
  const request = { kind: 'active' as const, projectIds: ids };
  Atom.batch(() => {
    registry.set(membership, selection);
    registry.get(connectionWork(session)).statuses.update([connectionListStatusId(request)], status => ({ ...status, exception: null }));
    invalidateConnectionInventoryNow(session, request);
  });

  return selection;
}

export function cachedConnection(session: EffectSession | null, key: IConnectionInfoParams): DatabaseConnection | undefined {
  return session?.active ? session.registry.get(connectionWork(session)).rows.find(key)?.value : undefined;
}

export function connectedConnectionKeys(session: EffectSession | undefined): IConnectionInfoParams[] {
  if (!session?.active) {
    return [];
  }

  return session.registry
    .get(connectionWork(session))
    .rows.entries.filter(([, row]) => row.connected)
    .map(([key]) => ({ ...key }));
}

export function readActiveConnection(
  session: EffectSession,
  { projectId, connectionId }: IConnectionInfoParams,
): Effect.Effect<DatabaseConnection | undefined, unknown> {
  const key = { projectId, connectionId };
  const admission = captureConnectionAdmission(session, key);

  return Effect.gen(function* readActiveConnection() {
    if (!admission.current()) {
      return undefined;
    }

    const selected = readMembership(session);

    if (!selected.ids.includes(projectId)) {
      return undefined;
    }

    const request = { kind: 'active' as const, projectIds: selected.ids };
    yield* readConnectionInventory(session, request);

    if (!admission.current() || selected !== readMembership(session)) {
      return undefined;
    }

    const work = session.registry.get(connectionWork(session));
    const row = work.rows.find(key);

    return row?.listed && work.coverage.get(request)?.fresh && !work.statuses.get(connectionRowIdentity(key)).awaitingConsent ? row.value : undefined;
  });
}

export function readProjectConnectionRows(session: EffectSession, projectId: string): Effect.Effect<readonly DatabaseConnection[], unknown> {
  const request = { kind: 'projects' as const, projectIds: [projectId] };
  return Effect.gen(function* readProjectRows() {
    yield* readConnectionInventory(session, request);

    if (!session.active || !session.registry.get(connectionWork(session)).coverage.get(request)?.fresh) {
      return yield* Effect.fail(new ConnectionReadSuperseded('The project connection list was superseded'));
    }

    return session.registry.get(projectConnectionRows(JSON.stringify(request.projectIds)));
  });
}

export function captureConnectionRead(session: EffectSession, key: IConnectionInfoParams): () => boolean {
  const { registry } = session;
  const inputs = session.active && registry.get(connectionInventory);

  if (!inputs) {
    return () => false;
  }

  const fence = captureSessionReadFence(session);
  const permission = registry.get(permissionRevision);
  const readiness = registry.get(sessionReadinessRevision);
  const work = registry.get(connectionWork(session));
  const id = connectionRowIdentity(key);
  const row = work.rows.find(key)?.value;

  return () => {
    if (
      !row ||
      !session.active ||
      !fence.current() ||
      registry.get(permissionRevision) !== permission ||
      registry.get(sessionReadinessRevision) !== readiness ||
      registry.get(connectionWork(session)) !== work ||
      registry.get(connectionInventory) !== inputs
    ) {
      return false;
    }

    const status = work.statuses.get(id);

    return status.loaded && !status.exception && !status.outdated && !status.awaitingConsent && work.rows.find(key)?.value === row;
  };
}

export function captureConnectionLifetime(session: EffectSession): { readonly session: EffectSession; readonly current: () => boolean } {
  const epoch = session.active ? session.registry.get(connectionReadEpoch) : undefined;
  return { session, current: () => session.active && session.registry.get(connectionReadEpoch) === epoch };
}

export function subscribeConnectionClear(session: EffectSession, clear: () => void): () => void {
  return session.active ? session.registry.subscribe(connectionReadEpoch, clear) : () => {};
}

export function captureConnectionAdmission(
  session: EffectSession,
  key: IConnectionInfoParams,
): { readonly session: EffectSession; readonly current: () => boolean; readonly enter: () => void } {
  const lifetime = captureConnectionLifetime(session);
  const identity = session.active ? session.registry.get(connectionWork(session)).rows.captureIdentity(key) : () => false;
  const current = () => lifetime.current() && identity();

  return {
    session,
    current,
    enter: () => {
      if (!current()) {
        throw new ConnectionReadSuperseded('The connection command was superseded');
      }
    },
  };
}

export function connectionReadFailure(session: EffectSession, key: IConnectionInfoParams): Error | null {
  return session.active ? session.registry.get(connectionWork(session)).statuses.get(connectionRowIdentity(key)).exception : null;
}

export function readConnectionEvidence(
  session: EffectSession,
  { projectId, connectionId }: IConnectionInfoParams,
  retryFailure = false,
): Effect.Effect<{ readonly connection: DatabaseConnection; readonly isCurrent: () => boolean }, unknown> {
  const key = { projectId, connectionId };
  return Effect.gen(function* readCurrentConnection() {
    yield* readConnectionInventory(session, { kind: 'exact', keys: [key] }, retryFailure && !!connectionReadFailure(session, key));
    const connection = cachedConnection(session, key);
    const isCurrent = captureConnectionRead(session, key);

    if (!connection || !isCurrent()) {
      return yield* Effect.fail(new ConnectionReadSuperseded('The connection read was superseded'));
    }

    return { connection, isCurrent };
  });
}

export const connectionMetadataAccess = Atom.family((id: string) =>
  Atom.make(get => {
    get(connectionReadEpoch);
    get(permissionRevision);
    get(sessionReadinessRevision);
    get(connectionMetadataRevision(id));
    const interrupted = get(connectionReadContinuity).interrupted;

    return { blocked: interrupted || get(connectionReadConsentPending(id)) || get(connectionDeleted(id)) };
  }),
);

const metadataSource = Atom.family((id: string) => {
  const identity = Atom.map(connectionRowSnapshot(id), row => JSON.stringify([row?.connected, row?.driverId]));
  return Atom.make(get => {
    get(identity);
    return { ...get(connectionMetadataAccess(id)) };
  });
});

export function connectionMetadataSource(key: IConnectionInfoParams): Atom.Atom<{ readonly blocked: boolean }> {
  return metadataSource(connectionRowIdentity(key));
}

interface IConnectionConsent {
  crossedGap: boolean;
  declined: boolean;
  requestId?: string;
}

function interruptConnectionInventory(session: EffectSession): void {
  if (!session.active) {
    return;
  }

  const { consent, statuses, coverage } = session.registry.get(connectionWork(session));
  Atom.batch(() => {
    for (const decision of consent.values()) {
      decision.crossedGap = true;
    }

    statuses.interruptReads();
    statuses.update([...consent.keys()], status => ({ ...status, awaitingConsent: true }));
    coverage.invalidate(() => true);
  });
}

export function supersedeConnectionDeliveries(session: EffectSession, key: IConnectionInfoParams, skip?: DatasourceReceiptKind): void {
  if (!session.active) {
    return;
  }

  const { registry } = session;
  const work = registry.get(connectionWork(session));

  for (const receipt of work.receipts) {
    if (receipt.kind !== skip) {
      receipt.invalidate(key, 'datasource');
    }
  }

  const id = connectionRowIdentity(key);
  const consent = skip !== 'read' ? work.consent.get(id) : undefined;

  if (!consent) {
    return;
  }

  const inputs = registry.get(connectionInventory);
  work.consent.delete(id);
  work.statuses.update([id], status => ({ ...status, awaitingConsent: false, invalidation: {} }));
  inputs?.changed();

  if (consent.requestId && ![...work.consent.values()].includes(consent)) {
    inputs?.synchronization.resolve(consent.requestId, false);
  }
}

export async function confirmConnectionSynchronization(
  session: EffectSession,
  keys: readonly IConnectionInfoParams[],
  names: string,
  current: () => boolean,
): Promise<boolean> {
  if (!keys.length || !session.active || !current()) {
    return false;
  }

  const { registry } = session;
  const work = registry.get(connectionWork(session));
  const inputs = registry.get(connectionInventory);

  if (!inputs) {
    return false;
  }

  const decision: IConnectionConsent = { crossedGap: !captureSessionReadFence(session).current(), declined: false };
  const ids = keys.map(connectionRowIdentity);
  const ownsWork = () => session.active && registry.get(connectionWork(session)) === work && registry.get(connectionInventory) === inputs;
  const admitted = () => ownsWork() && current() && ids.some(id => work.consent.get(id) === decision);

  for (const id of ids) {
    work.consent.set(id, decision);
  }

  work.statuses.update(ids, status => ({ ...status, awaitingConsent: true, invalidation: {} }));
  inputs.changed();
  let accepted: boolean | undefined;

  try {
    if (!admitted()) {
      return false;
    }

    const request = inputs.synchronization.requestSynchronization('connection', names);
    decision.requestId = request.id;
    work.synchronizationRequests.add(request.id);

    if (!admitted()) {
      inputs.synchronization.resolve(request.id, false);
    }

    accepted = await request.resolver;

    return accepted && admitted();
  } finally {
    if (decision.requestId) {
      work.synchronizationRequests.delete(decision.requestId);
    }

    if (ownsWork()) {
      decision.declined = accepted === false;
      const allowedProjects = new Set<string>();
      const settled = keys.filter(key => work.consent.get(connectionRowIdentity(key)) === decision);

      if (!decision.declined) {
        for (const key of settled) {
          work.consent.delete(connectionRowIdentity(key));

          if (decision.crossedGap) {
            allowedProjects.add(key.projectId);
          }
        }
      }

      Atom.batch(() => {
        work.statuses.update(settled.map(connectionRowIdentity), status => ({
          ...status,
          awaitingConsent: decision.declined && decision.crossedGap,
          invalidation: {},
        }));

        if (allowedProjects.size && work.coverage.invalidate(scope => scope.kind === 'all' || scope.projectIds.some(id => allowedProjects.has(id)))) {
          inputs.listsChanged();
        }
      });

      inputs.changed();
    }
  }
}

export const connectionWork = Atom.family((session: EffectSession) =>
  Atom.make(get => {
    get(connectionReadEpoch);
    return {
      lane: new ConnectionWorkLane(),
      consent: new Map<string, IConnectionConsent>(),
      synchronizationRequests: new Set<string>(),
      receipts: new Set<IDatasourceReceiptInvalidation>(),
      invalidations: new Map<string, ConnectionRequest>(),
      rows: new ConnectionRows(session),
      statuses: new ConnectionReadStatuses(session),
      coverage: new ConnectionListCoverage(session),
    };
  }).pipe(Atom.keepAlive),
);

const pendingReads = Atom.make<RcMap.RcMap<string, boolean, unknown> | null>(null).pipe(Atom.keepAlive);
export const permissionRevision = Atom.make(get => {
  const server = get(serverSessionState);
  return server ? get(server.permissions.revision) : -1;
}).pipe(Atom.keepAlive);

const activationInterrupted = Atom.make(false).pipe(Atom.keepAlive);

export function setConnectionActivationGap(session: EffectSession, interrupted: boolean): void {
  if (!session.active) {
    return;
  }

  session.registry.set(activationInterrupted, interrupted);
  const inputs = session.registry.get(connectionInventory);

  if (inputs) {
    publishContinuity(session, inputs, interrupted || inputs.transport.isTransportInterrupted);
  }
}

function publishContinuity(session: EffectSession, inputs: IConnectionInventoryInputs, interrupted: boolean): void {
  if (!session.active) {
    return;
  }

  const { registry } = session;
  const previous = registry.get(connectionReadSignal);

  if (previous && previous.signal.aborted === interrupted) {
    return;
  }

  const signal = interrupted && previous ? previous : new AbortController();

  if (interrupted) {
    signal.abort();
  }

  Atom.batch(() => {
    registry.set(connectionReadSignal, signal);
    registry.set(connectionReadContinuity, { interrupted });

    if (interrupted) {
      interruptConnectionInventory(session);
    }
  });

  inputs.changed();
  inputs.listsChanged();
}

function bindConnectionContinuity(session: EffectSession, inputs: IConnectionInventoryInputs) {
  const { registry } = session;
  const { transport } = inputs;
  const onContinuity = (continuous: boolean) => {
    if (session.active) {
      publishContinuity(session, inputs, !continuous || registry.get(activationInterrupted));
    }
  };

  return Effect.acquireRelease(
    Effect.sync(() => {
      registry.set(activationInterrupted, inputs.activationGap);
      transport.onTransportContinuity.addHandler(onContinuity);
      onContinuity(!transport.isTransportInterrupted);
    }),
    () =>
      Effect.sync(() => {
        transport.onTransportContinuity.removeHandler(onContinuity);
        registry.get(connectionReadSignal)?.abort();
        registry.set(connectionReadSignal, null);
      }),
  );
}

export function bindConnectionInventory(session: EffectSession, inputs: IConnectionInventoryInputs): Effect.Effect<void, never, Scope.Scope> {
  const { registry } = session;
  return Effect.gen(function* bindInventory() {
    yield* bindConnectionContinuity(session, inputs);
    const pending = yield* RcMap.make({
      lookup: (key: string) => {
        const [request, refresh, includes, epoch, permission, readiness] = JSON.parse(key) as [
          ConnectionRequest,
          boolean,
          string[],
          number,
          number,
          number,
        ];

        if (
          !session.active ||
          registry.get(connectionReadEpoch) !== epoch ||
          registry.get(permissionRevision) !== permission ||
          registry.get(sessionReadinessRevision) !== readiness
        ) {
          return Effect.interrupt;
        }

        return runConnectionRead(session, request, refresh, includes);
      },
    });

    yield* Effect.acquireRelease(
      Effect.sync(() =>
        registry.subscribe(permissionRevision, () => {
          if (session.active) {
            invalidateConnectionInventoryNow(session, { kind: 'all' });
          }
        }),
      ),
      release => Effect.sync(release),
    );

    yield* Effect.acquireRelease(
      Effect.sync(() => {
        registry.set(pendingReads, pending);
        registry.set(connectionInventory, inputs);
        readMembership(session);

        return registry.subscribe(activeProjectMembership, () => {
          if (session.active && registry.get(connectionInventory) === inputs) {
            readMembership(session);
          }
        });
      }),
      release =>
        Effect.sync(() => {
          release();
          registry.set(connectionInventory, null);
          registry.set(pendingReads, null);
          registry.set(membership, { ids: [], revision: 0 });
        }),
    );

    const expire = Effect.sync(() => {
      if (!session.active || connectionEventsRetained(session)) {
        return;
      }

      const { coverage, rows, statuses } = registry.get(connectionWork(session));

      if (
        coverage.hasFreshLists() ||
        rows.entries.some(([key]) => {
          const status = statuses.get(connectionRowIdentity(key));
          return status.loaded && !status.outdated && !status.exception;
        })
      ) {
        invalidateConnectionInventory(session, { kind: 'all' });
      }
    });

    yield* Effect.forkScoped(Effect.forever(Effect.andThen(Effect.sleep('5 minutes'), expire)));
  });
}

export function connectionListStatusId(request: ConnectionListScope): string {
  return JSON.stringify(['list', request.kind, request.kind === 'projects' ? request.projectIds : []]);
}

export function invalidateConnectionInventory(session: EffectSession, request: ConnectionRequest): void {
  if (!session.active) {
    return;
  }

  const { lane, invalidations } = session.registry.get(connectionWork(session));

  if (!lane.executing) {
    invalidateConnectionInventoryNow(session, request);
    return;
  }

  const id = request.kind === 'exact' ? JSON.stringify(request.keys.map(connectionRowIdentity)) : connectionListStatusId(request);
  invalidations.set(id, request);
}

export function flushConnectionInvalidations(session: EffectSession, lane: ConnectionWorkLane): void {
  if (!session.active) {
    return;
  }

  const work = session.registry.get(connectionWork(session));

  if (work.lane !== lane || lane.executing) {
    return;
  }

  const pending = [...work.invalidations.values()];
  work.invalidations.clear();

  for (const request of pending) {
    if (!session.active || session.registry.get(connectionWork(session)) !== work) {
      return;
    }

    try {
      invalidateConnectionInventoryNow(session, request);
    } catch (cause) {
      console.error(cause);
    }
  }
}

export function invalidateConnectionInventoryNow(session: EffectSession, request: ConnectionRequest): void {
  if (!session.active) {
    return;
  }

  const { registry } = session;
  const { rows, statuses, coverage } = registry.get(connectionWork(session));
  const inputs = registry.get(connectionInventory);
  const projects =
    request.kind === 'all' ? undefined : new Set(request.kind === 'exact' ? request.keys.map(key => key.projectId) : request.projectIds);

  const keys = request.kind === 'exact' ? request.keys : rows.entries.map(([key]) => key).filter(key => !projects || projects.has(key.projectId));
  const ids = keys.map(connectionRowIdentity);

  if (request.kind !== 'exact') {
    ids.push(connectionListStatusId(request));
  }

  Atom.batch(() => {
    coverage.invalidate(receipt => {
      if (request.kind === 'active') {
        return receipt.kind === 'active';
      }

      if (!projects) {
        return true;
      }

      return projects.size > 0 && (receipt.kind === 'all' || receipt.projectIds.some(id => projects.has(id)));
    });

    statuses.update(ids, status => ({ ...status, invalidation: {}, metadataRevision: {}, outdated: true, outdatedIncludes: status.includes }));
    invalidateProjectConnections(session, projects ?? keys.map(key => key.projectId));
    inputs?.outdated(keys);
  });
}

function recordConnectionFailure(session: EffectSession, request: ConnectionRequest, ids: readonly string[], cause: unknown): void {
  const { registry } = session;
  const work = registry.get(connectionWork(session));
  const inputs = registry.get(connectionInventory);
  const retry = () => {
    if (!session.active || registry.get(connectionWork(session)) !== work || registry.get(connectionInventory) !== inputs) {
      return;
    }

    const failed = ids.filter(id => work.statuses.get(id).exception === exception);

    if (!failed.length) {
      return;
    }

    Atom.batch(() => {
      work.statuses.update(failed, status => ({ ...status, exception: null }));

      if (!ids.some(id => work.statuses.get(id).exception)) {
        invalidateConnectionInventory(session, request);
      }

      inputs?.changed();
    });
  };

  const exception = new LoadingError(retry, cause instanceof Error ? cause.message : 'Connection info could not be read', { cause });
  work.statuses.update(ids, status => ({ ...status, exception, outdated: false }));
  inputs?.changed();
  inputs?.failed(request, exception);
}

export function readConnectionInventory(
  session: EffectSession,
  request: ConnectionRequest,
  refresh = false,
  includes: readonly string[] = [],
  event?: IConnectionReadOrigin,
): Effect.Effect<boolean, unknown> {
  if (event) {
    return runConnectionRead(session, request, refresh, includes, event);
  }

  let selected: ConnectionRequest = request;

  if (request.kind === 'exact') {
    selected = { kind: 'exact', keys: request.keys.map(({ projectId, connectionId }) => ({ projectId, connectionId })) };
  } else if (request.kind !== 'all') {
    selected = { kind: request.kind, projectIds: [...new Set(request.projectIds)].sort() };
  }

  const fields = [...new Set(includes)].sort();

  return session.run(
    Effect.scoped(
      Effect.gen(function* shareConnectionRead() {
        const pending = yield* Atom.get(pendingReads);

        if (!pending) {
          return yield* Effect.fail(new ConnectionReadSuperseded('Connection inventory is unavailable'));
        }

        const epoch = yield* Atom.get(connectionReadEpoch);
        const continuity = yield* Atom.get(connectionReadContinuity);
        const permission = yield* Atom.get(permissionRevision);
        const readiness = yield* Atom.get(sessionReadinessRevision);
        const key = JSON.stringify([selected, refresh, fields, epoch, permission, readiness]);
        const loaded = yield* RcMap.get(pending, key);

        if (
          !session.active ||
          session.registry.get(connectionReadEpoch) !== epoch ||
          session.registry.get(connectionReadContinuity) !== continuity ||
          session.registry.get(permissionRevision) !== permission ||
          session.registry.get(sessionReadinessRevision) !== readiness
        ) {
          return yield* Effect.fail(new ConnectionReadSuperseded('The connection read was superseded'));
        }

        return loaded;
      }),
    ),
  );
}

function runConnectionRead(
  session: EffectSession,
  request: ConnectionRequest,
  refresh: boolean,
  includes: readonly string[],
  event?: IConnectionReadOrigin,
): Effect.Effect<boolean, unknown> {
  return session.run(
    Effect.gen(function* readInventory() {
      const binding = yield* Atom.get(connectionInventory);

      if (!binding) {
        return yield* Effect.fail(new ConnectionReadSuperseded('Connection inventory is unavailable'));
      }

      const inputs = binding;
      const { statuses, coverage, lane } = session.registry.get(connectionWork(session));
      const epoch = session.registry.get(connectionReadEpoch);
      const permission = session.registry.get(permissionRevision);
      const readiness = session.registry.get(sessionReadinessRevision);
      const admitted = () => session.registry.get(permissionRevision) === permission && session.registry.get(sessionReadinessRevision) === readiness;
      const owner = () =>
        session.active && session.registry.get(connectionInventory) === binding && session.registry.get(connectionReadEpoch) === epoch;

      const fence = captureSessionReadFence(session);
      const ids = request.kind === 'exact' ? request.keys.map(connectionRowIdentity) : [connectionListStatusId(request)];
      const matches = (key: IConnectionInfoParams) => {
        switch (request.kind) {
          case 'all':
            return true;
          case 'active':
            return readMembership(session).ids.includes(key.projectId);
          case 'projects':
            return request.projectIds.includes(key.projectId);
          case 'exact':
            return ids.includes(connectionRowIdentity(key));
        }
      };

      const check = () => {
        fence.enter();

        if (!owner() || !admitted() || event?.current() === false) {
          throw new ConnectionReadSuperseded('The connection read was superseded');
        }

        if (request.kind === 'exact' && ids.some(id => statuses.get(id).awaitingConsent)) {
          throw new ConnectionReadAwaitingConsent();
        }
      };

      const scope = () => (request.kind === 'active' ? { kind: 'active' as const, projectIds: readMembership(session).ids } : request);
      let force = refresh || event?.forceRead === true;
      const required = () => {
        const target = scope();

        if (force) {
          return true;
        }

        for (const id of ids) {
          const { exception } = statuses.get(id);

          if (exception) {
            throw exception;
          }
        }

        if (target.kind !== 'exact') {
          return !coverage.get(target)?.fresh;
        }

        return ids.some(id => {
          const status = statuses.get(id);
          return (
            !status.loaded || status.outdated || includes.some(name => !status.includes.includes(name) || status.outdatedIncludes.includes(name))
          );
        });
      };

      const attempt = Effect.fnUntraced(function* attemptConnectionRead() {
        const receipt = captureDatasourceReceipt(session, 'read', matches);
        const current = () => owner() && admitted() && receipt.current() && fence.current() && event?.current() !== false;
        const enter = () => {
          check();

          if (!current()) {
            throw new ConnectionReadSuperseded('The queued connection read was superseded');
          }
        };

        const needed = Effect.try({
          try: () => {
            enter();
            return required();
          },
          catch: cause => cause,
        });

        const load = Effect.gen(function* loadInventory() {
          if (!(yield* needed)) {
            return false;
          }

          if (request.kind === 'exact') {
            statuses.update(ids, status => (status.needsExactRead ? status : { ...status, needsExactRead: true }));
          }

          const allowed = yield* admitConnectionOperation(session, enter);
          yield* Effect.try({ try: enter, catch: cause => cause });

          if (!allowed) {
            return false;
          }

          return yield* lane.schedule(
            Effect.gen(function* dispatchInventory() {
              if (!(yield* needed)) {
                return false;
              }

              if (refresh) {
                invalidateConnectionInventoryNow(session, request);
              }

              yield* Effect.try({ try: enter, catch: cause => cause });
              const loading = (value: boolean) => {
                if (owner()) {
                  statuses.update(ids, status => (status.loading === value ? status : { ...status, loading: value }));
                  inputs.changed();
                }
              };

              loading(true);
              const fetch = fetchInventory(session, inputs, request, ids, includes, current, enter);

              return yield* fetch.pipe(
                Effect.tapError(cause =>
                  Effect.sync(() => {
                    if (current() && !(cause instanceof ConnectionReadSuperseded) && !isConnectionReadBlocked(cause)) {
                      recordConnectionFailure(session, request, ids, cause);
                    }
                  }),
                ),
                Effect.ensuring(Effect.sync(() => loading(false))),
              );
            }),
            () => flushConnectionInvalidations(session, lane),
          );
        });

        const result = yield* Effect.exit(Effect.raceFirst(load, fence.interrupted)).pipe(Effect.ensuring(Effect.sync(receipt.release)));
        yield* Effect.try({ try: check, catch: cause => cause });

        if (receipt.rowInvalidated() && !event) {
          return undefined;
        }

        if (Exit.isFailure(result)) {
          return yield* Effect.failCause(result.cause);
        }

        if (!current()) {
          return yield* Effect.fail(new ConnectionReadSuperseded('Connection read superseded before delivery'));
        }

        return result.value;
      });

      while (true) {
        const loaded = yield* attempt();

        if (loaded !== undefined) {
          return loaded;
        }

        force = true;
      }
    }),
  );
}

function fetchInventory(
  session: EffectSession,
  inputs: IConnectionInventoryInputs,
  request: ConnectionRequest,
  ids: readonly string[],
  includes: readonly string[],
  current: () => boolean,
  enter: () => void,
) {
  return Effect.gen(function* fetchInventory() {
    const { rows, statuses, coverage } = session.registry.get(connectionWork(session));

    while (current()) {
      const selectedProjects = request.kind === 'active' ? readMembership(session) : undefined;
      const target = selectedProjects ? { kind: 'active' as const, projectIds: selectedProjects.ids } : request;
      const revisionChanged = () => !!selectedProjects && current() && selectedProjects.revision !== readMembership(session).revision;
      const projectIds = 'projectIds' in target ? target.projectIds : undefined;
      const projects = projectIds && new Set(projectIds);
      const candidates = target.kind === 'exact' ? [] : rows.listedKeys(projects);
      const before = target.kind === 'exact' ? target.keys : rows.entries.map(([key]) => key).filter(key => !projects || projects.has(key.projectId));

      const observed = new Map(before.map(key => [connectionRowIdentity(key), rows.find(key)?.value]));
      const dispatch = () => {
        enter();

        if (revisionChanged()) {
          throw new ConnectionReadSuperseded('The active projects changed');
        }
      };

      const result = yield* Effect.exit(readConnectionSelection(session, target.kind === 'exact' ? target : { kind: 'list', projectIds }, dispatch));

      if (revisionChanged()) {
        continue;
      }

      const values = yield* result;
      yield* Effect.try({ try: dispatch, catch: cause => cause });
      Atom.batch(() => {
        const unchanged = (key: IConnectionInfoParams) =>
          !statuses.get(connectionRowIdentity(key)).awaitingConsent && rows.find(key)?.value === observed.get(connectionRowIdentity(key));

        const closed: IConnectionInfoParams[] = [];
        const accepted: IConnectionInfoParams[] = [];
        const received = new Set<string>();

        for (const value of values) {
          const key = { projectId: value.projectId, connectionId: value.id };
          const id = connectionRowIdentity(key);
          received.add(id);

          if (!unchanged(key)) {
            continue;
          }

          const previous = observed.get(id);

          if (previous?.connected && !value.connected) {
            closed.push(key);
          }

          const next: DatabaseConnection = { ...previous, ...toCompatibleConnection(value) };
          rows.set(key, next, target.kind === 'exact' ? undefined : 'listed');
          accepted.push(key);

          if (target.kind !== 'exact' && !statuses.get(id).needsExactRead) {
            statuses.update([id], status => ({ ...status, loaded: true, outdated: false, needsExactRead: false, exception: null }));
          }
        }

        for (const key of candidates) {
          const id = connectionRowIdentity(key);

          if (!received.has(id) && unchanged(key)) {
            rows.unlist(key);
            statuses.update([id], status => ({
              ...status,
              invalidation: {},
              needsExactRead: true,
              outdated: true,
              exception: null,
              outdatedIncludes: status.includes,
            }));
          }
        }

        if (target.kind !== 'exact') {
          coverage.accept(target);
        }

        statuses.update(ids, status =>
          target.kind === 'exact'
            ? {
                ...status,
                loaded: true,
                loading: false,
                outdated: false,
                needsExactRead: false,
                exception: null,
                includes: [...new Set([...status.includes, ...includes])],
                outdatedIncludes: status.outdatedIncludes.filter(name => !includes.includes(name)),
              }
            : { ...status, loading: false, exception: null },
        );

        inputs.published(request, accepted, closed, current);
      });

      if (revisionChanged()) {
        continue;
      }

      yield* Effect.try({ try: enter, catch: cause => cause });

      return true;
    }

    return yield* Effect.fail(new ConnectionReadSuperseded('The connection read was superseded'));
  });
}
