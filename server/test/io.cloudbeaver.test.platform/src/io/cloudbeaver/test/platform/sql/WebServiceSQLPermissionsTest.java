/*
 * DBeaver - Universal Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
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

import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.sql.DBWServiceSQL;
import io.cloudbeaver.service.sql.WebSQLContextInfo;
import io.cloudbeaver.service.sql.WebSQLDataFilter;
import io.cloudbeaver.service.sql.WebSQLResultsInfo;
import io.cloudbeaver.service.sql.WebServiceBindingSQL;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.DBPDataSourcePermission;
import org.jkiss.dbeaver.model.data.DBDAttributeBinding;
import org.jkiss.dbeaver.runtime.DBWorkbench;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;
import java.util.Map;

public class WebServiceSQLPermissionsTest {
    private final DBWServiceSQL service = new TestSQLBinding().getSQLService();
    private final WebSession session = Mockito.mock(WebSession.class);
    private final WebSQLContextInfo context = Mockito.mock(WebSQLContextInfo.class, Mockito.RETURNS_DEEP_STUBS);

    @BeforeEach
    public void setUp() {
        Mockito.when(context.getWebSession()).thenReturn(session);
    }

    @Test
    public void distributedSessionRequiresQueryPermission() throws Exception {
        allowScriptExecution(true);
        try (var workbench = Mockito.mockStatic(DBWorkbench.class, Mockito.withSettings().mockMaker("mock-maker-inline"))) {
            workbench.when(DBWorkbench::isDistributed).thenReturn(true);
            assertExecutionDenied();

            Mockito.when(session.hasPermission(DBWConstants.PERMISSION_SQL_EXECUTE_QUERY)).thenReturn(true);
            service.asyncSqlExplainExecutionPlan(context, "SELECT 1", Map.of());
            Mockito.verify(session).createAndRunAsyncTask(Mockito.anyString(), Mockito.any());
        }
    }

    @Test
    public void standaloneRespectsConnectionRestrictions() throws Exception {
        try (var workbench = Mockito.mockStatic(DBWorkbench.class, Mockito.withSettings().mockMaker("mock-maker-inline"))) {
            workbench.when(DBWorkbench::isDistributed).thenReturn(false);
            allowScriptExecution(false);
            assertExecutionDenied();

            allowScriptExecution(true);
            service.asyncSqlExplainExecutionPlan(context, "SELECT 1", Map.of());
            Mockito.verify(session).createAndRunAsyncTask(Mockito.anyString(), Mockito.any());
        }
    }

    private void allowScriptExecution(boolean allowed) {
        var container = context.getProcessor().getConnection().getDataSourceContainer();
        Mockito.when(container.hasModifyPermission(DBPDataSourcePermission.PERMISSION_EXECUTE_SCRIPTS)).thenReturn(allowed);
    }

    @Test
    public void sqlFiltersRequireExecutionPermission() throws Exception {
        var filter = new WebSQLDataFilter(Map.of("where", "EXISTS (SELECT 1)"));
        var criteria = new WebSQLDataFilter(Map.of("constraints", List.of(
            Map.of("attributeName", "id", "criteria", "= (SELECT 1)")
        )));
        allowScriptExecution(true);
        Assertions.assertThrows(DBWebException.class, () ->
            service.asyncReadDataFromContainer(context, "node", null, filter, null));
        Assertions.assertThrows(DBWebException.class, () ->
            service.asyncReadDataFromContainer(context, "node", null, criteria, null));
        Assertions.assertThrows(DBWebException.class, () -> service.getGroupingSqlResultSet(
            session, context, "results", null, List.of("id"), null, null, filter, null, false
        ));
        Mockito.when(session.hasGlobalPermission(DBWConstants.GLOBAL_PERMISSION_SCRIPT_EXECUTE)).thenReturn(true);
        allowScriptExecution(false);
        try (var workbench = Mockito.mockStatic(DBWorkbench.class, Mockito.withSettings().mockMaker("mock-maker-inline"))) {
            workbench.when(DBWorkbench::isDistributed).thenReturn(false);
            Assertions.assertThrows(DBWebException.class, () ->
                service.asyncReadDataFromContainer(context, "node", null, filter, null));

            allowScriptExecution(true);
            Assertions.assertDoesNotThrow(() ->
                service.asyncReadDataFromContainer(context, "node", null, filter, null));
            Assertions.assertDoesNotThrow(() ->
                service.asyncReadDataFromContainer(context, "node", null,
                    new WebSQLDataFilter(Map.of("constraints", List.of(
                        Map.of("attributeName", "id", "operator", "EQUALS", "value", 1)
                    ))), null));
        }
    }

    @Test
    public void groupingRejectsExpressionsOutsideAllowedAggregates() throws Exception {
        var result = Mockito.mock(WebSQLResultsInfo.class);
        Mockito.when(result.getAttributes()).thenReturn(new DBDAttributeBinding[0]);
        Mockito.when(context.getResults("results")).thenReturn(result);

        for (String function : List.of("SUM((SELECT 1))", "COUNT(pg_sleep(1))", "MAX(id) + 1")) {
            Assertions.assertThrows(DBWebException.class, () ->
                service.generateGroupByQuery(context, "results", List.of(), List.of(function), false));
        }
    }

    private void assertExecutionDenied() throws Exception {
        Assertions.assertThrows(DBWebException.class, () ->
            service.asyncSqlExplainExecutionPlan(context, "SELECT 1", Map.of()));

        Mockito.verify(session, Mockito.never()).createAndRunAsyncTask(Mockito.anyString(), Mockito.any());
    }

    private static final class TestSQLBinding extends WebServiceBindingSQL {
        @NotNull
        DBWServiceSQL getSQLService() {
            return getServiceImpl();
        }
    }
}
