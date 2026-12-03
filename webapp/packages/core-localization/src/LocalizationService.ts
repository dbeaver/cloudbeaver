/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { i18n, setupI18n, type I18n, type Messages } from '@lingui/core';
import { computed, type IReactionDisposer, makeObservable, observable, reaction, runInAction } from 'mobx';

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';

import { DEFAULT_LOCALE } from './DEFAULT_LOCALE.js';
import type { ILocale } from './ILocale.js';
import type { ILocaleProvider } from './ILocaleProvider.js';
import type { TLocalizationToken } from './TLocalizationToken.js';

@injectable()
export class LocalizationService extends Bootstrap {
  get currentLanguage(): string {
    const lang = this.language;

    if (lang !== null && this.isLanguageSupported(lang)) {
      return lang;
    }

    if (this.isLanguageSupported(DEFAULT_LOCALE.isoCode)) {
      return DEFAULT_LOCALE.isoCode;
    }

    const firstLanguage = this.supportedLanguages[0];

    if (!firstLanguage) {
      //@TODO do not throw error in getter
      throw new Error('No language is available');
    }

    return firstLanguage.isoCode;
  }

  supportedLanguages: ILocale[];

  readonly onChange: IExecutor<string>;
  private language: string | null;
  private runtime = setupI18n();
  private loadCatalog: (locale: string) => Promise<Messages>;

  get i18n(): I18n {
    return this.runtime;
  }

  useProductCatalog(loader: (locale: string) => Promise<Messages>): void {
    // Unbound Lingui core macros use its default runtime. Bind it only for the running product.
    this.runtime = i18n;
    this.loadCatalog = loader;
  }

  private readonly catalogs = new Map<string, Promise<{ messages: Messages; overrides: Map<string, string> }>>();
  private englishProviders?: Promise<Map<string, string>>;
  private overrides = new Map<string, string>();
  private requested = 0;
  private started = false;
  private readonly localeProviders: ILocaleProvider[];
  private reactionDisposer: IReactionDisposer | null;

  constructor(loadCatalog: (locale: string) => Promise<Messages> = () => Promise.resolve({})) {
    super();
    this.loadCatalog = loadCatalog;

    this.supportedLanguages = [DEFAULT_LOCALE];
    this.language = null;
    this.reactionDisposer = null;
    this.onChange = new Executor();
    this.localeProviders = [];

    makeObservable<LocalizationService, 'overrides' | 'supportedLanguages' | 'language'>(this, {
      preferredLanguage: computed,
      language: observable,
      supportedLanguages: observable,
      overrides: observable.ref,
    });
  }

  isLanguageSupported(lang: string): boolean {
    return this.supportedLanguages.some(language => language.isoCode === lang);
  }

  get preferredLanguage(): string {
    if (typeof navigator === 'undefined') {
      return this.currentLanguage;
    }

    // The request's Accept-Language header is not exposed to browser JavaScript.
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language];

    for (const language of languages) {
      const parts = language.toLowerCase().replaceAll('_', '-').split('-');

      while (parts.length > 0) {
        const code = parts.join('-');
        const supported = this.supportedLanguages.find(locale => locale.isoCode.toLowerCase().replaceAll('_', '-') === code);

        if (supported) {
          return supported.isoCode;
        }

        parts.pop();
      }
    }

