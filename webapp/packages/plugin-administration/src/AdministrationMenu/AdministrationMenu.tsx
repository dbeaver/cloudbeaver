/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useBoundShellAuthentication, useBoundShellMenuBinding, useBoundShellTheme } from '@cloudbeaver/core-app';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { AdministrationMenuContent, BoundAdministrationMenuContent } from './AdministrationMenuContent.js';

export function AdministrationMenu(): React.JSX.Element {
  const application = useEffectApplicationSessionOwner();
  const theme = useBoundShellTheme();
  const authentication = useBoundShellAuthentication();
  const menu = useBoundShellMenuBinding();

  return theme && authentication && menu && menu.application === application ? (
    <BoundAdministrationMenuContent theme={theme} authentication={authentication} menuBinding={menu} />
  ) : (
    <AdministrationMenuContent />
  );
}
