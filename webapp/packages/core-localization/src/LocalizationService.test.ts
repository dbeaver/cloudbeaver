/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_LOCALE } from './DEFAULT_LOCALE.js';
import { type ILocale } from './ILocale.js';
import { LocalizationService } from './LocalizationService.js';

describe('LocalizationService', () => {
  let service: LocalizationService;

  beforeEach(() => {
    service = new LocalizationService();
  });

  afterEach(() => service.dispose());

  it('should initialize with default locale', () => {
    service.register();
    expect(service.currentLanguage).toBe(DEFAULT_LOCALE.isoCode);
    expect(service.supportedLanguages.length).toBeGreaterThan(0);
  });

  it('should set supported languages', () => {
    const locales: ILocale[] = [
      { isoCode: 'de', name: 'German', nativeName: 'Deutsch' },
      { isoCode: 'es', name: 'Spanish', nativeName: 'Español' },
    ];

    service.setSupportedLanguages(locales);
    expect(service.supportedLanguages.length).toBe(2);
  });

  it('should set default to first supported language', () => {
    const locales: ILocale[] = [
      { isoCode: 'de', name: 'German', nativeName: 'Deutsch' },
      { isoCode: 'es', name: 'Spanish', nativeName: 'Español' },
    ];

    service.setSupportedLanguages(locales);
    expect(service.currentLanguage).toBe('de');
  });

  it('should return default locale if the current language is not supported', () => {
    service.setLanguage('es');
    expect(service.currentLanguage).toBe(DEFAULT_LOCALE.isoCode);
  });

  it('should throw error if there are no supported languages', () => {
    service.supportedLanguages = [];
    expect(() => service.currentLanguage).toThrowError('No language is available');
  });

  it('should change the current language', async () => {
    service.register();
    await service.changeLocale('ru');
    expect(service.currentLanguage).toBe('ru');
  });

  it('should throw an error when changing to an unsupported language', async () => {
    await expect(service.changeLocale('jp')).rejects.toThrowError("Language 'jp' is not supported");
  });

  it('should translate a token with a fallback', async () => {
    const token = 'greeting';
    const fallback = 'Hello, World!';

    service = new LocalizationService(() => Promise.resolve({ [token]: ['Hello'] }));
    await service.load();

    const translation = service.translate(token, fallback);
    expect(translation).toBe('Hello');
  });

  it('should return fallback when translation is missing', () => {
    const token = 'nonexistent_token';
    const fallback = 'Fallback';

    const translation = service.translate(token, fallback);
    expect(translation).toBe(fallback);
  });

  it('should replace args in the translation string', async () => {
    const token = 'welcome_message';
    const translationString = 'Welcome, {arg:name}!';
    service.addProvider(() => [[token, translationString]]);
    await service.load();
    const translation = service.translate(token, undefined, { name: 'John' });
    expect(translation).toBe('Welcome, John!');
  });

  it('should replace multiple args in the translation string', async () => {
    const token = 'greeting_message';
    const translationString = 'Hello, {arg:firstName} {arg:lastName}!';
    service.addProvider(() => [[token, translationString]]);
    await service.load();
    const translation = service.translate(token, undefined, { firstName: 'John', lastName: 'Doe' });
    expect(translation).toBe('Hello, John Doe!');
  });

  it('loads the selected catalog, preserves missing arguments, and reuses loaded languages', async () => {
    const load = vi.fn((locale: string) => Promise.resolve({ label: [locale, ' ', ['count'] as [string]] }));
    service = new LocalizationService(load);
    service.register();
    service.setLanguage('ru');
    await service.load();
    expect(load.mock.calls).toEqual([['ru']]);
    expect(service.translate('label')).toBe('ru {arg:count}');
    await service.changeLocale('fr');
    await service.changeLocale('ru');
    expect(service.translate('label', undefined, { count: 2 })).toBe('ru 2');
    expect(load.mock.calls).toEqual([['ru'], ['fr']]);
  });

  it('keeps the most recently selected language when imports finish out of order', async () => {
    const slow = Promise.withResolvers<{ label: string[] }>();
    service = new LocalizationService(locale => (locale === 'ru' ? slow.promise : Promise.resolve({ label: [locale] })));
    service.register();
    const first = service.changeLocale('ru');
    await service.changeLocale('fr');
    slow.resolve({ label: ['ru'] });
    await first;
    expect(service.currentLanguage).toBe('fr');
    expect(service.translate('label')).toBe('fr');
  });

  it('falls back to English for runtime providers on a non-English first load', async () => {
    service.register();
    service.addProvider(locale => (locale === 'en' ? [['extra', 'English fallback']] : []));
    service.setLanguage('ru');
    await service.load();
    expect(service.translate('extra')).toBe('English fallback');
  });

  it('can retry a failed catalog import', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ label: ['Bonjour'] });

    service = new LocalizationService(load);
    service.register();
    await expect(service.changeLocale('fr')).rejects.toThrow('offline');
    expect(service.currentLanguage).toBe('en');
    await service.changeLocale('fr');
    expect(service.translate('label')).toBe('Bonjour');
  });

  it('should return true for supported language', () => {
    service.register();

    expect(service.isLanguageSupported('en')).toBe(true);
    expect(service.isLanguageSupported('ru')).toBe(true);
  });

  it('should return false for unsupported language', () => {
    service.register();

    expect(service.isLanguageSupported('n/a')).toBe(false);
  });
});
