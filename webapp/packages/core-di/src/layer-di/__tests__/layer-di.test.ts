/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it, vi } from 'vitest';

import {
  Bootstrap,
  CircularDependencyError,
  Container,
  ContainerDisposedError,
  DIError,
  Disposable,
  Layer,
  ServiceNotFoundError,
  UnimplementedMockMethodError,
  createContainer,
  createMultiService,
  createService,
  defineService,
  formatInspection,
  formatInspectionMermaid,
  inject,
  injectAll,
  injectOptional,
  injectScope,
  optional,
  startContainer,
  type Inject,
} from '../index.js';

interface Logger {
  info(msg: string): void;
}

const Logger = createService<Logger>('Logger');
const ApiUrl = defineService('ApiUrl')<string>();
const Analytics = createService<{ track(event: string): void }>('Analytics');
const LocaleProviders = createMultiService<() => string>('LocaleProviders');

abstract class Storage {
  abstract get(key: string): string | null;
  abstract set(key: string, value: string): void;
}

class MemoryStorage extends Storage {
  private readonly store = new Map<string, string>();
  override get(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  override set(key: string, value: string): void {
    this.store.set(key, value);
  }
}

class ApiClient {
  constructor(
    readonly baseUrl: string,
    readonly logger: Logger,
  ) {}

  request(path: string): string {
    const full = `${this.baseUrl}${path}`;
    this.logger.info(`GET ${full}`);

    return full;
  }
}

class UserService {
  static readonly deps = {
    api: ApiClient,
    storage: Storage,
    logger: Logger,
    analytics: optional(Analytics),
    locales: LocaleProviders,
  } as const;

  constructor(readonly deps: Inject<typeof UserService.deps>) {}

  loadUser(id: string): string {
    this.deps.analytics?.track(`load:${id}`);
    const cached = this.deps.storage.get(`user:${id}`);

    if (cached !== null) {
      return cached;
    }

    const result = this.deps.api.request(`/users/${id}`);
    this.deps.storage.set(`user:${id}`, result);

    return result;
  }

