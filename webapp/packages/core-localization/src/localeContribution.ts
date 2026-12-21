/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, type IServiceProvider } from '@cloudbeaver/core-di';
import { Context, Effect, Scope } from 'effect';

import type { ILocaleProvider } from './ILocaleProvider.js';
import { LocalizationService } from './LocalizationService.js';

export class LocaleRegistration extends Context.Service<LocaleRegistration>()('cloudbeaver/LocaleRegistration', {
  make: (localization: LocalizationService) =>
    Effect.gen(function* acquireLocaleRegistration() {
      const scope = yield* Effect.scope;

      return (load: ILocaleProvider, phase: 'register' | 'resolve' = 'register') => {
        const acquire = Effect.acquireRelease(
          Effect.sync(() => localization.retainProvider(load)),
          release => Effect.sync(release),
        ).pipe(Scope.provide(scope), Effect.asVoid);

        let installed = false;
        const register = () => {
          if (!installed) {
            Effect.runSync(acquire);
            installed = true;
          }
        };

        if (phase === 'resolve') {
          register();
        }

        return { register, load() {} };
      };
    }),
}) {}

export class StandaloneLocale extends Bootstrap {
  private release?: () => void;

  constructor(
    private readonly localizationService: LocalizationService,
    private readonly loader: ILocaleProvider,
  ) {
    super();
  }

  override register(): void {
    this.release ??= this.localizationService.retainProvider(this.loader);
  }

  protected override dispose(): void {
    this.release?.();
    this.release = undefined;
  }
}

export function localeContribution(
  load: ILocaleProvider,
  phase: 'register' | 'resolve' = 'register',
): {
  (provider: IServiceProvider): Bootstrap;
  (services: Context.Context<never>): Pick<Bootstrap, 'register' | 'load'>;
} {
  function resolve(provider: IServiceProvider): Bootstrap;
  function resolve(services: Context.Context<never>): Pick<Bootstrap, 'register' | 'load'>;

  function resolve(source: IServiceProvider | Context.Context<never>): Pick<Bootstrap, 'register' | 'load'> {
    if (Context.isContext(source)) {
      return Context.getUnsafe(source, LocaleRegistration)(load, phase);
    }

    const contribution = new StandaloneLocale(source.getService(LocalizationService), load);

    if (phase === 'resolve') {
      contribution.register();
    }

    return contribution;
  }

  return resolve;
}
