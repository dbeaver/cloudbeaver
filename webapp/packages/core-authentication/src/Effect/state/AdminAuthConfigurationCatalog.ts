/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import type { AdminAuthProviderConfiguration } from '@cloudbeaver/core-sdk';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Option, Semaphore } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { captureAuthenticationProviderOperations } from './captureAuthenticationProviderOperations.js';
import { invalidatePublicAuthProviders } from './publicAuthProviders.js';

type Configuration = AdminAuthProviderConfiguration;
type Result = AsyncResult.AsyncResult<void, unknown>;

interface IConfigurationRecord {
  readonly admission: Admission;
  readonly rows: readonly Configuration[];
  readonly newRows: ReadonlyMap<string, number>;
  readonly complete: boolean;
  readonly fresh: boolean;
  readonly result: Result;
}

export class AuthConfigurationSuperseded extends Error {}
export class AuthConfigurationAlreadyExists extends Error {}

const admission = Atom.make(get => {
  const transport = get(sessionGraphQLTransport);
  const server = get(serverSessionState);

  return transport && server ? { transport, server, revision: get(server.revision), permissionRevision: get(server.permissions.revision) } : null;
}).pipe(Atom.keepAlive);

type Admission = NonNullable<Atom.Type<typeof admission>>;

const emptyRows: readonly Configuration[] = Object.freeze([]);
const noNewRows: ReadonlyMap<string, number> = new Map();
export interface IAdminAuthConfigurationSnapshot {
  readonly rows: readonly Configuration[];
  readonly loaded: boolean;
  readonly fresh: boolean;
  readonly mayLoad: boolean;
  readonly result: Result;
}

export const emptyAdminAuthConfigurations: IAdminAuthConfigurationSnapshot = {
  rows: emptyRows,
  loaded: false,
  fresh: false,
  mayLoad: false,
  result: AsyncResult.initial<void, unknown>(),
};

const catalogs = new WeakMap<EffectSession, AdminAuthConfigurationCatalog>();

export class AdminAuthConfigurationCatalog {
  private readonly state = Atom.make<IConfigurationRecord | null>(null).pipe(Atom.keepAlive);
  private readonly lane = Semaphore.makeUnsafe(1);
  private readonly uncertain = new Set<string>();
  private flight?: { readonly admission: Admission; readonly result: Promise<readonly Configuration[]> };

  readonly snapshot = Atom.make(get => {
    const scope = get(admission);

    if (!scope) {
      return emptyAdminAuthConfigurations;
    }

    const permissions = get(scope.server.permissions.snapshot);
    const admin = permissions.grants.includes(EAdminPermission.admin);
    const mayLoad = !permissions.synchronizationRequired && (permissions.outdated || admin);
    const state = get(this.state);

    if (state?.admission !== scope) {
      return { ...emptyAdminAuthConfigurations, mayLoad };
    }

    const publish = !permissions.outdated && admin;

    return {
      rows: publish ? orderConfigurations(state.rows, state.newRows) : emptyRows,
      loaded: publish && state.complete,
      fresh: publish && state.complete && state.fresh,
      mayLoad,
      result: state.result,
    };
  });

  private constructor(private readonly session: EffectSession) {}

  static forSession(session: EffectSession): AdminAuthConfigurationCatalog {
    let catalog = catalogs.get(session);

    if (!catalog) {
      catalog = new AdminAuthConfigurationCatalog(session);
      catalogs.set(session, catalog);
    }

    return catalog;
  }

