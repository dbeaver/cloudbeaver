/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { Loader } from '@cloudbeaver/core-blocks';
import type { ILoadableState } from '@cloudbeaver/core-utils';

import { AdministrationFormContent } from './AdministrationFormContent.js';

interface Props extends PropsWithChildren {
  fallback: ReactNode;
  state?: ILoadableState;
}

export function AdministrationFormLoading({ children, fallback, state }: Props): React.JSX.Element {
  return (
    <Loader fallback={fallback} suspense>
      {state ? (
        <AdministrationFormContent state={state} fallback={fallback}>
          {children}
        </AdministrationFormContent>
      ) : (
        children
      )}
    </Loader>
  );
}
