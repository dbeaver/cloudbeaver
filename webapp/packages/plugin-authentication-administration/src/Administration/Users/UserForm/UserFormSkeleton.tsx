/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  AUTH_PROVIDER_LOCAL_ID,
  AuthProvidersResource,
  isLocalUser,
  TeamsResource,
  UserMetaParametersResource,
  UsersResource,
} from '@cloudbeaver/core-authentication';
import { AdministrationFieldSkeleton, AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { Container, Group, GroupTitle, s, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';

import { AdministrationUsersManagementService } from '../../../AdministrationUsersManagementService.js';
import styles from './AdministrationUserForm.module.css';

const DEFAULT_META_FIELDS = ['firstName', 'lastName'];
const TAB_WIDTHS = ['tw:w-8', 'tw:w-24', 'tw:w-32'];

export const UserFormSkeleton = observer(function UserFormSkeleton({ userId = '' }: { userId?: string }) {
  const usersResource = useService(UsersResource);
  const authProvidersResource = useService(AuthProvidersResource);
  const teamsResource = useService(TeamsResource);
  const userMetaParametersResource = useService(UserMetaParametersResource);
  const administrationUsersManagementService = useService(AdministrationUsersManagementService);
  const style = useS(styles);
  const user = userId ? usersResource.get(userId) : undefined;
  const showCredentials = !userId || authProvidersResource.isEnabled(AUTH_PROVIDER_LOCAL_ID) || (!!user && isLocalUser(user));
  const showDelete = !!userId && !usersResource.isActiveUser(userId) && !administrationUsersManagementService.externalUserProviderEnabled;
  const credentialFields = showCredentials ? ['tw:w-20', 'tw:w-28', 'tw:w-32'] : ['tw:w-20'];
  const metaFields = userMetaParametersResource.isLoaded() ? userMetaParametersResource.data.map(property => property.id) : DEFAULT_META_FIELDS;
  const teamIds = teamsResource.isLoaded(CachedMapAllKey)
    ? teamsResource
        .get(CachedMapAllKey)
        .map(team => team?.teamId)
        .filter(id => id !== undefined)
    : ['admin', 'user'];

  return (
    <AdministrationLoadingStatus className="tw:flex tw:min-h-0 tw:min-w-0 tw:flex-col tw:overflow-auto">
      <Container className={s(style, { header: true })} gap keepSize noWrap>
        <div className="tw:flex tw:h-16 tw:flex-1 tw:items-end tw:gap-8 tw:px-4 tw:pb-3 tw:overflow-hidden">
          {TAB_WIDTHS.map(width => (
            <AdministrationSkeleton key={width} className={`tw:h-3 tw:shrink-0 ${width}`} />
          ))}
        </div>
        <Container keepSize noWrap center gap compact>
          {showDelete && <AdministrationSkeleton className="tw:h-8 tw:w-16" />}
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
        </Container>
      </Container>
      <Container overflow>
        <Group small gap vertical overflow>
          <GroupTitle keepSize>
            <div className="tw:flex tw:h-5 tw:items-center">
              <AdministrationSkeleton className="tw:h-3 tw:w-24" />
            </div>
          </GroupTitle>
          {credentialFields.map(width => (
            <div key={width} className="tw:flex tw:flex-col tw:gap-2.5">
              <div className="tw:flex tw:h-6 tw:items-center">
                <AdministrationSkeleton className={`tw:h-4 ${width}`} />
              </div>
              <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-[210px]" />
            </div>
          ))}
        </Group>
        <Group small gap overflow>
          <GroupTitle>
            <div className="tw:flex tw:h-5 tw:items-center">
              <AdministrationSkeleton className="tw:h-3 tw:w-24" />
            </div>
          </GroupTitle>
          <div className="tw:flex tw:h-9 tw:items-center tw:gap-3 tw:px-1.5">
            <AdministrationSkeleton className="tw:size-4" />
            <AdministrationSkeleton className="tw:h-4 tw:w-16" />
          </div>
          {user?.lastLoginTime && (
            <div className="tw:flex tw:flex-col tw:gap-3">
              <AdministrationSkeleton className="tw:h-4 tw:w-20" />
              <AdministrationSkeleton className="tw:h-8 tw:w-full" />
            </div>
          )}
          <GroupTitle>
            <div className="tw:flex tw:h-5 tw:items-center">
              <AdministrationSkeleton className="tw:h-3 tw:w-20" />
            </div>
          </GroupTitle>
          <Group boxNoOverflow box gap dense>
            {teamIds.map(id => (
              <AdministrationFieldSkeleton key={id} className="tw:py-1 tw:pl-1.5" kind="checkbox" description />
            ))}
          </Group>
        </Group>
        {metaFields.length > 0 && (
          <Group small gap vertical overflow>
            <GroupTitle keepSize>
              <div className="tw:flex tw:h-5 tw:items-center">
                <AdministrationSkeleton className="tw:h-3 tw:w-24" />
              </div>
            </GroupTitle>
            <div className="tw:flex tw:flex-none tw:flex-col tw:gap-6">
              {metaFields.map(field => (
                <div key={field} className="tw:flex tw:flex-col tw:gap-2.5">
                  <div className="tw:flex tw:h-6 tw:items-center">
                    <AdministrationSkeleton className="tw:h-4 tw:w-24" />
                  </div>
                  <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-[210px]" />
                </div>
              ))}
            </div>
          </Group>
        )}
      </Container>
    </AdministrationLoadingStatus>
  );
});
