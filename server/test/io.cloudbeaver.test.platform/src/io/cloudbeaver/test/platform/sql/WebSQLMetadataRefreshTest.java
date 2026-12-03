/*
 * DBeaver - Universal Database Manager
 * Copyright (C) 2010-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.cloudbeaver.test.platform.sql;

import io.cloudbeaver.model.WebAsyncTaskInfo;
import io.cloudbeaver.service.sql.WSNavigatorMetadataChangedEvent;
import io.cloudbeaver.service.sql.WebServiceBindingSQL;
import io.cloudbeaver.test.platform.CloudbeaverDBTest;
import io.cloudbeaver.websocket.CBWebSessionEventHandler;
import org.jkiss.dbeaver.ModelPreferences;
import org.jkiss.dbeaver.model.DBPRefreshableObject;
import org.jkiss.dbeaver.model.DBUtils;
import org.jkiss.dbeaver.model.exec.DBCDDLTransactionBehavior;
import org.jkiss.dbeaver.model.exec.DBCTransactionManager;
import org.jkiss.dbeaver.model.struct.DBSObjectContainer;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

public class WebSQLMetadataRefreshTest extends CloudbeaverDBTest {
    @Test
    public void eachSuccessfulImmediateDdlRefreshesWithoutWaitingForCommit() throws Exception {
        var processor = WebServiceBindingSQL.getSQLProcessor(webConnectionInfo);
        var context = processor.createContext(null, "PUBLIC", globalProject.getId());
        var manager = DBUtils.getTransactionManager(processor.getExecutionContext());
        Assertions.assertNotNull(manager);
        boolean autoCommit = manager.isAutoCommit();
        var events = new CopyOnWriteArrayList<WSNavigatorMetadataChangedEvent>();
        var handler = collectEvents(events);
        webSession.addEventHandler(handler);
        try {
            manager.setAutoCommit(monitor, false);
            Assertions.assertEquals(DBCDDLTransactionBehavior.IMMEDIATE, manager.getDDLTransactionBehavior());
            String schemaPath = schemaPath("PUBLIC");
            clientWrapper.waitTaskCompleted(clientWrapper.asyncSqlExecute(
                globalProject, context, databaseContainer.getId(), "CREATE TABLE PUBLIC.METADATA_IMMEDIATE_A (ID INT)"));
            Assertions.assertEquals(1, events.size());
            Assertions.assertEquals(List.of(schemaPath), events.getFirst().getNodePaths());
            clientWrapper.waitTaskCompleted(clientWrapper.asyncSqlExecute(
                globalProject, context, databaseContainer.getId(), "CREATE TABLE PUBLIC.METADATA_IMMEDIATE_B (ID INT)"));
            Assertions.assertEquals(2, events.size());
            Assertions.assertEquals(List.of(schemaPath), events.getLast().getNodePaths());

            String failedTaskId = clientWrapper.asyncSqlExecute(
                globalProject, context, databaseContainer.getId(), "CREATE TABLE PUBLIC.METADATA_IMMEDIATE_A (ID INT)");
            Assertions.assertNotNull(clientWrapper.waitTaskFinished(failedTaskId).get("error"));
            Assertions.assertEquals(2, events.size());
        } finally {
            webSession.removeEventHandler(handler);
            manager.setAutoCommit(monitor, autoCommit);
            processor.destroyContext(context);
        }
    }

    @Test
    public void transactionalDdlRefreshesWhenTransactionListenersAreUnavailable() throws Exception {
        var processor = WebServiceBindingSQL.getSQLProcessor(webConnectionInfo);
        var context = processor.createContext(null, "PUBLIC", globalProject.getId());
        String schemaPath = schemaPath("PUBLIC");
        var manager = Mockito.mock(DBCTransactionManager.class);
        Mockito.when(manager.isSupportsTransactions()).thenReturn(true);
        Mockito.when(manager.getDDLTransactionBehavior()).thenReturn(DBCDDLTransactionBehavior.TRANSACTIONAL);
        var events = new CopyOnWriteArrayList<WSNavigatorMetadataChangedEvent>();
        var handler = collectEvents(events);
        webSession.addEventHandler(handler);
        try (var dbUtils = Mockito.mockStatic(
            DBUtils.class,
            Mockito.withSettings().mockMaker("mock-maker-inline").defaultAnswer(Mockito.CALLS_REAL_METHODS)
        )) {
            var executionContext = processor.getExecutionContext();
            dbUtils.when(() -> DBUtils.getTransactionManager(executionContext)).thenReturn(manager);
            processor.processQuery(
                monitor, context, "CREATE TABLE PUBLIC.METADATA_NO_LISTENER (ID INT)", null, null, null,
                webSession, new WebAsyncTaskInfo("metadata-no-listener", "Execute SQL"), false, false
            );
            Assertions.assertEquals(1, events.size());
            Assertions.assertEquals(List.of(schemaPath), events.getFirst().getNodePaths());
        } finally {
            webSession.removeEventHandler(handler);
            processor.destroyContext(context);
        }
    }

    @Test
    public void deferredRefreshFollowsCommitAndFullRollbackCallbacks() throws Exception {
        var processor = WebServiceBindingSQL.getSQLProcessor(webConnectionInfo);
        var context = processor.createContext(null, "PUBLIC", globalProject.getId());
        var manager = DBUtils.getTransactionManager(processor.getExecutionContext());
        Assertions.assertNotNull(manager);
        boolean autoCommit = manager.isAutoCommit();
        var preferences = databaseContainer.getPreferenceStore();
        String ddlBehavior = ModelPreferences.TRANSACTIONS_DDL_BEHAVIOR;
        String previousBehavior = preferences.getString(ddlBehavior);
        var events = new CopyOnWriteArrayList<WSNavigatorMetadataChangedEvent>();
        var handler = collectEvents(events);
        webSession.addEventHandler(handler);
        try {
            // H2 commits DDL immediately. Override classification to exercise the listener lifecycle,
            // not the database's transaction semantics.
            preferences.setValue(ddlBehavior, DBCDDLTransactionBehavior.TRANSACTIONAL.name());
            manager.setAutoCommit(monitor, false);
            String schemaPath = schemaPath("PUBLIC");
            clientWrapper.waitTaskCompleted(clientWrapper.asyncSqlExecute(
                globalProject, context, databaseContainer.getId(), "CREATE TABLE PUBLIC.METADATA_DEFERRED_A (ID INT)"));
            Assertions.assertTrue(events.isEmpty());
            clientWrapper.waitTaskCompleted(context.rollbackTransaction().getId());
            Assertions.assertTrue(events.isEmpty());
            clientWrapper.waitTaskCompleted(context.commitTransaction().getId());
            Assertions.assertTrue(events.isEmpty(), "Rollback discarded the pending refresh");

            clientWrapper.waitTaskCompleted(clientWrapper.asyncSqlExecute(
                globalProject, context, databaseContainer.getId(), "CREATE TABLE PUBLIC.METADATA_DEFERRED_B (ID INT)"));
            Assertions.assertTrue(events.isEmpty());
            clientWrapper.waitTaskCompleted(context.commitTransaction().getId());
            Assertions.assertEquals(1, events.size());
            Assertions.assertEquals(List.of(schemaPath), events.getFirst().getNodePaths());
        } finally {
            webSession.removeEventHandler(handler);
            processor.destroyContext(context);
            manager.setAutoCommit(monitor, autoCommit);
            preferences.setValue(ddlBehavior, previousBehavior);
        }
    }

    @Test
    public void standaloneDdlUsesTheQualifiedSchemaButDmlDoesNotRefresh() throws Exception {
        try (var statement = databaseSession.createStatement()) {
            statement.execute("CREATE SCHEMA METADATA_OTHER");
        }
        ((DBPRefreshableObject) databaseContainer.getDataSource()).refreshObject(monitor);
        var processor = WebServiceBindingSQL.getSQLProcessor(webConnectionInfo);
        var context = processor.createContext(null, "PUBLIC", globalProject.getId());
        String schemaPath = schemaPath("METADATA_OTHER");
        var events = new CopyOnWriteArrayList<WSNavigatorMetadataChangedEvent>();
        var handler = collectEvents(events);
        webSession.addEventHandler(handler);
        try {
            clientWrapper.waitTaskCompleted(clientWrapper.asyncSqlExecute(
                globalProject, context, databaseContainer.getId(), "CREATE TABLE METADATA_OTHER.METADATA_TABLE (ID INT)"));
            Assertions.assertEquals(1, events.size());
            Assertions.assertEquals(List.of(schemaPath), events.getFirst().getNodePaths());
            clientWrapper.waitTaskCompleted(clientWrapper.asyncSqlExecute(
                globalProject, context, databaseContainer.getId(), "INSERT INTO METADATA_OTHER.METADATA_TABLE VALUES (1)"));
            Assertions.assertEquals(1, events.size());
        } finally {
            webSession.removeEventHandler(handler);
            processor.destroyContext(context);
        }
    }

    private String schemaPath(String schema) throws Exception {
        var navigator = webSession.getNavigatorModelOrThrow();
        var project = navigator.getRoot().getProjectNode(globalProject);
        Assertions.assertNotNull(project);
        project.getDatabases().getChildren(monitor);
        var container = DBUtils.getAdapter(DBSObjectContainer.class, databaseContainer.getDataSource());
        Assertions.assertNotNull(container);
        var schemaObject = container.getChild(monitor, schema);
        Assertions.assertNotNull(schemaObject, "Schema metadata not found: " + schema);
        var node = navigator.getNodeByObject(monitor, schemaObject, false);
        Assertions.assertNotNull(node);
        return node.getNodeUri();
    }

    private static CBWebSessionEventHandler collectEvents(List<WSNavigatorMetadataChangedEvent> events) throws Exception {
        var handler = Mockito.mock(CBWebSessionEventHandler.class);
        Mockito.doAnswer(invocation -> {
            if (invocation.getArgument(0) instanceof WSNavigatorMetadataChangedEvent event) {
                events.add(event);
            }
            return null;
        }).when(handler).handleWebSessionEvent(Mockito.any());
        return handler;
    }
}
