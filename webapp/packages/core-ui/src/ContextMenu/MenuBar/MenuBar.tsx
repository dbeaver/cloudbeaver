/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import type { IMenuBarProps } from './IMenuBarProps.js';
import { BoundMenuBarContent, MenuBarContent } from './MenuBarContent.js';

export function MenuBar(props: IMenuBarProps): React.JSX.Element {
  const application = useEffectApplicationSessionOwner();
  const binding = props.menu.binding;

  return binding?.loaderExpiry && binding.application === application ? <BoundMenuBarContent {...props} /> : <MenuBarContent {...props} />;
}
