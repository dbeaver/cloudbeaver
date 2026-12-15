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

import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.app.CEAppStarter;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.server.CBConstants;
import io.cloudbeaver.service.sql.WebServiceBindingSQL;
import io.cloudbeaver.test.platform.CloudbeaverDBTest;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.SMObjectType;
import org.jkiss.dbeaver.model.security.SMConstants;
import org.jkiss.dbeaver.utils.GeneralUtils;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class DirectDataReadPermissionTest extends CloudbeaverDBTest {
    private static final String EXPORT_RESULTS = """
        query exportResults($projectId: ID!, $connectionId: ID!, $contextId: ID!, $resultsId: ID!, $parameters: DataTransferParameters!) {
          result: dataTransferExportDataFromResults(
            projectId: $projectId, connectionId: $connectionId, contextId: $contextId,
            resultsId: $resultsId, parameters: $parameters
          ) { id }
        }
        """;

    private final WebSession session = Mockito.mock(WebSession.class);

    @Test
    public void deniesDirectSqlAndResultReadsInSameContextAfterRevocation() throws Exception {
        var app = CEAppStarter.getTestApp();
        var controller = app.getSecurityController();
        String team = app.getAppConfiguration().getAnonymousUserTeam();
        var original = new ArrayList<>(controller.getSubjectPermissions(team));
        var restricted = new ArrayList<>(original);
        restricted.remove(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION);
        controller.setObjectPermissions(
            Set.of(databaseContainer.getId()), SMObjectType.datasource, Set.of(team),
            Set.of(SMConstants.DATA_SOURCE_ACCESS_PERMISSION), "test"
        );

        var processor = WebServiceBindingSQL.getSQLProcessor(webConnectionInfo);
        var context = processor.createContext(null, "PUBLIC", globalProject.getId());
        try {
            String taskId = clientWrapper.asyncSqlExecute(globalProject, context, databaseContainer.getId(), "SELECT 1 AS C");
            clientWrapper.waitTaskCompleted(taskId);
            String resultsId = clientWrapper.readTaskResultId(taskId);
            Assertions.assertNotNull(resultsId);
            Map<String, Object> resultVariables = Map.of(
                "projectId", globalProject.getId(),
                "connectionId", databaseContainer.getId(),
                "contextId", context.getId(),
                "resultsId", resultsId
            );
            var exportVariables = new HashMap<>(resultVariables);
            exportVariables.put("parameters", Map.of("processorId", "stream_consumer:stream.csv", "processorProperties", Map.of()));
            Map<String, Object> export = client.sendQuery(EXPORT_RESULTS, exportVariables);
            var downloadId = clientWrapper.waitTaskCompleted((String) export.get("id")).get("taskResult");
            Assertions.assertNotNull(downloadId);

            controller.setSubjectPermissions(team, restricted, "test");
            webSession.refreshUserPermissions();
            Assertions.assertFalse(webSession.hasPermission(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION));
            Assertions.assertTrue(webSession.hasPermission(DBWConstants.PERMISSION_READ_CONNECTION_METADATA));

            DBException denied = Assertions.assertThrows(DBException.class, () ->
                clientWrapper.asyncSqlExecute(globalProject, context, databaseContainer.getId(), "SELECT 1"));
            Assertions.assertEquals("Access denied", denied.getMessage());

            assertResultReadsDenied(resultVariables);

            DBException exportDenied = Assertions.assertThrows(DBException.class, () ->
                client.sendQuery(EXPORT_RESULTS, exportVariables));
            Assertions.assertEquals("Access denied", exportDenied.getMessage());

            var request = HttpRequest.newBuilder(URI.create(CEAppStarter.SERVER_URL + "/api/data/" + downloadId))
                .header("TE-Client-Version", GeneralUtils.getMajorVersion())
                .header("Cookie", CBConstants.CB_SESSION_COOKIE_NAME + "=" + client.getSessionIdCookie())
                .build();
            try (var http = HttpClient.newHttpClient()) {
                var response = http.send(request, HttpResponse.BodyHandlers.discarding());
                Assertions.assertEquals(403, response.statusCode());
            }

            var metadataRestricted = new ArrayList<>(original);
            metadataRestricted.remove(DBWConstants.PERMISSION_READ_CONNECTION_METADATA);
            controller.setSubjectPermissions(team, metadataRestricted, "test");
            webSession.refreshUserPermissions();
            Assertions.assertTrue(webSession.hasPermission(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION));
            Assertions.assertFalse(webSession.hasPermission(DBWConstants.PERMISSION_READ_CONNECTION_METADATA));
            assertMetadataActionsDenied();
        } finally {
            controller.setSubjectPermissions(team, original, "test");
            controller.deleteAllObjectPermissions(databaseContainer.getId(), SMObjectType.datasource);
            webSession.refreshUserPermissions();
        }
    }

    private void assertMetadataActionsDenied() {
        Map<String, Object> variables = Map.of("nodeId", "node://missing");
        for (String query : List.of(
            "query ddl($nodeId: ID!) { result: metadataGetNodeDDL(nodeId: $nodeId) }",
            "query extendedDdl($nodeId: ID!) { result: metadataGetNodeExtendedDDL(nodeId: $nodeId) }",
            "mutation nodeFilter($nodeId: ID!) { result: navSetFolderFilter(nodePath: $nodeId) }"
        )) {
            DBException denied = Assertions.assertThrows(DBException.class, () -> client.sendQuery(query, variables), query);
            Assertions.assertEquals("Access denied", denied.getMessage(), query);
        }
    }

    private void assertResultReadsDenied(@NotNull Map<String, Object> variables) {
        String operation = """
            %s($projectId: ID!, $contextId: ID!, $connectionId: ID!, $resultsId: ID!) {
              result: %s(projectId: $projectId, contextId: $contextId, connectionId: $connectionId, %s
            }
            """;
        for (String query : List.of(
            operation.formatted("query", "asyncSqlGroupingResultSet",
                "originalResultsId: $resultsId, columnNames: [\"C\"], functions: [\"COUNT(*)\"]) { id }"),
            operation.formatted("mutation", "asyncSqlRowDataCount", "resultsId: $resultsId) { id }"),
            operation.formatted("mutation", "sqlReadLobValue", "resultsId: $resultsId, lobColumnIndex: 0, row: {data: [1]})"),
            operation.formatted("mutation", "sqlReadStringValue", "resultsId: $resultsId, columnIndex: 0, row: {data: [1]})"),
            operation.formatted("query", "sqlGenerateResultSetQuery",
                "resultsId: $resultsId, generatorId: dataInsert, selectedRows: [{data: [1]}])"),
            operation.formatted("mutation", "updateResultsDataBatch", "resultsId: $resultsId) { __typename }"),
            operation.formatted("mutation", "asyncUpdateResultsDataBatch", "resultsId: $resultsId) { id }")
        )) {
            DBException denied = Assertions.assertThrows(DBException.class, () -> client.sendQuery(query, variables), query);
            Assertions.assertEquals("Access denied", denied.getMessage(), query);
        }
    }

    @Test
    public void sessionRequiresDirectReadPermissionOrAdmin() {
        Mockito.when(session.hasPermission(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION)).thenCallRealMethod();
        Mockito.when(session.getSessionPermissions())
            .thenReturn(Set.of())
            .thenReturn(Set.of(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION))
            .thenReturn(Set.of(DBWConstants.PERMISSION_ADMIN));

        Assertions.assertFalse(session.hasPermission(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION));
        Assertions.assertTrue(session.hasPermission(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION));
        Assertions.assertTrue(session.hasPermission(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION));
    }
}
