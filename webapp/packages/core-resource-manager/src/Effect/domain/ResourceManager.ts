/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  NavigationWriteLanes,
  type NavigationBindings,
  type NavigationInvalidation,
  type NavigationNodeRef,
} from '@cloudbeaver/core-navigation-tree';
import type {
  createResource,
  deleteResource,
  getResourceList,
  moveResource,
  setResourceProperty,
  writeResourceContent,
} from '@cloudbeaver/core-sdk/effect/resource-manager';
import { Context, Data, Effect, Layer } from 'effect';

import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';

import { ResourceManagerApi } from '../api/ResourceManagerApi.js';
import { ResourceManagerPublication } from './ResourceManagerPublication.js';

export type ResourceManagerCommand =
  | { readonly _tag: 'Create'; readonly input: createResource.Variables }
  | { readonly _tag: 'Move'; readonly input: moveResource.Variables }
  | { readonly _tag: 'Delete'; readonly input: deleteResource.Variables }
  | { readonly _tag: 'WriteText'; readonly input: writeResourceContent.Variables }
  | { readonly _tag: 'Properties'; readonly input: readonly setResourceProperty.Variables[] };

export type ResourceManagerWriteEvidence = {
  readonly enter: (index: number) => void;
  readonly acknowledge: (index: number, value: unknown) => void;
  readonly reject: (index: number) => void;
  readonly unconfirm: (index: number, value: unknown) => void;
  readonly shouldWrite: (index: number) => boolean;
};

export class ResourceManagerRejected extends Data.TaggedError('ResourceManagerRejected')<{
  readonly command: ResourceManagerCommand['_tag'];
  readonly index: number;
}> {}

export class ResourceManagerUnconfirmed extends Data.TaggedError('ResourceManagerUnconfirmed')<{
  readonly command: ResourceManagerCommand['_tag'];
  readonly value: unknown;
}> {}

export class ResourceManagerIncomplete extends Data.TaggedError('ResourceManagerIncomplete')<{
  readonly projectId: string;
  readonly name: string;
}> {}

