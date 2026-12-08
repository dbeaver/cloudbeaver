/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { useBoundShellAuthentication, useBoundShellMenuBinding } from '@cloudbeaver/core-app';

import { AppStateMenuContent, BoundAppStateMenuContent, ShellAppStateMenuContent } from './AppStateMenuContent.js';

export const AppStateMenu: React.FC<object> = function AppStateMenu() {
  const authentication = useBoundShellAuthentication();
  const menu = useBoundShellMenuBinding();

  if (authentication && menu) {
    return createElement(ShellAppStateMenuContent, { authentication, menu });
  }

  return authentication ? createElement(BoundAppStateMenuContent, { authentication }) : createElement(AppStateMenuContent);
};
