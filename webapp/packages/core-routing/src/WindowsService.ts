/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context } from 'effect';

import { injectable } from '@cloudbeaver/core-di';
import type { IWindowOptions } from '@cloudbeaver/core-utils';

import { PopupWindows } from './PopupWindows.js';

@injectable()
export class WindowsService {
  constructor(private readonly windows: Context.Service.Shape<typeof PopupWindows> = PopupWindows.unscoped()) {}

  open(id: string, options: IWindowOptions, onClose?: () => void): Window | null {
    return this.windows.open(id, options, onClose);
  }

  close(window: Window): void {
    this.windows.close(window);
  }

  waitWindowsClose(window: Window): Promise<void> {
    return this.windows.waitWindowsClose(window);
  }
}
