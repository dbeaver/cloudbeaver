/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Container, createContainer, type LoadStrategy } from './container.js';
import { DIError } from './errors.js';
import type { AnyLayer, Layer } from './layer.js';
import type { LifecycleStatus } from './lifecycle.js';
import type { AnyMultiServiceTag, AnyServiceId, MultiServiceItem, ServiceKey, ServiceType } from './service.js';

interface IContainerContextValue {
  readonly container: Container<any>;
  readonly generation: number;
}

const ContainerContext = createContext<IContainerContextValue | null>(null);

export interface ILifecycleProviderOptions {
  /**
   * When `true`, automatically runs the 2-stage lifecycle (`preload` -> `main`:
   * `register()` -> `load()` -> `start()`) before rendering `children`.
   * @default false
   */
  readonly autoStart?: boolean;
  /**
   * Strategy for running `load()` hooks when `autoStart` is enabled (`'dag' | 'sequential' | 'parallel'`).
   * @default 'dag'
   */
  readonly loadStrategy?: LoadStrategy;
  /**
   * Rendered while `autoStart` is running lifecycle startup phases.
   * Can call `useLifecycle()` to display the current phase.
   */
  readonly fallback?: ReactNode;
  /**
   * Rendered if `autoStart` fails. If omitted, the startup error is rethrown
   * during render so a React ErrorBoundary can catch it.
   */
  readonly errorFallback?: ReactNode | ((error: unknown, retry: () => void) => ReactNode);
}

export interface ILayerServiceProviderProps extends ILifecycleProviderOptions {
  /**
   * Layer to build into a container for this React subtree.
   * When nested inside another `<ServiceProvider>`, inherits all parent services
   * and overrides only the services provided by this layer (unless `isolated` is `true`).
   */
  readonly layer: AnyLayer;
  readonly container?: never;
  /**
   * When `true`, ignores any ancestor `<ServiceProvider>` and builds a standalone root container.
   * @default false
   */
  readonly isolated?: boolean;
  /**
   * When `true`, instantiates services lazily on first `useService()` call.
   * @default false
   */
  readonly lazy?: boolean;
  readonly children?: ReactNode;
}

export interface IContainerServiceProviderProps extends ILifecycleProviderOptions {
  /**
   * Pre-built container managed outside React.
   * `<ServiceProvider>` will NOT dispose this container on unmount.
   */
  readonly container: Container<any>;
  readonly layer?: never;
  readonly isolated?: never;
  readonly lazy?: never;
  readonly children?: ReactNode;
}

export type ServiceProviderProps = ILayerServiceProviderProps | IContainerServiceProviderProps;

/**
 * Provides Layer DI services to a React subtree via a `Layer` or pre-built `Container`.
 *
 * Supports:
 * - Nested providers for localized overrides & lazy feature scopes
 * - Automatic LIFO disposal on unmount (React 18/19 StrictMode & React Compiler safe)
 * - Optional 2-stage DAG-parallel bootstrap (`autoStart`, `fallback`, `errorFallback`)
 * - Live re-render on `container.restart()`
 */
export function ServiceProvider(props: ServiceProviderProps): ReactElement {
  const parentCtx = useContext(ContainerContext);
  const parentContainer = parentCtx?.container ?? null;
  const [attempt, setAttempt] = useState(0);

  const externalContainer = props.container;
  const layer = props.layer;
  const isolated = props.isolated ?? false;
  const lazy = props.lazy ?? false;
  const autoStart = props.autoStart ?? false;
  const loadStrategy = props.loadStrategy;

  const effectiveParent = externalContainer !== undefined || isolated || parentContainer === null ? undefined : parentContainer;

  const ownedContainer = useMemo<Container<any> | null>(() => {
    if (externalContainer !== undefined || layer === undefined) {
      return null;
    }

    // Read `attempt` so StrictMode recovery and retry() allocate a fresh container.
    void attempt;

    return effectiveParent !== undefined
      ? effectiveParent.createChildUnsafe(layer, { lazy })
      : createContainer(layer as Layer<any, never>, { lazy });
  }, [externalContainer, layer, effectiveParent, lazy, attempt]);

  const activeContainer = externalContainer ?? ownedContainer!;

  const subscribe = useCallback((onChange: () => void) => activeContainer.subscribeLifecycle(onChange), [activeContainer]);

  useSyncExternalStore(
    subscribe,
    () => `${activeContainer.lifecycleStatus}:${activeContainer.generation}`,
    () => `${activeContainer.lifecycleStatus}:${activeContainer.generation}`,
  );

  const lifecycleStatus = activeContainer.lifecycleStatus;
  const generation = activeContainer.generation;

  useEffect(() => {
    const isTornDown = activeContainer.lifecycleStatus === 'disposing' || activeContainer.lifecycleStatus === 'disposed';

    // Handle React 18/19 StrictMode simulated unmount/remount for owned containers
    // via external store recovery (no synchronous setState inside effect).
    if (externalContainer === undefined && isTornDown) {
      if (autoStart) {
        void activeContainer.restart({ loadStrategy }).catch(() => {
          // Error is captured on `activeContainer.lifecycleError` and emitted via status "failed".
        });
      } else {
        activeContainer.rehydrate();
      }
    } else if (autoStart && activeContainer.lifecycleStatus !== 'ready' && activeContainer.lifecycleStatus !== 'failed') {
      void activeContainer.start({ loadStrategy }).catch(() => {
        // Error is captured on `activeContainer.lifecycleError` and emitted via status "failed".
      });
    }

    if (externalContainer !== undefined) {
      return;
    }

    return () => {
      if (autoStart) {
        void activeContainer.disposeAsync();
      } else {
        activeContainer.dispose();
      }
    };
  }, [activeContainer, externalContainer, autoStart, loadStrategy]);

  const retry = useCallback(() => {
    setAttempt(count => count + 1);
  }, []);

  const contextValue = useMemo<IContainerContextValue>(
    () => ({ container: activeContainer, generation }),
    [activeContainer, generation],
  );

  let content: ReactNode = props.children;

  if (autoStart) {
    if (lifecycleStatus === 'failed') {
      const error = activeContainer.lifecycleError;

      if (props.errorFallback !== undefined) {
        content = typeof props.errorFallback === 'function' ? props.errorFallback(error, retry) : props.errorFallback;
      } else {
        throw error;
      }
    } else if (lifecycleStatus !== 'ready') {
      content = props.fallback ?? null;
    }
  }

  return createElement(ContainerContext.Provider, { value: contextValue }, content);
}

