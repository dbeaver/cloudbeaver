/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import {
  CachedMapAllKey,
  CACHED_RESOURCE_DEFAULT_PAGE_LIMIT,
  CACHED_RESOURCE_DEFAULT_PAGE_OFFSET,
  CachedResourceOffsetPageKey,
  CachedResourceOffsetPageListKey,
  type ICachedResourceOffsetPageOptions,
  isResourceAlias,
  type ResourceKey,
  type ResourceAlias,
  resourceKeyList,
  resourceKeyListAlias,
  resourceKeyListAliasFactory,
  type ResourceKeySimple,
  ResourceKeyUtils,
} from '@cloudbeaver/core-resource';
import {
  EAdminPermission,
  ServerConfigResource,
  serverSessionState,
  SessionExpireService,
  SessionPermissionAccess,
  SessionPermissionsResource,
} from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import {
  type AdminConnectionGrantInfo,
  type AdminUserInfo,
  type AdminUserInfoFragment,
  type GetUsersListQueryVariables,
} from '@cloudbeaver/core-sdk';
import { Executor } from '@cloudbeaver/core-executor';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { AuthInfoService } from './AuthInfoService.js';
import { AuthProviderService } from './AuthProviderService.js';
import { compareUsersById, isNewUser, NEW_USER_SYMBOL, type AdminUserNew } from './compareUser.js';
import { SubjectInventorySuperseded } from './Effect/compatibility/captureSubjectInventory.js';
import { SubjectInventoryView, type SubjectInventoryTarget } from './Effect/compatibility/SubjectInventoryView.js';
import { toInventoryUser } from './Effect/compatibility/toInventoryRows.js';
import type { IAuthCredentials } from './IAuthCredentials.js';

export type AdminUser = AdminUserInfoFragment;
export type AdminUserOrigin = AdminUserInfoFragment['origins'][number];
type UserInventoryRow = AdminUser & Partial<Pick<AdminUserNew, typeof NEW_USER_SYMBOL | 'createdAt'>>;

export type UserResourceIncludes = Omit<GetUsersListQueryVariables, 'userId' | 'page' | 'filter'>;

interface IUserResourceFilterOptions {
  userId?: string;
  enabledState?: boolean;
}

export const UsersResourceFilterKey = resourceKeyListAliasFactory<
  any,
  [userId?: string, enabledState?: boolean],
  Readonly<IUserResourceFilterOptions>
>('@users-resource/filter', (userId?: string, enabledState?: boolean) => ({ userId, enabledState }));

export const UsersResourceNewUsers = resourceKeyListAlias('@users-resource/new-users');

interface UserCreateOptions {
  userId: string;
  authRole?: string;
  enabled?: boolean;
}

@injectable(() => [
  EffectCompatibilityBootstrap,
  SessionExpireService,
  ServerConfigResource,
  AuthProviderService,
  AuthInfoService,
  SessionPermissionsResource,
  SessionPermissionAccess,
])
export class UsersResource {
  readonly onUserCreate = new Executor<AdminUser>();
  private readonly inventory = new SubjectInventoryView<UserInventoryRow>('UsersResource', this.effects, () => this.sessionExpireService.expired, {
    id: user => user.userId,
    admitUpdate: () => this.sessionPermissionsResource.hasAsync(EAdminPermission.admin),
    admitRead: target => this.admitRead(target),
    read: (key, target) => this.readRows(key, target),
  });