    return this.currentLanguage;
  }

  addProvider(provider: ILocaleProvider): void {
    this.localeProviders.push(provider);
  }

  setSupportedLanguages(locales: ILocale[]): void {
    this.supportedLanguages = locales;

    if (this.supportedLanguages.length === 0) {
      this.supportedLanguages = [DEFAULT_LOCALE];
    }
  }

  setLanguage(lang: string): void {
    if (!this.started || !this.isLanguageSupported(lang)) {
      this.language = lang;
      return;
    }

    void this.activate(lang).catch(console.error);
  }

  readonly translate = <T extends TLocalizationToken | undefined>(token: T, fallback?: T, args: Record<string | number, any> = {}): T => {
    if (token === undefined) {
      return undefined as T;
    }

    const override = this.overrides.get(token);

    if (override !== undefined) {
      const formatted = Object.entries(args).reduce((text, [key, value]) => text.replace(`{arg:${key}}`, value), override);
      return formatted.replace(/{alias:(\w+)}/g, (_, id: string) => this.translate(id)) as T;
    }

    if (Object.hasOwn(this.i18n.messages, token)) {
      const message = this.i18n.messages[token];

      if (Array.isArray(message)) {
        for (const part of message) {
          if (Array.isArray(part) && part.length === 1 && !Object.hasOwn(args, part[0])) {
            args = { ...args, [part[0]]: `{arg:${part[0]}}` };
          }
        }
      }

      return this.i18n._(token, args) as T;
    }

    if (fallback !== undefined) {
      return this.translate(fallback);
    }

    return token;
  };

  override register(): void {
    this.setSupportedLanguages([
      {
        isoCode: 'en',
        name: 'English',
        nativeName: 'English',
      },
      {
        isoCode: 'ru',
        name: 'Russian',
        nativeName: 'Русский',
      },
      {
        isoCode: 'it',
        name: 'Italian',
        nativeName: 'Italiano',
      },
      {
        isoCode: 'zh',
        name: 'Chinese',
        nativeName: '中文',
      },
      {
        isoCode: 'fr',
        name: 'French',
        nativeName: 'Français',
      },
      {
        isoCode: 'vi',
        name: 'Vietnamese',
        nativeName: 'Tiếng Việt',
      },
    ]);
  }

  override async load(): Promise<void> {
    this.started = true;
    this.reactionDisposer = reaction(
      () => this.currentLanguage,
      language => {
        if (language !== this.i18n.locale) {
          void this.activate(language).catch(console.error);
        }
      },
    );

    await this.activate(this.currentLanguage);
  }

  override dispose(): void {
    this.requested++;
    this.started = false;
    this.catalogs.clear();
    this.englishProviders = undefined;

    if (this.reactionDisposer) {
      this.reactionDisposer();
    }
  }

  async changeLocale(key: string): Promise<void> {
    const prevLocale = this.currentLanguage;

    if (!this.isLanguageSupported(key)) {
      throw new Error(`Language '${key}' is not supported`);
    }

    if (!(await this.activate(key)) || prevLocale === key) {
      return;
    }

    try {
      await this.onChange.execute(key);
    } catch (error) {
      if (this.currentLanguage === key) {
        await this.activate(prevLocale);
      }

      throw error;
    }
  }

  private async activate(language: string): Promise<boolean> {
    const request = ++this.requested;
    let catalog = this.catalogs.get(language);

    if (!catalog) {
      catalog = this.readCatalog(language).catch(error => {
        this.catalogs.delete(language);
        throw error;
      });

      this.catalogs.set(language, catalog);
    }

    const { messages, overrides } = await catalog;

    if (request !== this.requested) {
      return false;
    }

    runInAction(() => {
      this.i18n.loadAndActivate({ locale: language, locales: language === 'tw' ? 'zh-TW' : language.replace('_', '-'), messages });
      this.overrides = overrides;
      this.language = language;
    });

    return true;
  }

  private async readCatalog(language: string) {
    const english = (this.englishProviders ??= this.readProviders(DEFAULT_LOCALE.isoCode).catch(error => {
      this.englishProviders = undefined;
      throw error;
    }));

    const [messages, defaults, overrides] = await Promise.all([
      this.loadCatalog(language),
      english,
      language === DEFAULT_LOCALE.isoCode ? english : this.readProviders(language),
    ]);

    for (const [key, value] of defaults) {
      if (!overrides.has(key) && !Object.hasOwn(messages, key)) {
        overrides.set(key, value);
      }
    }

    return { messages, overrides };
  }

  private async readProviders(language: string): Promise<Map<string, string>> {
    const overrides = new Map<string, string>();

    for (const provider of this.localeProviders) {
      for (const [key, value] of await provider(language)) {
        overrides.set(key!, value!);
      }
    }

    return overrides;
  }
}