  async read(force = false): Promise<readonly Configuration[]> {
    const access = this.capture();
    const { registry } = this.session;
    const flight = this.flight;

    if (flight?.admission === access.binding) {
      return flight.result;
    }

    const current = registry.get(this.snapshot);

    if (!force && current.fresh) {
      return Promise.resolve(current.rows);
    }

    const result = this.serial(async () => {
      try {
        await access.requireAdmin(force);
        const previous = registry.get(this.snapshot);

        if (!force && previous.fresh) {
          return previous.rows;
        }

        const rows = await access.list();
        access.enter();
        const old = this.recordFor(access.binding);
        const newRows = new Map(
          rows.flatMap(row => {
            const timestamp = old.newRows.get(row.id);
            return timestamp === undefined ? [] : [[row.id, timestamp] as const];
          }),
        );
        registry.set(this.state, { admission: access.binding, rows, newRows, complete: true, fresh: true, result: AsyncResult.success(undefined) });
        access.enter();

        return rows;
      } catch (error) {
        if (access.current() && !(error instanceof AuthConfigurationSuperseded)) {
          const previous = this.recordFor(access.binding);
          registry.set(this.state, {
            ...previous,
            fresh: false,
            result: AsyncResult.failureWithPrevious(Cause.fail(error), { previous: Option.some(previous.result) }),
          });
        }

        throw error;
      } finally {
        if (access.current()) {
          const previous = this.recordFor(access.binding);

          if (previous.result.waiting) {
            registry.set(this.state, { ...previous, result: AsyncResult.initial() });
          }
        }
      }
    }).finally(() => {
      if (this.flight?.result === result) {
        this.flight = undefined;
      }
    });

    this.flight = { admission: access.binding, result };
    const previous = this.recordFor(access.binding);
    registry.set(this.state, { ...previous, result: AsyncResult.waiting(previous.result) });

    return result;
  }

  async readConfiguration(id: string): Promise<{ readonly row: Configuration | undefined; readonly isCurrent: () => boolean }> {
    const access = this.capture();
    await this.read();
    access.enter();
    const find = () => this.session.registry.get(this.snapshot).rows.find(row => row.id === id);
    const row = find();

    return { row, isCurrent: () => access.canPublish() && find() === row };
  }

  get current(): typeof emptyAdminAuthConfigurations {
    return this.session.active ? this.session.registry.get(this.snapshot) : emptyAdminAuthConfigurations;
  }

  save(input: Configuration, mode: 'create' | 'edit', consumerCurrent: () => boolean): Promise<boolean> {
    const access = this.capture();
    const enter = () => {
      if (!consumerCurrent()) {
        throw new AuthConfigurationSuperseded('The authentication configuration form is no longer active');
      }
    };

    return this.serial(async () => {
      enter();
      await access.requireAdmin();
      enter();
      const exists = mode === 'create' ? (await access.list()).some(row => row.id === input.id) : await this.reconcile(access, input.id);

      if (mode === 'create' && exists) {
        if (access.canPublish()) {
          const previous = this.recordFor(access.binding);
          this.session.registry.set(this.state, { ...previous, fresh: false });
        }

        throw new AuthConfigurationAlreadyExists(input.id);
      }

      const response = await this.write(access, input.id, async dispatch => {
        const configuration = await access.operations.save(input, () => {
          enter();
          dispatch();
        });

        if (configuration.id !== input.id || configuration.providerId !== input.providerId) {
          throw new Error('The authentication configuration acknowledgement did not match the requested configuration');
        }

        return structuredClone(configuration) as unknown as Configuration;
      });

      if (access.operations.current()) {
        invalidatePublicAuthProviders(this.session);
      }

      if (access.canPublish()) {
        const previous = this.recordFor(access.binding);
        const old = previous.rows.find(row => row.id === input.id);
        const newRows = new Map(previous.newRows);

        if (exists !== true && !old) {
          newRows.set(input.id, Date.now());
        }

        const rows = [...previous.rows.filter(row => row.id !== input.id), { ...old, ...response }];
        this.session.registry.set(this.state, { ...previous, rows, newRows });
      }

      return access.canPublish() && consumerCurrent();
    });
  }

  captureDeletion(ids: readonly string[], consumerCurrent: () => boolean): (acknowledge?: (id: string) => void) => Promise<void> {
    const access = this.capture();
    const keys = [...new Set(ids)];

    return acknowledge =>
      this.serial(async () => {
        const enter = () => {
          if (!consumerCurrent()) {
            throw new AuthConfigurationSuperseded('The authentication configuration selection is no longer active');
          }
        };

        enter();
        await access.requireAdmin();

        for (const id of keys) {
          enter();
          const exists = await this.reconcile(access, id);

          if (exists !== false) {
            await this.write(access, id, dispatch =>
              access.operations.delete(id, () => {
                enter();
                dispatch();
              }),
            );
          } else {
            this.uncertain.delete(id);
          }

          if (access.operations.current()) {
            invalidatePublicAuthProviders(this.session, id);
          }

          if (access.canPublish()) {
            const previous = this.recordFor(access.binding);
            const newRows = new Map(previous.newRows);
            newRows.delete(id);
            const rows = previous.rows.filter(row => row.id !== id);
            this.session.registry.set(this.state, { ...previous, rows, newRows });

            if (access.canPublish() && consumerCurrent()) {
              acknowledge?.(id);
            }
          }
        }
      });
  }

