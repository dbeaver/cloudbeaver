/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { IServiceProvider, isServiceTypeResolver, ServiceProvider, type ServiceType } from '@wroud/di';
import { ServiceLifetime } from '@wroud/di/di/ServiceLifetime.js';
import { ValueServiceImplementationResolver } from '@wroud/di/implementation-resolvers/ValueServiceImplementationResolver.js';
import { useService as useLegacyService } from '@wroud/di-react';
import { ServiceProviderContext } from '@wroud/di-react/ServiceProviderContext.js';
import { useContext } from 'react';

export function useService<T>(type: ServiceType<T>): T {
  const provider = useCurrentServiceProvider();
  const descriptor =
    provider instanceof ServiceProvider && !isServiceTypeResolver(type) ? ServiceProvider.getDescriptors(provider, type).at(-1) : undefined;

  // The React adapter disposes transient results on unmount. An existing value
  // belongs to its supplying scope, so only let the adapter borrow the provider.
  const borrowed =
    descriptor?.lifetime === ServiceLifetime.Transient && descriptor.resolver instanceof ValueServiceImplementationResolver
      ? descriptor.resolver.resolved
      : undefined;

  const resolved = useLegacyService<T | IServiceProvider>(borrowed ? IServiceProvider : type);

  return borrowed ? borrowed.create([]) : (resolved as T);
}

function useCurrentServiceProvider(): IServiceProvider | null {
  return useContext(ServiceProviderContext);
}
