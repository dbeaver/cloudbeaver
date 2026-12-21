/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionIdentityInvalid, ConnectionIdentityUnavailable, ConnectionRef, IConnectionFolderEvent } from '@cloudbeaver/core-connections';
import type { ProjectIdentityInvalid, ProjectIdentityUnavailable } from '@cloudbeaver/core-projects';
import {
  activeProjectMembership,
  selectedProjectIds,
  isProjectAccessDenied,
  type ProjectRef,
  type ProjectRetirement,
  ProjectSnapshotUnavailable,
} from '@cloudbeaver/core-projects';
import { ServerEventId } from '@cloudbeaver/core-root';
import { type CbProjectUpdateEvent, type WsObjectSettingsEvent, WsObjectSettingsType } from '@cloudbeaver/core-sdk';
import { Cause, Effect, Exit, Scope, Semaphore } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import { IdentityActivationInvalid, type IdentityActivationImpact, type IdentityActivationInput } from './IdentityActivation.js';

const owners = new WeakSet<object>();

function connectionKey(projectId: string, connectionId: string): string {
  return JSON.stringify([projectId, connectionId]);
}

type IdentityRefreshFailure =
  | Effect.Error<IdentityActivationInput['projectState']['refreshSnapshot']>
  | ProjectIdentityInvalid
  | ProjectIdentityUnavailable
  | ConnectionIdentityInvalid
  | ConnectionIdentityUnavailable;

export function prepareProjectConnectionIdentity(
  input: IdentityActivationInput,
): Effect.Effect<
  { readonly start: Effect.Effect<{ readonly refresh: Effect.Effect<void, IdentityRefreshFailure> }> },
  IdentityActivationInvalid,
  Scope.Scope | AtomRegistry.AtomRegistry
