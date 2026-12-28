/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export interface IResourceManagerPanelType {
  readonly id: string;
  readonly legacyPanelKey?: string;
  isEnabled(): boolean;
  isOpenByDefault?(): boolean;
  getSide?(): 'left' | 'right';
}
