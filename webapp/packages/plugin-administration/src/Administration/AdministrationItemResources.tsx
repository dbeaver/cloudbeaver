/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { useAutoLoad } from '@cloudbeaver/core-blocks';
import type { ILoadableState } from '@cloudbeaver/core-utils';

export const AdministrationItemResources = observer<{ loaders: ILoadableState[] }>(function AdministrationItemResources({ loaders }) {
  useAutoLoad(AdministrationItemResources, loaders);

  return null;
});
