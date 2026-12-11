/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expectTypeOf, it } from 'vitest';

import {
  Layer,
  createContainer,
  createMultiService,
  createService,
  createServiceHooks,
  defineService,
  optional,
  useService,
  useServices,
  type Inject,
  type LayerIn,
  type LayerOut,
  type Service,
} from '../index.js';

interface Logger {
  info(msg: string): void;
}

const Logger = createService<Logger>('Logger');
const ApiUrl = defineService('ApiUrl')<string>();
const AppName = defineService('AppName')<string>();
const Analytics = createService<{ track(e: string): void }>('Analytics');
const Extensions = createMultiService<{ id: string }>('Extensions');

class ApiClient {
  constructor(
    readonly url: string,
    readonly logger: Logger,
  ) {}
}

class NamedDepsService {
  static readonly deps = {
    api: ApiClient,
    analytics: optional(Analytics),
    extensions: Extensions,
  } as const;

  constructor(readonly deps: Inject<typeof NamedDepsService.deps>) {}
}

class UnregisteredService {
  readonly marker = true;
}

describe('Layer DI compile-time type safety', () => {
  it('excludes optional() and MultiServiceTag from RIn while requiring mandatory deps', () => {
    const svcLayer = Layer.auto(NamedDepsService);
    void svcLayer;
    expectTypeOf<LayerOut<typeof svcLayer>>().toEqualTypeOf<Service<NamedDepsService, NamedDepsService>>();
    // Analytics (optional) and Extensions (MultiServiceTag) are NOT in RIn — only ApiClient is!
    expectTypeOf<LayerIn<typeof svcLayer>>().toEqualTypeOf<Service<ApiClient, ApiClient>>();

    const apiLayer = Layer.fromClass(ApiClient, [ApiUrl, Logger] as const);
    const partial = apiLayer.provide(Layer.succeed(Logger, { info: () => {} }));

    const checkErrors = () => {
      // @ts-expect-error ApiUrl is still missing
      createContainer(partial);

      // @ts-expect-error AppName ("AppName") cannot satisfy ApiUrl ("ApiUrl")
      createContainer(partial.provide(Layer.succeed(AppName, 'wrong')));

      // @ts-expect-error Wrong constructor tuple order
      Layer.fromClass(ApiClient, [Logger, ApiUrl] as const);
    };

    void checkErrors;
  });

  it('rejects mismatched static deps / static inject in Layer.auto', () => {
    class BadNamedDeps {
      static readonly deps = { api: ApiClient } as const;
      constructor(readonly deps: { api: ApiClient; missing: Logger }) {}
    }

    class BadPositional {
      static readonly inject = [Logger] as const;
      constructor(
        readonly url: string,
        readonly logger: Logger,
      ) {}
    }

    const checkAutoErrors = () => {
      // @ts-expect-error static deps missing required `missing: Logger`
      Layer.auto(BadNamedDeps);

      // @ts-expect-error static inject does not match constructor parameters
      Layer.auto(BadPositional);
    };

    void checkAutoErrors;
  });

  it('enforces container.get() and createServiceHooks() against RProvided', () => {
    const Complete = Layer.wire(
      Layer.auto(NamedDepsService),
      Layer.fromClass(ApiClient, [ApiUrl, Logger] as const),
      Layer.succeed(ApiUrl, 'https://ok'),
      Layer.succeed(Logger, { info: () => {} }),
    );

    expectTypeOf<LayerIn<typeof Complete>>().toEqualTypeOf<never>();

    const hooks = createServiceHooks<LayerOut<typeof Complete>>();

    const useCheckUsage = () => {
      const container = createContainer(Complete);
      expectTypeOf(container.get(NamedDepsService)).toEqualTypeOf<NamedDepsService>();
      expectTypeOf(useService(NamedDepsService)).toEqualTypeOf<NamedDepsService>();
      expectTypeOf(useServices(Extensions)).toEqualTypeOf<readonly { id: string }[]>();

      // @ts-expect-error UnregisteredService is not provided
      container.get(UnregisteredService);

      // @ts-expect-error UnregisteredService is not in Complete
      hooks.useService(UnregisteredService);
    };

    void useCheckUsage;
  });
});
