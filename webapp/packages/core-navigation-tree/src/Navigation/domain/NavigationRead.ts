/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNodeInfo, navNodeInfo, navNodeObjectChildren } from '@cloudbeaver/core-sdk/effect/navigation';
import { Context, Effect, Layer } from 'effect';

import { NavigationApi } from '../api/NavigationApi.js';
import { NavigationInvalidNodeResponse } from './errors/NavigationInvalidNodeResponse.js';
import { NavigationIncompleteSelection } from './errors/NavigationIncompleteSelection.js';
import { NavigationInvalidPage } from './errors/NavigationInvalidPage.js';

export type NavigationSelection = Readonly<Pick<navNodeInfo.Variables, 'withDetails' | 'withFilters'>>;
export type NavigationObjectRow = Readonly<Pick<navNodeObjectChildren.Result['navNodeChildren'][number], 'uri' | 'nodeType' | 'databaseObject'>>;

export type NavigationChildrenRequest = {
  readonly parentPath: string;
  readonly offset: number;
  readonly limit: number;
  readonly selection: NavigationSelection;
  readonly withObjectProperties?: boolean;
};

export type NavigationNodeRequest = {
  readonly nodePath: string;
  readonly selection: NavigationSelection;
  readonly withObjectProperties?: boolean;
};

function captureSelection(selection: NavigationSelection): NavigationSelection {
  return Object.freeze({ withDetails: selection.withDetails, withFilters: selection.withFilters });
}

function requireSelection(node: NavNodeInfo, selection: NavigationSelection) {
  if (selection.withDetails && node.nodeDetails === undefined) {
    return Effect.fail(new NavigationIncompleteSelection({ nodePath: node.uri, field: 'nodeDetails' }));
  }

  if (selection.withFilters && node.filter === undefined) {
    return Effect.fail(new NavigationIncompleteSelection({ nodePath: node.uri, field: 'filter' }));
  }

  return Effect.void;
}

export class NavigationRead extends Context.Service<NavigationRead>()('cloudbeaver/NavigationRead', {
  make: Effect.gen(function* makeNavigationRead() {
    const api = yield* NavigationApi;

    return {
      readChildrenFresh: (request: NavigationChildrenRequest) =>
        Effect.gen(function* readChildrenFresh() {
          const { parentPath, offset, limit } = request;

          if (!Number.isInteger(offset) || offset < 0 || offset > 2 ** 31 - 1) {
            return yield* new NavigationInvalidPage({ parentPath, offset, limit, field: 'offset' });
          }

          if (!Number.isInteger(limit) || limit <= 0 || limit > 2 ** 31 - 1) {
            return yield* new NavigationInvalidPage({ parentPath, offset, limit, field: 'limit' });
          }

          const selection = captureSelection(request.selection);
          const variables = { parentPath, offset, limit, ...selection };
          const result = yield* request.withObjectProperties
            ? api.navNodeObjectChildren(variables).pipe(
                Effect.map(({ navNodeInfo, navNodeChildren }) => {
                  const objectRows: NavigationObjectRow[] = [];
                  const children = navNodeChildren.map(({ databaseObject, ...info }) => {
                    objectRows.push({ uri: info.uri, nodeType: info.nodeType, databaseObject });
                    return info;
                  });

                  return { navNodeInfo, navNodeChildren: children, objectRows };
                }),
              )
            : api.navNodeChildren(variables).pipe(Effect.map(result => ({ ...result, objectRows: undefined })));

          if (result.navNodeInfo.uri !== parentPath || result.navNodeChildren.length > limit) {
            return yield* new NavigationInvalidNodeResponse({ nodePath: parentPath });
          }

          yield* requireSelection(result.navNodeInfo, selection);
          yield* Effect.forEach(result.navNodeChildren, node => requireSelection(node, selection), { discard: true });
          const returnedCount = result.navNodeChildren.length;

          return Object.freeze({
            parentPath,
            offset,
            limit,
            selection,
            parent: result.navNodeInfo,
            children: result.navNodeChildren,
            ...(result.objectRows !== undefined && { objectRows: result.objectRows }),
            returnedCount,
            endOffset: returnedCount < limit ? offset + returnedCount : null,
          });
        }),
      readNodeFresh: (request: NavigationNodeRequest) =>
        Effect.gen(function* readNodeFresh() {
          const { nodePath } = request;
          const selection = captureSelection(request.selection);
          const variables = { nodePath, ...selection };
          const result = yield* request.withObjectProperties
            ? api.navNodeObjectInfo(variables).pipe(
                Effect.map(({ navNodeInfo: { databaseObject, ...node } }) => ({
                  navNodeInfo: node,
                  objectRow: { uri: node.uri, nodeType: node.nodeType, databaseObject } satisfies NavigationObjectRow,
                })),
              )
            : api.navNodeInfo(variables).pipe(Effect.map(result => ({ ...result, objectRow: undefined })));

          if (result.navNodeInfo.uri !== nodePath) {
            return yield* new NavigationInvalidNodeResponse({ nodePath });
          }

          yield* requireSelection(result.navNodeInfo, selection);

          return Object.freeze({ nodePath, selection, node: result.navNodeInfo, objectRow: result.objectRow });
        }),
      readAncestorsFresh: (request: NavigationNodeRequest) =>
        Effect.gen(function* readAncestorsFresh() {
          const { nodePath } = request;
          const selection = captureSelection(request.selection);
          const result = yield* api.getNodeParents({ nodePath, ...selection });
          yield* requireSelection(result.node, selection);
          yield* Effect.forEach(result.parents, node => requireSelection(node, selection), { discard: true });

          return Object.freeze({ nodePath, selection, node: result.node, ancestors: result.parents });
        }),
      readFullNameFresh: (nodePath: string) =>
        Effect.map(api.getNavNodeFullName({ nodePath }), result => Object.freeze({ nodePath, fullName: result.navNodeInfo.fullName })),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
