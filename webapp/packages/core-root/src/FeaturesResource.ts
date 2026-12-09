/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { makeObservable, observable } from 'mobx';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type WebFeatureSet } from '@cloudbeaver/core-sdk';

import { EAdminPermission } from './EAdminPermission.js';
import { SessionPermissions, type SessionPermissionsResource } from './SessionPermissionsResource.js';

export type ApplicationFeature = WebFeatureSet;

export class FeaturesResource extends CachedDataResource<ApplicationFeature[]> {
  readonly releaseListeners: () => void;
  private baseFeatures: string[];

  constructor(
    private readonly graphQLService: GraphQLService,
    sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super(() => []);

    this.baseFeatures = [];
    const stopRequirement = sessionPermissionsResource.subscribeRequirement(this, EAdminPermission.admin);
    const stopOutdate = sessionPermissionsResource.subscribeOutdate(this);
    this.releaseListeners = () => {
      stopOutdate();
      stopRequirement();
    };

    makeObservable<this, 'baseFeatures'>(this, {
      baseFeatures: observable,
    });
  }

  isBase(id: string) {
    return this.baseFeatures.includes(id);
  }

  setBaseFeatures(features: string[]) {
    this.baseFeatures = features;
  }

  protected async loader(): Promise<ApplicationFeature[]> {
    const { features } = await this.graphQLService.sdk.listFeatureSets();

    return features;
  }
}

export class ApplicationFeatures extends Context.Service<ApplicationFeatures, FeaturesResource>()('@cloudbeaver/core-root/ApplicationFeatures') {
  static readonly layer = Layer.effect(
    ApplicationFeatures,
    Effect.gen(function* makeApplicationFeatures() {
      const graphQL = yield* GraphQLTransport;
      const permissions = yield* SessionPermissions;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new FeaturesResource(graphQL, permissions)),
        resource => Effect.sync(resource.releaseListeners),
      );
    }),
  );
}

export function sortFeature(a: ApplicationFeature, b: ApplicationFeature): number {
  return a.label.localeCompare(b.label);
}
