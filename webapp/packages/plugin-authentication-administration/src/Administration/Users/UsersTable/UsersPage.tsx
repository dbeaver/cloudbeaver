/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { Fragment } from 'react';

import {
  AdministrationPageHeader,
  AdministrationPageContent,
  AdministrationPageTitle,
  AdministrationTableSkeleton,
} from '@cloudbeaver/core-administration';
import { AuthRolesResource } from '@cloudbeaver/core-authentication';
import { Button, Group, Loader, Placeholder, s, Translate, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';

import { CreateUserService } from './CreateUserService.js';
import { UsersTableFilters } from './Filters/UsersTableFilters.js';
import { useUsersTableFilters } from './Filters/useUsersTableFilters.js';
import { RefreshUsersButton } from './RefreshUsersButton.js';
import { useUsersTable } from './useUsersTable.js';
import { UsersTableContent } from './UsersTableContent.js';
import { UsersActions } from './UsersActions.js';
import { UsersAdministrationService } from '../UsersAdministrationService.js';
import style from '../shared/UsersAdministration.module.css';

interface Props {
  param?: string | null;
}

export const UsersPage = observer<Props>(function UsersPage({ param }) {
  const createUserService = useService(CreateUserService);
  const authRolesResource = useService(AuthRolesResource);
  const usersAdministrationService = useService(UsersAdministrationService);
  const styles = useS(style);

  const filters = useUsersTableFilters();
  const table = useUsersTable(filters);

  const actionsLoading = (
    <>
      {usersAdministrationService.actions.getDisplayed({}).map(({ id, getLoadingSlot }) => (
        <Fragment key={id}>{getLoadingSlot?.()}</Fragment>
      ))}
      <Button disabled>
        <Translate token="authentication_administration_create_user" />
      </Button>
    </>
  );

  return (
    <>
      <AdministrationPageHeader actionsSlot={<UsersActions fallback={actionsLoading} />} actionsLoadingSlot={actionsLoading}>
        <AdministrationPageTitle docLink={WEBSITE_LINKS.USERS_DOCUMENTATION_PAGE}>
          <Translate token="authentication_administration_item_users" />
        </AdministrationPageTitle>
      </AdministrationPageHeader>
      <AdministrationPageContent>
        {usersAdministrationService.informationPlaceholder.getDisplayed({}).length > 0 && (
          <Group keepSize box maximum>
            <Placeholder container={usersAdministrationService.informationPlaceholder} />
          </Group>
        )}

        <UsersTableFilters filters={filters} roles={authRolesResource.data} actionsSlot={<RefreshUsersButton onUpdate={table.update} />} />

        <Placeholder container={createUserService.toolsContainer} param={param} />

        <div className={s(styles, { tableContainer: true })}>
          <Loader fallback={<AdministrationTableSkeleton />} suspense>
            <UsersTableContent table={table} />
          </Loader>
        </div>
      </AdministrationPageContent>
    </>
  );
});
