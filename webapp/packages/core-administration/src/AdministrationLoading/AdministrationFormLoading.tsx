/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import type { PropsWithChildren, ReactNode } from 'react';

import { Loader, useAutoLoad } from '@cloudbeaver/core-blocks';
import type { ILoadableState } from '@cloudbeaver/core-utils';

export interface IAdministrationFormLoadingProps extends PropsWithChildren {
  fallback: ReactNode;
  state: ILoadableState;
}

export const AdministrationFormLoading = observer<IAdministrationFormLoadingProps>(function AdministrationFormLoading({ children, fallback, state }) {
  // An in-flight form part already owns its request. Passing its promise to useAutoLoad would suspend the whole form.
  useAutoLoad(AdministrationFormLoading, state.promise ? [] : state);

  return (
    <Loader loading={!state.isLoaded() && !state.isError()} fallback={fallback}>
      {children}
    </Loader>
  );
});
