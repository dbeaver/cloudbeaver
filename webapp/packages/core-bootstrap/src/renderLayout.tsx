/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ComponentProps, Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { bindApplicationViews, BoundBodyLazy } from '@cloudbeaver/core-app';
import {
  DisplayError,
  ErrorBoundary,
  ExceptionMessage,
  Loader,
  SessionFeedbackContext,
  StyleThemeContext,
  s,
  TranslationRenderContext,
} from '@cloudbeaver/core-blocks';
import { App, AppContext, HideAppLoadingScreen, IServiceProvider, ServiceProvider } from '@cloudbeaver/core-di';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import { EffectRuntimeProvider } from '@cloudbeaver/core-root/Effect/react/EffectRuntimeProvider.js';
import type { Context } from 'effect';

import styles from './renderLayout.module.css';
import { TranslateContext } from '@dbeaver/react-translate';

export interface IApplicationRenderBinding {
  readonly application: Context.Service.Shape<typeof EffectRuntimeService>;
  readonly feedback: NonNullable<React.ContextType<typeof SessionFeedbackContext>>;
  readonly retry: () => void;
  readonly translation: NonNullable<React.ContextType<typeof TranslationRenderContext>>;
  readonly styles: NonNullable<React.ContextType<typeof StyleThemeContext>>;
  readonly viewRegistration: ApplicationRegistration;
  readonly body: ComponentProps<typeof BoundBodyLazy>;
}

interface IRender {
  initRoot(): Root;
  renderApp(serviceProvider: IServiceProvider, binding: IApplicationRenderBinding): void;
  renderError(exception?: Error): void;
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
    renderApp(serviceProvider, binding) {
      const views = bindApplicationViews(binding.viewRegistration);
      const body = <BoundBodyLazy {...binding.body} />;

      this.initRoot().render(
        <AppContext value={app}>
          <TranslateContext.Provider
            value={{
              translate: binding.translation.source.translate,
            }}
          >
            <ErrorBoundary fallback={<HideAppLoadingScreen />} simple>
              <ServiceProvider provider={serviceProvider}>
                <SessionFeedbackContext.Provider value={binding.feedback}>
                  <TranslationRenderContext.Provider value={binding.translation}>
                    <StyleThemeContext.Provider value={binding.styles}>
                      <EffectRuntimeProvider
                        application={binding.application}
                        fallback={<Loader className={s(styles, { loader: true })} />}
                        errorSlot={error => (
                          <ExceptionMessage exception={error instanceof Error ? error : new Error(String(error))} onRetry={binding.retry} />
                        )}
                      >
                        <ErrorBoundary fallback={<HideAppLoadingScreen />} root>
                          <Suspense fallback={<Loader className={s(styles, { loader: true })} />}>
                            <views.Provider value={views.value}>{body}</views.Provider>
                            <HideAppLoadingScreen />
                          </Suspense>
                        </ErrorBoundary>
                      </EffectRuntimeProvider>
                    </StyleThemeContext.Provider>
                  </TranslationRenderContext.Provider>
                </SessionFeedbackContext.Provider>
              </ServiceProvider>
            </ErrorBoundary>
          </TranslateContext.Provider>
        </AppContext>,
      );
    },
    renderError(exception?: Error) {
      if (exception) {
        console.error(exception);
      }

      this.initRoot().render(
        <AppContext value={app}>
          <ErrorBoundary fallback={<HideAppLoadingScreen />} simple>
            <DisplayError error={exception} root />
            <HideAppLoadingScreen />
          </ErrorBoundary>
        </AppContext>,
      );
    },
  };
}
