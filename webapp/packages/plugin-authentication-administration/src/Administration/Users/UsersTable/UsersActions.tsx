/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import { usePlaceholder } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { UsersAdministrationService } from '../UsersAdministrationService.js';

export const UsersActions = observer(function UsersActions({ fallback }: { fallback: ReactNode }) {
  const { actions } = useService(UsersAdministrationService);
  const displayed = usePlaceholder({ container: actions, props: {} });
  const loading = actions
    .get()
    .some(action =>
      action.getLoaders?.({}).some(loader => !loader.isLoaded() && !loader.isError() && !loader.lazy && loader.isLoadable?.() !== false),
    );

  if (loading) {
    return fallback;
  }

  return displayed.map(({ id, component: Action }) => <Action key={id} />);
});
