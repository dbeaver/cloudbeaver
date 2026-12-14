/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { formatServiceId, type AnyServiceId, type AnyMultiServiceTag } from './service.js';

export class DIError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DIError';
  }
}

export class ServiceNotFoundError extends DIError {
  readonly serviceId: AnyServiceId | AnyMultiServiceTag;

  constructor(serviceId: AnyServiceId | AnyMultiServiceTag, context?: string) {
    const label = formatServiceId(serviceId);
    const suffix = context ? ` (${context})` : '';
    super(`Service "${label}" is not provided in the current container${suffix}.`);
    this.name = 'ServiceNotFoundError';
    this.serviceId = serviceId;
  }
}

export class CircularDependencyError extends DIError {
  readonly cycle: readonly (AnyServiceId | AnyMultiServiceTag)[];

  constructor(cycle: readonly (AnyServiceId | AnyMultiServiceTag)[]) {
    const chain = cycle.map(formatServiceId).join(' -> ');
    super(`Circular dependency detected: ${chain}`);
    this.name = 'CircularDependencyError';
    this.cycle = cycle;
  }
}

export class ContainerDisposedError extends DIError {
  constructor(action = 'access services') {
    super(`Cannot ${action}: container has already been disposed.`);
    this.name = 'ContainerDisposedError';
  }
}

export class UnimplementedMockMethodError extends DIError {
  readonly serviceName: string;
  readonly property: string;

  constructor(serviceName: string, property: string) {
    super(`Property "${property}" on mocked service "${serviceName}" was accessed but not implemented in Layer.mock().`);
    this.name = 'UnimplementedMockMethodError';
    this.serviceName = serviceName;
    this.property = property;
  }
}
