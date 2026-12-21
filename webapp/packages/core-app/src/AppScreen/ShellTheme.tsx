/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ReactElement } from 'react';

import { useStyleTheme } from '@cloudbeaver/core-blocks';
import { useBoundShellTheme, type ShellThemeReader } from './ShellThemeContext.js';

export function ShellTheme({ render }: { render: (theme: ShellThemeReader) => ReactElement }): ReactElement {
  const shell = useBoundShellTheme();
  const theme = useStyleTheme();

  return render(shell ?? theme);
}