  getAvailableLocales(): string[] {
    return this.deps.locales.map(p => p());
  }
}

describe('Layer DI core abstractions', () => {
  it('resolves scoped dependencies during eager construction in each container generation', async () => {
    class Consumer {
      readonly storage = inject(MemoryStorage);
    }

    const root = createContainer(Layer.wire(Layer.classes(Consumer), Layer.scopedService(MemoryStorage)));
    const initial = root.get(Consumer).storage;
    expect(initial).toBe(root.get(MemoryStorage));

    const child = root.createChild(Layer.classes(Consumer));
    expect(child.get(Consumer).storage).toBe(child.get(MemoryStorage));
    expect(child.get(Consumer).storage).not.toBe(initial);
    child.dispose();

    await root.restart();
    expect(root.get(Consumer).storage).toBe(root.get(MemoryStorage));
    expect(root.get(Consumer).storage).not.toBe(initial);
    root.dispose();
  });

  it('injects each nested contribution once, preserving order and distinct registrations of the same value', () => {
    class Consumer {
      readonly locales = injectAll(LocaleProviders);
    }

    const shared = () => 'en';
    const nested = Layer.wire(Layer.contribute(LocaleProviders, shared), Layer.classes(Consumer));
    const container = createContainer(
      Layer.wire(
        nested,
        Layer.contribute(LocaleProviders, () => 'de'),
        Layer.contribute(LocaleProviders, shared),
      ),
    );

    expect(container.get(Consumer).locales.map(locale => locale())).toEqual(['en', 'de', 'en']);
    expect(container.get(Consumer).locales).toEqual(container.getAll(LocaleProviders));
    container.dispose();
  });

  it('decorates the original binding alongside another override and exposes the decorator to siblings', () => {
    const info = vi.fn();
    const track = vi.fn();
    const base = Layer.wire(Layer.succeed(Logger, { info }), Layer.succeed(Analytics, { track: vi.fn() }));
    const container = createContainer(
      base.override(
        Layer.make(Logger, [Logger] as const, original => ({ info: message => original.info(`wrapped ${message}`) })),
        Layer.mock(Analytics, { track }),
        Layer.make(ApiUrl, [Logger, Analytics] as const, (logger, analytics) => {
          logger.info('init');
          analytics.track('init');

          return '/api';
        }),
      ),
    );

    expect(info).toHaveBeenCalledWith('wrapped init');
    expect(track).toHaveBeenCalledWith('init');
    container.dispose();
  });

  it('supports single-source-of-truth static deps, optional(), and MultiServiceTag via Layer.auto', () => {
    const logs: string[] = [];
    const AppLayer = Layer.wire(
      Layer.auto(UserService),
      Layer.fromClass(ApiClient, [ApiUrl, Logger] as const),
      Layer.fromClass(Storage, MemoryStorage),
      Layer.succeed(ApiUrl, 'https://cb.test'),
      Layer.succeed(Logger, { info: msg => logs.push(msg) }),
      Layer.contribute(LocaleProviders, () => 'en'),
      Layer.contribute(LocaleProviders, () => 'ru'),
    );

    const container = createContainer(AppLayer);
    const users = container.get(UserService);

    expect(users.deps.analytics).toBeUndefined();
    expect(users.loadUser('42')).toBe('https://cb.test/users/42');
    expect(users.getAvailableLocales()).toEqual(['en', 'ru']);
    expect(container.getAll(LocaleProviders).map(p => p())).toEqual(['en', 'ru']);
    expect(logs).toEqual(['GET https://cb.test/users/42']);
  });

  it('resolves optional() dependency when provided and supports Layer.contributeClass', () => {
    const tracked: string[] = [];

    class GermanLocale {
      readonly code = 'de';
    }

    const LocaleClasses = createMultiService<GermanLocale>('LocaleClasses');

    const AppLayer = Layer.wire(
      Layer.auto(UserService),
      Layer.fromClass(ApiClient, [ApiUrl, Logger] as const),
      Layer.fromClass(Storage, MemoryStorage),
      Layer.succeed(ApiUrl, 'https://cb.test'),
      Layer.succeed(Logger, { info: () => {} }),
      Layer.succeed(Analytics, { track: e => tracked.push(e) }),
      Layer.contributeClass(LocaleClasses, GermanLocale),
    );

    const container = createContainer(AppLayer);
    container.get(UserService).loadUser('7');

    expect(tracked).toEqual(['load:7']);
    expect(container.getAll(LocaleClasses).map(l => l.code)).toEqual(['de']);
  });

  it('supports Layer.effect() with automatic cleanup of returned disposer', async () => {
    const events: string[] = [];
    const MenuService = createService<{ add(id: string): () => void }>('MenuService');

    const menuLive = Layer.succeed(MenuService, {
      add: id => {
        events.push(`add:${id}`);
        return () => events.push(`remove:${id}`);
      },
    });

    const registerMenuEffect = Layer.effect({ menu: MenuService }, ({ menu }) => menu.add('sql-editor'));

    const container = await startContainer(Layer.wire(menuLive, registerMenuEffect));
    expect(events).toEqual(['add:sql-editor']);

    await container.disposeAsync();
    expect(events).toEqual(['add:sql-editor', 'remove:sql-editor']);
  });

  it('supports Layer.mock() partial proxies and throws UnimplementedMockMethodError for missing methods', () => {
    class BigService {
      foo(): string {
        return 'real-foo';
      }
      bar(): number {
        return 42;
      }
    }

    const container = createContainer(
      Layer.mock(BigService, {
        foo: () => 'mocked-foo',
      }),
    );

    const svc = container.get(BigService);
    expect(svc.foo()).toBe('mocked-foo');
    expect(() => svc.bar()).toThrow(UnimplementedMockMethodError);
    expect(() => svc.bar()).toThrow('Property "bar" on mocked service "BigService"');
  });

  it('deeply overrides services without instantiating originals and supports chained decorators', () => {
    const prodLoggerFactory = vi.fn(() => ({
      info: () => {
        throw new Error('should never run');
      },
    }));

    const Base = Layer.fromClass(ApiClient, [ApiUrl, Logger] as const)
      .provideMerge(Layer.succeed(ApiUrl, 'https://prod.test'))
      .provideMerge(Layer.sync(Logger, prodLoggerFactory));

    const logs: string[] = [];
    const TestLayer = Base.override(Layer.succeed(Logger, { info: m => logs.push(m) }))
      .override(
        Layer.make(Logger, [Logger] as const, inner => ({
          info: m => inner.info(`[W1] ${m}`),
        })),
      )
      .override(
        Layer.make(Logger, [Logger] as const, inner => ({
          info: m => inner.info(`[W2] ${m}`),
        })),
      );

    const container = createContainer(TestLayer);
    container.get(ApiClient).request('/health');

    expect(prodLoggerFactory).not.toHaveBeenCalled();
    expect(logs).toEqual(['[W1] [W2] GET https://prod.test/health']);
  });

  it('memoizes diamond dependencies by default and supports Layer.fresh()', () => {
    let builds = 0;
    const SharedLogger = Layer.sync(Logger, () => {
      builds += 1;
      return { info: () => {} };
    });

    const SvcA = createService<{ logger: Logger }>('SvcA');
    const SvcB = createService<{ logger: Logger }>('SvcB');

    const sharedContainer = createContainer(
      Layer.merge(
        Layer.make(SvcA, [Logger] as const, logger => ({ logger })).provide(SharedLogger),
        Layer.make(SvcB, [Logger] as const, logger => ({ logger })).provide(SharedLogger),
      ),
    );

    expect(builds).toBe(1);
    expect(sharedContainer.get(SvcA).logger).toBe(sharedContainer.get(SvcB).logger);

    builds = 0;
    const freshContainer = createContainer(
      Layer.merge(
        Layer.make(SvcA, [Logger] as const, logger => ({ logger })).provide(Layer.fresh(SharedLogger)),
        Layer.make(SvcB, [Logger] as const, logger => ({ logger })).provide(Layer.fresh(SharedLogger)),
      ),
    );

    expect(builds).toBe(2);
    expect(freshContainer.get(SvcA).logger).not.toBe(freshContainer.get(SvcB).logger);
  });

  it('detects circular dependencies, missing services, and post-dispose access', () => {
    const A = createService<string>('ServiceA');
    const B = createService<string>('ServiceB');
    const Cyclic = Layer.wire(
      Layer.make(A, [B] as const, b => b),
      Layer.make(B, [A] as const, a => a),
    );

    expect(() => createContainer(Cyclic)).toThrow(CircularDependencyError);
    expect(() => createContainer(Cyclic)).toThrow('ServiceA -> ServiceB -> ServiceA');

    const container = createContainer(Layer.succeed(ApiUrl, 'https://ok'));
    expect(() => container.getUnsafe(Logger)).toThrow(ServiceNotFoundError);
    container.dispose();
    expect(() => container.get(ApiUrl)).toThrow(ContainerDisposedError);
  });

  it('exposes structured graph & timing diagnostics via container.inspect() and formatInspection()', async () => {
    const Base = Layer.wire(
      Layer.auto(UserService),
      Layer.fromClass(ApiClient, [ApiUrl, Logger] as const),
      Layer.fromClass(Storage, MemoryStorage),
      Layer.succeed(ApiUrl, 'https://inspect.test'),
      Layer.succeed(Logger, { info: () => {} }),
      Layer.contribute(LocaleProviders, () => 'en'),
    );

    const container = await startContainer(Base.override(Layer.mock(Logger, { info: () => {} })));
    const snapshot = container.inspect();

    expect(snapshot.status).toBe('ready');
    expect(snapshot.generation).toBe(0);
    expect(snapshot.totalStartMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.multiServices['LocaleProviders']).toBe(1);

    const loggerInfo = snapshot.services.find(s => s.name === 'Logger');
    expect(loggerInfo?.overridden).toBe(true);

    const userInfo = snapshot.services.find(s => s.name === 'UserService');
    expect(userInfo?.dependencies).toEqual(expect.arrayContaining(['ApiClient', 'Storage', 'Logger', 'LocaleProviders']));

    const formatted = formatInspection(snapshot);
    expect(formatted).toContain('Container [ready]');
    expect(formatted).toContain('UserService');
    expect(formatted).toContain('Logger (overridden)');
    expect(formatted).toContain('LocaleProviders(1)');

    const mermaid = formatInspectionMermaid(snapshot);
    expect(mermaid).toContain('flowchart LR');
    expect(mermaid).toContain('UserService');
    expect(mermaid).toContain('LocaleProviders (1)');
    expect(mermaid).toContain('-->');
  });

  it('reads the current external value for new scoped services without taking ownership', () => {
    const source = { dispose: vi.fn() };
    const Source = createService<typeof source>('Source');
    const Result = createService<string>('Result');
    let result = 'first';

    class Action {
      readonly source = inject(Source);
      readonly result = inject(Result);
      readonly dispose = vi.fn();
    }

    class LateAction extends Action {}

    const root = createContainer(
      Layer.wire(
        Layer.external(Source, () => source),
        Layer.scopedService(Action),
        Layer.scopedService(LateAction),
      ),
    );
    const child = root.createChild(Layer.external(Result, () => result));
    const action = child.get(Action);

    expect(action.result).toBe('first');
    result = 'refreshed';
    expect(child.get(Action)).toBe(action);
    expect(child.get(LateAction).result).toBe('refreshed');

    child.dispose();
    expect(action.dispose).toHaveBeenCalledOnce();
    root.dispose();
    expect(source.dispose).not.toHaveBeenCalled();
  });

  it('supports Layer.classes(), Layer.transient(), Layer.scopedService(), Layer.scopedFactory(), and Container self-injection', async () => {
    const DataSource = createService<{ readonly id: string }>('DataSource');
    const DataAction = createService<{ readonly sourceId: string; readonly resolvedContainer: Container<any> }>('DataAction');
    const disposedActions: string[] = [];

    class RootConfig {
      readonly prefix = 'root';
    }

    let transientCount = 0;

    class TransientModel {
      static readonly inject = [RootConfig] as const;
      readonly id = ++transientCount;
      constructor(readonly config: RootConfig) {}
    }

    class ScopedActionImpl extends Disposable {
      static readonly inject = [DataSource, Container] as const;
      readonly sourceId: string;
      readonly resolvedContainer: Container<any>;

      constructor(source: { readonly id: string }, container: Container<any>) {
        super();
        this.sourceId = source.id;
        this.resolvedContainer = container;
      }

      override dispose(): void {
        disposedActions.push(this.sourceId);
        super.dispose();
      }
    }

    const domainLoadSpy = vi.fn();
    const domainRegisterSpy = vi.fn();

    class DomainResource {
      load(key: string): void {
        domainLoadSpy(key);
      }
      register(item: string): void {
        domainRegisterSpy(item);
      }
    }

    let bootstrapStartSpy = 0;

    class RouterLikeBootstrap extends Bootstrap {
      start(): void {
        bootstrapStartSpy += 1;
      }
      override load(): void {
        this.start();
      }
    }

    const RootLayer = Layer.wire(
      Layer.classes(RootConfig, DomainResource, RouterLikeBootstrap),
      Layer.transient(TransientModel),
      Layer.scopedService(ScopedActionImpl),
      Layer.scopedFactory(DataAction, ({ resolve }) => resolve(ScopedActionImpl)),
    );

    const root = await startContainer(RootLayer);

    // Non-Bootstrap domain services with load/register methods are NOT invoked by container lifecycle
    expect(domainLoadSpy).not.toHaveBeenCalled();
    expect(domainRegisterSpy).not.toHaveBeenCalled();
    // Bootstrap's custom start() method is not called twice by Phase 3
    expect(bootstrapStartSpy).toBe(1);

    // Transient is not eagerly constructed, and each get() returns a new instance
    expect(transientCount).toBe(0);
    const m1 = root.getUnsafe(TransientModel);
    const m2 = root.getUnsafe(TransientModel);
    expect(m1).not.toBe(m2);
    expect(m1.id).toBe(1);
    expect(m2.id).toBe(2);
    expect(m1.config).toBe(root.getUnsafe(RootConfig));

    // Scoped service is constructed per child container with child's env & Container
    const childA = root.createChildUnsafe(Layer.succeed(DataSource, { id: 'A' }), { lazy: true });
    const childB = root.createChildUnsafe(Layer.succeed(DataSource, { id: 'B' }), { lazy: true });

    const actionA1 = childA.getUnsafe(DataAction);
    const actionA2 = childA.getUnsafe(DataAction);
    const actionB = childB.getUnsafe(DataAction);

    expect(actionA1).toBe(actionA2);
    expect(actionA1.sourceId).toBe('A');
    expect(actionA1.resolvedContainer).toBe(childA);
    expect(actionB.sourceId).toBe('B');
    expect(actionB.resolvedContainer).toBe(childB);

    childA.dispose();
    expect(disposedActions).toEqual(['A']);
    expect(root.isDisposed).toBe(false);

    childB.dispose();
    expect(disposedActions).toEqual(['A', 'B']);
    await root.disposeAsync();
  });

  it('supports field/constructor inject(), injectOptional(), injectAll(), injectScope() with inheritance, inspect(), cycles, and DAG load', async () => {
    const disposed = vi.fn();
    const events: string[] = [];

    class BaseRepo extends Bootstrap {
      readonly url = inject(ApiUrl);

      override async load(): Promise<void> {
        events.push('repo:start');
        await Promise.resolve();
        events.push('repo:end');
      }
    }

    class BaseAction {
      readonly url = inject(ApiUrl);
      readonly logger = inject(Logger);
      readonly analytics = injectOptional(Analytics);
      readonly locales = injectAll(LocaleProviders);
    }

    class ChildAction extends BaseAction {
      readonly repo = inject(BaseRepo);

      constructor() {
        super();
        injectScope().onDispose(disposed);
      }
    }

    class ConsumerBootstrap extends Bootstrap {
      readonly repo = inject(BaseRepo);

      override load(): void {
        events.push('consumer:load');
      }
    }

    const AppLayer = Layer.wire(
      Layer.classes(BaseRepo, ChildAction, ConsumerBootstrap),
      Layer.succeed(ApiUrl, 'https://inject.test'),
      Layer.succeed(Logger, { info: () => {} }),
      Layer.contribute(LocaleProviders, () => 'en'),
      Layer.contribute(LocaleProviders, () => 'de'),
    );

    const container = await startContainer(AppLayer);
    const child = container.get(ChildAction);

    expect(child.url).toBe('https://inject.test');
    expect(child.analytics).toBeUndefined();
    expect(child.locales.map(fn => fn())).toEqual(['en', 'de']);
    expect(child.repo).toBe(container.get(BaseRepo));

    // DAG load respected inject() dependency: repo finished before consumer ran
    expect(events).toEqual(['repo:start', 'repo:end', 'consumer:load']);

    // inspect() captured nested inject() dependencies accurately
    const childInspect = container.inspect().services.find(s => s.name === 'ChildAction');
    expect(childInspect?.dependencies).toEqual(expect.arrayContaining(['ApiUrl', 'Logger', 'LocaleProviders', 'BaseRepo']));

    await container.disposeAsync();
    expect(disposed).toHaveBeenCalledTimes(1);

    // Calling inject() outside a Container throws DIError
    expect(() => new BaseAction()).toThrow(DIError);

    // Cycles through inject() are caught with CircularDependencyError
    class CycleA {
      readonly b: CycleB = inject(CycleB);
    }

    class CycleB {
      readonly a: CycleA = inject(CycleA);
    }

    expect(() => createContainer(Layer.classes(CycleA, CycleB))).toThrow(CircularDependencyError);
  });
});
