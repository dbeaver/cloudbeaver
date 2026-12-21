/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { activeUserSnapshot } from './Effect/state/activeUserState.js';
import { loadPublicAuthProviders } from './Effect/state/publicAuthProviders.js';
import { prepareProviderCredentials } from './prepareProviderCredentials.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Executor, SyncExecutor } from '@cloudbeaver/core-executor';
import {
  CachedResourceParamKey,
  type ResourceKey,
  type ResourceKeySimple,
  ResourceKeyUtils,
  resourceKeyListAlias,
  resourceKeyListAliasFactory,
} from '@cloudbeaver/core-resource';
import { EAdminPermission, serverSessionState } from '@cloudbeaver/core-root';
import type { AdminUserInfoFragment, GetUsersListQueryVariables } from '@cloudbeaver/core-sdk';
import { type Context, Effect } from 'effect';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { captureSubjectInventory, SubjectInventorySuperseded } from './Effect/compatibility/captureSubjectInventory.js';
import { toInventoryUser } from './Effect/compatibility/toInventoryRows.js';
import { AdminUsers } from './Effect/domain/AdminUsers.js';
import { adminUserDetails } from './Effect/state/adminUserDetails.js';
import { adminUserPages } from './Effect/state/adminUserPages.js';
import type { IAuthCredentials } from './IAuthCredentials.js';

export type AdminUser = AdminUserInfoFragment;
export type AdminUserOrigin = AdminUserInfoFragment['origins'][number];
export type UserResourceIncludes = Omit<GetUsersListQueryVariables, 'userId' | 'page' | 'filter'>;
export const UsersResourceFilterKey = resourceKeyListAliasFactory<
  string,
  [userId?: string, enabledState?: boolean],
  Readonly<{ userId?: string; enabledState?: boolean }>
>('@users-resource/filter', (userId?: string, enabledState?: boolean) => ({ userId, enabledState }));

export const UsersResourceNewUsers = resourceKeyListAlias('@users-resource/new-users');

export class UsersResource {
  readonly onUserCreate = new Executor<AdminUser>();
  readonly onItemDelete = new SyncExecutor<ResourceKeySimple<string>>(null);
  readonly onDataOutdated = new SyncExecutor<ResourceKey<string>>(null);

  constructor(private readonly ownerSession: EffectSession) {}
  private get session() {
    return this.ownerSession.active ? this.ownerSession : undefined;
  }
  private capture() {
    const session = this.session;

    if (!session) {
      throw new SubjectInventorySuperseded('The user session is unavailable');
    }

    const operation = captureSubjectInventory(session, () => this.session === session);
    const details = adminUserDetails(session);
    const write = async <A, E>(
      id: string,
      command: (users: Context.Service.Shape<typeof AdminUsers>) => Effect.Effect<A, E>,
      assertDispatch?: () => void,
      change: 'outdated' | 'created' | 'removed' = 'outdated',
    ) => {
      operation.assertCurrent();
      const { registry } = session;
      const server = registry.get(serverSessionState);

      if (!server || registry.get(server.permissions.snapshot).synchronizationRequired) {
        throw new SubjectInventorySuperseded('User permissions are unavailable');
      }

      const identity = details.identity(id);
      const revision = registry.get(server.permissions.revision);
      await Effect.runPromise(session.run(server.permissions.readSnapshot));
      const check = () => {
        operation.assertCurrent();
        const snapshot = registry.get(server.permissions.snapshot);

        if (
          registry.get(serverSessionState) !== server ||
          registry.get(server.permissions.revision) !== revision ||
          snapshot.outdated ||
          !snapshot.grants.includes(EAdminPermission.admin) ||
          details.identity(id) !== identity
        ) {
          throw new SubjectInventorySuperseded('The user change is no longer admitted');
        }
      };

      check();
      const result = await operation.run(
        () => Effect.flatMap(AdminUsers, command),
        () => {
          check();
          assertDispatch?.();
        },
      );

      adminUserPages(session).invalidateUsers();
      check();
      details.invalidate(id, change);
      this.onDataOutdated.execute(id);

      return result;
    };

    return { ...operation, details, write };
  }

  get(id: string): AdminUser | undefined {
    const session = this.session;
    return session && adminUserDetails(session).peek(id);
  }

  async load(id: string): Promise<AdminUser> {
    const target = this.capture();
    const owner = await Effect.runPromise(target.details.read(id));
    target.assertCurrent();
    owner.enter();

    return owner.user;
  }

  async refresh(id: string): Promise<AdminUser> {
    const target = this.capture();
    target.details.invalidate(id);

    const owner = await Effect.runPromise(target.details.read(id));
    target.assertCurrent();
    owner.enter();

    return owner.user;
  }

