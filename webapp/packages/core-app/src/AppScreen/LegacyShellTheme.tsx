/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ReactElement } from 'react';

import { useStyleTheme } from '@cloudbeaver/core-blocks';

import type { ShellThemeReader } from './ShellThemeContext.js';

export interface IShellThemeProps {
  render: (theme: ShellThemeReader) => ReactElement;
}

export function LegacyShellTheme({ render }: IShellThemeProps): ReactElement {
  return render(useStyleTheme());
}
