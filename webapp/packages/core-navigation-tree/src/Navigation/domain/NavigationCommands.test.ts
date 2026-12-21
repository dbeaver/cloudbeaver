/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import * as operations from '@cloudbeaver/core-sdk/effect/navigation';
import { Effect, Layer, Option } from 'effect';
import { describe, expect, it } from 'vitest';

import { NavigationApi } from '../api/NavigationApi.js';
import { navigationNode } from '../state/NavigationKey.js';
import { NavigationChanges } from './NavigationChanges.js';
import type { NavigationCommandImpact } from './NavigationCommandImpact.js';
import { NavigationCommands } from './NavigationCommands.js';
import { NavigationCommandScope } from './NavigationCommandScope.js';
import { NavigationWriteLanes } from './NavigationWriteLanes.js';

describe('NavigationCommands', () => {
  it('keeps acknowledged deletes when a later subject is no longer current', async () => {
    const partition = {
      sessionIncarnation: 'session',
      projectId: 'project',
      projectIncarnation: 'project-1',
      connectionId: null,
      connectionIncarnation: null,
    };
    const parent = navigationNode(partition, 'node://project');
    const first = { node: navigationNode(partition, `${parent.uri}/first`), parent };
    const second = { node: navigationNode(partition, `${parent.uri}/second`), parent };
    const third = { node: navigationNode(partition, `${parent.uri}/third`), parent };
    const sent: string[] = [];
    const impacts: NavigationCommandImpact[] = [];
    let entries = 0;
    const unexpected = <Operation>(operation: Operation) => Object.assign(() => Effect.die('Unexpected navigation request'), { operation });

    const commands = NavigationCommands.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.succeed(NavigationApi, {
            navNodeChildren: unexpected(operations.navNodeChildren),
            navNodeObjectChildren: unexpected(operations.navNodeObjectChildren),
            navNodeObjectInfo: unexpected(operations.navNodeObjectInfo),
            navNodeInfo: unexpected(operations.navNodeInfo),
            getNodeParents: unexpected(operations.getNodeParents),
            getNavNodeFullName: unexpected(operations.getNavNodeFullName),
            navRefreshNode: unexpected(operations.navRefreshNode),
            navRenameNode: unexpected(operations.navRenameNode),
            navMoveTo: unexpected(operations.navMoveTo),
            navSetFolderFilter: unexpected(operations.navSetFolderFilter),
            navDeleteNodes: Object.assign(
              ({ nodePaths }: operations.navDeleteNodes.Variables) =>
                Effect.gen(function* deleteFixture() {
                  const admission = Option.getOrUndefined(yield* Effect.serviceOption(GraphQLRequestAdmission));
                  admission?.enter();
                  sent.push(...nodePaths);

                  const data = { navDeleteNodes: 1 };

                  return { ...data, data, errors: [] };
                }),
              { operation: operations.navDeleteNodes },
            ),
          }),
          NavigationChanges.layer(impact =>
            Effect.sync(() => {
              impacts.push(impact);
            }),
          ),
          NavigationCommandScope.layer(ref => ref.uri !== third.node.uri && (ref.uri !== first.node.uri || sent.length === 0)),
          NavigationWriteLanes.layer,
        ),
      ),
    );
    const attempt = Effect.gen(function* deleteNodes() {
      const service = yield* NavigationCommands;

      return yield* service.deleteSequentially([first, second, third]);
    }).pipe(
      Effect.provide(commands),
      Effect.provideService(GraphQLRequestAdmission, {
        enter: () => {
          entries++;
        },
      }),
    );

    await expect(Effect.runPromise(attempt)).rejects.toMatchObject({
      _tag: 'NavigationDeleteFailed',
      failed: third,
      completed: [
        expect.objectContaining({ _tag: 'Acknowledged', subject: first }),
        expect.objectContaining({ _tag: 'Acknowledged', subject: second }),
      ],
    });
    expect(entries).toBe(2);
    expect(sent).toEqual([first.node.uri, second.node.uri]);
    expect(impacts.map(impact => impact._tag)).toEqual(['Deleted', 'Deleted']);
  });
});
