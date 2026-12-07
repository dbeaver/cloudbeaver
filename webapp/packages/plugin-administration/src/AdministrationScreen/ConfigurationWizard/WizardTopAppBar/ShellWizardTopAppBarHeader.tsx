/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { PropsWithChildren } from 'react';

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { BoundTopAppBar, TopAppBar } from '@cloudbeaver/core-blocks';

export function ShellWizardTopAppBarHeader({ children }: PropsWithChildren): React.JSX.Element {
  const theme = useBoundShellTheme();

  return theme ? <BoundTopAppBar theme={theme}>{children}</BoundTopAppBar> : <TopAppBar>{children}</TopAppBar>;
}
