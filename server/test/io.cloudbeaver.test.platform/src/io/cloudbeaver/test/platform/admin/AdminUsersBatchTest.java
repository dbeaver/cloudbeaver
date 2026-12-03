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
package io.cloudbeaver.test.platform.admin;

import io.cloudbeaver.model.app.ServletAuthApplication;
import io.cloudbeaver.service.security.CBEmbeddedSecurityController;
import io.cloudbeaver.service.security.db.CBDatabase;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.DBPPage;
import org.jkiss.dbeaver.model.security.user.SMUserFilter;
import org.jkiss.dbeaver.model.sql.SQLDialect;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeMap;
import java.util.stream.IntStream;
import javax.sql.rowset.CachedRowSet;
import javax.sql.rowset.RowSetMetaDataImpl;
import javax.sql.rowset.RowSetProvider;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AdminUsersBatchTest {
    @ParameterizedTest
    @ValueSource(ints = {0, 1000, 1001, 2101})
    void loadsAllUserDetailsWithinDatabaseLimits(int count) throws Exception {
        var database = Mockito.mock(CBDatabase.class);
        var connection = Mockito.mock(Connection.class);
        var dialect = Mockito.mock(SQLDialect.class);
        Mockito.when(database.openConnection()).thenReturn(connection);
        Mockito.when(database.getDialect()).thenReturn(dialect);
        Mockito.when(dialect.getOffsetLimitQueryPart(0, count)).thenReturn("");
        List<String> userIds = IntStream.range(0, count).mapToObj(i -> "user-" + i).toList();
        List<String> metadataIds = new ArrayList<>();
        List<String> teamIds = new ArrayList<>();
        List<String> providerIds = new ArrayList<>();

        Mockito.when(connection.prepareStatement(Mockito.anyString())).thenAnswer(invocation -> {
            String sql = invocation.getArgument(0);
            var statement = Mockito.mock(PreparedStatement.class);
            var parameters = new TreeMap<Integer, String>();
            Mockito.doAnswer(binding -> {
                parameters.put(binding.getArgument(0), binding.getArgument(1));
                return null;
            }).when(statement).setString(Mockito.anyInt(), Mockito.anyString());
            Mockito.when(statement.executeQuery()).thenAnswer(execution -> {
                if (!sql.contains(" IN (")) {
                    var rows = rows("USER_ID", "IS_ACTIVE", "DEFAULT_AUTH_ROLE", "CHANGE_DATE",
                        "DISABLED_BY", "DISABLE_REASON", "LAST_LOGIN_TIME");
                    for (String userId : userIds) {
                        addRow(rows, userId, "Y");
                    }
                    rows.beforeFirst();
                    return rows;
                }
                boolean metadata = sql.contains("CB_SUBJECT_META");
                int extraParameters = metadata ? 1 : 0;
                long placeholders = sql.chars().filter(c -> c == '?').count();
                assertTrue(placeholders - extraParameters <= 1000, sql);
                assertEquals(placeholders, parameters.size(), sql);
                List<String> ids = parameters.values().stream().skip(extraParameters).toList();
                List<String> loadedIds = metadata ? metadataIds : sql.contains("CB_USER_TEAM") ? teamIds : providerIds;
                loadedIds.addAll(ids);
                return detailRows(ids, metadata, sql.contains("CB_USER_TEAM"));
            });
            return statement;
        });

        var controller = new CBEmbeddedSecurityController<ServletAuthApplication>(null, database, null, null);
        var filter = new SMUserFilter(null, null, new DBPPage(0, count));
        filter.setIncludeLinkedProviders(true);
        var users = controller.findUsers(filter);

        assertEquals(count, users.length);
        assertEquals(userIds, metadataIds);
        assertEquals(userIds, teamIds);
        assertEquals(userIds, providerIds);
        for (int i = 0; i < count; i++) {
            assertEquals(userIds.get(i), users[i].getUserId());
            assertEquals(userIds.get(i), users[i].getMetaParameters().get("firstName"));
            assertArrayEquals(new String[]{"user"}, users[i].getUserTeams());
            assertArrayEquals(new String[]{"local"}, users[i].getLinkedAuthProviders());
        }
    }

    @NotNull
    private static CachedRowSet detailRows(@NotNull List<String> ids, boolean metadata, boolean teams)
        throws SQLException {
        var rows = metadata ? rows("SUBJECT_ID", "META_ID", "META_VALUE") : rows("USER_ID", "VALUE");
        for (String userId : ids) {
            if (metadata) {
                addRow(rows, userId, "firstName", userId);
            } else {
                addRow(rows, userId, teams ? "user" : "local");
            }
        }
        rows.beforeFirst();
        return rows;
    }

    @NotNull
    private static CachedRowSet rows(@NotNull String... columns) throws SQLException {
        var metadata = new RowSetMetaDataImpl();
        metadata.setColumnCount(columns.length);
        for (int i = 0; i < columns.length; i++) {
            metadata.setColumnName(i + 1, columns[i]);
            metadata.setColumnType(i + 1, Types.VARCHAR);
        }
        var rows = RowSetProvider.newFactory().createCachedRowSet();
        rows.setMetaData(metadata);
        return rows;
    }

    private static void addRow(@NotNull CachedRowSet rows, @NotNull String... values) throws SQLException {
        rows.moveToInsertRow();
        for (int i = 0; i < rows.getMetaData().getColumnCount(); i++) {
            if (i < values.length) {
                rows.updateString(i + 1, values[i]);
            } else {
                rows.updateNull(i + 1);
            }
        }
        rows.insertRow();
        rows.moveToCurrentRow();
        rows.last();
    }
}
