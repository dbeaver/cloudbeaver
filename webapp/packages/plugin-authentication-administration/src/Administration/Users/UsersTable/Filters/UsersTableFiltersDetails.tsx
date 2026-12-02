/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AUTH_PROVIDER_LOCAL_ID, AuthProvidersResource, AuthRolesResource, TeamsResource } from '@cloudbeaver/core-authentication';
import { Combobox, Select, useResource, useTranslate } from '@cloudbeaver/core-blocks';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';

import { type IUserFilters, USER_ROLE_ALL, USER_STATUSES } from './useUsersTableFilters.js';

interface Props {
  filters: IUserFilters;
}

export const UsersTableFiltersDetails = observer<Props>(function UsersTableFiltersDetails({ filters }) {
  const translate = useTranslate();
  const authRolesResource = useResource(UsersTableFiltersDetails, AuthRolesResource, undefined);
  const teams = useResource(UsersTableFiltersDetails, TeamsResource, CachedMapAllKey);
  const providers = useResource(UsersTableFiltersDetails, AuthProvidersResource, CachedMapAllKey);
  const allLabel = translate('authentication_administration_users_filters_status_all');

  return (
    <div className="tw:flex tw:flex-wrap tw:gap-4">
      <Select
        value={filters.status}
        items={USER_STATUSES}
        valueSelector={value => translate(value.label)}
        keySelector={value => value.value}
        className="tw:min-w-[172px]"
        onSelect={filters.setStatus}
      >
        {translate('authentication_user_status')}
      </Select>
      {!!authRolesResource.data.length && (
        <Select items={[...authRolesResource.data, USER_ROLE_ALL]} value={filters.role} className="tw:min-w-[172px]" onSelect={filters.setRole}>
          {translate('authentication_user_role')}
        </Select>
      )}
      <Combobox
        items={[{ id: '', label: allLabel }, ...teams.resource.values.map(team => ({ id: team.teamId, label: team.teamName || team.teamId }))]}
        value={filters.teamId ?? ''}
        keySelector={item => item.id}
        valueSelector={item => item.label}
        className="tw:min-w-[172px]"
        onSelect={value => filters.setTeam(value || undefined)}
      >
        {translate('administration_teams_tab_title')}
      </Combobox>
      <Combobox
        items={[{ id: '', label: allLabel }, ...providers.resource.values.map(provider => ({ id: provider.id, label: provider.label }))]}
        value={filters.authProviderId ?? ''}
        keySelector={item => item.id}
        valueSelector={item => item.label}
        iconSelector={item => (item.id === AUTH_PROVIDER_LOCAL_ID ? '/icons/local_connection.svg' : providers.resource.get(item.id)?.icon)}
        className="tw:min-w-[172px]"
        onSelect={value => filters.setAuthProvider(value || undefined)}
      >
        {translate('authentication_administration_user_auth_methods')}
      </Combobox>
    </div>
  );
});
