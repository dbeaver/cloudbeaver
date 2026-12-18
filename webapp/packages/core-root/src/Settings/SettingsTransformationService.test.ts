/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { expect, it } from 'vitest';

import { ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { SettingsGroup } from '@cloudbeaver/core-settings';

import { SettingsTransformationService } from './SettingsTransformationService.js';

it('maps a setting to its group by full ID regardless of the localized category', () => {
  const service = new SettingsTransformationService();
  const group = new SettingsGroup('Data Editor');
  const groups = new Map([['editor/data', group]]);

  const setting = service.mapSetting(groups, {
    id: 'import',
    displayName: 'Data import',
    groupId: 'editor/data',
    category: 'Редактор данных',
    required: false,
    allowCustomValue: true,
    features: [],
    length: ObjectPropertyLength.Long,
    order: 0,
  });

  expect(setting?.group).toBe(group);
});
