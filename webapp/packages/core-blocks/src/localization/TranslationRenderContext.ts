/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext } from 'react';

import type { IServiceProvider } from '@cloudbeaver/core-di';
import type { LocalizationService } from '@cloudbeaver/core-localization';

export type TranslationRenderSource = Pick<LocalizationService, 'translate' | 'subscribeTranslation'>;
export type LanguageSelectionSource = Pick<LocalizationService, 'preferredLanguage' | 'supportedLanguages' | 'currentLanguage' | 'setLanguage'>;

export const TranslationRenderContext = createContext<{
  provider: IServiceProvider;
  source: TranslationRenderSource;
  languageSelection?: LanguageSelectionSource;
} | null>(null);