> {
  return Effect.gen(function* acquireIdentityActivation() {
    const scope = yield* Scope.fork(yield* Effect.scope, 'sequential');

    return yield* Effect.gen(function* activateIdentityIngress() {
      const { projects, connections, projectState, connectionDirectory, sources, onImpact } = input;
      const registry = yield* AtomRegistry.AtomRegistry;

      if (!input.isCurrent()) {
        return yield* Effect.interrupt;
      }

      if (
        projects.sessionIncarnation !== input.sessionIncarnation ||
        connections.sessionIncarnation !== input.sessionIncarnation ||
        projectState.sessionIncarnation !== input.sessionIncarnation
      ) {
        return yield* new IdentityActivationInvalid({ reason: 'ForeignSession' });
      }

      if (owners.has(projects) || owners.has(connections)) {
        return yield* new IdentityActivationInvalid({ reason: 'AlreadyActive' });
      }

      owners.add(projects);
      owners.add(connections);

      const knownProjects = new Map<string, ProjectRef>();
      const knownConnections = new Map<string, ConnectionRef>();
      const removedConnections = new Map<string, Set<string>>();
      let recoverableRemovals = new Map<string, Set<string>>();
      const reads = yield* Semaphore.make(1);
      let active = true;
      let revision = 0;
      let pending = false;
      let running = false;
      let ready = false;
      const unfinishedDatasourceRetirements = new Map<ConnectionRef, 'Revoked' | 'Removed'>();
      const pendingIdentityImpacts = new Set<IdentityActivationImpact>();
      const uncertainDatasourceKeys = new Map<string, Set<string>>();
      const live = () => active && input.isCurrent();
      const canReconcile = () => live() && !sources.sessionEvents.isTransportInterrupted;
      const retryDatasourceRecovery = () => sources.needsDatasourceRecovery() && registry.get(projectState.inputs) !== null;
      const publishIdentityImpact: typeof onImpact = impact => {
        let applied: boolean | void;

        try {
          applied = onImpact(impact);
        } catch (error) {
          applied = false;
          input.onFailure(Cause.die(error));
        }

        if (applied === false && live() && (impact._tag === 'ProjectRetired' || impact._tag === 'ConnectionRetired')) {
          pendingIdentityImpacts.add(impact);
        }

        return applied;
      };

      const observeIdentityChanges = <A>(f: () => A, impact = publishIdentityImpact): A => {
        const projectRevision = projects.revision;
        const connectionRevision = connections.revision;

        try {
          return f();
        } finally {
          if (projectRevision !== projects.revision || connectionRevision !== connections.revision) {
            impact(Object.freeze({ _tag: 'IdentityEvidenceChanged' }));
          }
        }
      };

      const commit = <A, E>(effect: Effect.Effect<A, E>, impact = publishIdentityImpact) =>
        Effect.flatMap(
          Effect.sync(() => observeIdentityChanges(() => Effect.runSyncExit(effect), impact)),
          result => (Exit.isSuccess(result) ? Effect.succeed(result.value) : Effect.failCause(result.cause)),
        );

      const retireConnection = (connection: ConnectionRef, reason: 'Closed' | 'Revoked' | 'Removed', impact = publishIdentityImpact) => {
        const key = connectionKey(connection.project.projectId, connection.connectionId);

        if (connections.isCurrent(connection)) {
          const retirement = Effect.runSync(connections.retire(connection, reason));
          knownConnections.delete(key);
          impact(Object.freeze({ _tag: 'ConnectionRetired', retirement }));
        } else if (knownConnections.get(key) === connection) {
          knownConnections.delete(key);
        }
      };

      const replaceConnection = (connection: ConnectionRef, impact = publishIdentityImpact) => {
        if (!connections.isCurrent(connection)) {
          return;
        }

        const { current, retired } = Effect.runSync(connections.replace(connection, 'Replaced'));
        knownConnections.set(connectionKey(current.project.projectId, current.connectionId), current);
        impact(Object.freeze({ _tag: 'ConnectionRetired', retirement: retired }));
      };

      const retireProject = (project: ProjectRef, reason: Exclude<ProjectRetirement['reason'], 'Replaced'>, impact = publishIdentityImpact) => {
        knownProjects.delete(project.projectId);
        const retired = Effect.runSync(connections.retireProject(project));

        for (const connection of retired) {
          knownConnections.delete(connectionKey(project.projectId, connection.connection.connectionId));
        }

        if (projects.isCurrent(project)) {
          const retirement = Effect.runSync(projects.retire(project, reason));
          impact(Object.freeze({ _tag: 'ProjectRetired', retirement, connections: retired }));
        }
      };

      const retireAll = (reason: 'Closed' | 'Revoked', impact = publishIdentityImpact) => {
        for (const project of [...knownProjects.values()]) {
          retireProject(project, reason, impact);
        }
      };

      const completeDatasourceRetirements = () => {
        const impacts: IdentityActivationImpact[] = [];
        const collect = (impact: IdentityActivationImpact) => {
          impacts.push(impact);
        };

        observeIdentityChanges(() => {
          for (const [connection, reason] of unfinishedDatasourceRetirements) {
            if (!live()) {
              break;
            }

            try {
              retireConnection(connection, reason, collect);
              unfinishedDatasourceRetirements.delete(connection);
            } catch (error) {
              input.onFailure(Cause.die(error));
            }
          }
        }, collect);

        for (const impact of impacts) {
          pendingIdentityImpacts.add(impact);
        }
      };

      const completeIdentityImpacts = (dispatched: number) => {
        for (const impact of pendingIdentityImpacts) {
          if (!canReconcile() || revision !== dispatched) {
            return false;
          }

          try {
            if (onImpact(impact) === false) {
              return false;
            }
          } catch (error) {
            input.onFailure(Cause.die(error));
            return false;
          }

          pendingIdentityImpacts.delete(impact);
        }

        return canReconcile() && revision === dispatched && unfinishedDatasourceRetirements.size === 0;
      };

      const refresh = reads
        .withPermit(
          Effect.gen(function* reconcileIdentityMetadata() {
            if (!live()) {
              return yield* Effect.interrupt;
            }

            if (!canReconcile()) {
              return;
            }

            const dispatched = revision;
            const recovering = sources.needsDatasourceRecovery();
            const publish: typeof onImpact = impact => {
              if (recovering) {
                pendingIdentityImpacts.add(impact);
              } else {
                return publishIdentityImpact(impact);
              }
            };

            completeDatasourceRetirements();

            if (!completeIdentityImpacts(dispatched)) {
              return;
            }

            yield* (recovering ? Effect.andThen(projectState.invalidate, projectState.refreshSnapshot) : projectState.readSnapshot).pipe(
              Effect.catchCause(cause => {
                const error = Cause.squash(cause);

                if (
                  error instanceof ProjectSnapshotUnavailable &&
                  (error.reason === 'MissingInputs' || error.reason === 'AuthenticationRequired' || error.reason === 'PublicAccessDisabled')
                ) {
                  observeIdentityChanges(() => retireAll('Revoked', publish), publish);
                }

                return Effect.failCause(cause);
              }),
            );

            const accepted = yield* Atom.get(projectState.snapshot);

            if (!accepted.current) {
              return;
            }

            const metadata = accepted.projects;
            const currentSnapshot = () => {
              const current = registry.get(projectState.snapshot);
              return (
                canReconcile() &&
                dispatched === revision &&
                current.current &&
                current.revision === accepted.revision &&
                current.result === accepted.result
              );
            };

            yield* commit(
              Effect.gen(function* commitProjects() {
                if (!currentSnapshot()) {
                  return;
                }

                const accessible = new Set(metadata.map(project => project.id));

                for (const project of [...knownProjects.values()]) {
                  if (!accessible.has(project.projectId)) {
                    retireProject(project, 'Revoked', publish);
                  }
                }

                for (const project of metadata) {
                  if (!currentSnapshot()) {
                    return;
                  }

                  const current = yield* projects.authorize(project.id);
                  knownProjects.set(project.id, current);

                  if (!project.canViewDataSources) {
                    for (const connection of [...knownConnections.values()]) {
                      if (connection.project === current) {
                        retireConnection(connection, 'Revoked', publish);
                      }
                    }
                  }
                }
              }),
              publish,
            );

            if (!completeIdentityImpacts(dispatched)) {
              return;
            }

            let complete = true;

            for (const projectMetadata of metadata) {
              if (!currentSnapshot()) {
                return;
              }

              const project = knownProjects.get(projectMetadata.id);

              if (!project || !projects.isCurrent(project)) {
                continue;
              }

              if (!projectMetadata.canViewDataSources) {
                continue;
              }

              const metadata = yield* connectionDirectory.readForProjectFresh(project.projectId);
              const recovered = new Set<(typeof metadata)[number]>();
              const recoverable = recoverableRemovals.get(project.projectId);
              const uncertain = uncertainDatasourceKeys.get(project.projectId);

              for (const row of metadata) {
                if (!currentSnapshot() || !projects.isCurrent(project)) {
                  return;
                }

                if (!uncertain?.has(row.id) && (!recoverable?.has(row.id) || !removedConnections.get(project.projectId)?.has(row.id))) {
                  continue;
                }

                const result = yield* Effect.suspend(() =>
                  currentSnapshot() && projects.isCurrent(project)
                    ? connectionDirectory.readFresh({ projectId: project.projectId, connectionId: row.id })
                    : Effect.interrupt,
                ).pipe(
                  Effect.catchTag('ConnectionNotAccessible', () => Effect.succeed(null)),
                  Effect.retry({ times: 1, while: currentSnapshot }),
                  Effect.exit,
                );

                if (!currentSnapshot() || !projects.isCurrent(project)) {
                  return;
                }

                if (Exit.isFailure(result)) {
                  if (Cause.hasInterruptsOnly(result.cause)) {
                    return yield* Effect.failCause(result.cause);
                  }

                  complete = false;
                  input.onFailure(result.cause);
                } else if (result.value?.nodePath === row.nodePath) {
                  recovered.add(row);
                } else {
                  complete = false;
                }
              }

              yield* commit(
                Effect.gen(function* commitConnections() {
                  if (!currentSnapshot() || !projects.isCurrent(project)) {
                    return;
                  }

                  const accessible = new Set(metadata.map(connection => connection.id));

                  for (const connection of [...knownConnections.values()]) {
                    if (connection.project === project && !accessible.has(connection.connectionId)) {
                      retireConnection(connection, 'Revoked', publish);
                    }
                  }

                  for (const connectionMetadata of metadata) {
                    if (!currentSnapshot() || !projects.isCurrent(project)) {
                      return;
                    }

                    const key = connectionKey(project.projectId, connectionMetadata.id);

                    const removed = removedConnections.get(project.projectId);

                    if ((removed?.has(connectionMetadata.id) || uncertain?.has(connectionMetadata.id)) && !recovered.has(connectionMetadata)) {
                      continue;
                    }

                    const existing = connections.lookup(project, connectionMetadata.id);
                    let connection = yield* connections.authorize(project, connectionMetadata.id);
                    const previous = connections.datasourceNode(connection);

                    if (previous && previous.uri !== connectionMetadata.nodePath) {
                      replaceConnection(connection, publish);

                      if (!currentSnapshot() || !projects.isCurrent(project)) {
                        return;
                      }

                      connection = yield* connections.resolve(project, connectionMetadata.id);
                    }

                    const recorded = yield* Effect.exit(connections.recordDatasourceNode(connection, connectionMetadata));

                    if (Exit.isFailure(recorded)) {
                      if (connection !== existing && connections.isCurrent(connection)) {
                        yield* connections.retire(connection, 'Revoked');
                        knownConnections.delete(key);
                      }

                      complete = false;
                      input.onFailure(recorded.cause);
                      continue;
                    }

                    knownConnections.set(key, connection);

                    if (recovered.has(connectionMetadata)) {
                      removed?.delete(connectionMetadata.id);
                      recoverable?.delete(connectionMetadata.id);
                    }
                  }
                }),
                publish,
              );

              if (!completeIdentityImpacts(dispatched)) {
                return;
              }
            }

            if (complete && currentSnapshot() && pendingIdentityImpacts.size === 0 && unfinishedDatasourceRetirements.size === 0) {
              const applied = onImpact(Object.freeze({ _tag: 'DirectoryReconciled', projects: Object.freeze([...knownProjects.values()]) }));

              if (applied !== false && currentSnapshot() && !ready) {
                yield* input.onReady;
                ready = true;
              }

              if (applied !== false && currentSnapshot()) {
                uncertainDatasourceKeys.clear();
                input.onReconciled?.();
              }
            }
          }),
        )
        .pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry));

      const requestRefresh = () => {
        if (!canReconcile()) {
          return;
        }

        pending = true;

        if (running) {
          return;
        }

        running = true;
        const drain = Effect.gen(function* drainIdentityChanges() {
          let backoff = 250;

          while (canReconcile() && (pending || retryDatasourceRecovery())) {
            pending = false;
            yield* refresh.pipe(
              Effect.catchIf(isProjectAccessDenied, () => Effect.void),
              Effect.catchCause(cause =>
                Effect.sync(() => {
                  if (live()) {
                    input.onFailure(cause);
                  }
                }),
              ),
            );

            if (retryDatasourceRecovery() && canReconcile()) {
              yield* Effect.sleep(backoff);
              backoff = Math.min(backoff * 2, 8_000);
            } else {
              backoff = 250;
            }
          }
        });

        const finish = () => {
          running = false;

          if ((pending || retryDatasourceRecovery()) && canReconcile()) {
            requestRefresh();
          }
        };

        void Effect.runPromise(input.work(drain)).then(finish, error => {
          finish();

          if (live()) {
            input.onFailure(Cause.die(error));
          }
        });
      };

      const receive =
        <Event>(handler: (event: Event) => void) =>
        (event: Event) => {
          if (!live()) {
            return;
          }

          revision++;
          observeIdentityChanges(() => handler(event));
          requestRefresh();
        };

      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          active = false;
          revision++;
          observeIdentityChanges(() => retireAll('Closed'));
        }),
      );

      const subscribe = (acquire: () => () => void) => Effect.acquireRelease(Effect.sync(acquire), release => Effect.sync(release));

      yield* subscribe(() =>
        sources.projectEvents.on(
          receive<CbProjectUpdateEvent>(event => {
            if (event.id === ServerEventId.CbRmProjectRemoved) {
              Effect.runSync(
                Effect.provideService(
                  projectState.recordRemoval(event.projectId, registry.get(selectedProjectIds).includes(event.projectId), event),
                  AtomRegistry.AtomRegistry,
                  registry,
                ),
              );

              const project = knownProjects.get(event.projectId);

              if (project) {
                retireProject(project, 'Removed');
              }
            } else if (event.id === ServerEventId.CbRmProjectAdded) {
              Effect.runSync(Effect.provideService(projectState.recordEvent(event.projectId, 'Added', event), AtomRegistry.AtomRegistry, registry));
              removedConnections.delete(event.projectId);
              recoverableRemovals.delete(event.projectId);
              const project = knownProjects.get(event.projectId);

              if (project) {
                retireProject(project, 'Removed');
              }
            } else if (event.id === ServerEventId.CbRmProjectUpdated) {
              Effect.runSync(Effect.provideService(projectState.recordEvent(event.projectId, 'Updated', event), AtomRegistry.AtomRegistry, registry));
              const project = knownProjects.get(event.projectId);

              if (project) {
                retireProject(project, 'Revoked');
              }
            }
          }),
          undefined,
          event =>
            event.id === ServerEventId.CbRmProjectAdded ||
            event.id === ServerEventId.CbRmProjectUpdated ||
            event.id === ServerEventId.CbRmProjectRemoved,
        ),
      );

      yield* subscribe(() =>
        sources.bindDatasourceRetirement(
          live,
          event => {
            if (!canReconcile()) {
              return false;
            }

            const dispatched = ++revision;
            const unresolved = unfinishedDatasourceRetirements.size > 0 || pendingIdentityImpacts.size > 0;

            for (const connectionId of new Set(event.dataSourceIds)) {
              const project = knownProjects.get(event.projectId);
              const connection = project && connections.lookup(project, connectionId);

              if (event.id === ServerEventId.CbDatasourceDeleted) {
                recoverableRemovals.get(event.projectId)?.delete(connectionId);
                uncertainDatasourceKeys.get(event.projectId)?.delete(connectionId);
                const removed = removedConnections.get(event.projectId) ?? new Set<string>();
                removed.add(connectionId);
                removedConnections.set(event.projectId, removed);
              } else if (event.id === ServerEventId.CbDatasourceCreated) {
                removedConnections.get(event.projectId)?.delete(connectionId);
                recoverableRemovals.get(event.projectId)?.delete(connectionId);
              }

              if (connection) {
                unfinishedDatasourceRetirements.set(connection, event.id === ServerEventId.CbDatasourceUpdated ? 'Revoked' : 'Removed');
              }
            }

            completeDatasourceRetirements();
            const applied = completeIdentityImpacts(dispatched);
            queueMicrotask(requestRefresh);

            return !unresolved && applied;
          },
          event => {
            revision++;

            if (event) {
              const project = knownProjects.get(event.projectId);
              const uncertain = uncertainDatasourceKeys.get(event.projectId) ?? new Set<string>();

              for (const id of event.dataSourceIds) {
                uncertain.add(id);
                const connection = project && connections.lookup(project, id);

                if (connection && !unfinishedDatasourceRetirements.has(connection)) {
                  unfinishedDatasourceRetirements.set(connection, 'Revoked');
                }
              }

              uncertainDatasourceKeys.set(event.projectId, uncertain);
            }

            queueMicrotask(requestRefresh);
          },
        ),
      );

      yield* subscribe(() =>
        sources.connectionStateEvents.bindRetirement(
          live,
          event => {
            revision++;
            let completed = true;
            const impact: typeof onImpact = value => {
              if (publishIdentityImpact(value) === false) {
                completed = false;
              }
            };

            try {
              sources.connectionResource.fenceConnectionRowReads(input.sessionIncarnation, {
                projectId: event.projectId,
                connectionId: event.connectionId,
              });

              observeIdentityChanges(() => {
                const connection = knownConnections.get(connectionKey(event.projectId, event.connectionId));

                if (connection) {
                  retireConnection(connection, 'Closed', impact);
                }
              }, impact);

              return completed && live();
            } catch (error) {
              input.onFailure(Cause.die(error));
              return false;
            } finally {
              requestRefresh();
            }
          },
          event => sources.connectionResource.invalidateConnectionState(event),
        ),
      );

      yield* subscribe(() =>
        sources.workspaceEvents.bindIngress(live, (_event, current) => {
          revision++;
          let completed = true;
          const impact: typeof onImpact = value => {
            if (publishIdentityImpact(value) === false) {
              completed = false;
            }
          };

          try {
            sources.connectionResource.fenceConnectionRowReads(input.sessionIncarnation);
            observeIdentityChanges(() => {
              retireAll('Revoked', impact);

              if (current()) {
                Effect.runSync(Effect.provideService(projectState.invalidate, AtomRegistry.AtomRegistry, registry));
              }
            }, impact);
          } catch (error) {
            input.onFailure(Cause.die(error));
            return;
          } finally {
            requestRefresh();
          }

          if (completed && current()) {
            sources.connectionResource.invalidateWorkspaceConnections();
          }
        }),
      );

      yield* subscribe(() => {
        const syncSettings = sources.connectionResource.captureObjectSettingsSync();

        return sources.objectSettingsEvents.bindIngress(live, (event: WsObjectSettingsEvent, current) => {
          revision++;
          let completed = true;
          const impact: typeof onImpact = value => {
            if (publishIdentityImpact(value) === false) {
              completed = false;
            }
          };

          try {
            observeIdentityChanges(() => {
              if (event.smObjectType === WsObjectSettingsType.Datasource && event.projectId) {
                const connection = knownConnections.get(connectionKey(event.projectId, event.objectId));

                if (connection) {
                  retireConnection(connection, 'Revoked', impact);
                }
              }
            }, impact);
          } catch (error) {
            input.onFailure(Cause.die(error));
            return;
          } finally {
            requestRefresh();
          }

          if (completed && current()) {
            void syncSettings(event, current).catch(error => {
              if (current()) {
                input.onFailure(Cause.die(error));
              }
            });
          }
        });
      });

      const reconnect = receive(() => {
        retireAll('Revoked');
        Effect.runSync(Effect.provideService(projectState.invalidate, AtomRegistry.AtomRegistry, registry));
      });

      yield* subscribe(() => {
        sources.sessionEvents.onInit.addHandler(reconnect);
        return () => sources.sessionEvents.onInit.removeHandler(reconnect);
      });

      yield* subscribe(() => {
        const onContinuity = (continuous: boolean) => {
          if (live() && !continuous) {
            recoverableRemovals = new Map([...removedConnections].map(([id, removed]) => [id, new Set(removed)]));
          }

          reconnect(undefined);
        };

        sources.sessionEvents.onTransportContinuity.addHandler(onContinuity);

        return () => sources.sessionEvents.onTransportContinuity.removeHandler(onContinuity);
      });

      const selection = () => {
        if (live()) {
          onImpact(
            Object.freeze({
              _tag: 'ActiveProjectsChanged',
              projectIds: Object.freeze(registry.get(activeProjectMembership).map(project => project.id)),
            }),
          );
        }
      };

      yield* subscribe(() => registry.subscribe(activeProjectMembership, selection));

      const hint = receive(() => {});
      yield* subscribe(() => {
        sources.connectionResource.onDataUpdate.addHandler(hint);

        return () => {
          sources.connectionResource.onDataUpdate.removeHandler(hint);
        };
      });

      let observedRevision = registry.get(projectState.revision);
      let observedSuccess = registry.get(projectState.query);
      yield* subscribe(() =>
        registry.subscribe(projectState.snapshot, snapshot => {
          const changed = observedRevision !== snapshot.revision || (snapshot.current && observedSuccess !== snapshot.result);
          observedRevision = snapshot.revision;

          if (snapshot.current) {
            observedSuccess = snapshot.result;
          }

          if (changed && registry.get(projectState.inputs) !== null) {
            requestRefresh();
          }
        }),
      );

      yield* subscribe(() =>
        registry.subscribe(projectState.inputs, inputs => {
          if (inputs) {
            requestRefresh();
          } else if (live()) {
            revision++;
            observeIdentityChanges(() => retireAll('Revoked'));
          }
        }),
      );

      yield* subscribe(() =>
        registry.subscribe(projectState.clearRevision, () => {
          if (live()) {
            revision++;
            observeIdentityChanges(() => retireAll('Revoked'));
            requestRefresh();
          }
        }),
      );

      const closed = receive((key: { projectId: string; connectionId: string }) => {
        const connection = knownConnections.get(connectionKey(key.projectId, key.connectionId));

        if (connection) {
          retireConnection(connection, 'Closed');
        }
      });

      yield* subscribe(() => {
        sources.connectionResource.onConnectionClose.addHandler(closed);
        return () => sources.connectionResource.onConnectionClose.removeHandler(closed);
      });

      const cleared = receive(() => {});
      yield* subscribe(() => {
        sources.connectionResource.onClear.addHandler(cleared);
        return () => sources.connectionResource.onClear.removeHandler(cleared);
      });

      yield* subscribe(() =>
        sources.connectionFolderEvents.on<IConnectionFolderEvent>(
          event => {
            if (live()) {
              onImpact({ _tag: 'ConnectionFoldersChanged', event });
            }
          },
          undefined,
          event =>
            event.id === ServerEventId.CbDatasourceFolderCreated ||
            event.id === ServerEventId.CbDatasourceFolderUpdated ||
            event.id === ServerEventId.CbDatasourceFolderDeleted,
        ),
      );

      yield* subscribe(() => sources.projectEvents.acquireDemand());
      yield* sources.connectionDemand;
      yield* subscribe(() => sources.connectionFolderEvents.acquireDemand());

      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          active = false;
          revision++;
        }),
      );

      const binding = Object.freeze({
        refresh: input.work(Effect.andThen(projectState.refreshSnapshot, refresh).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry))),
      });

      const start = Effect.gen(function* startIdentityReconciliation() {
        if (!live()) {
          return yield* Effect.interrupt;
        }

        selection();
        yield* input.work(refresh).pipe(
          Effect.catchIf(isProjectAccessDenied, () => Effect.void),
          Effect.catchCause(cause =>
            Effect.sync(() => {
              if (live()) {
                input.onFailure(cause);
              }
            }),
          ),
        );

        if (sources.needsDatasourceRecovery()) {
          requestRefresh();
        }

        return binding;
      }).pipe(Effect.onError(cause => Scope.close(scope, Exit.failCause(cause))));

      return { start };
    }).pipe(
      Scope.provide(scope),
      Effect.onError(cause => Scope.close(scope, Exit.failCause(cause))),
    );
  });
}