  markOutdated(id?: string): void {
    const session = this.session;

    if (session) {
      adminUserDetails(session).invalidate(id);
      adminUserPages(session).invalidateUsers();
    }

    this.onDataOutdated.execute(id ?? CachedResourceParamKey);
  }

  clear(): void {
    this.markOutdated();
  }

  async create(
    { userId, authRole, enabled }: { userId: string; authRole?: string; enabled?: boolean },
    onAcknowledged?: (user: AdminUser) => void,
    assertDispatch?: () => void,
  ): Promise<AdminUser> {
    const target = this.capture();
    const user = toInventoryUser(
      await target.write(userId, users => users.create({ userId, authRole, enabled: enabled ?? false }), assertDispatch, 'created'),
    );

    target.assertCurrent();

    if (user.userId !== userId) {
      target.details.invalidate(user.userId, 'created');
    }

    try {
      onAcknowledged?.(user);
    } finally {
      await this.onUserCreate.execute(user);
    }

    return user;
  }

  async grantTeam(userId: string, teamId: string, skipUpdate?: boolean, assertDispatch?: () => void): Promise<void> {
    const target = this.capture();
    await target.write(userId, users => users.grantTeam(userId, teamId), assertDispatch);

    if (!skipUpdate) {
      await Effect.runPromise(target.details.read(userId));
    }
  }

  async revokeTeam(userId: string, teamId: string, skipUpdate?: boolean, assertDispatch?: () => void): Promise<void> {
    const target = this.capture();
    await target.write(userId, users => users.revokeTeam(userId, teamId), assertDispatch);

    if (!skipUpdate) {
      await Effect.runPromise(target.details.read(userId));
    }
  }

  async enableUser(userId: string, enabled: boolean, _skipUpdate?: boolean, assertDispatch?: () => void): Promise<void> {
    await this.capture().write(userId, users => users.enable(userId, enabled), assertDispatch);
  }

  async setAuthRole(userId: string, authRole?: string, _skipUpdate?: boolean, assertCurrent?: () => void): Promise<void> {
    await this.capture().write(userId, users => users.setRole(userId, authRole), assertCurrent);
  }

  async updateCredentials(userId: string, credentials: IAuthCredentials, assertCurrent?: () => void): Promise<void> {
    const target = this.capture();
    const providers = await loadPublicAuthProviders(this.ownerSession);
    target.assertCurrent();
    const processed = prepareProviderCredentials(
      providers.find(provider => provider.id === AUTH_PROVIDER_LOCAL_ID),
      credentials,
    );

    await target.write(
      userId,
      users => users.setCredentials({ providerId: AUTH_PROVIDER_LOCAL_ID, userId, credentials: processed.credentials }),
      assertCurrent,
    );
  }

  async deleteCredentials(userId: string, providerId: string): Promise<void> {
    await this.captureCredentialsDeletion(userId, providerId).execute();
  }

  captureCredentialsDeletion(
    userId: string,
    providerId: string,
    assertDispatch?: () => void,
  ): { isCurrent(): boolean; readonly acknowledged: boolean; execute(): Promise<void> } {
    const target = this.capture();
    let acknowledged = false;
    let pending: Promise<void> | undefined;
    const execute = async () => {
      if (!acknowledged) {
        await target.write(userId, users => users.removeCredentials(userId, providerId), assertDispatch);
        acknowledged = true;
      } else {
        target.details.invalidate(userId);
      }

      await Effect.runPromise(target.details.read(userId));
    };

    return {
      isCurrent: target.isCurrent,
      get acknowledged() {
        return acknowledged;
      },
      execute: () =>
        (pending ??= execute().finally(() => {
          pending = undefined;
        })),
    };
  }

  async deleteUsers(key: ResourceKeySimple<string>): Promise<void> {
    await this.captureUserDeletion(key).execute();
  }

  captureUserDeletion(key: ResourceKeySimple<string>): { isCurrent(): boolean; execute(): Promise<void> } {
    const target = this.capture();
    const userIds = new Map(ResourceKeyUtils.toArray(key).map(id => [id, target.details.identity(id)]));
    let pending: Promise<void> | undefined;
    const execute = async () => {
      target.assertCurrent();

      for (const [userId, identity] of userIds) {
        const check = () => {
          if (this.isActiveUser(userId) || identity !== target.details.identity(userId)) {
            throw new SubjectInventorySuperseded('This user cannot be deleted');
          }
        };

        check();
        await target.write(userId, users => users.remove(userId), check, 'removed');
        userIds.delete(userId);
        this.onItemDelete.execute(userId);
      }
    };

    return {
      isCurrent: target.isCurrent,
      execute: () =>
        (pending ??= execute().finally(() => {
          pending = undefined;
        })),
    };
  }

  isActiveUser(userId: string): boolean {
    const session = this.session;
    return !!session && session.registry.get(activeUserSnapshot).user?.userId === userId;
  }
}
