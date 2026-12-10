/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export {
  Container,
  createContainer,
  formatInspection,
  startContainer,
  type ContainerInspection,
  type ContainerOptions,
  type IContainerInspection,
  type IContainerOptions,
  type IServiceInspection,
  type IStartOptions,
  type LoadStrategy,
  type ServiceInspection,
  type StartOptions,
} from './container.js';
export { inject, injectAll, injectOptional, injectScope } from './context.js';
export {
  CircularDependencyError,
  ContainerDisposedError,
  DIError,
  ServiceNotFoundError,
  UnimplementedMockMethodError,
} from './errors.js';
export { formatInspectionMermaid } from './inspect.js';
export {
  Layer,
  type AnyLayer,
  type BuildContext,
  type EffectLifecycleHooks,
  type IBuildContext,
  type IEffectLifecycleHooks,
  type LayerIn,
  type LayerOut,
  type ServiceLifetime,
} from './layer.js';
export {
  Bootstrap,
  Disposable,
  PreloadBootstrap,
  isDisposableLike,
  isLifecycleService,
  type DisposableLike,
  type IDisposableLike,
  type ILifecycleService,
  type LifecycleService,
  type LifecycleStage,
  type LifecycleStatus,
} from './lifecycle.js';
export {
  ServiceProvider,
  createServiceHooks,
  useContainer,
  useLifecycle,
  useOptionalService,
  useService,
  useServices,
  type IContainerServiceProviderProps,
  type ILayerServiceProviderProps,
  type ILifecycleProviderOptions,
  type ILifecycleState,
  type ITypedServiceHooks,
  type ServiceProviderProps,
} from './react.js';
export { Scope, type Disposer } from './scope.js';
export {
  createMultiService,
  createService,
  defineMultiService,
  defineService,
  formatServiceId,
  isMultiServiceTag,
  isOptionalDep,
  isServiceTag,
  optional,
  type AbstractConstructor,
  type AnyDepSpec,
  type AnyMultiServiceTag,
  type AnyServiceId,
  type Constructor,
  type DepSpec,
  type DepSpecRecord,
  type DepSpecTuple,
  type DepsKeys,
  type DepsOf,
  type IMultiServiceTag,
  type IOptionalDep,
  type IService,
  type IServiceTag,
  type Inject,
  type MultiServiceItem,
  type MultiServiceTag,
  type OptionalDep,
  type ResolvedDeps,
  type Service,
  type ServiceId,
  type ServiceTag,
  type ServiceType,
} from './service.js';
