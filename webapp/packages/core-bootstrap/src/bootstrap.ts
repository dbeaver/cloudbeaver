/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { configure } from 'mobx';

import { App, Bootstrap, type IModule, type IServiceProvider } from '@cloudbeaver/core-di';
import { AppAuthService, UserDataService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { ClientActivityService } from '@cloudbeaver/core-client-activity';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import {
  ConnectionFolderEventHandler,
  ConnectionInfoEventHandler,
  ConnectionInfoResource,
  ConnectionReadDemand,
  ConnectionStateEventHandler,
} from '@cloudbeaver/core-connections';
import { executionExceptionContext, SyncExecutor } from '@cloudbeaver/core-executor';
import { NotificationService } from '@cloudbeaver/core-events';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoEventHandler, ProjectsService } from '@cloudbeaver/core-projects';
import {
  ObjectSettingsEventHandler,
  SessionDataResource,
  SessionEventSource,
  SessionExpireService,
  WorkspaceConfigEventHandler,
} from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import { BorrowedBrowserRouter, BrowserRouterOwner, ScreenService } from '@cloudbeaver/core-routing';
import { EnvironmentService, GraphQLService } from '@cloudbeaver/core-sdk';
import { GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { ThemeService, ThemeSettingsActivation, ThemeSettingsRegistrationInputs, themeSettingsRegistrationLayer } from '@cloudbeaver/core-theming';
import { GlobalConstants } from '@cloudbeaver/core-utils';
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from 'effect';

import { ProjectConnectionIdentityBootstrap } from './Effect/compatibility/ProjectConnectionIdentityBootstrap.js';
import {
  createProductApplicationLayer,
  ProductBrowserRouter,
  ProductPreload,
  type ProductPreloadFactory,
} from './Effect/composition/createProductApplicationLayer.js';
import { createProductSessionInitializer } from './Effect/composition/createProductSessionInitializer.js';
import type { ProductSessionInitializerFactory } from './Effect/composition/ProductSessionInitializerFactory.js';
import type { IApplicationRenderBinding } from './renderLayout.js';

export async function bootstrap(
  modules: IModule[],
  initializeSession: ProductSessionInitializerFactory = createProductSessionInitializer,
  createPreload?: ProductPreloadFactory,
  options?: { readonly routing: 'native'; readonly orderedRegistrations?: 'native' },
): Promise<App> {
  configure({ enforceActions: 'never' });

  let renderBinding: (Pick<IApplicationRenderBinding, 'application' | 'retry'> & { readonly generation: symbol }) | undefined;
  const app = new App(modules, {
    orderedRegistrations: options?.orderedRegistrations,
    async configure(builder, own, signal) {
      const environment = new EnvironmentService();
      const createRouter =
        options?.routing === 'native' ? () => new BrowserRouterOwner(GlobalConstants.rootURI, () => void app.restart()) : undefined;

      const runtime = ManagedRuntime.make(createProductApplicationLayer(environment.gqlEndpoint, initializeSession, createPreload, createRouter));
      const registrationScope = options?.orderedRegistrations === 'native' ? Scope.makeUnsafe('sequential') : undefined;
      const generation = Symbol();
      let registrationsRetired = false;
      let closing: Promise<void> | undefined;
      const retireRenderBinding = () => {
        if (renderBinding?.generation === generation) {
          renderBinding = undefined;
        }
      };

      const close = () => {
        retireRenderBinding();
        return (closing ??= runtime.dispose());
      };

      let retireRouter: (() => void) | undefined;
      const shutdown: {
        application?: Context.Service.Shape<typeof EffectRuntimeService>;
        compatibility?: EffectCompatibilityBootstrap;
        identity?: ProjectConnectionIdentityBootstrap;
      } = {};

      own(close, async () => {
        registrationsRetired = true;
        retireRenderBinding();
        shutdown.application?.retire();

        await Effect.runPromise(
          Effect.sync(() => retireRouter?.()).pipe(
            Effect.ensuring(Effect.sync(() => shutdown.compatibility?.detachExpiry())),
            Effect.ensuring(Effect.sync(() => shutdown.identity?.retire())),
            Effect.ensuring(shutdown.application?.drainRegistrations ?? Effect.void),
            Effect.ensuring(registrationScope ? Scope.close(registrationScope, Exit.void) : Effect.void),
          ),
        );
      });

      const { application, transport, preload, router } = await runtime.runPromise(
        Effect.all({ application: EffectRuntimeService, transport: GraphQLTransport, preload: ProductPreload, router: ProductBrowserRouter }),
        { signal },
      );

      shutdown.application = application;

      if (registrationScope) {
        const registration: ApplicationRegistration = {
          acquire: (layer, inputs) => {
            signal?.throwIfAborted();

            if (registrationsRetired) {
              throw new Error('Application registrations have retired');
            }

            return runtime.runSync(Layer.buildWithMemoMap(layer, runtime.memoMap, registrationScope).pipe(Effect.provideContext(inputs)));
          },
        };

        builder.addSingleton(ApplicationRegistration, registration);
        builder.addSingleton(ThemeSettingsActivation, {
          activate: inputs => {
            registration.acquire(themeSettingsRegistrationLayer, Context.make(ThemeSettingsRegistrationInputs, inputs));
          },
        });
      }

      renderBinding = {
        generation,
        application,
        retry: () => {
          if (renderBinding?.generation === generation) {
            void runtime.runPromise(application.resetSession).catch(error => console.error(error));
          }
        },
      };

      if (router) {
        retireRouter = () => router.retire();
        builder.addSingleton(BorrowedBrowserRouter, new BorrowedBrowserRouter(router));
      }

      builder.addSingleton(GraphQLService, new GraphQLService(environment, transport));

      builder.addSingleton(
        EffectCompatibilityBootstrap,
        provider =>
          (shutdown.compatibility = new EffectCompatibilityBootstrap(provider.getService(GraphQLService), provider.getService(SessionExpireService), {
            application,
          })),
      );

      const resolveIdentity = (provider: IServiceProvider) =>
        (shutdown.identity = new ProjectConnectionIdentityBootstrap(
          provider.getService(EffectCompatibilityBootstrap),
          {
            sessionEvents: provider.getService(SessionEventSource),
            projects: provider.getService(ProjectsService),
            projectEvents: provider.getService(ProjectInfoEventHandler),
            connectionResource: provider.getService(ConnectionInfoResource),
            connectionStateEvents: provider.getService(ConnectionStateEventHandler),
            workspaceEvents: provider.getService(WorkspaceConfigEventHandler),
            objectSettingsEvents: provider.getService(ObjectSettingsEventHandler),
            connectionFolderEvents: provider.getService(ConnectionFolderEventHandler),
            navTreeResource: provider.getService(NavTreeResource),
            auth: provider.getService(AppAuthService),
            userResource: provider.getService(UserInfoResource),
          },
          provider.getService(ConnectionReadDemand),
          provider.getService(ConnectionInfoEventHandler),
          registrationScope !== undefined,
        ));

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

      if (registrationScope) {
        return { preload: preloadSequence, bootstrapTail: resolveIdentity };
      }

      builder.addSingleton(Bootstrap, resolveIdentity);

      return preloadSequence;
    },
  });

  (window as any).internalRestartApp = () => app.restart();
  let exception: Error | null = null;

  try {
    await app.start();
  } catch (e: any) {
    exception = e;
  }

  const { renderLayout } = await import('./renderLayout.js');
  const render = renderLayout(app);
  const unmountExecutor = new SyncExecutor();
  const renderCurrentApplication = () => {
    const provider = app.getServiceProvider();

    if (provider && renderBinding) {
      const { generation } = renderBinding;
      const ordered = options?.orderedRegistrations === 'native';
      let body: ReturnType<IApplicationRenderBinding['body']['bind']> = null;
      const localization = provider.getService(LocalizationService);

      render.renderApp(provider, {
        ...renderBinding,
        translate: localization.translate,
        translationSource: ordered ? localization : undefined,
        languageSelection: ordered ? localization : undefined,
        body: {
          themeProvider: ordered ? provider : undefined,
          splitPreferences: ordered
            ? {
                bindActiveUser: () => provider.getService(UserInfoResource),
                bindUserData: () => provider.getService(UserDataService),
              }
            : undefined,
          bind: () => {
            if (renderBinding?.generation !== generation) {
              return null;
            }

            return (body ??= {
              theme: provider.getService(ThemeService),
              screens: provider.getService(ScreenService),
              sessionData: provider.getService(SessionDataResource),
              clientActivity: provider.getService(ClientActivityService),
              dialogs: provider.getService(CommonDialogService),
              notifications: provider.getService(NotificationService),
              authentication: ordered ? provider.getService(AppAuthService) : undefined,
              menuExpiry: ordered ? provider.getService(SessionExpireService) : undefined,
            });
          },
        },
      });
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
