/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AuthRolesResource } from '@cloudbeaver/core-authentication';
import { Select, TagsCombobox, useResource, useTranslate } from '@cloudbeaver/core-blocks';

import { type IUserFilters, USER_STATUSES } from './useUsersTableFilters.js';

interface Props {
  filters: IUserFilters;
}

export const UsersTableFiltersDetails = observer<Props>(function UsersTableFiltersDetails({ filters }) {
  const translate = useTranslate();
  const authRolesResource = useResource(UsersTableFiltersDetails, AuthRolesResource, undefined);

  return (
    <div className="tw:flex tw:gap-4">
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
        <TagsCombobox
          items={authRolesResource.data.map(role => ({ id: role, label: role }))}
          addedItems={filters.roles}
          className="tw:min-w-[172px]"
          placeholder={translate('authentication_administration_users_filters_status_all')}
          onAdd={filters.addRole}
          onRemove={filters.removeRole}
        >
          {translate('authentication_user_role')}
        </TagsCombobox>
      )}
    </div>
  );
});
