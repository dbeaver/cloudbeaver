/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { buildTarget, trackInstance, type IBuildState, type IEnvResolver, type Thunk } from './build.js';
import type { LayerNode, ServiceLifetime } from './layer.js';
import { createService, formatServiceId, type AnyMultiServiceTag, type AnyServiceId } from './service.js';

export type SingleNode = Extract<LayerNode, { _tag: 'Single' }>;

export interface IServiceBinding {
  readonly lifetime: ServiceLifetime;
  readonly lazy: boolean;
  readonly thunk: Thunk;
  /** Set for scoped services: each child container builds its own instance from this node. */
  readonly scopedNode?: SingleNode;
}

type Contributions = ReadonlyMap<AnyMultiServiceTag, ReadonlyMap<symbol, Thunk>>;

export interface ICompiledLayer {
  readonly services: ReadonlyMap<AnyServiceId, IServiceBinding>;
  readonly effects: ReadonlyMap<symbol, Thunk>;
  readonly contributions: Contributions;
}

export interface ICompileContext extends IBuildState {
  /** Resolves scoped services, which are built by the container that asks for them. */
  readonly resolveScoped: (token: AnyServiceId) => unknown;
}

type Overrides = ReadonlyMap<AnyServiceId, IServiceBinding>;

const EMPTY_LAYER: ICompiledLayer = {
  services: new Map(),
  effects: new Map(),
  contributions: new Map(),
};

/**
 * Turns a layer tree into service bindings. Bindings are thunks: nothing is built here,
 * services are constructed when a thunk is first called.
 */
export function compileLayer(node: LayerNode, env: IEnvResolver, ctx: ICompileContext): ICompiledLayer {
  return new LayerCompiler(ctx).compile(node, env, new Map(), new Map(), false);
}

class LayerCompiler {
  constructor(private readonly ctx: ICompileContext) {}

  /**
   * @param overrides bindings from enclosing `override()` calls; they replace matching tokens anywhere below.
   * @param memo built singletons by node id, so a node shared by several branches is built once.
   * @param overridden whether `node` is inside the replacement part of an `override()`.
   */
  compile(node: LayerNode, env: IEnvResolver, overrides: Overrides, memo: Map<symbol, unknown>, overridden: boolean): ICompiledLayer {
    switch (node._tag) {
      case 'Empty':
        return EMPTY_LAYER;

      case 'Single':
        return {
          ...EMPTY_LAYER,
          services: new Map([[node.token, this.bindSingle(node, env, memo, overridden)]]),
        };

      case 'Effect': {
        const thunk = memoize(memo, node.id, () => {
          // An effect has no token of its own; this one only names it in a circular dependency error.
          const token = createService<unknown>(`effect:${node.name}`);
          const built = buildTarget(this.ctx, { id: node.id, token, name: node.name, build: node.build }, env);

          trackInstance(this.ctx, built, { name: `effect:${node.name}`, stage: node.stage, overridden });

          return built.instance;
        });

        return { ...EMPTY_LAYER, effects: new Map([[node.id, thunk]]) };
      }

      case 'Contribute': {
        const name = `contribute:${node.token.id}`;
        const thunk = memoize(memo, node.id, () => {
          const built = buildTarget(this.ctx, { id: node.id, token: node.token, name, build: node.build }, env);
          trackInstance(this.ctx, built, { name, overridden, onlyManaged: true });

          return built.instance;
        });

        return { ...EMPTY_LAYER, contributions: new Map([[node.token, new Map([[node.id, thunk]])]]) };
      }

      case 'Merge':
        return mergeCompiled(this.compile(node.left, env, overrides, memo, overridden), this.compile(node.right, env, overrides, memo, overridden));

      case 'Wire':
        return this.compileWire(node.layers, env, overrides, memo, overridden);

      case 'Provide': {
        const provider = this.compile(node.provider, env, overrides, memo, overridden);
        const targetEnv = extendEnv(
          env,
          token => overrides.get(token)?.thunk ?? provider.services.get(token)?.thunk,
          () => provider.contributions,
        );

        const target = this.compile(node.target, targetEnv, overrides, memo, overridden);

        if (node.mergeOutput) {
          return mergeCompiled(provider, target);
        }

        return { ...target, effects: mergeMaps(provider.effects, target.effects) };
      }

      case 'Override':
        return this.compileOverride(node.base, node.overrides, env, overrides, memo, overridden);

      case 'Fresh':
        return this.compile(node.inner, env, overrides, new Map(), overridden);
    }
  }

  private bindSingle(node: SingleNode, env: IEnvResolver, memo: Map<symbol, unknown>, overridden: boolean): IServiceBinding {
    const target = { id: node.id, token: node.token, name: formatServiceId(node.token), build: node.build };

    switch (node.lifetime ?? 'singleton') {
      case 'transient':
        return {
          lifetime: 'transient',
          lazy: true,
          thunk: () => buildTarget(this.ctx, target, env).instance,
        };

      case 'scoped':
        return {
          lifetime: 'scoped',
          lazy: true,
          thunk: () => this.ctx.resolveScoped(node.token),
          scopedNode: node,
        };

      case 'singleton':
        return {
          lifetime: 'singleton',
          lazy: node.lazy ?? false,
          thunk: memoize(memo, node.id, () => {
            const built = buildTarget(this.ctx, target, env);
            trackInstance(this.ctx, built, { name: target.name, overridden });

            return built.instance;
          }),
        };
    }
  }

