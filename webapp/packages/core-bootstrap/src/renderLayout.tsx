/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { I18nProvider } from '@lingui/react';
import { Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { BodyLazy } from '@cloudbeaver/core-app';
import { DisplayError, ErrorBoundary, Loader, s } from '@cloudbeaver/core-blocks';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { App, AppContext, HideAppLoadingScreen, ServiceProvider, type Container } from '@cloudbeaver/core-di';

import styles from './renderLayout.module.css';
import { WidgetTranslationProvider } from './WidgetTranslationProvider.js';

interface IRender {
  initRoot(): Root;
  renderApp(container: Container<any> | null): void;
  renderError(container: Container<any> | null, exception?: any): void;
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
    renderApp(container: Container<any> | null) {
      const localization = container!.getUnsafe(LocalizationService);

      this.initRoot().render(
        <AppContext value={app}>
          <I18nProvider i18n={localization.i18n}>
            <WidgetTranslationProvider localization={localization}>
              <ErrorBoundary fallback={<HideAppLoadingScreen />} simple>
                <ServiceProvider container={container!}>
                  <ErrorBoundary fallback={<HideAppLoadingScreen />} root>
                    <Suspense fallback={<Loader className={s(styles, { loader: true })} />}>
                      <BodyLazy />
                      <HideAppLoadingScreen />
                    </Suspense>
                  </ErrorBoundary>
                </ServiceProvider>
              </ErrorBoundary>
            </WidgetTranslationProvider>
          </I18nProvider>
        </AppContext>,
      );
    },
    renderError(container: Container<any> | null, exception?: any) {
      if (exception) {
        console.error(exception);
      }

      this.initRoot().render(
        <AppContext value={app}>
          <ErrorBoundary fallback={<HideAppLoadingScreen />} simple>
            <ServiceProvider container={container!}>
              <DisplayError error={exception} root />
              <HideAppLoadingScreen />
            </ServiceProvider>
          </ErrorBoundary>
        </AppContext>,
      );
    },
  };
}
