/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { BoundTabMenu, BoundTabMenuWithExpiry, type ITabMenuProps, TabMenu } from './TabMenu.js';
import { TabMenuBindingContext } from './TabMenuBindingScope.js';

export const ShellTabMenu: React.FC<ITabMenuProps> = function ShellTabMenu(props) {
  const application = useEffectApplicationSessionOwner();
  const scope = useContext(TabMenuBindingContext);

  if (!scope || scope.state !== props.state || scope.binding.application !== application) {
    return <TabMenu {...props} />;
  }

  const Menu = scope.binding.loaderExpiry ? BoundTabMenuWithExpiry : BoundTabMenu;

  return <Menu {...props} binding={scope.binding} />;
};
