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

import io.cloudbeaver.DBWebException;
import io.cloudbeaver.service.sql.WebSQLConstants;
import io.cloudbeaver.service.sql.WebSQLContextInfo;
import io.cloudbeaver.service.sql.WebSQLProcessor;
import io.cloudbeaver.service.sql.WebSQLQueryDataContainer;
import io.cloudbeaver.service.sql.WebSQLUtils;
import io.cloudbeaver.service.sql.WebServiceBindingSQL;
import io.cloudbeaver.test.platform.CloudbeaverDBTest;
import io.cloudbeaver.websocket.CBWebSessionEventHandler;
import io.cloudbeaver.websocket.event.task.WSSessionTaskQueryParamsConfirmationEvent;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.DBUtils;
import org.jkiss.dbeaver.model.exec.DBCException;
import org.jkiss.dbeaver.model.exec.DBCExecutionContext;
import org.jkiss.dbeaver.model.exec.DBCResultSet;
import org.jkiss.dbeaver.model.exec.DBCResultSetMetaData;
import org.jkiss.dbeaver.model.exec.DBCSession;
import org.jkiss.dbeaver.model.exec.DBCStatement;
import org.jkiss.dbeaver.model.sql.SQLState;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.Mockito;

import java.sql.SQLException;
import java.sql.SQLTimeoutException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Stream;

import static io.cloudbeaver.test.platform.util.GraphQLTestConstant.GQL_ASYNC_TASK_INFO;

public class WebSQLCancellationTest extends CloudbeaverDBTest {

    private static final String CANCEL_TASK = """
        mutation cancelTask($id: String!) {
          result: asyncTaskCancel(id: $id)
        }
        """;
    private static final String EXECUTE_RESULTS = """
        mutation executeResults($taskId: ID!) {
          result: asyncSqlExecuteResults(taskId: $taskId) {
            statusMessage
            results { title }
          }
        }
        """;

    @Test
    public void cancelledQueryPublishesResultsOnlyAfterExecutionStops() throws Exception {
        assertCancellationResult(executeFailingQuery(new SQLException("Operation cancelled", SQLState.SQL_HY008.getCode()), true, false));
    }

    @Test
    public void explicitlyCancelledRowFetchReturnsCancellationResult() throws Exception {
        assertCancellationResult(executeFailingQuery(new SQLException("Operation cancelled", SQLState.SQL_HY008.getCode()), true, true));
    }

    @ParameterizedTest
    @MethodSource("fetchFailures")
    public void genuineRowFetchFailuresRemainErrors(SQLException failure, boolean cancel) throws Exception {
        Assertions.assertNotNull(executeFailingQuery(failure, cancel, true).get("error"));
    }

    private static Stream<Arguments> fetchFailures() {
        return Stream.of(
            Arguments.of(new SQLException("Operation cancelled", SQLState.SQL_HY008.getCode()), false),
            Arguments.of(new SQLException("Error reading rows", "22000"), true),
            Arguments.of(new SQLTimeoutException("JDBC query timeout"), true)
        );
    }

    @Test
    public void queryOnSharedContextWaitsForSessionCleanup() throws Exception {
        checkConcurrentQueryExecution(true, false);
    }

    @Test
    public void cancellingWaitingQueryDoesNotAffectQueryInCleanup() throws Exception {
        checkConcurrentQueryExecution(true, true);
    }

    @Test
    public void queryOnIndependentContextDoesNotWaitForSessionCleanup() throws Exception {
        checkConcurrentQueryExecution(false, false);
    }

