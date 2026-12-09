/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { makeObservable, observable } from 'mobx';

import { schema } from '@cloudbeaver/core-utils';

import { SettingsProvider } from './SettingsProvider.js';
import { CoreSettingsResolver, type SettingsResolverService } from './SettingsResolverService.js';
import { UserSettingsResolver, type UserSettingsResolverService } from './UserSettingsResolverService.js';
import { SettingsResolverSource } from './SettingsResolverSource.js';

export class SettingsProviderService {
  get schema(): schema.ZodObject {
    return this.mergedSchema;
  }
  get settingsResolver(): SettingsResolverSource {
    return this.resolver;
  }
  private mergedSchema: schema.ZodObject;
  private resolver: SettingsResolverSource;
  constructor(settingsResolverService: SettingsResolverService, userSettingsResolverService: UserSettingsResolverService) {
    this.mergedSchema = schema.object({});
    this.resolver = new SettingsResolverSource();

    this.resolver.add(settingsResolverService, userSettingsResolverService);

    makeObservable<this, 'mergedSchema'>(this, {
      mergedSchema: observable.ref,
    });
  }

  createSettings<TSchema extends schema.ZodObject = schema.ZodObject>(schema: TSchema): SettingsProvider<TSchema> {
    this.mergedSchema = this.mergedSchema.merge(schema);
    const settings = new SettingsProvider(this.resolver, schema);

    return settings;
  }
}

export class SettingsProviders extends Context.Service<SettingsProviders, SettingsProviderService>()('@cloudbeaver/core-settings/SettingsProviders') {
  static readonly layer = Layer.effect(
    SettingsProviders,
    Effect.gen(function* makeSettingsProviders() {
      const settings = yield* CoreSettingsResolver;
      const userSettings = yield* UserSettingsResolver;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new SettingsProviderService(settings, userSettings)),
        provider => Effect.sync(() => {
          settings.onChange.removeNext(provider.settingsResolver.onChange);
          userSettings.onChange.removeNext(provider.settingsResolver.onChange);
        }),
      );
    }),
  );
}
