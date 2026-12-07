/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  clearConnectionNavigatorSettings,
  getUserConnectionsNavigatorViewSettings,
  setConnectionNavigatorSettings,
} from '@cloudbeaver/core-sdk/effect/connections';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export type NavigatorSettingsCommand =
  | { readonly type: 'Set'; readonly input: setConnectionNavigatorSettings.Variables }
  | { readonly type: 'Clear'; readonly input: clearConnectionNavigatorSettings.Variables };

export class ConnectionNavigatorView extends Context.Service<ConnectionNavigatorView>()('cloudbeaver/ConnectionNavigatorView', {
  make: Effect.map(
    GraphQLClient.make(GraphQLGroup.make(getUserConnectionsNavigatorViewSettings, setConnectionNavigatorSettings, clearConnectionNavigatorSettings)),
    client => ({
      read: (input: getUserConnectionsNavigatorViewSettings.Variables) =>
        Effect.map(client.getUserConnectionsNavigatorViewSettings(input), result => result.connections),
      write: (command: NavigatorSettingsCommand) =>
        Effect.map(
          command.type === 'Set' ? client.setConnectionNavigatorSettings(command.input) : client.clearConnectionNavigatorSettings(command.input),
          result => result.connection,
        ),
    }),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