export class ResourceManager extends Context.Service<ResourceManager>()('cloudbeaver/ResourceManager', {
  make: (navigation: Pick<NavigationBindings, 'state' | 'projectPartition'>) =>
    Effect.gen(function* makeResourceManager() {
      const api = yield* ResourceManagerApi;
      const lanes = yield* NavigationWriteLanes;
      const pending = new Set<WeakRef<ResourceManagerPublication>>();

      return {
        projectPartition: navigation.projectPartition,
        capture: (
          incarnation: string,
          nodes: readonly NavigationNodeRef[],
          parents: readonly NavigationNodeRef[],
          ownerCurrent: () => boolean,
          creatable: readonly number[] = [],
          identityCurrent?: (refs: readonly NavigationNodeRef[]) => boolean,
        ) =>
          new ResourceManagerPublication(
            incarnation,
            nodes,
            parents,
            ownerCurrent,
            navigation,
            pending,
            nodes.filter((_, index) => creatable.includes(index)),
            identityCurrent,
          ),
        readList: (input: getResourceList.Variables) => {
          const captured = { ...input };
          return Effect.gen(function* readResourceManagerList() {
            const result = yield* api.getResourceList(captured);

            if (captured.includeProperties) {
              for (const resource of result.resources) {
                if (resource.properties === undefined) {
                  return yield* Effect.fail(new ResourceManagerIncomplete({ projectId: captured.projectId, name: resource.name }));
                }
              }
            }

            return result;
          });
        },
        readText: api.readResource,
        write: (
          command: ResourceManagerCommand,
          origin: ResourceManagerPublication,
          receipt: ResourceManagerWriteEvidence,
          onAcknowledged?: () => void,
        ) =>
          lanes.withWrites(
            [...origin.nodes, ...origin.parents],
            Effect.gen(function* executeResourceManagerWrite() {
              yield* Effect.sync(origin.endRead);
              const send = <A, E>(index: number, request: Effect.Effect<A, E>, value: (result: A) => unknown) =>
                Effect.uninterruptibleMask(restore =>
                  Effect.gen(function* submitResourceManagerRequest() {
                    yield* Effect.sync(origin.assertCurrent);
                    let entered = false;

                    const response = yield* restore(
                      request.pipe(
                        Effect.provideService(GraphQLRequestAdmission, {
                          enter: () => {
                            origin.assertCurrent();
                            receipt.enter(index);
                            entered = true;
                            origin.assertCurrent();
                          },
                        }),
                      ),
                    ).pipe(
                      Effect.onError(() =>
                        Effect.sync(() => {
                          if (entered && origin.isRelevant()) {
                            origin.impact(
                              [
                                ...origin.nodes.map(node => ({ _tag: 'Subtree' as const, node })),
                                ...origin.parents.map(parent => ({ _tag: 'Parent' as const, parent })),
                              ],
                              command._tag !== 'Properties',
                            );
                          }
                        }),
                      ),
                    );

                    const acknowledgement = value(response);

                    if (acknowledgement === false) {
                      yield* Effect.sync(() => receipt.reject(index));
                      return yield* Effect.fail(new ResourceManagerRejected({ command: command._tag, index }));
                    }

                    if (acknowledgement === null) {
                      yield* Effect.sync(() => receipt.unconfirm(index, acknowledgement));
                      yield* Effect.sync(() =>
                        origin.impact(
                          [
                            ...origin.nodes.map(node => ({ _tag: 'Subtree' as const, node })),
                            ...origin.parents.map(parent => ({ _tag: 'Parent' as const, parent })),
                          ],
                          command._tag !== 'Properties',
                        ),
                      );

                      return yield* Effect.fail(new ResourceManagerUnconfirmed({ command: command._tag, value: acknowledgement }));
                    }

                    yield* Effect.sync(() => {
                      receipt.acknowledge(index, acknowledgement);
                      origin.impact(impacts(command, origin), command._tag !== 'Properties');
                      onAcknowledged?.();
                    });

                    return response;
                  }),
                );

              switch (command._tag) {
                case 'Create':
                  yield* send(
                    0,
                    Effect.suspend(() => api.createResource(command.input)),
                    result => result.rmCreateResource,
                  );

                  break;
                case 'Move':
                  yield* send(
                    0,
                    Effect.suspend(() => api.moveResource(command.input)),
                    result => result.rmMoveResource,
                  );

                  break;
                case 'Delete':
                  yield* send(
                    0,
                    Effect.suspend(() => api.deleteResource(command.input)),
                    result => result.rmDeleteResource,
                  );

                  break;
                case 'WriteText':
                  yield* send(
                    0,
                    Effect.suspend(() => api.writeResourceContent(command.input)),
                    result => result.rmWriteResourceStringContent,
                  );

                  break;
                case 'Properties':
                  for (const [index, input] of command.input.entries()) {
                    if (!receipt.shouldWrite(index)) {
                      continue;
                    }

                    yield* send(
                      index,
                      Effect.suspend(() => api.setResourceProperty(input)),
                      result => result.properties,
                    );
                  }

                  break;
              }
            }),
          ),
      };
    }),
}) {
  static layer(
    navigation: Pick<NavigationBindings, 'state' | 'projectPartition'>,
  ): Layer.Layer<ResourceManager, never, Effect.Services<ReturnType<typeof ResourceManager.make>>> {
    return Layer.effect(this, this.make(navigation));
  }
}

function impacts(command: ResourceManagerCommand, origin: ResourceManagerPublication): readonly NavigationInvalidation[] {
  const parents: NavigationInvalidation[] = origin.parents.map(parent => ({ _tag: 'Parent', parent }));
  const node = origin.nodes[0]!;

  switch (command._tag) {
    case 'Create':
    case 'WriteText':
      return [{ _tag: 'Created', node, parent: origin.parents[0]! }, ...parents];
    case 'Delete':
      return [{ _tag: 'Remove', node }, ...parents];
    case 'Move':
      return [{ _tag: 'Remove', node }, { _tag: 'Created', node: origin.nodes[1]!, parent: origin.parents[1]! }, ...parents];
    default:
      return [{ _tag: 'Subtree', node }, ...parents];
  }
}
