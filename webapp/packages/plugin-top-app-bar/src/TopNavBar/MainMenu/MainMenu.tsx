/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useBoundShellAuthentication, useBoundShellMenuBinding, useBoundShellTheme } from '@cloudbeaver/core-app';

import { BoundAuthenticatedMainMenuContent, BoundMainMenuContent, MainMenuContent, ShellMainMenuContent } from './MainMenuContent.js';

export const MainMenu: React.FC = function MainMenu() {
  const theme = useBoundShellTheme();
  const authentication = useBoundShellAuthentication();
  const menu = useBoundShellMenuBinding();

  if (theme && authentication) {
    return menu ? (
      <ShellMainMenuContent theme={theme} authentication={authentication} menu={menu} />
    ) : (
      <BoundAuthenticatedMainMenuContent theme={theme} authentication={authentication} />
    );
  }

  return theme ? <BoundMainMenuContent theme={theme} /> : <MainMenuContent />;
};
