/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, useContext, type ContextType } from 'react';

import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { LocalizationService } from '@cloudbeaver/core-localization';

export type TranslationRenderSource = Pick<LocalizationService, 'translate' | 'subscribeTranslation'>;
export type LanguageSelectionSource = Pick<LocalizationService, 'preferredLanguage' | 'supportedLanguages' | 'currentLanguage' | 'setLanguage'>;

export const TranslationRenderContext = createContext<{
  readonly application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>;
  readonly source: TranslationRenderSource & Pick<LocalizationService, 'getTranslationRevision'>;
  readonly languageSelection: LanguageSelectionSource;
} | null>(null);

export function useTranslationBinding(): ContextType<typeof TranslationRenderContext> {
  const binding = useContext(TranslationRenderContext);
  const application = useEffectApplicationSessionOwner();

  return binding?.application === application ? binding : null;
}
