/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionInfoResource, createConnectionParam } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { DATA_CONTEXT_NAV_NODE, EObjectFeature, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { download, withTimestamp } from '@dbeaver/js-helpers';
import { ACTION_SAVE, ActionService, MenuService } from '@cloudbeaver/core-view';
import { DDL_GENERATOR_ID, SqlGeneratorCatalog } from '@cloudbeaver/plugin-sql-generator';
import { LocalStorageSqlDataSource } from '@cloudbeaver/plugin-sql-editor';
import { ACTION_SQL_EDITOR_OPEN, SqlEditorNavigatorService } from '@cloudbeaver/plugin-sql-editor-navigation-tab';

import { ACTION_DDL_VIEWER_FULL_DDL } from './ACTION_DDL_VIEWER_FULL_DDL.js';
import { DATA_CONTEXT_DDL_VIEWER_NODE } from './DATA_CONTEXT_DDL_VIEWER_NODE.js';
import { DATA_CONTEXT_DDL_VIEWER_QUERY } from './DATA_CONTEXT_DDL_VIEWER_QUERY.js';
import { MENU_DDL_VIEWER_FOOTER } from './MENU_DDL_VIEWER_FOOTER.js';
import { DATA_CONTEXT_FULL_DDL } from './useFullDdl.js';

@injectable(() => [NavNodeManagerService, ActionService, MenuService, SqlEditorNavigatorService, ConnectionInfoResource, SqlGeneratorCatalog])
export class DDLViewerFooterService {
  constructor(
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
    private readonly sqlEditorNavigatorService: SqlEditorNavigatorService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly sqlGeneratorCatalog: SqlGeneratorCatalog,
  ) {}

  register(): void {
    this.actionService.addHandler({
      id: 'ddl-viewer-footer-base-handler',
      menus: [MENU_DDL_VIEWER_FOOTER],
      contexts: [DATA_CONTEXT_DDL_VIEWER_NODE, DATA_CONTEXT_DDL_VIEWER_QUERY],
      actions: [ACTION_SAVE, ACTION_SQL_EDITOR_OPEN],
      handler: async (context, action) => {
        switch (action) {
          case ACTION_SAVE: {
            const ddl = context.get(DATA_CONTEXT_DDL_VIEWER_QUERY)!;
            const nodeId = context.get(DATA_CONTEXT_DDL_VIEWER_NODE);

            const blob = new Blob([ddl], {
              type: 'application/sql',
            });

            const node = nodeId ? this.navNodeManagerService.getNode(nodeId) : undefined;
            const name = node?.name ? `DDL_${node.nodeType ? node.nodeType + '_' : ''}${node.name}` : 'DDL';

            download(blob, `${withTimestamp(name)}.sql`);
            break;
          }
          case ACTION_SQL_EDITOR_OPEN: {
            const ddl = context.get(DATA_CONTEXT_DDL_VIEWER_QUERY)!;
            const nodeId = context.get(DATA_CONTEXT_DDL_VIEWER_NODE)!;

            const connection = this.connectionInfoResource.getConnectionForNode(nodeId);
            const container = this.navNodeManagerService.getNodeContainerInfo(nodeId);
            const node = this.navNodeManagerService.getNode(nodeId);
            const path = [];

            if (container.schemaId) {
              path.push(container.schemaId);
            }

            if (node?.name && node.name !== container.schemaId) {
              path.push(node.name);
            }

            const connectionName = connection?.name ? '<' + connection.name + '> ' : '';
            const name = `${connectionName}DDL${path.length ? ' of <' + path.join('.') + '>' : ''}`;

            await this.sqlEditorNavigatorService.openNewEditor({
              name,
              dataSourceKey: LocalStorageSqlDataSource.key,
              connectionKey: connection && createConnectionParam(connection),
              catalogId: container.catalogId,
              schemaId: container.schemaId,
              query: ddl,
            });

            break;
          }
        }
      },
      getActionInfo: (context, action) => {
        if (action === ACTION_SQL_EDITOR_OPEN) {
          return { ...action.info, icon: '/icons/sql_script_m.svg' };
        }

        return action.info;
      },
    });

    this.menuService.addCreator({
      menus: [MENU_DDL_VIEWER_FOOTER],
      getItems: (context, items) => [...items, ACTION_SAVE, ACTION_SQL_EDITOR_OPEN],
    });

    this.menuService.addCreator({
      menus: [MENU_DDL_VIEWER_FOOTER],
      contexts: [DATA_CONTEXT_DDL_VIEWER_NODE, DATA_CONTEXT_FULL_DDL],
      isApplicable: context =>
        context.get(DATA_CONTEXT_NAV_NODE)?.objectFeatures.includes(EObjectFeature.supportsFullDdl) === true &&
        this.hasDDLGenerator(context.get(DATA_CONTEXT_DDL_VIEWER_NODE)!),
      getItems: (context, items) => [...items, ACTION_DDL_VIEWER_FULL_DDL],
    });

    this.actionService.addHandler({
      id: 'ddl-viewer-footer-full-ddl-handler',
      menus: [MENU_DDL_VIEWER_FOOTER],
      actions: [ACTION_DDL_VIEWER_FULL_DDL],
      contexts: [DATA_CONTEXT_FULL_DDL],
      isChecked: context => context.get(DATA_CONTEXT_FULL_DDL)?.enabled === true,
      handler: (context, action) => {
        if (action === ACTION_DDL_VIEWER_FULL_DDL) {
          context.get(DATA_CONTEXT_FULL_DDL)?.toggle();
        }
      },
    });
  }

  private hasDDLGenerator(nodeId: string): boolean {
    return this.sqlGeneratorCatalog.get([nodeId]).some(generator => generator.id.toLowerCase().includes(DDL_GENERATOR_ID.toLowerCase()));
  }
}