  cleanNewFlags(): void {
    if (this.session.active) {
      this.session.registry.update(this.state, state => state && { ...state, newRows: noNewRows });
    }
  }

  private capture() {
    const { session } = this;
    const { registry } = session;
    const binding = session.active ? registry.get(admission) : null;

    if (!binding) {
      throw new AuthConfigurationSuperseded('The authentication configuration session is unavailable');
    }

    const operations = captureAuthenticationProviderOperations(session);
    const { permissions } = binding.server;
    const current = () => operations.current() && registry.get(admission) === binding;
    const canPublish = () => {
      if (!current()) {
        return false;
      }

      const snapshot = registry.get(permissions.snapshot);
      return !snapshot.outdated && snapshot.grants.includes(EAdminPermission.admin);
    };
    const enter = () => {
      if (!canPublish()) {
        throw new AuthConfigurationSuperseded('The authentication configuration operation is no longer admitted');
      }
    };

    return {
      binding,
      operations,
      current,
      canPublish,
      enter,
      async requireAdmin(force = false) {
        if (!current()) {
          throw new AuthConfigurationSuperseded('The authentication configuration operation was superseded');
        }

        const snapshot = registry.get(permissions.snapshot);

        if (snapshot.synchronizationRequired) {
          throw new AuthConfigurationSuperseded('The authentication configuration operation is waiting for permission synchronization');
        }

        const effect =
          force && snapshot.result._tag === 'Failure' && !snapshot.result.waiting ? permissions.refreshSnapshot : permissions.readSnapshot;
        await Effect.runPromise(session.run(effect));
        enter();
      },
      async list() {
        enter();
        const rows = await operations.listConfigurations({}, enter);
        return Object.freeze(structuredClone(rows) as unknown as Configuration[]);
      },
    };
  }

  private recordFor(binding: Admission): IConfigurationRecord {
    const current = this.session.registry.get(this.state);

    return current?.admission === binding
      ? current
      : { admission: binding, rows: emptyRows, newRows: noNewRows, complete: false, fresh: false, result: AsyncResult.initial() };
  }

  private async reconcile(access: ReturnType<AdminAuthConfigurationCatalog['capture']>, id: string): Promise<boolean | undefined> {
    access.enter();

    if (this.uncertain.has(id)) {
      const rows = await access.list();
      return rows.some(row => row.id === id);
    }

    return undefined;
  }

  private async write<A>(
    access: ReturnType<AdminAuthConfigurationCatalog['capture']>,
    id: string,
    run: (enter: () => void) => Promise<A>,
  ): Promise<A> {
    access.enter();
    let entered = false;

    try {
      const result = await run(() => {
        access.enter();
        entered = true;
      });
      this.uncertain.delete(id);
      return result;
    } catch (error) {
      if (entered) {
        this.uncertain.add(id);

        if (access.canPublish()) {
          const previous = this.recordFor(access.binding);
          this.session.registry.set(this.state, { ...previous, fresh: false });
        }

        if (access.operations.current()) {
          invalidatePublicAuthProviders(this.session);
        }
      }

      throw error;
    }
  }

  private serial<A>(run: () => Promise<A>): Promise<A> {
    return Effect.runPromise(this.lane.withPermit(Effect.tryPromise({ try: run, catch: cause => cause })));
  }
}

function orderConfigurations(rows: readonly Configuration[], newRows: ReadonlyMap<string, number>): readonly Configuration[] {
  return [...rows].sort((a, b) => {
    const aNew = newRows.get(a.id);
    const bNew = newRows.get(b.id);

    if (aNew !== undefined && bNew !== undefined) {
      return bNew - aNew;
    }

    if (aNew !== undefined) {
      return -1;
    }

    if (bNew !== undefined) {
      return 1;
    }

    return a.displayName.localeCompare(b.displayName);
  });
}
