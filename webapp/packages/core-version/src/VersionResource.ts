/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';
import { computed, makeObservable, observable } from 'mobx';

import { CachedMapResource, resourceKeyList } from '@cloudbeaver/core-resource';
import { type ProductInfoResource, ServerProductInfo } from '@cloudbeaver/core-root';

import { getLatestVersion, getVersionReleaseNotes, normalizeVersions } from './versionMetadata.js';

export interface IVersion {
  number: string;
  date: string;
  releaseNotes: string;
  patches?: { patchNumber: number; date?: string; releaseNotes: string }[];
}

interface IVersions {
  latestVersion?: string;
  versions?: IVersion[];
}

export class VersionResource extends CachedMapResource<string, IVersion> {
  private latestVersionNumber: string | null;

  get latest(): IVersion | undefined {
    return getLatestVersion(this.values, this.latestVersionNumber);
  }

  constructor(private readonly productInfoResource: ProductInfoResource) {
    super();

    this.latestVersionNumber = null;
    this.releaseListeners = this.subscribePreload(this.productInfoResource, () => undefined);

    makeObservable<this, 'latestVersionNumber'>(this, {
      latestVersionNumber: observable.ref,
      latest: computed,
    });
  }

  readonly releaseListeners: () => void;

  getReleaseNotes(number: string): IVersion[] {
    return getVersionReleaseNotes(this.values, number);
  }

  protected async loader(): Promise<Map<string, IVersion>> {
    const versionLink = this.productInfoResource.data?.latestVersionInfo;

    if (!versionLink) {
      return this.data;
    }

    try {
      const response = await fetch(versionLink, {
        cache: 'no-cache',
      });

      const json = (await response.json()) as IVersions;

      if (json.latestVersion) {
        this.latestVersionNumber = json.latestVersion;
      }

      if (!json.versions) {
        return this.data;
      }

      const versions = normalizeVersions(json.versions);
      this.replace(resourceKeyList(versions.map(version => version.number)), versions);
    } catch (exception: any) {
      throw new Error('versions_load_fail', { cause: exception });
    }

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class VersionCatalog extends Context.Service<VersionCatalog, Effect.Effect<VersionResource>>()('@cloudbeaver/core-version/VersionCatalog') {
  static readonly layer = Layer.effect(
    VersionCatalog,
    Effect.gen(function* makeVersionCatalog() {
      const product = yield* ServerProductInfo;

      const scope = yield* Effect.scope;
      return yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new VersionResource(product)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));
    }),
  );
}
