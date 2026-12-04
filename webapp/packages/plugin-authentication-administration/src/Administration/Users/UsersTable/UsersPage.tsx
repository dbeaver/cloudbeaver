/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AdministrationPageHeader, AdministrationPageContent, AdministrationPageTitle } from '@cloudbeaver/core-administration';
import { AuthRolesResource } from '@cloudbeaver/core-authentication';
import { AdministrationTableSkeleton } from '@cloudbeaver/core-administration/loading';
import { Group, Loader, Placeholder, s, Translate, useAutoLoad, useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';

import { AdministrationUsersManagementService } from '../../../AdministrationUsersManagementService.js';
import { CreateUserService } from './CreateUserService.js';
import { UsersTableFilters } from './Filters/UsersTableFilters.js';
import { useUsersTableFilters } from './Filters/useUsersTableFilters.js';
import { RefreshUsersButton } from './RefreshUsersButton.js';
import { getUsersTableColumns } from './getUsersTableColumns.js';
import { useUsersTable } from './useUsersTable.js';
import { UsersTableContent } from './UsersTableContent.js';
import { UsersAdministrationService } from '../UsersAdministrationService.js';
import style from '../shared/UsersAdministration.module.css';

interface Props {
  param?: string | null;
}

export const UsersPage = observer<Props>(function UsersPage({ param }) {
  const authRolesResource = useService(AuthRolesResource);
  const createUserService = useService(CreateUserService);
  const administrationUsersManagementService = useService(AdministrationUsersManagementService);
  const usersAdministrationService = useService(UsersAdministrationService);
  const styles = useS(style);

  useAutoLoad(UsersPage, administrationUsersManagementService.loaders);
  const filters = useUsersTableFilters();
  const table = useUsersTable(filters);

  const isManageable = !administrationUsersManagementService.externalUserProviderEnabled;

  return (
    <>
      <AdministrationPageHeader actionsSlot={<Placeholder container={usersAdministrationService.actions} />}>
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

        <UsersTableFilters filters={filters} actionsSlot={<RefreshUsersButton onUpdate={table.update} />} />

        <Placeholder container={createUserService.toolsContainer} param={param} />

        <div className={s(styles, { tableContainer: true })}>
          <Loader fallback={<AdministrationTableSkeleton columns={getUsersTableColumns(authRolesResource.data.length > 0)} />} suspense>
            <UsersTableContent table={table} isManageable={isManageable} />
          </Loader>
        </div>
      </AdministrationPageContent>
    </>
  );
});