    private void checkConcurrentQueryExecution(boolean shareContext, boolean cancelSecond) throws Exception {
        var cleanupStarted = new CountDownLatch(1);
        var releaseCleanup = new CountDownLatch(1);
        var secondContextResolved = new CountDownLatch(1);
        var secondSessionOpened = new CountDownLatch(1);
        DBCExecutionContext firstJdbcContext = createExecutionContext();
        DBCExecutionContext secondJdbcContext = shareContext ? firstJdbcContext : createExecutionContext();
        DBCSession firstSession = createStatementSession(firstJdbcContext);
        DBCSession secondSession = createStatementSession(secondJdbcContext);

        Mockito.doAnswer(invocation -> {
            cleanupStarted.countDown();
            Assertions.assertTrue(releaseCleanup.await(10, TimeUnit.SECONDS));
            return null;
        }).when(firstSession).close();
        if (shareContext) {
            Mockito.when(firstJdbcContext.openSession(Mockito.any(), Mockito.any(), Mockito.anyString()))
                .thenReturn(firstSession)
                .thenAnswer(invocation -> {
                    secondSessionOpened.countDown();
                    return secondSession;
                });
        } else {
            Mockito.when(firstJdbcContext.openSession(Mockito.any(), Mockito.any(), Mockito.anyString())).thenReturn(firstSession);
            Mockito.when(secondJdbcContext.openSession(Mockito.any(), Mockito.any(), Mockito.anyString()))
                .thenAnswer(invocation -> {
                    secondSessionOpened.countDown();
                    return secondSession;
                });
        }

        WebSQLProcessor processor = Mockito.spy(WebServiceBindingSQL.getSQLProcessor(webConnectionInfo));
        WebSQLContextInfo firstContext = mockSqlContext(processor, firstJdbcContext, new CountDownLatch(0));
        WebSQLContextInfo secondContext = mockSqlContext(processor, secondJdbcContext, secondContextResolved);
        var first = WebSQLUtils.createAsyncTaskExecuteSqlQuery(webSession, firstContext, "SELECT 1", null, null, null, false, false);
        try {
            Assertions.assertTrue(cleanupStarted.await(10, TimeUnit.SECONDS));
            var second = WebSQLUtils.createAsyncTaskExecuteSqlQuery(webSession, secondContext, "SELECT 2", null, null, null, false, false);
            try {
                Assertions.assertTrue(secondContextResolved.await(10, TimeUnit.SECONDS));
                if (shareContext) {
                    Assertions.assertFalse(
                        secondSessionOpened.await(500, TimeUnit.MILLISECONDS),
                        "A second query must not open a JDBC session before the first has finished cleanup"
                    );
                }
                if (cancelSecond) {
                    Assertions.assertEquals(Boolean.TRUE, client.sendQuery(CANCEL_TASK, Map.of("id", second.getId())));
                    Assertions.assertTimeoutPreemptively(Duration.ofSeconds(3), () -> second.getJob().join());
                    Assertions.assertTrue(first.isRunning(), "Cancelling the waiting query must not finish the first query");
                    Assertions.assertEquals(1, secondSessionOpened.getCount());
                    assertCancellationResult(client.sendQuery(GQL_ASYNC_TASK_INFO, Map.of("id", second.getId(), "removeOnFinish", false)));
                } else {
                    if (shareContext) {
                        releaseCleanup.countDown();
                    }
                    Assertions.assertTrue(secondSessionOpened.await(5, TimeUnit.SECONDS));
                    Assertions.assertTimeoutPreemptively(Duration.ofSeconds(3), () -> second.getJob().join());
                    Assertions.assertNull(second.getJobError());
                }
            } finally {
                releaseCleanup.countDown();
                second.getJob().join();
            }
        } finally {
            releaseCleanup.countDown();
            first.getJob().join();
        }
        Assertions.assertNull(first.getJobError());
    }

    @Test
    public void cancellationCannotOvertakeConfirmationPublication() throws Exception {
        var publishing = new CountDownLatch(1);
        var releasePublication = new CountDownLatch(1);
        var cancellationStarted = new CountDownLatch(1);
        var handler = Mockito.mock(CBWebSessionEventHandler.class);
        Mockito.doAnswer(invocation -> {
            publishing.countDown();
            Assertions.assertTrue(releasePublication.await(5, TimeUnit.SECONDS));
            return null;
        }).when(handler).handleWebSessionEvent(Mockito.isA(WSSessionTaskQueryParamsConfirmationEvent.class));

        WebSQLProcessor processor = WebServiceBindingSQL.getSQLProcessor(webConnectionInfo);
        WebSQLContextInfo context = processor.createContext(null, "PUBLIC", globalProject.getId());
        webSession.addEventHandler(handler);
        var task = WebSQLUtils.createAsyncTaskExecuteSqlQuery(
            webSession, context, "SELECT :cancel_test_param", null, null, null, false, true
        );
        FutureTask<Boolean> cancellation = new FutureTask<>(() -> {
            cancellationStarted.countDown();
            return webSession.asyncTaskCancel(task.getId());
        });
        try {
            Assertions.assertTrue(publishing.await(5, TimeUnit.SECONDS));
            Thread.ofVirtual().start(cancellation);
            Assertions.assertTrue(cancellationStarted.await(5, TimeUnit.SECONDS));
            Assertions.assertThrows(TimeoutException.class, () -> cancellation.get(300, TimeUnit.MILLISECONDS));
            Assertions.assertFalse(task.isUserCancellationRequested(), "Cancellation must not be accepted while confirmation is being published");
            releasePublication.countDown();
            Assertions.assertTrue(cancellation.get(5, TimeUnit.SECONDS));
            assertCancellationResult(clientWrapper.waitTaskFinished(task.getId()));
        } finally {
            releasePublication.countDown();
            webSession.removeEventHandler(handler);
            if (task.isRunning()) {
                webSession.asyncTaskCancel(task.getId());
                task.getJob().join();
            }
            processor.destroyContext(context);
        }
    }

