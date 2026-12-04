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
  state: ILoadableState;
  fallback: ReactNode;
}

export const AdministrationFormContent = observer<Props>(function AdministrationFormContent({ state, fallback, children }) {
  useAutoLoad(AdministrationFormContent, state);

  return !state.isLoaded() && !state.isError() ? fallback : children;
});
