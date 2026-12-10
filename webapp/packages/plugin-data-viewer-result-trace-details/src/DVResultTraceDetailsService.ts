/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLService } from '@cloudbeaver/core-sdk';

export class DVResultTraceDetailsService {
  static readonly inject = [GraphQLService] as const;

  constructor(private readonly graphQLService: GraphQLService) {}

  async getTraceDetails(projectId: string, connectionId: string, contextId: string, resultsId: string) {
    const trace = await this.graphQLService.sdk.getSqlDynamicTrace({
      projectId,
      connectionId,
      contextId,
      resultsId,
    });

    return trace;
  }
}
