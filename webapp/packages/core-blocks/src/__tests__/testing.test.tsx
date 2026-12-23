/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { expect, test } from 'vitest';
import { useService } from '@cloudbeaver/core-di';
import { renderHookInApp, testModule } from '@cloudbeaver/core-di/testing';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { withDialogs, withLocalization } from './testing.js';

test('a shared fixture gives each render its own dialogs and translations', () => {
  const fixture = testModule(withDialogs(), withLocalization({ shortcuts_title: 'Keyboard shortcuts' }));

  function useFixtures() {
    return { dialogs: useService(CommonDialogService), locale: useService(LocalizationService) };
  }

  const first = renderHookInApp(useFixtures, fixture);
  const second = renderHookInApp(useFixtures, fixture);

  expect(first.result.current.dialogs).not.toBe(second.result.current.dialogs);
  expect(first.result.current.locale).not.toBe(second.result.current.locale);
  expect(first.result.current.locale.translate('shortcuts_title')).toBe('Keyboard shortcuts');
  expect(first.result.current.locale.translate('untranslated')).toBe('untranslated');
});
