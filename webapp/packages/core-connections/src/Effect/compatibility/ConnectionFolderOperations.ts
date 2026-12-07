/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppAuthService } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { createConnectionFolder, getConnectionFolders } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

import type { ConnectionFolder } from '../../ConnectionFolder.js';

const client = GraphQLClient.make(GraphQLGroup.make(getConnectionFolders, createConnectionFolder));

/** Folder content belongs to the navigator; validation uses an exact read with no folder cache. */
@injectable(() => [EffectCompatibilityBootstrap, AppAuthService])
export class ConnectionFolderOperations {
  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly appAuthService: AppAuthService,
  ) {}

  async exists(projectId: string, folderId: string, admitted: () => boolean): Promise<boolean> {
    const { session, enter, transport } = await this.capture(admitted);
    const { folders } = await Effect.runPromise(
      session.run(
        client.pipe(
          Effect.flatMap(api => api.getConnectionFolders({ projectId })),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter }),
        ),
      ),
    );

    enter();

    return folders.some(folder => folder.id === folderId && folder.projectId === projectId);
  }

  async create(projectId: string, name: string, parentFolderPath: string | undefined, admitted: () => boolean): Promise<ConnectionFolder> {
    const { enter, transport } = await this.capture(admitted);
    const { folder } = await Effect.runPromise(
      client.pipe(
        Effect.flatMap(api => api.createConnectionFolder({ projectId, folderName: name, parentFolderPath })),
        Effect.provide(transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, { enter }),
      ),
    );

    if (folder.projectId !== projectId) {
      throw new Error('The connection folder acknowledgement did not match the requested project');
    }

    return { ...folder, description: folder.description ?? undefined };
  }

  private async capture(admitted: () => boolean) {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active || !admitted()) {
      throw new Error('The connection folder operation is no longer admitted');
    }

    if (await this.appAuthService.isAuthNeeded()) {
      throw new Error('The connection folder operation requires authentication');
    }

    const enter = () => {
      if (!session.active || !admitted() || !this.appAuthService.authenticated) {
        throw new Error('The connection folder operation is no longer admitted');
      }
    };

    enter();
    const transport = session.registry.get(sessionGraphQLTransport);

    if (!transport) {
      throw new Error('The connection folder session has no GraphQL transport');
    }

    return { session, enter, transport };
  }
}