    @Test
    public void acceptedCancellationPreventsConfirmationPublication() throws Exception {
        var task = webSession.createAsyncTask("SQL execute");
        task.setRunning(true);
        Assertions.assertTrue(task.requestUserCancellation());
        var event = new WSSessionTaskQueryParamsConfirmationEvent(task.getId(), "", "", "SELECT :param", List.of());
        var future = new CompletableFuture<>();
        var handler = Mockito.mock(CBWebSessionEventHandler.class);
        webSession.addEventHandler(handler);
        try {
            Assertions.assertThrows(DBWebException.class, () -> WebSQLUtils.requestConfirmation(webSession, task, event, future));
            Assertions.assertTrue(future.isCancelled());
            Mockito.verify(handler, Mockito.never()).handleWebSessionEvent(event);
        } finally {
            task.setRunning(false);
            webSession.removeEventHandler(handler);
        }
    }

    @Test
    public void cancellingWhileWaitingForSqlParametersReturnsCancellationResult() throws Exception {
        WebSQLProcessor processor = WebServiceBindingSQL.getSQLProcessor(webConnectionInfo);
        WebSQLContextInfo context = processor.createContext(null, "PUBLIC", globalProject.getId());
        var task = WebSQLUtils.createAsyncTaskExecuteSqlQuery(
            webSession, context, "SELECT :cancel_test_param", null, null, null, false, true
        );
        String confirmationAttribute = WebSQLConstants.TASK_CONFIRMATION_ATTR_PREFIX + task.getId();
        try {
            Assertions.assertTimeoutPreemptively(Duration.ofSeconds(10), () -> {
                while (task.isRunning() && webSession.getAttribute(confirmationAttribute) == null) {
                    Thread.sleep(20);
                }
                Assertions.assertNotNull(webSession.getAttribute(confirmationAttribute), "SQL parameter confirmation did not start");
            });
            Boolean cancelled = client.sendQuery(CANCEL_TASK, Map.of("id", task.getId()));
            Assertions.assertEquals(Boolean.TRUE, cancelled);
            assertCancellationResult(clientWrapper.waitTaskFinished(task.getId()));
        } finally {
            if (task.isRunning()) {
                webSession.asyncTaskCancel(task.getId());
            }
            processor.destroyContext(context);
        }
    }

    private void assertCancellationResult(@NotNull Map<String, Object> info) throws Exception {
        Assertions.assertNull(info.get("error"));
        Map<String, Object> result = client.sendQuery(EXECUTE_RESULTS, Map.of("taskId", info.get("id")));
        Assertions.assertEquals("Canceled by the user", result.get("statusMessage"));
        Assertions.assertEquals(List.of(), result.get("results"));
    }

    @ParameterizedTest
    @MethodSource("queryFailures")
    public void genuineFailuresRemainErrors(SQLException failure, boolean cancel) throws Exception {
        Map<String, Object> info = executeFailingQuery(failure, cancel, false);
        Assertions.assertNotNull(info.get("error"));
    }

    private static Stream<Arguments> queryFailures() {
        return Stream.of(
            Arguments.of(new SQLException("Operation cancelled", SQLState.SQL_HY008.getCode()), false),
            Arguments.of(new SQLTimeoutException("JDBC query timeout"), true),
            Arguments.of(new SQLException("Syntax error", "42601"), true),
            Arguments.of(new SQLException("Connection failure", "08006"), true)
        );
    }

