/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export * from './IApp.js';
export * from './App.js';
export * from './ServiceProviderLazy.js';
export * from './IPreloadService.js';
export * from './Bootstrap.js';
export * from './Disposable.js';
export * from './Dependency.js';
export * from './dependencyInjectorContext.js';
export * from './DIService.js';
export * from './injectable.js';
export * from './useApp.js';
export * from './useService.js';
export * from './IServiceProvider.js';
export * from './AppLoadingScreen/HideAppLoadingScreenLazy.js';
export * from './AppLoadingScreen/displayUpdateStatus.js';

// New Effect-inspired Layer DI (also available with canonical unprefixed names via '@cloudbeaver/core-di/layer-di')
export {
  CircularDependencyError,
  Container,
  ContainerDisposedError,
  DIError,
  Layer,
  PreloadBootstrap,
  Scope,
  ServiceNotFoundError,
  UnimplementedMockMethodError,
  createContainer,
  createMultiService,
  createServiceHooks,
  defineMultiService,
  defineService,
  formatInspection,
  formatInspectionMermaid,
  startContainer,
  useContainer,
  useLifecycle,
  useOptionalService,
  useServices,
  Bootstrap as LayerBootstrap,
  Disposable as LayerDisposable,
  ServiceProvider as LayerServiceProvider,
  createService as createLayerService,
  optional as optionalService,
  useService as useLayerService,
  type AnyDepSpec,
  type AnyLayer,
  type AnyMultiServiceTag,
  type AnyServiceId,
  type BuildContext,
  type Constructor,
  type ContainerInspection,
  type ContainerOptions,
  type DepSpec,
  type DepSpecRecord,
  type DepSpecTuple,
  type DepsKeys,
  type DepsOf,
  type DisposableLike,
  type Disposer,
  type EffectLifecycleHooks,
  type IContainerServiceProviderProps,
  type ILayerServiceProviderProps,
  type ILifecycleProviderOptions,
  type ILifecycleState,
  type ITypedServiceHooks,
  type Inject,
  type LayerIn,
  type LayerOut,
  type LifecycleService,
  type LifecycleStage,
  type LifecycleStatus,
  type LoadStrategy,
  type MultiServiceItem,
  type MultiServiceTag,
  type OptionalDep,
  type ResolvedDeps,
  type Service,
  type ServiceId,
  type ServiceInspection,
  type ServiceProviderProps,
  type ServiceTag,
  type StartOptions,
} from './layer-di/index.js';
