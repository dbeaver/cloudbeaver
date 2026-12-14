/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import { Filter, Placeholder, s, ToolbarActions, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { UsersAdministrationService } from '../../UsersAdministrationService.js';
import { UsersTableFilterButton } from './UsersTableFilterButton.js';
import styles from './UsersTableFilters.module.css';
import type { IUserFilters } from './useUsersTableFilters.js';

interface Props {
  filters: IUserFilters;
  roles: readonly string[];
  actionsSlot?: ReactNode;
}

export const UsersTableFilters = observer<Props>(function UsersTableFilters({ filters, roles, actionsSlot }) {
  const translate = useTranslate();
  const style = useS(styles);
  const usersAdministrationService = useService(UsersAdministrationService);

  return (
    <div className={s(style, { filterContainer: true })}>
      <div className={s(style, { searchGroup: true })}>
        <Filter
          className={s(style, { search: true }, 'tw:w-sm')}
          placeholder={translate('authentication_administration_users_filters_search_placeholder')}
          value={filters.search}
          onChange={filters.setSearch}
        />
        <UsersTableFilterButton filters={filters} roles={roles} />
      </div>
      <ToolbarActions className="tw:ml-auto">
        {actionsSlot}
        <Placeholder container={usersAdministrationService.actionButtonsPlaceholder} filters={filters} />
      </ToolbarActions>
    </div>
  );
});
