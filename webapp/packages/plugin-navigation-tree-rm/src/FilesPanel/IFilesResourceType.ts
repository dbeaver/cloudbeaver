/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createService } from '@cloudbeaver/core-di';

export interface IFilesResourceType {
  readonly resourceTypeId: string;
  readonly disabled: boolean;
  readonly legacyPanelKey?: string;
  readonly isOpenByDefault?: boolean;
  readonly side?: 'left' | 'right';
}

export const IFilesResourceType = createService<IFilesResourceType>('IFilesResourceType');
