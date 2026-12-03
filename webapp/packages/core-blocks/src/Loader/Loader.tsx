/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';
import { Suspense, useContext, useEffect, useRef, useState } from 'react';

import { type ILoadableState, uuid } from '@cloudbeaver/core-utils';

import { Button } from '../Button.js';
import { ErrorBoundary } from '../ErrorBoundary.js';
import { ExceptionMessage } from '../ExceptionMessage.js';
import { Translate } from '../localization/Translate.js';
import { s } from '../s.js';
import { useS } from '../useS.js';
import styles from './Loader.module.css';
import { type ILoaderContext, LoaderContext } from './LoaderContext.js';
import { LoaderFallbackContext } from './LoaderFallbackContext.js';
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
  fallback?: React.ReactNode;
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
  fallback,
  children,
  onCancel,
}) {
  const context = useContext(LoaderContext);
  const fallbackContext = useContext(LoaderFallbackContext);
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
    const contextualFallback = !overlay && !message && !onCancel ? fallbackContext?.[inline || small ? 'inline' : 'block'] : undefined;
    const suspenseFallback = fallback === undefined ? contextualFallback : fallback;

    return (
      <LoaderContext.Provider value={contextState}>
        <ErrorBoundary icon={small} inline={inline} remount>
          <Suspense
            fallback={
              suspenseFallback === undefined ? (
                <Loader
                  message={message}
                  hideMessage={hideMessage}
                  hideException={hideException}
                  secondary={secondary}
                  small={small}
                  inline={inline}
                  fullSize={fullSize}
                  overlay={overlay}
                  className={className}
                  inlineException={inlineException}
                />
              ) : (
                suspenseFallback
              )
            }
          >
            {typeof children === 'function' ? children() : children}
          </Suspense>
        </ErrorBoundary>
      </LoaderContext.Provider>
    );
  }

  if (suspense) {
    return renderWrappedChildren();
  }

  if (exception && !debouncedLoading) {
    if (hideException) {
      return null;
    }

    return <ExceptionMessage exception={exception} inline={inline || inlineException} className={className} onRetry={reload} />;
  }

  if (children && (!loader || !debouncedLoading) && !overlay) {
    if (loaded) {
      return renderWrappedChildren();
    }

    if (!debouncedLoading && fallback === undefined) {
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

  if (fallback !== undefined && !overlay) {
    return <LoaderContext.Provider value={contextState}>{fallback}</LoaderContext.Provider>;
  }

  return (
    <LoaderContext.Provider value={contextState}>
      <>
        {overlay && renderWrappedChildren()}
        <div ref={loaderRef} className={s(style, { loader: true, loaderOverlay: overlay, fullSize, inline }, className)}>
          <Spinner className={s(style, { spinner: true, spinnerSecondary: secondary || overlay })} size={small ? 'small' : 'medium'} />
          {!hideMessage && (
            <div className={s(style, { message: true })}>
              <Translate token={message || 'ui_processing_loading'} />
            </div>
          )}
          {onCancel && (
            <div className={s(style, { actions: true })}>
              <Button type="button" disabled={cancelDisabled} onClick={onCancel}>
                <Translate token="ui_processing_cancel" />
              </Button>
            </div>
          )}
        </div>
      </>
    </LoaderContext.Provider>
  );
});

export { LoaderFallbackContext };
