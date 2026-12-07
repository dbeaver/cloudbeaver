/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { createConnectionParam, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { ResultDataFormat, type SqlResultRow, type UpdateResultsDataBatchScriptMutationVariables } from '@cloudbeaver/core-sdk';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { updateResultsDataBatchScript } from '@cloudbeaver/core-sdk/effect/sql';
import { DocumentEditAction, type IDatabaseDataModel, ResultSetDataSource, ResultSetEditAction } from '@cloudbeaver/plugin-data-viewer';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

const ScriptPreviewDialog = importLazyComponent(() => import('./ScriptPreviewDialog.js').then(m => m.ScriptPreviewDialog));
const previewApi = GraphQLClient.make(GraphQLGroup.make(updateResultsDataBatchScript));

@injectable(() => [EffectCompatibilityBootstrap, CommonDialogService, NotificationService])
export class ScriptPreviewService {
  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
  ) {}

  async open(model: IDatabaseDataModel<ResultSetDataSource>, resultIndex: number): Promise<void> {
    const session = this.effects.application.current;

    if (!session?.active) {
      return;
    }

    try {
      const script = await model.source.runOperation(() => this.tryGetScript(session, model, resultIndex));

      if (!session.active) {
        return;
      }

      if (script === null) {
        throw new Error('Script is not provided');
      }

      let connectionKey: IConnectionInfoParams | null = null;

      if (model.source.executionContext?.context) {
        connectionKey = createConnectionParam(model.source.executionContext.context.projectId, model.source.executionContext.context.connectionId);
      }

      await this.commonDialogService.open(ScriptPreviewDialog, {
        script,
        connectionKey,
        onApply: async () => {
          if (session.active) {
            await model.save();
          }
        },
      });
    } catch (exception: any) {
      if (session.active) {
        this.notificationService.logException(exception, 'data_viewer_script_preview_error_title');
      }
    }
  }

  private async tryGetScript(session: EffectSession, model: IDatabaseDataModel<ResultSetDataSource>, resultIndex: number): Promise<string> {
    const executionContext = model.source.executionContext?.context;

    if (!executionContext) {
      throw new Error('Execution context is not provided');
    }

    const result = model.source.getResult(resultIndex);

    if (!result || !result.id) {
      throw new Error(`There is no result for provided result index: '${resultIndex}'`);
    }

    const updateVariables: UpdateResultsDataBatchScriptMutationVariables = {
      projectId: executionContext.projectId,
      connectionId: executionContext.connectionId,
      contextId: executionContext.id,
      resultsId: result.id,
    };

    let editor: ResultSetEditAction | DocumentEditAction | undefined;

    if (result.dataFormat === ResultDataFormat.Resultset) {
      editor = model.source.getAction(result, ResultSetEditAction);
      editor.fillBatch(updateVariables);
    } else if (result.dataFormat === ResultDataFormat.Document) {
      editor = model.source.getAction(result, DocumentEditAction);
      editor.fillBatch(updateVariables);
    }

    return await Effect.runPromise(
      session.run(
        Effect.gen(function* preview() {
          const transport = yield* Atom.get(sessionGraphQLTransport);

          if (!transport) {
            return yield* Effect.fail(new Error('The SQL preview session has no GraphQL transport'));
          }

          const api = yield* previewApi.pipe(Effect.provide(transport.protocolLayer));
          const response = yield* api.updateResultsDataBatchScript({
            ...updateVariables,
            updatedRows: asRowList(updateVariables.updatedRows),
            deletedRows: asRowList(updateVariables.deletedRows),
            addedRows: asRowList(updateVariables.addedRows),
          });

          return response.result;
        }),
      ),
    );
  }
}

function asRowList(rows: SqlResultRow | SqlResultRow[] | null | undefined): SqlResultRow[] | null | undefined {
  return rows == null || Array.isArray(rows) ? rows : [rows];
}
