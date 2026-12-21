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
package io.cloudbeaver.test.platform.admin;

import io.cloudbeaver.CloudbeaverMockTest;
import io.cloudbeaver.DBWConstants;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.impl.jdbc.JDBCUtils;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

public class StandaloneReadPermissionMigrationTest extends CloudbeaverMockTest {
    private static final String DEFAULT_TEAM = "configured-default";
    private static final String OTHER_TEAM = "other-team";
    private static final String PERMISSION = DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION;
    private static final String METADATA_PERMISSION = DBWConstants.PERMISSION_READ_CONNECTION_METADATA;

    @Test
    public void freshSchemaHonorsCustomSeedWithoutBackfill() throws Exception {
        var database = new UserTeamGrantMigrationTest.TestDatabase(DEFAULT_TEAM) {
            @Override
            public void fillInitialSchemaData(@NotNull DBRProgressMonitor monitor, @NotNull Connection connection)
                throws SQLException {
                // Simulate a custom seed that intentionally leaves the default team without this grant.
                try (var statement = connection.createStatement()) {
                    statement.execute("""
                        INSERT INTO CB_AUTH_SUBJECT (SUBJECT_ID, SUBJECT_TYPE)
                        VALUES ('configured-default', 'team')
                        """);
                    statement.execute("""
                        INSERT INTO CB_TEAM (TEAM_ID, TEAM_NAME, CREATE_TIME)
                        VALUES ('configured-default', 'Default', CURRENT_TIMESTAMP)
                        """);
                }
            }
        };
        try (var connection = database.connect()) {
            database.migrate(connection);

            UserTeamGrantMigrationTest.assertVersion34(connection);
            assertEquals(Set.of(), readSubjects(connection, PERMISSION));
            assertEquals(Set.of(), readSubjects(connection, METADATA_PERMISSION));
        }
    }

    @Test
    public void upgradesStandaloneAndDoesNotRestoreRevokedPermissions() throws Exception {
        var database = new UserTeamGrantMigrationTest.TestDatabase(DEFAULT_TEAM);
        try (var connection = database.connect()) {
            createVersion31Fixture(connection);

            database.migrate(connection);

            UserTeamGrantMigrationTest.assertVersion34(connection);
            assertEquals(Set.of(DEFAULT_TEAM, OTHER_TEAM), readSubjects(connection, PERMISSION));
            assertEquals(Set.of(DEFAULT_TEAM), readSubjects(connection, METADATA_PERMISSION));
            assertEquals("initial-data-configuration", JDBCUtils.<String>executeQuery(connection,
                "SELECT GRANTED_BY FROM CB_AUTH_PERMISSIONS WHERE SUBJECT_ID=? AND PERMISSION_ID=?", DEFAULT_TEAM, PERMISSION));

            try (var statement = connection.prepareStatement(
                "DELETE FROM CB_AUTH_PERMISSIONS WHERE SUBJECT_ID=? AND PERMISSION_ID=?"
            )) {
                statement.setString(1, DEFAULT_TEAM);
                statement.setString(2, PERMISSION);
                statement.executeUpdate();
            }
            database.restart(connection);

            assertEquals(Set.of(OTHER_TEAM), readSubjects(connection, PERMISSION));
        }
    }

    @Test
    public void grantsReadToSeparateAnonymousTeam() throws Exception {
        String anonymousTeam = "guest's;team";
        var database = new UserTeamGrantMigrationTest.TestDatabase(DEFAULT_TEAM, anonymousTeam, false);
        try (var connection = database.connect()) {
            createVersion31Fixture(connection);
            try (var statement = connection.createStatement()) {
                statement.execute("INSERT INTO CB_TEAM VALUES ('guest''s;team'), ('unrelated')");
                statement.execute("INSERT INTO CB_AUTH_SUBJECT VALUES ('guest''s;team', 'team'), ('unrelated', 'team')");
            }

            database.migrate(connection);

            assertEquals(Set.of(DEFAULT_TEAM, anonymousTeam, OTHER_TEAM), readSubjects(connection, PERMISSION));
            assertEquals(Set.of(DEFAULT_TEAM, anonymousTeam), readSubjects(connection, METADATA_PERMISSION));
        }
    }

    @Test
    public void grantsReadWhenAnonymousTeamIsNotConfigured() throws Exception {
        var database = new UserTeamGrantMigrationTest.TestDatabase(DEFAULT_TEAM, "", false);
        try (var connection = database.connect()) {
            createVersion31Fixture(connection);

            database.migrate(connection);

            assertEquals(Set.of(DEFAULT_TEAM, OTHER_TEAM), readSubjects(connection, PERMISSION));
            assertEquals(Set.of(DEFAULT_TEAM), readSubjects(connection, METADATA_PERMISSION));
        }
    }

