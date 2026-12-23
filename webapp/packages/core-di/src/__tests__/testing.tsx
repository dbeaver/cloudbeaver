/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { render, renderHook, type RenderHookResult, type RenderResult } from '@testing-library/react';
import { userEvent, type UserEvent } from '@testing-library/user-event';
import { type IServiceCollection, type IServiceProvider, ServiceContainerBuilder, value } from '@wroud/di';
import { ServiceProvider } from '@wroud/di-react';
import type { PropsWithChildren, ReactElement } from 'react';
import { onTestFinished } from 'vitest';

/** React renders also let a fixture mount a sibling, such as a dialog host, under the same provider. */
export type TestModule = (services: IServiceCollection, mount?: (element: ReactElement) => void) => void;
type ServiceToken<T> = abstract new (...args: any[]) => T;

/** Registers the supplied object by reference. Create mutable fixtures inside each test. */
export function mock<T extends object>(service: ServiceToken<T>, implementation: Partial<NoInfer<T>>): TestModule {
  return services => {
    services.addSingleton(service, value(implementation as T));
  };
}

/** Reports the missing member at the point of access, including for non-method properties. */
export function strictMock<T extends object>(service: ServiceToken<T>, implementation: Partial<NoInfer<T>>): TestModule {
  return mock(
    service,
    new Proxy(implementation, {
      get(target, key, receiver) {
        // Promise assimilation and Wroud teardown probe optional members.
        if (typeof key === 'symbol' || key === 'then' || key === 'dispose' || key in target) {
          return Reflect.get(target, key, receiver);
        }

        throw new Error(`${service.name}.${key} was not provided in the mock`);
      },
    }),
  );
}

/** Wroud resolves the last registration for a single service; getServices keeps all registrations. */
export function testModule(...modules: TestModule[]): TestModule {
  return (services, mount) => {
    for (const register of modules) {
      register(services, mount);
    }
  };
}

/** Build inside a Vitest test. No global modules or application bootstraps are loaded. */
export function createTestContainer(...modules: TestModule[]): IServiceProvider {
  const builder = new ServiceContainerBuilder();
  testModule(...modules)(builder);
  const provider = builder.build();
  onTestFinished(() => provider[Symbol.dispose]());

  return provider;
}

export function createTestService<T extends object>(service: new (...args: any[]) => T, ...modules: TestModule[]): T {
  const provider = createTestContainer(...modules, services => services.addSingleton(service));

  return provider.getService(service);
}

function createRenderOptions(modules: TestModule[]) {
  const hosts: ReactElement[] = [];
  const provider = createTestContainer(services => testModule(...modules)(services, element => hosts.push(element)));
  const container = document.body.appendChild(document.createElement('div'));

  // Finish hooks run in reverse order: unmount, remove the host, then dispose services.
  onTestFinished(() => container.remove());

  return {
    container,
    baseElement: document.body,
    wrapper: ({ children }: PropsWithChildren) => (
      <ServiceProvider provider={provider}>
        {children}
        {hosts}
      </ServiceProvider>
    ),
  };
}

export function renderInApp(element: ReactElement, ...modules: TestModule[]): RenderResult & { user: UserEvent } {
  const user = userEvent.setup();
  const view = render(element, createRenderOptions(modules));

  onTestFinished(view.unmount);

  return { ...view, user };
}

export function renderHookInApp<T>(hook: () => T, ...modules: TestModule[]): RenderHookResult<T, void> {
  const result = renderHook<T, void>(hook, createRenderOptions(modules));

  onTestFinished(result.unmount);

  return result;
}
