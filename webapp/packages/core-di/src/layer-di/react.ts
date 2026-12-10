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
   * Start the container (see `Container.start()`) and render `children` once it is ready.
   * @default false
   */
  readonly autoStart?: boolean;
  /**
   * See `IStartOptions.loadStrategy`.
   * @default 'dag'
   */
  readonly loadStrategy?: LoadStrategy;
  /**
   * Rendered while the container starts. It can call `useLifecycle()` to show the current step.
   */
  readonly fallback?: ReactNode;
  /**
   * Rendered if starting fails. Without it, the error is thrown during render for an error boundary to catch.
   */
  readonly errorFallback?: ReactNode | ((error: unknown, retry: () => void) => ReactNode);
}

export interface ILayerServiceProviderProps extends ILifecycleProviderOptions {
  /**
   * Built into a container for this subtree. Inside another `<ServiceProvider>` it becomes
   * a child of that provider's container, unless `isolated` is `true`.
   */
  readonly layer: AnyLayer;
  readonly container?: never;
  /**
   * Don't use the container of an enclosing `<ServiceProvider>`.
   * @default false
   */
  readonly isolated?: boolean;
  /**
   * See `IContainerOptions.lazy`.
   * @default false
   */
  readonly lazy?: boolean;
  readonly children?: ReactNode;
}

export interface IContainerServiceProviderProps extends ILifecycleProviderOptions {
  /**
   * A container created outside React. `<ServiceProvider>` doesn't dispose it on unmount.
   */
  readonly container: Container<any>;
  readonly layer?: never;
  readonly isolated?: never;
  readonly lazy?: never;
  readonly children?: ReactNode;
}

export type ServiceProviderProps = ILayerServiceProviderProps | IContainerServiceProviderProps;

/**
 * Makes a container available to `useService()` and the other hooks in a subtree.
 * A container built from `layer` is disposed on unmount. The subtree re-renders when
 * the container's lifecycle status changes or it restarts.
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

    // `attempt` is a dependency only so that `retry()` creates a new container.
    void attempt;

    return effectiveParent !== undefined ? effectiveParent.createChildUnsafe(layer, { lazy }) : createContainer(layer as Layer<any, never>, { lazy });
  }, [externalContainer, layer, effectiveParent, lazy, attempt]);

  const activeContainer = externalContainer ?? ownedContainer!;

  useLifecycleUpdates(activeContainer);

  const generation = activeContainer.generation;

  useEffect(() => {
    const isTornDown = activeContainer.lifecycleStatus === 'disposing' || activeContainer.lifecycleStatus === 'disposed';

    // React StrictMode unmounts and mounts again: the cleanup below has already disposed the container.
    if (externalContainer === undefined && isTornDown) {
      if (autoStart) {
        runInBackground(activeContainer.restart({ loadStrategy }));
      } else {
        activeContainer.rehydrate();
      }
    } else if (autoStart && activeContainer.lifecycleStatus !== 'ready' && activeContainer.lifecycleStatus !== 'failed') {
      runInBackground(activeContainer.start({ loadStrategy }));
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

  const contextValue = useMemo<IContainerContextValue>(() => ({ container: activeContainer, generation }), [activeContainer, generation]);

  const content = autoStart ? selectStartupContent(activeContainer, props, retry) : props.children;

  return createElement(ContainerContext.Provider, { value: contextValue }, content);
}

/** `children` once the container is ready, `fallback` while it starts, `errorFallback` if it failed. */
function selectStartupContent(container: Container<any>, props: ServiceProviderProps, retry: () => void): ReactNode {
  switch (container.lifecycleStatus) {
    case 'ready':
      return props.children;

    case 'failed': {
      const error = container.lifecycleError;

      if (props.errorFallback === undefined) {
        throw error;
      }

      return typeof props.errorFallback === 'function' ? props.errorFallback(error, retry) : props.errorFallback;
    }

    default:
      return props.fallback ?? null;
  }
}

/** Startup errors are reported through `lifecycleStatus` and `lifecycleError`, so the rejection is ignored. */
function runInBackground(startup: Promise<unknown>): void {
  startup.catch(() => {});
}

/** Re-renders the component when the container's lifecycle status or generation changes. */
function useLifecycleUpdates(container: Container<any>): void {
  const subscribe = useCallback((onChange: () => void) => container.subscribeLifecycle(onChange), [container]);
  const getSnapshot = () => `${container.lifecycleStatus}:${container.generation}`;

  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function useRequiredContext(hookName: string): IContainerContextValue {
  const ctx = useContext(ContainerContext);

  if (ctx === null) {
    throw new DIError(`${hookName}() must be used inside a <ServiceProvider>.`);
  }

  return ctx;
}

/**
 * Returns the container of the nearest `<ServiceProvider>`.
 */
export function useContainer(): Container<any> {
  return useRequiredContext('useContainer').container;
}

export interface ILifecycleState {
  readonly status: LifecycleStatus;
  readonly isReady: boolean;
  readonly error: unknown;
  readonly generation: number;
}

/**
 * Returns the lifecycle state of the nearest container and re-renders when it changes.
 */
export function useLifecycle(): ILifecycleState {
  const container = useContainer();

  useLifecycleUpdates(container);

  const status = container.lifecycleStatus;

  return {
    status,
    isReady: status === 'ready',
    error: container.lifecycleError,
    generation: container.generation,
  };
}

/**
 * Returns a service from the nearest `<ServiceProvider>`.
 */
export function useService<S extends AnyServiceId>(service: S): ServiceType<S> {
  return useRequiredContext('useService').container.getUnsafe(service);
}

/**
 * Like `useService()`, but returns `undefined` outside `<ServiceProvider>` or when the service is not provided.
 */
export function useOptionalService<S extends AnyServiceId>(service: S): ServiceType<S> | undefined {
  const ctx = useContext(ContainerContext);

  if (ctx === null) {
    return undefined;
  }

  return ctx.container.tryGet(service);
}

/**
 * Returns all items of a `MultiServiceTag` from the nearest `<ServiceProvider>`.
 */
export function useServices<M extends AnyMultiServiceTag>(multiService: M): readonly MultiServiceItem<M>[] {
  return useRequiredContext('useServices').container.getAll(multiService);
}

export interface ITypedServiceHooks<RProvided> {
  readonly useService: <S extends AnyServiceId>(service: [ServiceKey<S>] extends [RProvided] ? S : never) => ServiceType<S>;
  readonly useOptionalService: <S extends AnyServiceId>(service: S) => ServiceType<S> | undefined;
  readonly useServices: <M extends AnyMultiServiceTag>(multiService: M) => readonly MultiServiceItem<M>[];
  readonly useContainer: () => Container<RProvided>;
  readonly useLifecycle: () => ILifecycleState;
}

/**
 * Returns the hooks typed for a container that provides `RProvided`, so `useService()` rejects other services.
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
