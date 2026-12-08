/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';
import { createElement, Fragment, Suspense, useContext, useEffect, useRef, useState } from 'react';

import { type ILoadableState, uuid } from '@cloudbeaver/core-utils';

import { Button } from '../Button.js';
import { ErrorBoundary } from '../ErrorBoundary.js';
import { ExceptionMessage } from '../ExceptionMessage.js';
import { Translate } from '../localization/Translate.js';
import { s } from '../s.js';
import { useS } from '../useS.js';
import styles from './Loader.module.css';
import { type ILoaderContext, LoaderContext } from './LoaderContext.js';
import { Spinner } from '@dbeaver/ui-kit';

import { useStateDelay } from '../useStateDelay.js';

type LoaderState =
  | ILoadableState
  | {
      loading: boolean;
    };

interface Props {
  /** if false, nothing will be rendered, by default true */
  loading?: boolean;
  inlineException?: boolean;
  /** disable cancel button */
  cancelDisabled?: boolean;
  message?: string;
  /** hides message */
  hideMessage?: boolean;
  /** hides error message */
  hideException?: boolean;
  /** render loader as overlay with white spinner */
  overlay?: boolean;
  /** render loader as suspense */
  suspense?: boolean;
  /** loader with white spinner */
  secondary?: boolean;
  /** smallest spinner icon and hide loading message */
  small?: boolean;
  inline?: boolean;
  loader?: boolean;
  className?: string;
  fullSize?: boolean;
  state?: LoaderState | LoaderState[];
  children?: (() => React.ReactNode) | React.ReactNode;
  onCancel?: () => void;
}

export const Loader = observer<Props>(function Loader({
  cancelDisabled,
  overlay,
  suspense,
  message,
  hideException,
  secondary,
  small,
  hideMessage = small,
  inline,
  fullSize,
  className,
  loader,
  loading,
  inlineException,
  state,
  children,
  onCancel,
}): React.JSX.Element | null {
  const context = useContext(LoaderContext);
  const [loaderId] = useState(() => uuid());
  const [contextState] = useState<ILoaderContext>(() => ({ state: observable(new Set<string>()) }));
  const loaderRef = useRef<HTMLDivElement>(null);

  let exception: Error | null = null;
  let reload: (() => void) | undefined;

  const loadingUndefined = loading === undefined;

  if (loadingUndefined) {
    loading = true;
  }

  let loaded = !loading;

  if (state) {
    state = Array.isArray(state) ? state : [state];

    for (let i = 0; i < state.length; i++) {
      const element = state[i]!;

      if ('isLoaded' in element && 'isLoading' in element) {
        if (i === 0 && loadingUndefined) {
          loaded = element.isLoaded();
          loading = element.isLoading();
        } else {
          loaded &&= element.isLoaded();
          loading ||= element.isLoading();
        }

        if (loading) {
          if (element.cancel) {
            const cancelCopy = onCancel;
            onCancel = () => {
              cancelCopy?.();
              element.cancel?.();
            };
          }

          if (element.isCancelled) {
            if (i == 0 && cancelDisabled === undefined) {
              cancelDisabled = element.isCancelled();
            } else {
              cancelDisabled ||= element.isCancelled();
            }
          }
        }
      } else {
        if (i === 0 && loadingUndefined) {
          loading = element.loading;
          loaded = !loading;
        } else {
          loading ||= element.loading;
          loaded &&= !loading;
        }
      }

      if ('exception' in element && element.exception) {
        if (Array.isArray(element.exception)) {
          const error = element.exception.find(Boolean);

          if (!error) {
            continue;
          }

          exception = error;
        } else {
          exception = element.exception;
        }

        if ('reload' in element) {
          const reloadLink = element.reload;
          const reloadCopy = reload;
          reload = () => {
            reloadCopy?.();
            reloadLink?.();
          };
        }
      }
    }
  }

  if (suspense) {
    loading = false;
  }

  const style = useS(styles);

  const debouncedLoading = useStateDelay(loading, loading === true ? 500 : 0);

  const refLoaderDisplayed = { state: false };

  useEffect(() => {
    if (context) {
      if (refLoaderDisplayed.state) {
        context.state.add(loaderId);
      } else {
        context.state.delete(loaderId);
      }
    }
  });

  useEffect(
    () => () => {
      if (context) {
        context.state.delete(loaderId);
      }
    },
    [],
  );

  useEffect(() => {
    if (loaderRef.current) {
      loaderRef.current.classList.add('animate');
    }
  });

  function renderWrappedChildren() {
    return createElement(
      LoaderContext.Provider,
      { value: contextState },
      createElement(
        ErrorBoundary,
        { icon: small, inline, remount: true },
        createElement(
          Suspense,
          {
            fallback: createElement(Loader, {
              message,
              hideMessage,
              hideException,
              secondary,
              small,
              inline,
              fullSize,
              overlay,
              className,
              inlineException,
            }),
          },
          typeof children === 'function' ? children() : children,
        ),
      ),
    );
  }

  if (suspense) {
    return renderWrappedChildren();
  }

  if (exception && !debouncedLoading) {
    if (hideException) {
      return null;
    }

    return createElement(ExceptionMessage, { exception, inline: inline || inlineException, className, onRetry: reload });
  }

  if (children && (!loader || !debouncedLoading) && !overlay) {
    if (loaded) {
      return renderWrappedChildren();
    }

    if (!debouncedLoading) {
      return null;
    }
  }

  if ((!debouncedLoading && overlay) || !loading) {
    if (overlay) {
      return renderWrappedChildren();
    }

    return null;
  }

  refLoaderDisplayed.state = true;

  return createElement(
    LoaderContext.Provider,
    { value: contextState },
    createElement(
      Fragment,
      null,
      overlay && renderWrappedChildren(),
      createElement(
        'div',
        { ref: loaderRef, className: s(style, { loader: true, loaderOverlay: overlay, fullSize, inline }, className) },
        createElement(Spinner, { className: s(style, { spinner: true, spinnerSecondary: secondary || overlay }), size: small ? 'small' : 'medium' }),
        !hideMessage &&
          createElement('div', { className: s(style, { message: true }) }, createElement(Translate, { token: message || 'ui_processing_loading' })),
        onCancel &&
          createElement(
            'div',
            { className: s(style, { actions: true }) },
            createElement(
              Button,
              { type: 'button', disabled: cancelDisabled, onClick: onCancel },
              createElement(Translate, { token: 'ui_processing_cancel' }),
            ),
          ),
      ),
    ),
  );
});
