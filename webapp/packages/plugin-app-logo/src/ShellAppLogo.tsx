/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { AppLogo, BoundAppLogo } from '@cloudbeaver/core-blocks';

export const ShellAppLogo: typeof AppLogo = function ShellAppLogo(props) {
  const theme = useBoundShellTheme();

  return theme ? <BoundAppLogo {...props} theme={theme} /> : <AppLogo {...props} />;
};
