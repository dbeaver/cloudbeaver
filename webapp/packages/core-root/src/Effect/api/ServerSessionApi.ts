/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  changeSessionLanguage,
  openSession,
  readSessionLog,
  sessionPermissions,
  sessionState,
  touchSession,
  updateSession,
} from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class ServerSessionApi extends Context.Service<ServerSessionApi>()('cloudbeaver/ServerSessionApi', {
  make: GraphQLClient.make(
    GraphQLGroup.make(changeSessionLanguage, openSession, readSessionLog, sessionPermissions, sessionState, touchSession, updateSession),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