  readonly aliases = this.inventory.aliases;
  readonly useTracker = this.inventory.useTracker;
  readonly offsetPagination = this.inventory.offsetPagination;
  readonly onItemUpdate = this.inventory.onItemUpdate;
  readonly onItemDelete = this.inventory.onItemDelete;
  readonly onDataUpdate = this.inventory.onDataUpdate;
  readonly onDataOutdated = this.inventory.onDataOutdated;
  readonly onDataError = this.inventory.onDataError;
  readonly getName = this.inventory.getName;
  readonly get = this.inventory.get.bind(this.inventory);
  readonly load = this.inventory.load.bind(this.inventory);
  readonly refresh = this.inventory.refresh.bind(this.inventory);
  readonly getException = this.inventory.getException.bind(this.inventory);
  readonly readResourceValue = this.inventory.readResourceValue;
  readonly isEqual = this.inventory.isEqual;
  readonly isIntersect = this.inventory.isIntersect;
  readonly isLoaded = this.inventory.isLoaded;
  readonly isLoading = this.inventory.isLoading;
  readonly isOutdated = this.inventory.isOutdated;
  readonly isLoadable = this.inventory.isLoadable;
  readonly markOutdated = this.inventory.markOutdated;
  readonly clear = this.inventory.clear;

  get data(): Map<string, AdminUser> {
    return this.inventory.data;
  }