/**
 * Returns the nearest DI `Container` from React context.
 * Throws `DIError` if called outside `<ServiceProvider>`.
 */
export function useContainer(): Container<any> {
  const ctx = useContext(ContainerContext);

  if (ctx === null) {
    throw new DIError('useContainer() must be used inside a <ServiceProvider>.');
  }

  return ctx.container;
}

export interface ILifecycleState {
  readonly status: LifecycleStatus;
  readonly isReady: boolean;
  readonly error: unknown;
  readonly generation: number;
}

/**
 * Subscribes to the nearest `<ServiceProvider>` container's lifecycle status and restart generation.
 */
export function useLifecycle(): ILifecycleState {
  const container = useContainer();

  const subscribe = useCallback((onChange: () => void) => container.subscribeLifecycle(onChange), [container]);

  useSyncExternalStore(
    subscribe,
    () => `${container.lifecycleStatus}:${container.generation}`,
    () => `${container.lifecycleStatus}:${container.generation}`,
  );

  const status = container.lifecycleStatus;

  return {
    status,
    isReady: status === 'ready',
    error: container.lifecycleError,
    generation: container.generation,
  };
}

/**
 * Resolves a service (class or `ServiceTag`) from the nearest `<ServiceProvider>`.
 */
export function useService<S extends AnyServiceId>(service: S): ServiceType<S> {
  const ctx = useContext(ContainerContext);

  if (ctx === null) {
    throw new DIError('useService() must be used inside a <ServiceProvider>.');
  }

  return ctx.container.getUnsafe(service);
}

/**
 * Resolves a service if available, or returns `undefined` if outside `<ServiceProvider>`
 * or if the service is not provided.
 */
export function useOptionalService<S extends AnyServiceId>(service: S): ServiceType<S> | undefined {
  const ctx = useContext(ContainerContext);

  if (ctx === null) {
    return undefined;
  }

  return ctx.container.tryGet(service);
}

/**
 * Resolves all items contributed to a `MultiServiceTag` from the nearest `<ServiceProvider>`.
 */
export function useServices<M extends AnyMultiServiceTag>(multiService: M): readonly MultiServiceItem<M>[] {
  const ctx = useContext(ContainerContext);

  if (ctx === null) {
    throw new DIError('useServices() must be used inside a <ServiceProvider>.');
  }

  return ctx.container.getAll(multiService);
}

export interface ITypedServiceHooks<RProvided> {
  readonly useService: <S extends AnyServiceId>(service: [ServiceKey<S>] extends [RProvided] ? S : never) => ServiceType<S>;
  readonly useOptionalService: <S extends AnyServiceId>(service: S) => ServiceType<S> | undefined;
  readonly useServices: <M extends AnyMultiServiceTag>(multiService: M) => readonly MultiServiceItem<M>[];
  readonly useContainer: () => Container<RProvided>;
  readonly useLifecycle: () => ILifecycleState;
}

/**
 * Creates compile-time checked React hooks bound to a specific layer's provided services.
 */
export function createServiceHooks<RProvided>(): ITypedServiceHooks<RProvided> {
  return {
    useService: service => useService(service),
    useOptionalService,
    useServices,
    useContainer: () => useContainer() as Container<RProvided>,
    useLifecycle,
  };
}
