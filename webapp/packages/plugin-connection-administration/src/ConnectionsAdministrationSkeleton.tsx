/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { AdministrationSkeleton, AdministrationPageNavigation, AdministrationPageSkeleton } from '@cloudbeaver/core-administration';
import { useService } from '@cloudbeaver/core-di';

import { ConnectionsAdministrationTabService } from './ConnectionsAdministrationTabService.js';

interface Props {
  sub: string | null;
}

export const ConnectionsAdministrationSkeleton = observer<Props>(function ConnectionsAdministrationSkeleton({ sub }) {
  const { tabsContainer } = useService(ConnectionsAdministrationTabService);
  const LoadingPanel = sub ? tabsContainer.getTabInfo(sub)?.loadingPanel?.() : undefined;

  return (
    <>
      <AdministrationPageNavigation>
        <AdministrationSkeleton className="tw:h-11 tw:w-44" />
      </AdministrationPageNavigation>
      {LoadingPanel ? <LoadingPanel /> : <AdministrationPageSkeleton />}
    </>
  );
});
