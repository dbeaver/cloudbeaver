/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { BodyLazy } from '@cloudbeaver/core-app';
import { DisplayError, ErrorBoundary, Loader, s } from '@cloudbeaver/core-blocks';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { App, AppContext, HideAppLoadingScreen, IServiceProvider, ServiceProvider } from '@cloudbeaver/core-di';
import { AppQueryClient } from '@cloudbeaver/core-root';

import styles from './renderLayout.module.css';
import { WidgetTranslationProvider } from './WidgetTranslationProvider.js';

interface IRender {
  initRoot(): Root;
  renderApp(serviceProvider: IServiceProvider | null): void;
  renderError(serviceProvider: IServiceProvider | null, exception?: any): void;
  unmount(): void;
}

export function renderLayout(app: App): IRender {
  let root: Root | undefined;

  return {
    initRoot(): Root {
      this.unmount();
      let container = document.body.querySelector<HTMLDivElement>('div#root');

      if (!container) {
        container = document.createElement('div');
        container.id = 'root';

        document.body.prepend(container);
      }

      root = createRoot(container);

      return root;
    },
    unmount() {
      if (root) {
        root.unmount();
        root = undefined;
      }
    },
    renderApp(serviceProvider: IServiceProvider | null) {
      const localization = serviceProvider!.getService(LocalizationService);
      const { client } = serviceProvider!.getService(AppQueryClient);

      this.initRoot().render(
        <AppContext value={app}>
          <I18nProvider i18n={localization.i18n}>
            <WidgetTranslationProvider localization={localization}>
              <ErrorBoundary fallback={<HideAppLoadingScreen />} simple>
                <ServiceProvider provider={serviceProvider!}>
                  <QueryClientProvider client={client}>
                    <ErrorBoundary fallback={<HideAppLoadingScreen />} root>
                      <Suspense fallback={<Loader className={s(styles, { loader: true })} />}>
                        <BodyLazy />
                        <HideAppLoadingScreen />
                      </Suspense>
                    </ErrorBoundary>
                  </QueryClientProvider>
                </ServiceProvider>
              </ErrorBoundary>
            </WidgetTranslationProvider>
          </I18nProvider>
        </AppContext>,
      );
    },
    renderError(serviceProvider: IServiceProvider | null, exception?: any) {
      if (exception) {
        console.error(exception);
      }

      this.initRoot().render(
        <AppContext value={app}>
          <ErrorBoundary fallback={<HideAppLoadingScreen />} simple>
            <ServiceProvider provider={serviceProvider!}>
              <DisplayError error={exception} root />
              <HideAppLoadingScreen />
            </ServiceProvider>
          </ErrorBoundary>
        </AppContext>,
      );
    },
  };
}