    @NotNull
    private Map<String, Object> executeFailingQuery(@NotNull SQLException failure, boolean cancel, boolean failOnFetch) throws Exception {
        var entered = new CountDownLatch(1);
        var resume = new CountDownLatch(1);
        DBCExecutionContext executionContext = createExecutionContext();
        DBCSession session = createStatementSession(executionContext);
        Mockito.when(executionContext.openSession(Mockito.any(), Mockito.any(), Mockito.anyString())).thenReturn(session);
        DBCStatement statement = session.prepareStatement(
            null, "SELECT 1", false, false, false
        );
        if (failOnFetch) {
            DBCResultSet resultSet = Mockito.mock(DBCResultSet.class);
            DBCResultSetMetaData metadata = Mockito.mock(DBCResultSetMetaData.class);
            Mockito.when(metadata.getAttributes()).thenReturn(List.of());
            Mockito.when(resultSet.getMeta()).thenReturn(metadata);
            Mockito.when(resultSet.getSourceStatement()).thenReturn(statement);
            Mockito.when(statement.executeStatement()).thenReturn(true);
            Mockito.when(statement.openResultSet()).thenReturn(resultSet);
            Mockito.when(resultSet.nextRow()).thenAnswer(invocation -> {
                entered.countDown();
                Assertions.assertTrue(resume.await(10, TimeUnit.SECONDS));
                throw new DBCException(failure.getMessage(), failure);
            });
        } else {
            Mockito.when(statement.executeStatement()).thenAnswer(invocation -> {
                entered.countDown();
                Assertions.assertTrue(resume.await(10, TimeUnit.SECONDS));
                throw new DBCException(failure.getMessage(), failure);
            });
        }
        WebSQLProcessor processor = Mockito.spy(WebServiceBindingSQL.getSQLProcessor(webConnectionInfo));
        WebSQLContextInfo context = mockSqlContext(processor, executionContext, new CountDownLatch(0));
        var task = WebSQLUtils.createAsyncTaskExecuteSqlQuery(webSession, context, "SELECT 1", null, null, null, false, false);
        try {
            Assertions.assertTrue(entered.await(10, TimeUnit.SECONDS));
            if (cancel) {
                Boolean cancelled = client.sendQuery(CANCEL_TASK, Map.of("id", task.getId()));
                Assertions.assertEquals(Boolean.TRUE, cancelled);
                Map<String, Object> info = client.sendQuery(GQL_ASYNC_TASK_INFO, Map.of("id", task.getId(), "removeOnFinish", false));
                Assertions.assertEquals(Boolean.TRUE, info.get("running"));
                Assertions.assertNull(info.get("error"));
            }
        } finally {
            resume.countDown();
        }
        return clientWrapper.waitTaskFinished(task.getId());
    }

    @NotNull
    private DBCExecutionContext createExecutionContext() {
        DBCExecutionContext context = Mockito.mock(DBCExecutionContext.class);
        Mockito.when(context.getDataSource()).thenReturn(webConnectionInfo.getDataSource());
        return context;
    }

    @NotNull
    private DBCSession createStatementSession(@NotNull DBCExecutionContext context) throws DBCException {
        DBCSession session = Mockito.mock(DBCSession.class);
        DBCStatement statement = Mockito.mock(DBCStatement.class);
        Mockito.when(statement.getSession()).thenReturn(session);
        Mockito.when(session.getDataSource()).thenReturn(webConnectionInfo.getDataSource());
        Mockito.when(session.getExecutionContext()).thenReturn(context);
        Mockito.when(session.prepareStatement(
            Mockito.any(), Mockito.anyString(), Mockito.anyBoolean(), Mockito.anyBoolean(), Mockito.anyBoolean()
        )).thenReturn(statement);
        return session;
    }

    @NotNull
    private WebSQLContextInfo mockSqlContext(
        @NotNull WebSQLProcessor processor,
        @NotNull DBCExecutionContext executionContext,
        @NotNull CountDownLatch contextResolved
    ) throws Exception {
        WebSQLContextInfo context = Mockito.mock(WebSQLContextInfo.class);
        Mockito.when(context.getProcessor()).thenReturn(processor);
        Mockito.doAnswer(invocation -> {
            try (var dbUtils = Mockito.mockStatic(
                DBUtils.class,
                Mockito.withSettings().mockMaker("mock-maker-inline").defaultAnswer(Mockito.CALLS_REAL_METHODS)
            )) {
                dbUtils.when(() -> DBUtils.getDefaultContext(Mockito.any(WebSQLQueryDataContainer.class), Mockito.eq(false)))
                    .thenAnswer(call -> {
                        contextResolved.countDown();
                        return executionContext;
                    });
                return invocation.callRealMethod();
            }
        }).when(processor).processQuery(
            Mockito.any(), Mockito.eq(context), Mockito.anyString(), Mockito.any(), Mockito.any(),
            Mockito.any(), Mockito.eq(webSession), Mockito.any(), Mockito.eq(false), Mockito.eq(false)
        );
        return context;
    }
}
