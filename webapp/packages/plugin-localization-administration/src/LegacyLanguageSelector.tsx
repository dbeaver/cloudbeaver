/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback } from 'react';

import { useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';

import { LANGUAGE_SELECTOR_TITLE, LanguageSelectorView } from './LanguageSelectorView.js';

export function LegacyLanguageSelector(): React.JSX.Element {
  const localizationService = useService(LocalizationService);
  const translate = useTranslate();
  const readTitle = useCallback(() => translate(LANGUAGE_SELECTOR_TITLE), [translate]);

  return <LanguageSelectorView localizationService={localizationService} readTitle={readTitle} />;
}
