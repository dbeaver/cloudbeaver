/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { configure } from 'mobx';

import { App, type IModule } from '@cloudbeaver/core-di';
import { executionExceptionContext, SyncExecutor } from '@cloudbeaver/core-executor';
import { BrowserRouterOwner } from '@cloudbeaver/core-routing';
import { GlobalConstants } from '@cloudbeaver/core-utils';
import { Effect, Layer, ManagedRuntime } from 'effect';
import { bindLegacyPlugins, type ProductShell, productBindings } from './Effect/composition/productBindings.js';
import { createProductApplicationLayer, type ProductPreloadFactory } from './Effect/composition/createProductApplicationLayer.js';
import { createProductSessionInitializer } from './Effect/composition/createProductSessionInitializer.js';
import type { ProductSessionInitializerFactory } from './Effect/composition/ProductSessionInitializerFactory.js';

export async function bootstrap(
  modules: IModule[],
  initializeSession: ProductSessionInitializerFactory = createProductSessionInitializer,
  createPreload?: ProductPreloadFactory,
  options?: { readonly routing: 'native'; readonly orderedRegistrations?: 'native' },
): Promise<App> {
  configure({ enforceActions: 'never' });

  let renderBinding: { readonly generation: symbol; readonly bind: ProductShell['Service']['bind'] } | undefined;
  const app: App = new App(modules, {
    orderedRegistrations: options?.orderedRegistrations,
    async configure(builder, own, signal) {
      const ordered = options?.orderedRegistrations === 'native';
      const createRouter =
        options?.routing === 'native' ? () => new BrowserRouterOwner(GlobalConstants.rootURI, () => void app.restart()) : undefined;

      const runtime = ManagedRuntime.make(
        productBindings(app, ordered).pipe(
          Layer.provideMerge(createProductApplicationLayer(undefined, initializeSession, createPreload, createRouter, signal)),
        ),
      );

      const generation = Symbol();
      const acquisition = runtime.runPromise(bindLegacyPlugins(builder, ordered), { signal });
      const retireRenderBinding = () => {
        if (renderBinding?.generation === generation) {
          renderBinding = undefined;
          render.unmount();
        }
      };

      own(
        () => {
          retireRenderBinding();
          return runtime.dispose();
        },
        async () => {
          retireRenderBinding();

          const lifecycle = await acquisition.catch(() => undefined);

          if (lifecycle) {
            await runtime.runPromise(lifecycle.owner.retire);
          }
        },
      );

      const { owner, identity, bind, services } = await acquisition;
      renderBinding = { generation, bind };
      const { preload } = owner;

      const preloadSequence = preload?.phases.map(phase => ({
        preloadId: phase.preloadId,
        register: (signal?: AbortSignal) =>
          runtime.runPromise(
            Effect.tryPromise(owned => Promise.resolve(phase.register?.(signal ?? owned))),
            { signal },
          ),
        load: (signal?: AbortSignal) =>
          runtime.runPromise(
            Effect.tryPromise(owned => Promise.resolve(phase.load?.(signal ?? owned))),
            { signal },
          ),
      }));

      return {
        preload: preloadSequence,
        bootstrapTail: () => identity,
        services,
        runPlugins: (plugins, phase, startup) => runtime.runPromise(owner.runPlugins(plugins, phase, startup)),
      };
    },
  });

  (window as any).internalRestartApp = () => app.restart();
  const { renderLayout } = await import('./renderLayout.js');
  const render = renderLayout(app);
  let exception: Error | null = null;

  try {
    await app.start();
  } catch (e: any) {
    exception = e;
  }

  const unmountExecutor = new SyncExecutor();
  const renderCurrentApplication = () => {
    const provider = app.getServiceProvider();

    if (provider && renderBinding) {
      render.renderApp(provider, renderBinding.bind());
    }
  };

  unmountExecutor.addHandler(() => render.unmount());
  app.onStart.before(unmountExecutor, undefined, data => data.preload);
  app.onStart.addHandler(({ preload }) => {
    if (!preload) {
      renderCurrentApplication();
    }
  });

  app.onStart.addPostHandler((_, context) => {
    const exception = context.getContext(executionExceptionContext);

    if (exception.exception) {
      render.renderError(exception.exception);
    }
  });

  if (exception) {
    render.renderError(exception);
  } else {
    renderCurrentApplication();
  }

  return app;
}
