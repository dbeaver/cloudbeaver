/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { BoundSubMenuElement, type ISubMenuElementProps, SubMenuElement } from './SubMenuElement.js';

export const ShellSubMenuElement: React.FC<ISubMenuElementProps> = function ShellSubMenuElement({ directMenuComponent, ...props }) {
  const provider = useCurrentServiceProvider();
  const binding = props.menuData.binding;

  if (!binding || binding.provider !== provider) {
    return <SubMenuElement {...props} />;
  }

  return <BoundSubMenuElement {...props} binding={binding} directMenuComponent={binding.loaderExpiry ? directMenuComponent : undefined} />;
};
