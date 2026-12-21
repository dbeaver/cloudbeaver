/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { MenuSubMenuItem } from '@cloudbeaver/core-view';

import { MENU_RESOURCE } from './MENU_RESOURCE.js';

export class ResourceSubMenuItem extends MenuSubMenuItem {
  constructor(
    name: string,
    readonly invalidate: () => void,
  ) {
    super({ menu: MENU_RESOURCE, label: name });
    Object.assign(this, { id: name });
  }
}
