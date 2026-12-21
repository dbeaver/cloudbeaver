/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { acquireBodyReaders, bindStandaloneViews } from '@cloudbeaver/core-app/module';
import { bindProductAuthentication, ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { bindClientActivityService } from '@cloudbeaver/core-client-activity/module';
import { bindProductConnections, ProductConnections } from '@cloudbeaver/core-connections/module';
import type { App, IServiceCollection } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { ApplicationDialogs, bindCommonDialogService } from '@cloudbeaver/core-dialogs/module';
import { ProductEvents, bindProductEvents, createProductEvents } from '@cloudbeaver/core-events/module';
import { LocaleRegistration } from '@cloudbeaver/core-localization';
import { ApplicationLocalization } from '@cloudbeaver/core-localization/module';
import { bindProductNavigation, ProductNavigation } from '@cloudbeaver/core-navigation-tree/module';
import { bindProductProjects, ProductProjects } from '@cloudbeaver/core-projects/module';
import { bindProductServer, ProductServer, bindProductSession, ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { BorrowedBrowserRouter, PopupWindows, ScreenRegistry, ScreenRouteEvents } from '@cloudbeaver/core-routing';
import { bindProductRouting, ProductRouting } from '@cloudbeaver/core-routing/module';
import { bindProductTransport, type ProductEnvironment, ProductTransport } from '@cloudbeaver/core-sdk/module';
import type { GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import type { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import { ThemeSettingsActivation, ThemeSettingsRegistrationInputs, themeSettingsRegistrationLayer } from '@cloudbeaver/core-theming';
import { ApplicationTheme, bindProductTheme, createProductTheme } from '@cloudbeaver/core-theming/module';
import { bindProductUI, ProductUI } from '@cloudbeaver/core-ui/module';
import type { IApplicationRenderBinding } from '../../renderLayout.js';
import { ProjectConnectionIdentityBootstrap } from '../compatibility/ProjectConnectionIdentityBootstrap.js';
import { ProductLifecycle } from './createProductApplicationLayer.js';

export class ProductIdentity extends Context.Service<ProductIdentity>()('cloudbeaver/ProductIdentity', {
  make: (ordered: boolean) =>
    Effect.gen(function* acquireIdentity() {
      const owner = yield* ProductLifecycle;
      const { sessionEvents, workspaceEvents, objectSettingsEvents, effects } = yield* ProductSession;
      const { auth, userResource } = yield* ProductAuthentication;
      const { projectEvents } = yield* ProductProjects;
      const { connectionResource, connectionStateEvents, connectionFolderEvents, datasourceEvents } = yield* ProductConnections;
      const { navTreeResource } = yield* ProductNavigation;
      const identity = new ProjectConnectionIdentityBootstrap(
        owner.application,
        {
          sessionEvents,
          projectEvents,
          connectionResource,
          connectionStateEvents,
          workspaceEvents,
          objectSettingsEvents,
          connectionFolderEvents,
          navTreeResource,
          auth,
          userResource,
        },
        datasourceEvents,
        ordered,
      );

      owner.bindExpiry(() => effects.detachExpiry());
      owner.bindIdentity(() => identity.retire());

      return identity;
    }),
}) {}

export class ProductShell extends Context.Service<ProductShell>()('cloudbeaver/ProductShell', {
  make: (registration?: ApplicationRegistration) =>
    Effect.gen(function* acquireShell() {
      const { application, registration: viewRegistration } = yield* ProductLifecycle;
      const { localization, expiry, settings } = yield* ProductSession;
      const { auth } = yield* ProductAuthentication;
      const { screens } = yield* ProductRouting;
      const theme = yield* Effect.acquireRelease(
        Effect.sync(() => createProductTheme(settings)),
        owner => Effect.sync(() => owner.theme.dispose()),
      );

      const events = yield* Effect.acquireRelease(
        Effect.sync(() => createProductEvents(settings)),
        owner => Effect.sync(() => owner.eventsSettings[Symbol.dispose]()),
      );

      yield* Effect.addFinalizer(() => Effect.sync(() => events.notifications.dispose()));
      yield* Effect.addFinalizer(() => Effect.sync(() => events.exceptions[Symbol.dispose]()));

      const { activity: clientActivity } = yield* ProductServer;
      const dialogs = yield* Effect.acquireRelease(
        Effect.sync(() => new CommonDialogService()),
        owner => Effect.sync(() => owner.dispose()),
      );

      const body = {
        theme: theme.theme,
        screens,
        clientActivity,
        dialogs,
        notifications: events.notifications,
        authentication: registration ? auth : undefined,
        menuExpiry: registration ? expiry : undefined,
      };

      function bind(): IApplicationRenderBinding {
        return {
          application,
          feedback: { application, notifications: events.notifications, dialogs },
          retry: () => {
            if (!application.isDisposed) {
              void Effect.runPromise(application.resetSession).catch(error => console.error(error));
            }
          },
          viewRegistration,
          translation: { application, source: localization, languageSelection: localization },
          styles: { application, theme: theme.theme },
          body: {
            application: registration ? application : undefined,
            bind: () => (application.isDisposed ? null : body),
          },
        };
      }

      return { bind, theme, events, dialogs };
    }),
}) {}

type ProductServices =
  | ProductTransport
  | ProductServer
  | ProductSession
  | ProductAuthentication
  | ProductProjects
  | ProductNavigation
  | ProductConnections
  | ProductRouting
  | ProductBrowserBinding
  | ProductIdentity
  | ProductShell;

export const productBindings = (
  app: App,
  ordered: boolean,
): Layer.Layer<ProductServices, never, ProductLifecycle | EffectRuntimeService | ProductEnvironment | GraphQLTransport> =>
  Layer.unwrap(
    Effect.gen(function* composeProduct() {
      const lifecycle = yield* ProductLifecycle;
      const registration = ordered ? lifecycle.registration : undefined;
      const browser =
        lifecycle.router &&
        new BorrowedBrowserRouter(
          lifecycle.router,
          registration &&
            (routing => Context.get(registration.acquire(ScreenRegistry.layer, Context.make(ScreenRouteEvents, routing)), ScreenRegistry)),
          registration && (() => Context.get(registration.acquire(PopupWindows.layer, Context.empty()), PopupWindows)),
        );

      const routing = Layer.effect(ProductRouting, ProductRouting.make(app, browser));
      const projects = Layer.effect(ProductProjects, ProductProjects.make);
      const services = Layer.merge(ProductServer.layer, ProductConnections.layer).pipe(
        Layer.provideMerge(ProductNavigation.layer),
        Layer.provideMerge(projects),
        Layer.provideMerge(ProductAuthentication.layer),
        Layer.provideMerge(ProductSession.layer),
        Layer.provideMerge(ProductTransport.layer),
      );

      return Layer.merge(
        Layer.effect(ProductIdentity, ProductIdentity.make(ordered)),
        Layer.effect(ProductShell, ProductShell.make(registration)),
      ).pipe(Layer.provideMerge(Layer.merge(services, routing)), Layer.provideMerge(Layer.succeed(ProductBrowserBinding, browser)));
    }),
  );

class ProductBrowserBinding extends Context.Service<ProductBrowserBinding, BorrowedBrowserRouter | undefined>()(
  'cloudbeaver/ProductBrowserBinding',
) {}

// Transient value descriptors lend the same instances to unmigrated plugins without transferring disposal to the provider.
export const bindLegacyPlugins = Effect.fn('bindLegacyPlugins')(function* bindPlugins(builder: IServiceCollection, ordered: boolean) {
  const { registration } = yield* ProductLifecycle;
  const browser = yield* ProductBrowserBinding;
  const shell = yield* ProductShell;

  if (ordered) {
    builder.addSingleton(ApplicationRegistration, registration);
    builder.addSingleton(ThemeSettingsActivation, {
      activate: inputs => {
        registration.acquire(themeSettingsRegistrationLayer, Context.make(ThemeSettingsRegistrationInputs, inputs));
      },
    });
  }

  if (browser) {
    builder.addSingleton(BorrowedBrowserRouter, browser);
  }

  bindProductTransport(builder, yield* ProductTransport);
  const session = yield* ProductSession;
  bindProductSession(builder, session);
  bindProductAuthentication(builder, yield* ProductAuthentication);
  bindProductProjects(builder, yield* ProductProjects);
  bindProductNavigation(builder, yield* ProductNavigation);
  bindProductConnections(builder, yield* ProductConnections);
  bindProductRouting(builder, yield* ProductRouting);
  bindProductTheme(builder, shell.theme);
  bindProductEvents(builder, shell.events);
  const server = yield* ProductServer;
  bindClientActivityService(builder, server.activity);
  bindProductServer(builder, server);
  bindCommonDialogService(builder, shell.dialogs);

  const locales = registration.acquire(Layer.effect(LocaleRegistration, LocaleRegistration.make(session.localization)), Context.empty());

  const services = Context.merge(yield* Effect.context<ProductServices>(), locales);

  if (ordered) {
    const presentation = registration.acquire(
      ProductUI.layer({ registration, localization: session.localization, dialogs: shell.dialogs, notifications: shell.events.notifications }),
      Context.make(ProductRouting, yield* ProductRouting),
    );

    bindProductUI(builder, Context.get(presentation, ProductUI));

    const applicationServices = Context.merge(services, presentation).pipe(
      Context.add(ApplicationRegistration.context, registration),
      Context.add(ApplicationTheme, shell.theme.theme),
      Context.add(ApplicationLocalization, session.localization),
      Context.add(ProductEvents, shell.events),
      Context.add(ApplicationDialogs, shell.dialogs),
    );

    const readers = acquireBodyReaders(applicationServices);

    return {
      owner: yield* ProductLifecycle,
      identity: yield* ProductIdentity,
      bind: () => {
        const binding = shell.bind();

        return { ...binding, body: { ...binding.body, ...readers } };
      },
      services: applicationServices,
    };
  }

  const menuReader = bindStandaloneViews(builder, registration);

  return {
    owner: yield* ProductLifecycle,
    identity: yield* ProductIdentity,
    bind: () => {
      const binding = shell.bind();
      return { ...binding, body: { ...binding.body, menuReader } };
    },
    services,
  };
});
