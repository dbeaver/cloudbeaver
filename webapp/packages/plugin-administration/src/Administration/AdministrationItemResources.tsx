/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import type { PropsWithChildren, ReactNode } from 'react';

import { useAutoLoad } from '@cloudbeaver/core-blocks';
import type { ILoadableState } from '@cloudbeaver/core-utils';

interface Props extends PropsWithChildren {
  loaders: ILoadableState[];
  fallback?: ReactNode;
}

export const AdministrationItemResources = observer<Props>(function AdministrationItemResources({ loaders, fallback, children }) {
  useAutoLoad(AdministrationItemResources, loaders);

  const loading = loaders.some(loader => !loader.isLoaded() && !loader.isError() && !loader.lazy && loader.isLoadable?.() !== false);

  return loading ? fallback : children;
});
