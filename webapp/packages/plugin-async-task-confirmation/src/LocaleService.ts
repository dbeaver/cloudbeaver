/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { localeContribution, type ILocaleProvider } from '@cloudbeaver/core-localization';

const loadLocale: ILocaleProvider = async locale => {
  switch (locale) {
    case 'ru':
      return (await import('./locales/ru.js')).default;
    case 'it':
      return (await import('./locales/it.js')).default;
    case 'zh':
      return (await import('./locales/zh.js')).default;
    case 'fr':
      return (await import('./locales/fr.js')).default;
    case 'vi':
      return (await import('./locales/vi.js')).default;
    default:
      return (await import('./locales/en.js')).default;
  }
};

export const registerLocale = localeContribution(loadLocale);