  /** Layers inside `wire()` can depend on each other regardless of their order. */
  private compileWire(
    layers: readonly LayerNode[],
    env: IEnvResolver,
    overrides: Overrides,
    memo: Map<symbol, unknown>,
    overridden: boolean,
  ): ICompiledLayer {
    const services = new Map<AnyServiceId, IServiceBinding>();
    const effects = new Map<symbol, Thunk>();
    const contributions = new Map<AnyMultiServiceTag, Map<symbol, Thunk>>();

    // Thunks are called after compilation, so siblings see each other's bindings.
    const wireEnv = extendEnv(
      env,
      token => overrides.get(token)?.thunk ?? services.get(token)?.thunk,
      () => contributions,
    );

    for (const child of layers) {
      if (child._tag === 'Single') {
        // A decorator reads its own token from the base, but its siblings see the replacement.
        const childEnv = overridden
          ? { ...wireEnv, resolveSingle: (token: AnyServiceId) => (token === child.token ? env.resolveSingle(token) : wireEnv.resolveSingle(token)) }
          : wireEnv;

        services.set(child.token, this.bindSingle(child, childEnv, memo, overridden));
        continue;
      }

      const compiled = this.compile(child, wireEnv, overrides, memo, overridden);

      copyInto(services, compiled.services);
      copyInto(effects, compiled.effects);
      addContributions(contributions, compiled.contributions);
    }

    return { services, effects, contributions };
  }

  /**
   * The replacement layers are compiled first, so `base` resolves the replaced tokens to them.
   * A replacement that wraps the token it replaces (a decorator) still resolves that token to `base`.
   */
  private compileOverride(
    baseNode: LayerNode,
    replacementNode: LayerNode,
    env: IEnvResolver,
    overrides: Overrides,
    memo: Map<symbol, unknown>,
    overridden: boolean,
  ): ICompiledLayer {
    let base: ICompiledLayer = EMPTY_LAYER;
    const replacedTokens = collectProvidedTokens(replacementNode);

    const replacementEnv = extendEnv(
      env,
      token => (replacedTokens.has(token) ? undefined : overrides.get(token)?.thunk) ?? base.services.get(token)?.thunk,
      () => base.contributions,
    );

    const replacement = this.compile(replacementNode, replacementEnv, overrides, memo, true);

    // Outer overrides win over inner ones.
    const baseOverrides = mergeMaps(replacement.services, overrides);
    const baseEnv = extendEnv(
      env,
      token => baseOverrides.get(token)?.thunk,
      () => replacement.contributions,
    );

    base = this.compile(baseNode, baseEnv, baseOverrides, memo, overridden);

    return mergeCompiled(base, replacement);
  }
}

/** Wraps `build` so it runs once per `memo`. */
function memoize(memo: Map<symbol, unknown>, id: symbol, build: () => unknown): Thunk {
  return () => {
    if (memo.has(id)) {
      return memo.get(id);
    }

    const value = build();
    memo.set(id, value);

    return value;
  };
}

/** Looks up `findSingle` and `contributions()` first, then falls back to `env`. */
function extendEnv(env: IEnvResolver, findSingle: (token: AnyServiceId) => Thunk | undefined, contributions: () => Contributions): IEnvResolver {
  return {
    resolveSingle: token => findSingle(token) ?? env.resolveSingle(token),
    resolveMulti: token => {
      const inherited = env.resolveMulti(token);
      const local = contributions().get(token);

      // An enclosing wire already exports nested contributions. Merge by registration, not by value.
      return local === undefined ? inherited : mergeMaps(inherited, local);
    },
  };
}

/** Bindings from `right` replace those from `left`; contributions from both are kept. */
function mergeCompiled(left: ICompiledLayer, right: ICompiledLayer): ICompiledLayer {
  return {
    services: mergeMaps(left.services, right.services),
    effects: mergeMaps(left.effects, right.effects),
    contributions: mergeContributions(left.contributions, right.contributions),
  };
}

function mergeMaps<K, V>(left: ReadonlyMap<K, V>, right: ReadonlyMap<K, V>): Map<K, V> {
  return copyInto(new Map(left), right);
}

function copyInto<K, V>(target: Map<K, V>, source: ReadonlyMap<K, V>): Map<K, V> {
  for (const [key, value] of source) {
    target.set(key, value);
  }

  return target;
}

function mergeContributions(left: Contributions, right: Contributions): Contributions {
  if (left.size === 0) {
    return right;
  }

  if (right.size === 0) {
    return left;
  }

  return addContributions(addContributions(new Map(), left), right);
}

function addContributions(target: Map<AnyMultiServiceTag, Map<symbol, Thunk>>, source: Contributions): Map<AnyMultiServiceTag, Map<symbol, Thunk>> {
  for (const [token, items] of source) {
    let bucket = target.get(token);

    if (bucket === undefined) {
      bucket = new Map();
      target.set(token, bucket);
    }

    copyInto(bucket, items);
  }

  return target;
}

function collectProvidedTokens(node: LayerNode, target = new Set<AnyServiceId>()): Set<AnyServiceId> {
  switch (node._tag) {
    case 'Empty':
    case 'Effect':
    case 'Contribute':
      break;
    case 'Single':
      target.add(node.token);
      break;
    case 'Merge':
      collectProvidedTokens(node.left, target);
      collectProvidedTokens(node.right, target);
      break;
    case 'Wire':
      for (const child of node.layers) {
        collectProvidedTokens(child, target);
      }

      break;
    case 'Provide':
      if (node.mergeOutput) {
        collectProvidedTokens(node.provider, target);
      }

      collectProvidedTokens(node.target, target);
      break;
    case 'Override':
      collectProvidedTokens(node.base, target);
      collectProvidedTokens(node.overrides, target);
      break;
    case 'Fresh':
      collectProvidedTokens(node.inner, target);
      break;
  }

  return target;
}
