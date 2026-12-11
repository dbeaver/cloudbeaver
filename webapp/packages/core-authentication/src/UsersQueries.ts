/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { InfiniteData } from '@tanstack/query-core';
import { action, makeObservable, observable } from 'mobx';

import { Disposable, injectable } from '@cloudbeaver/core-di';
import { AppQueryClient, EAdminPermission, SessionExpireService, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { type AdminUserInfoFragment, GraphQLService } from '@cloudbeaver/core-sdk';

import { UserInfoResource } from './UserInfoResource.js';
import {
  USERS_LIST_QUERY_KEY,
  usersListOptions,
  type UsersListFilter,
  type UsersListOptions,
  type UsersPage,
  type UsersPageRequest,
} from './usersListQuery.js';

const DEFAULT_PAGE_SIZE = 100;

@injectable(() => [AppQueryClient, GraphQLService, SessionPermissionsResource, SessionExpireService, UserInfoResource])
export class UsersQueries extends Disposable {
  private accessRevision = 0;

  constructor(
    private readonly queryClient: AppQueryClient,
    private readonly graphQLService: GraphQLService,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly sessionExpireService: SessionExpireService,
    private readonly userInfoResource: UserInfoResource,
  ) {
    super();
    makeObservable<this, 'accessRevision' | 'resetAccess'>(this, {
      accessRevision: observable,
      resetAccess: action.bound,
    });

    userInfoResource.onUserChange.addHandler(this.resetAccess);
    sessionPermissionsResource.onDataOutdated.addHandler(this.resetAccess);
  }

  listOptions(filter: UsersListFilter, limit = DEFAULT_PAGE_SIZE): UsersListOptions<AdminUserInfoFragment> {
    return usersListOptions(this.fetchPage, filter, limit, this.accessRevision);
  }

  async loadList(filter: UsersListFilter = {}, limit = DEFAULT_PAGE_SIZE): Promise<readonly UsersPage<AdminUserInfoFragment>[]> {
    const result = await this.queryClient.client.fetchInfiniteQuery(this.listOptions(filter, limit));
    return result.pages;
  }

  getCachedList(filter: UsersListFilter = {}, limit = DEFAULT_PAGE_SIZE): readonly UsersPage<AdminUserInfoFragment>[] | undefined {
    return this.queryClient.client.getQueryData<InfiniteData<UsersPage<AdminUserInfoFragment>, number>>(this.listOptions(filter, limit).queryKey)
      ?.pages;
  }

  async invalidateLists(): Promise<void> {
    const filter = { queryKey: USERS_LIST_QUERY_KEY };
    // Cancel even an initial fetch so it cannot repopulate the cache with pre-write data.
    await this.queryClient.client.cancelQueries(filter);
    await this.queryClient.client.invalidateQueries(filter);
  }

  override dispose(): void {
    this.userInfoResource.onUserChange.removeHandler(this.resetAccess);
    this.sessionPermissionsResource.onDataOutdated.removeHandler(this.resetAccess);
  }

  private resetAccess(): void {
    this.accessRevision++;
    this.queryClient.client.removeQueries({ queryKey: USERS_LIST_QUERY_KEY });
  }

  private readonly fetchPage = async (request: UsersPageRequest, signal: AbortSignal) => {
    if (this.sessionExpireService.expired || !(await this.sessionPermissionsResource.hasAsync(EAdminPermission.admin))) {
      throw new Error('Administrator permission is required to list users');
    }

    signal.throwIfAborted();
    const { filter, offset, limit } = request;
    const { users } = await this.graphQLService.sdk.getUsersList({ filter, page: { offset, limit } }, undefined, signal);

    return users;
  };
}
