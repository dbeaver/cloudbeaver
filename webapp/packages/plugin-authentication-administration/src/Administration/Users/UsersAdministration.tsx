/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Suspense } from 'react';

import {
  AdministrationSkeleton,
  AdministrationTablePageSkeleton,
  AdministrationPageLayout,
  AdministrationPageNavigation,
  type AdministrationItemContentComponent,
} from '@cloudbeaver/core-administration';
import { useService } from '@cloudbeaver/core-di';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';
import { type ITabData, TabPanel, TabPanelList, TabsState } from '@cloudbeaver/core-ui';

import { UsersAdministrationTabs } from './UsersAdministrationTabs.js';
import { TeamsPage } from './Teams/TeamsTable/TeamsPage.js';
import { EUsersAdministrationSub, UsersAdministrationNavigationService } from './UsersAdministrationNavigationService.js';
import { UsersPage } from './UsersTable/UsersPage.js';
import { UsersAdministrationService } from './UsersAdministrationService.js';

export const UsersAdministration: AdministrationItemContentComponent = observer(function UsersAdministration({ sub, param }) {
  const usersAdministrationNavigationService = useService(UsersAdministrationNavigationService);
  const usersAdministrationService = useService(UsersAdministrationService);
  const subName = sub?.name || EUsersAdministrationSub.Users;

  const headerLoading = <AdministrationSkeleton className="tw:row-start-1 tw:mb-6 tw:h-[34px] tw:w-44 tw:max-w-full" />;

  function openSub({ tabId }: ITabData) {
    if (subName === tabId) {
      return;
    }

    usersAdministrationNavigationService.navToSub(tabId);
  }

  return (
    <AdministrationPageLayout>
      <TabsState currentTabId={subName} autoSelect={false} container={usersAdministrationService.tabsContainer} lazy onChange={openSub}>
        <AdministrationPageNavigation>
          <UsersAdministrationTabs />
        </AdministrationPageNavigation>
        <TabPanel tabId={EUsersAdministrationSub.Users} loadingSlot={headerLoading} contents>
          <UsersPage param={param} />
        </TabPanel>
        <TabPanel
          tabId={EUsersAdministrationSub.Teams}
          loadingSlot={
            <Suspense fallback={headerLoading}>
              <AdministrationTablePageSkeleton
                titleToken="administration_teams_tab_title"
                docLink={WEBSITE_LINKS.TEAMS_DOCUMENTATION_PAGE}
                createActionToken="administration_teams_create"
              />
            </Suspense>
          }
          contents
        >
          <TeamsPage />
        </TabPanel>
        <TabPanelList getLoadingSlot={() => headerLoading} contents />
      </TabsState>
    </AdministrationPageLayout>
  );
});
