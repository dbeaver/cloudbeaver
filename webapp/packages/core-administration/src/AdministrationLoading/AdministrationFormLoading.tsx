/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { Loader } from '@cloudbeaver/core-blocks';

export function AdministrationFormLoading({ children, fallback }: PropsWithChildren<{ fallback: ReactNode }>): React.JSX.Element {
  return (
    <Loader fallback={fallback} suspense>
      {children}
    </Loader>
  );
}