    @Test
    public void grantsReadToConfiguredTeamInMultiNodeMode() throws Exception {
        var database = new UserTeamGrantMigrationTest.TestDatabase(DEFAULT_TEAM, true);
        try (var connection = database.connect()) {
            createVersion31Fixture(connection);
            database.migrate(connection);

            UserTeamGrantMigrationTest.assertVersion34(connection);
            assertEquals(Set.of(DEFAULT_TEAM, OTHER_TEAM), readSubjects(connection, PERMISSION));
            assertEquals(Set.of(DEFAULT_TEAM), readSubjects(connection, METADATA_PERMISSION));
        }
    }

    @Test
    public void grantsMetadataOnlyToConfiguredTeamsAndDoesNotRestoreRevokedGrantsOnRestart() throws Exception {
        var database = new UserTeamGrantMigrationTest.TestDatabase(DEFAULT_TEAM, "guests", false);
        try (var connection = database.connect()) {
            createVersion31Fixture(connection);
            try (var statement = connection.createStatement()) {
                statement.executeUpdate("UPDATE CB_SCHEMA_INFO SET VERSION=32");
                statement.executeUpdate("INSERT INTO CB_AUTH_SUBJECT (SUBJECT_ID, SUBJECT_TYPE) VALUES ('explicit-user', 'user')");
                statement.executeUpdate("INSERT INTO CB_AUTH_SUBJECT VALUES ('guests', 'team')");
                statement.executeUpdate("INSERT INTO CB_TEAM VALUES ('guests')");
            }
            insertPermission(connection, DEFAULT_TEAM, PERMISSION);
            insertPermission(connection, "explicit-user", PERMISSION);

            database.migrate(connection);

            UserTeamGrantMigrationTest.assertVersion34(connection);
            assertEquals(Set.of(DEFAULT_TEAM, OTHER_TEAM, "explicit-user"), readSubjects(connection, PERMISSION));
            assertEquals(Set.of(DEFAULT_TEAM, "guests"), readSubjects(connection, METADATA_PERMISSION));
            assertEquals("initial-data-configuration", JDBCUtils.<String>executeQuery(connection,
                "SELECT GRANTED_BY FROM CB_AUTH_PERMISSIONS WHERE SUBJECT_ID=? AND PERMISSION_ID=?", DEFAULT_TEAM, METADATA_PERMISSION));

            try (var statement = connection.prepareStatement(
                "DELETE FROM CB_AUTH_PERMISSIONS WHERE SUBJECT_ID=? AND PERMISSION_ID=?"
            )) {
                statement.setString(1, DEFAULT_TEAM);
                statement.setString(2, METADATA_PERMISSION);
                statement.executeUpdate();
            }
            database.restart(connection);

            assertEquals(Set.of(DEFAULT_TEAM, OTHER_TEAM, "explicit-user"), readSubjects(connection, PERMISSION));
            assertEquals(Set.of("guests"), readSubjects(connection, METADATA_PERMISSION));
        }
    }

    private static void createVersion31Fixture(@NotNull Connection connection) throws SQLException {
        UserTeamGrantMigrationTest.createVersion30Fixture(connection);
        try (var statement = connection.createStatement()) {
            statement.execute("UPDATE CB_SCHEMA_INFO SET VERSION=31");
            statement.execute(
                "CREATE TABLE CB_AUTH_SUBJECT (SUBJECT_ID VARCHAR(128) PRIMARY KEY, SUBJECT_TYPE VARCHAR(16) NOT NULL)"
            );
            statement.execute("INSERT INTO CB_AUTH_SUBJECT SELECT SUBJECT_ID, 'team' FROM CB_AUTH_PERMISSIONS");
            statement.execute("INSERT INTO CB_AUTH_SUBJECT VALUES ('configured-default', 'team'), ('other-team', 'team')");
            statement.execute("ALTER TABLE CB_AUTH_PERMISSIONS ADD FOREIGN KEY (SUBJECT_ID) REFERENCES CB_AUTH_SUBJECT (SUBJECT_ID)");
        }
        insertPermission(connection, OTHER_TEAM, PERMISSION);
    }

    private static void insertPermission(
        @NotNull Connection connection,
        @NotNull String subject,
        @NotNull String permission
    ) throws SQLException {
        try (var statement = connection.prepareStatement(
            "INSERT INTO CB_AUTH_PERMISSIONS VALUES (?, ?, CURRENT_TIMESTAMP, 'test')"
        )) {
            statement.setString(1, subject);
            statement.setString(2, permission);
            statement.executeUpdate();
        }
    }

    @NotNull
    private static Set<String> readSubjects(@NotNull Connection connection, @NotNull String permission) throws SQLException {
        try (var statement = connection.prepareStatement("SELECT SUBJECT_ID FROM CB_AUTH_PERMISSIONS WHERE PERMISSION_ID=?")) {
            statement.setString(1, permission);
            try (var rows = statement.executeQuery()) {
                Set<String> subjects = new HashSet<>();
                while (rows.next()) {
                    subjects.add(rows.getString(1));
                }
                return subjects;
            }
        }
    }
}
