/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Exit, Scope } from 'effect';
import { expect, it } from 'vitest';

import { LocaleRegistration } from './localeContribution.js';
import { LocalizationService } from './LocalizationService.js';

it('preserves resolution-time providers, slot order, and one notification per published dictionary', async () => {
  const localization = new LocalizationService();
  localization.register();
  const notifications: string[] = [];
  const calls: string[] = [];
  localization.subscribeTranslation(() => notifications.push(localization.translate('shared')));
  const provider = (name: string) => (locale: string) => {
    calls.push(`${name}:${locale}`);
    return [['shared', `${name}:${locale}`]];
  };

  try {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* installLocales() {
          const contribute = yield* LocaleRegistration.make(localization);
          const first = contribute(provider('first'));
          const early = contribute(provider('early'), 'resolve');
          const last = contribute(provider('last'));
          first.register();
          early.register();
          last.register();
          last.register();
          expect(notifications).toEqual([]);
          yield* Effect.promise(() => localization.load());
          expect(calls).toEqual(['early:en', 'first:en', 'last:en']);
          expect(notifications).toEqual(['last:en']);
          yield* Effect.promise(() => localization.changeLocale('ru'));
          expect(notifications).toEqual(['last:en', 'last:en', 'last:ru']);
        }),
      ),
    );

    await localization.changeLocale('fr');
    expect(calls).toHaveLength(6);
    expect(localization.translate('shared')).toBe('last:en');
  } finally {
    localization.dispose();
  }
});

it('releases only the closing scope when two owners retain the same loader', async () => {
  const localization = new LocalizationService();
  localization.register();
  const calls: string[] = [];
  const load = (locale: string) => {
    calls.push(locale);
    return [];
  };

  const a = Scope.makeUnsafe('sequential');
  const b = Scope.makeUnsafe('sequential');

  try {
    for (const scope of [a, b]) {
      const contribute = Effect.runSync(LocaleRegistration.make(localization).pipe(Scope.provide(scope)));
      contribute(load).register();
    }

    Effect.runSync(Scope.close(a, Exit.void));
    await localization.changeLocale('ru');
    Effect.runSync(Scope.close(b, Exit.void));
    await localization.changeLocale('fr');
    expect(calls).toEqual(['ru']);
  } finally {
    Effect.runSync(Scope.close(a, Exit.void));
    Effect.runSync(Scope.close(b, Exit.void));
    localization.dispose();
  }
});
