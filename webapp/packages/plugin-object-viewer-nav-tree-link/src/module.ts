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
import { Actions, KeyBindings, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { ConnectionSchemaSelection, connectionSchemaSelectionLayer } from '@cloudbeaver/plugin-datasource-context-switch/module';
import { NavigationTreeView } from '@cloudbeaver/plugin-navigation-tree';
import { navigationTreeViewLayer } from '@cloudbeaver/plugin-navigation-tree/module';

import { ObjectViewerNavTreeLinkMenuService } from './ObjectViewerNavTreeLinkMenuService.js';
import { LocaleService } from './LocaleService.js';

class ObjectViewerTreeLinkStartup extends Context.Service<
  ObjectViewerTreeLinkStartup,
  { readonly locale: LocaleService; readonly link: Effect.Effect<ObjectViewerNavTreeLinkMenuService> }
>()('@cloudbeaver/plugin-object-viewer-nav-tree-link/ObjectViewerTreeLinkStartup') {
  static readonly layer = Layer.effect(
    ObjectViewerTreeLinkStartup,
    Effect.gen(function* makeObjectViewerTreeLinkStartup() {
      const localization = yield* Localization;
      const actions = yield* Actions;
      const bindings = yield* KeyBindings;
      const view = yield* NavigationTreeView;
      const selection = yield* ConnectionSchemaSelection;
      const menus = yield* Menus;

      return ObjectViewerTreeLinkStartup.of({
        locale: new LocaleService(localization),
        link: yield* Effect.cached(Effect.gen(function* makeObjectViewerTreeLink() {
          const tree = yield* view;
          const schema = yield* selection;
          return new ObjectViewerNavTreeLinkMenuService(actions, bindings, tree, schema, menus);
        })),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-object-viewer-nav-tree-link',
  effectLayer: ObjectViewerTreeLinkStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(Localization.layer, actionsAndMenusLayer, navigationTreeViewLayer, connectionSchemaSelectionLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ObjectViewerTreeLinkStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ObjectViewerTreeLinkStartup).link), App));
  },
});
