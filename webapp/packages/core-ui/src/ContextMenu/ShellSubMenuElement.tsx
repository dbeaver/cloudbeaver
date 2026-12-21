/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { type ISubMenuElementProps, SubMenuElement } from './SubMenuElement.js';

export const ShellSubMenuElement: React.FC<ISubMenuElementProps> = function ShellSubMenuElement({ directMenuComponent, ...props }) {
  const application = useEffectApplicationSessionOwner();
  const binding = props.menuData.binding;

  if (binding.application !== application) {
    return null;
  }

  return <SubMenuElement {...props} directMenuComponent={binding.loaderExpiry ? directMenuComponent : undefined} />;
};
