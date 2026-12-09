/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';

import { LocaleService } from './LocaleService.js';

class CodeMirrorLocale extends Context.Service<CodeMirrorLocale, LocaleService>()('@cloudbeaver/plugin-codemirror6/CodeMirrorLocale') {
  static readonly layer = Layer.effect(CodeMirrorLocale, Effect.map(Localization, localization => new LocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-codemirror6',
  effectLayer: CodeMirrorLocale.layer.pipe(Layer.provide(Localization.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(CodeMirrorLocale), App));
  },
});