  get values(): AdminUser[] {
    return this.inventory.values;
  }

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly sessionExpireService: SessionExpireService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly authProviderService: AuthProviderService,
    private readonly authInfoService: AuthInfoService,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly sessionPermissionAccess: SessionPermissionAccess,
  ) {
    this.aliases.add(UsersResourceFilterKey, key =>
      resourceKeyList(
        Array.from(this.inventory.data)
          .filter(
            ([userId, user]) =>
              userId.toLowerCase().includes((key.options.userId ?? '').toLowerCase()) &&
              (key.options.enabledState === undefined || user.enabled === key.options.enabledState),
          )
          .map(([userId]) => userId),
      ),
    );

    this.aliases.add(UsersResourceNewUsers, () => {
      const orderedKeys = Array.from(this.inventory.data)
        .filter(k => isNewUser(k[1]))
        .sort((a, b) => compareUsersById(a[1], b[1]))
        .map(([key]) => key);

      return resourceKeyList(orderedKeys);
    });
  }

  observeInventory(): () => void {
    return this.inventory.observe();
  }

  getEmptyUser(): AdminUserInfo {
    return {
      userId: '',
      grantedTeams: [],
      grantedTeamsInfo: [],
      grantedConnections: [],
      configurationParameters: {},
      metaParameters: {},
      origins: [
        {
          type: AUTH_PROVIDER_LOCAL_ID,
          displayName: 'Local',
        },
      ],
      linkedAuthProviders: [AUTH_PROVIDER_LOCAL_ID],
      enabled: true,
      authRole: this.serverConfigResource.data?.defaultAuthRole ?? undefined,
    };
  }

  async loadConnections(userId: string): Promise<AdminConnectionGrantInfo[]> {
    const { grantedConnections } = await this.inventory.capture().run(api => api.getUserGrantedConnections({ userId }));

    return grantedConnections.map(grant => ({ ...grant })) as AdminConnectionGrantInfo[];
  }

  async addConnectionsAccess(projectId: string, userId: string, connectionIds: string[]): Promise<void> {
    await this.inventory.capture().run(api =>
      api.addConnectionsAccess({
        projectId,
        connectionIds,
        subjects: [userId],
      }),
    );
  }

  async deleteConnectionsAccess(projectId: string, userId: string, connectionIds: string[]): Promise<void> {
    await this.inventory.capture().run(api =>
      api.deleteConnectionsAccess({
        projectId,
        connectionIds,
        subjects: [userId],
      }),
    );
  }

  async create({ userId, authRole, enabled }: UserCreateOptions, onAcknowledged?: (user: AdminUser) => void): Promise<AdminUser> {
    const target = this.inventory.capture();
    const { user } = await target.run(api =>
      api.createUser({
        userId,
        authRole,
        enabled: enabled ?? false,
      }),
    );

    this.inventory.acknowledgeMutation(target);
    const newUser = toInventoryUser(user) as AdminUserNew;
    newUser[NEW_USER_SYMBOL] = true;
    newUser.createdAt = Date.now();
    this.inventory.set(target, [newUser], true);
    target.assertCurrent();

    const userData = this.get(user.userId)!;

    try {
      onAcknowledged?.(userData);
    } finally {
      await this.onUserCreate.execute(userData);
    }

    return userData;
  }

  cleanNewFlags(): void {
    this.inventory.patchAll(user => (isNewUser(user) ? { [NEW_USER_SYMBOL]: false, createdAt: 0 } : undefined));
  }

  async grantTeam(userId: string, teamId: string, skipUpdate?: boolean): Promise<void> {
    const target = this.inventory.capture();
    await target.run(api => api.grantUserTeam({ userId, teamId }));
    this.inventory.acknowledgeMutation(target);

    if (!skipUpdate) {
      await this.inventory.readTarget(target, userId);
    }
  }

  async revokeTeam(userId: string, teamId: string, skipUpdate?: boolean): Promise<void> {
    const target = this.inventory.capture();
    await target.run(api => api.revokeUserTeam({ userId, teamId }));
    this.inventory.acknowledgeMutation(target);

    if (!skipUpdate) {
      await this.inventory.readTarget(target, userId);
    }
  }

  async enableUser(userId: string, enabled: boolean, skipUpdate?: boolean, assertDispatch?: () => void): Promise<void> {
    const target = this.inventory.capture();
    await target.run(api => api.enableUser({ userId, enabled }), assertDispatch);
    this.inventory.acknowledgeMutation(target);
    this.inventory.patch(target, userId, { enabled });

    if (!skipUpdate) {
      this.markOutdated(userId);
    }
  }

  async setAuthRole(userId: string, authRole?: string, skipUpdate?: boolean, assertCurrent?: () => void): Promise<void> {
    const target = this.inventory.capture();
    await this.inventory.update(target, userId, async () => {
      assertCurrent?.();
      await target.run(
        api => api.setUserAuthRole({ userId, authRole }),
        () => {
          this.assertAdmin();
          assertCurrent?.();
        },
      );

      this.inventory.acknowledgeMutation(target);
      this.inventory.patch(target, userId, { authRole });
      this.onDataOutdated.execute(userId);
    });

    if (!skipUpdate) {
      target.assertCurrent();
      this.markOutdated(userId);
    }
  }

  async updateCredentials(userId: string, credentials: IAuthCredentials, assertCurrent?: () => void): Promise<void> {
    const target = this.inventory.capture();
    const processedCredentials = await this.authProviderService.processCredentials(AUTH_PROVIDER_LOCAL_ID, credentials);

    assertCurrent?.();
    await target.run(
      api =>
        api.setUserCredentials({
          providerId: AUTH_PROVIDER_LOCAL_ID,
          userId,
          credentials: processedCredentials.credentials,
        }),
      assertCurrent,
    );
  }

  async deleteCredentials(userId: string, providerId: string): Promise<void> {
    await this.captureCredentialsDeletion(userId, providerId).execute();
  }

  captureCredentialsDeletion(userId: string, providerId: string, assertDispatch?: () => void): { isCurrent(): boolean; execute(): Promise<void> } {
    const target = this.inventory.capture();

    return {
      isCurrent: target.isCurrent,
      execute: async () => {
        await target.run(api => api.deleteUserCredentials({ userId, providerId }), assertDispatch);
        this.inventory.acknowledgeMutation(target);
        await this.inventory.readTarget(target, userId);
      },
    };
  }

  async deleteUsers(key: ResourceKeySimple<string>): Promise<void> {
    await this.captureUserDeletion(key).execute();
  }

  captureUserDeletion(key: ResourceKeySimple<string>): { isCurrent(): boolean; execute(): Promise<void> } {
    const target = this.inventory.capture();
    const userIds = [...ResourceKeyUtils.toArray(key)];

    return {
      isCurrent: target.isCurrent,
      execute: async () => {
        target.assertCurrent();

        for (const userId of userIds) {
          target.assertCurrent();

          const assertNotActiveUser = () => {
            if (this.isActiveUser(userId)) {
              throw new Error("You can't delete current logged user");
            }
          };

          assertNotActiveUser();
          await target.run(api => api.deleteUser({ userId }), assertNotActiveUser);
          this.inventory.acknowledgeMutation(target);
          this.inventory.delete(target, userId);
        }
      },
    };
  }

  isActiveUser(userId: string): boolean {
    return this.authInfoService.userInfo?.userId === userId;
  }

  private assertAdmin(): void {
    if (!this.sessionPermissionsResource.has(EAdminPermission.admin)) {
      throw new SubjectInventorySuperseded('The user inventory read is no longer admitted');
    }
  }

  private async admitRead(target: SubjectInventoryTarget): Promise<(() => void) | null> {
    const { registry } = target.session;
    const server = registry.get(serverSessionState);
    const { permissions } = server ?? {};

    if (!permissions || registry.get(permissions.snapshot).synchronizationRequired) {
      return null;
    }

    const permissionRead = this.sessionPermissionAccess.capture();
    const grants = await permissionRead.read();
    target.assertCurrent();
    const revision = registry.get(permissions.revision);
    const isAdmitted = () => {
      if (!permissionRead.isCurrent() || registry.get(serverSessionState) !== server || registry.get(permissions.revision) !== revision) {
        return false;
      }

      const snapshot = registry.get(permissions.snapshot);

      return !snapshot.outdated && snapshot.grants === grants && grants.includes(EAdminPermission.admin);
    };

    if (!isAdmitted()) {
      return null;
    }

    return () => {
      if (!isAdmitted()) {
        throw new SubjectInventorySuperseded('The user inventory read is no longer admitted');
      }
    };
  }

  private async readRows(originalKey: ResourceKey<string>, target: SubjectInventoryTarget): Promise<void> {
    const all = this.aliases.isAlias(originalKey, CachedMapAllKey);

    if (all) {
      throw new Error('Loading all users is prohibited');
    }

    const usersList: AdminUser[] = [];
    const pages: [ResourceAlias<string, Readonly<ICachedResourceOffsetPageOptions>>, string[], boolean][] = [];

    await ResourceKeyUtils.forEachAsync(originalKey, async key => {
      let userId: string | undefined;

      if (!isResourceAlias(key)) {
        userId = key;
      }

      if (userId !== undefined) {
        const { user } = await target.run(api => api.getAdminUserInfo({ userId }));

        usersList.push(toInventoryUser(user));
      } else {
        const pageList = this.aliases.isAlias(originalKey, CachedResourceOffsetPageListKey);
        const page = pageList || this.aliases.isAlias(originalKey, CachedResourceOffsetPageKey);
        const offset = page?.options.offset ?? CACHED_RESOURCE_DEFAULT_PAGE_OFFSET;
        const limit = page?.options.limit ?? CACHED_RESOURCE_DEFAULT_PAGE_LIMIT;
        const filterKey = this.aliases.isAlias(originalKey, UsersResourceFilterKey);
        let userIdMask: string | undefined;
        let enabledState: boolean | undefined;

        if (filterKey) {
          userIdMask = filterKey.options.userId;
          enabledState = filterKey.options.enabledState;
        }

        const { users } = await target.run(api =>
          api.getUsersList({
            page: {
              offset,
              limit,
            },
            filter: {
              userIdMask,
              enabledState,
            },
          }),
        );

        usersList.push(...users.map(toInventoryUser));

        pages.push([
          pageList
            ? CachedResourceOffsetPageListKey(offset, users.length).setParent(filterKey)
            : CachedResourceOffsetPageKey(offset, users.length).setParent(filterKey),
          users.map(user => user.userId),
          users.length === limit,
        ]);
      }
    });

    target.assertCurrent();
    runInAction(() => {
      this.inventory.set(target, usersList);

      for (const pageArgs of pages) {
        this.inventory.setPage(target, ...pageArgs);
      }
    });
  }
}
