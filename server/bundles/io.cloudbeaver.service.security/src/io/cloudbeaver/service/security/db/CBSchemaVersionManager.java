package io.cloudbeaver.service.security.db;

import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.utils.ServletAppUtils;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.impl.jdbc.JDBCUtils;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.sql.schema.SQLInitialSchemaFiller;
import org.jkiss.dbeaver.model.sql.schema.SQLSchemaVersionManager;
import org.jkiss.utils.CommonUtils;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;

public class CBSchemaVersionManager implements SQLSchemaVersionManager {

    private static final Log log = Log.getLog(CBSchemaVersionManager.class);
    private static final int LEGACY_SCHEMA_VERSION = 1;
    private static final int DIRECT_READ_PERMISSION_SCHEMA_VERSION = 32;
    private static final int METADATA_READ_PERMISSION_SCHEMA_VERSION = 33;
    private final int currentSchemaVersion;
    private final String schemaId;

    public CBSchemaVersionManager(int currentSchemaVersion, String schemaId) {
        this.currentSchemaVersion = currentSchemaVersion;
        this.schemaId = schemaId;
    }

    @Override
    public int getCurrentSchemaVersion(
        DBRProgressMonitor monitor,
        Connection connection,
        String schemaName
    ) throws DBException, SQLException {

        Integer version = tryGetVersion(
            connection,
            "SELECT VERSION FROM {table_prefix}CB_SCHEMA_INFO WHERE MODULE_ID = ?",
            getSchemaId()
        );
        if (version != null) {
            return version;
        }
        version = tryGetVersion(
            connection,
            "SELECT VERSION FROM {table_prefix}CB_SCHEMA_INFO"
        );
        if (version != null) {
            return version;
        }
        version = tryGetVersion(
            connection,
            "SELECT SCHEMA_VERSION FROM {table_prefix}CB_SERVER"
        );
        if (version != null) {
            return LEGACY_SCHEMA_VERSION;
        }
        // Empty schema. Create it from scratch
        return -1;
    }

    @Override
    public int getLatestSchemaVersion() {
        return currentSchemaVersion;
    }

    @Nullable
    @Override
    public SQLInitialSchemaFiller getDataMigration(int version) {
        if (!CBDatabase.SCHEMA_ID.equals(schemaId)) {
            return null;
        }
        return switch (version) {
            case DIRECT_READ_PERMISSION_SCHEMA_VERSION -> (monitor, connection) -> migrateDirectReadPermission(connection);
            case METADATA_READ_PERMISSION_SCHEMA_VERSION -> (monitor, connection) -> migrateMetadataReadPermission(connection);
            default -> null;
        };
    }

    private static void migrateMetadataReadPermission(@NotNull Connection connection) throws SQLException {
        String metadataPermission = DBWConstants.PERMISSION_READ_CONNECTION_METADATA;
        List<String> subjects = new ArrayList<>();
        try (PreparedStatement statement = connection.prepareStatement("""
            SELECT source_perm.SUBJECT_ID
            FROM {table_prefix}CB_AUTH_PERMISSIONS source_perm
            LEFT JOIN {table_prefix}CB_AUTH_PERMISSIONS target_perm
                ON target_perm.SUBJECT_ID = source_perm.SUBJECT_ID AND target_perm.PERMISSION_ID = ?
            WHERE source_perm.PERMISSION_ID = ? AND target_perm.SUBJECT_ID IS NULL
            """)) {
            statement.setString(1, metadataPermission);
            statement.setString(2, DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION);
            try (var rows = statement.executeQuery()) {
                while (rows.next()) {
                    subjects.add(rows.getString(1));
                }
            }
        }
        grantPermissionToSubjects(connection, metadataPermission, subjects);
    }

    private static void migrateDirectReadPermission(@NotNull Connection connection) throws SQLException {
        var application = ServletAppUtils.getServletApplication();
        if (application.isMultiNode()) {
            return;
        }
        var config = application.getAppConfiguration();
        String permission = DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION;
        List<String> teams = new ArrayList<>();
        try (PreparedStatement statement = connection.prepareStatement("""
            SELECT t.TEAM_ID
            FROM {table_prefix}CB_TEAM t
            LEFT JOIN {table_prefix}CB_AUTH_PERMISSIONS p ON p.SUBJECT_ID = t.TEAM_ID AND p.PERMISSION_ID = ?
            WHERE t.TEAM_ID IN (?, ?) AND p.SUBJECT_ID IS NULL
            """)) {
            statement.setString(1, permission);
            statement.setString(2, config.getDefaultUserTeam());
            statement.setString(3, config.getAnonymousUserTeam());
            try (var rows = statement.executeQuery()) {
                while (rows.next()) {
                    teams.add(rows.getString(1));
                }
            }
        }
        grantPermissionToSubjects(connection, permission, teams);
    }

    private static void grantPermissionToSubjects(
        @NotNull Connection connection,
        @NotNull String permission,
        @NotNull List<String> subjects
    ) throws SQLException {
        if (subjects.isEmpty()) {
            return;
        }
        try (PreparedStatement statement = connection.prepareStatement("""
            INSERT INTO {table_prefix}CB_AUTH_PERMISSIONS (SUBJECT_ID, PERMISSION_ID, GRANT_TIME, GRANTED_BY)
            VALUES (?, ?, ?, ?)
            """)) {
            statement.setString(2, permission);
            statement.setTimestamp(3, new Timestamp(System.currentTimeMillis()));
            statement.setString(4, CBDatabase.INITIAL_DATA_GRANTOR);
            for (String subject : subjects) {
                statement.setString(1, subject);
                statement.addBatch();
            }
            statement.executeBatch();
        }
    }

    @Override
    public void updateCurrentSchemaVersion(
        DBRProgressMonitor monitor,
        @NotNull Connection connection,
        @NotNull String schemaName,
        int version
    ) throws DBException, SQLException {
        var selectCount = CommonUtils.toInt(JDBCUtils.executeQuery(
            connection,
            "SELECT count(1) FROM {table_prefix}CB_SCHEMA_INFO"
        ));
        if (selectCount <= 0) {
            log.debug("Didn't find any records in " +
                CommonUtils.normalizeTableNames("{table_prefix}CB_SCHEMA_INFO", schemaName));
            JDBCUtils.executeSQL(
                connection,
                "INSERT INTO {table_prefix}CB_SCHEMA_INFO (MODULE_ID, VERSION,UPDATE_TIME) VALUES(?, ?, CURRENT_TIMESTAMP)",
                getSchemaId(),
                version
            );
            return;
        }
        if (selectCount == 1) {
            log.debug("Found only one record in " +
                CommonUtils.normalizeTableNames("{table_prefix}CB_SCHEMA_INFO", schemaName));
            JDBCUtils.executeUpdate(
                connection,
                "UPDATE {table_prefix}CB_SCHEMA_INFO SET VERSION=?,UPDATE_TIME=CURRENT_TIMESTAMP",
                version
            );
            return;
        }
        JDBCUtils.executeUpdate(
            connection,
            "UPDATE {table_prefix}CB_SCHEMA_INFO SET VERSION=?,UPDATE_TIME=CURRENT_TIMESTAMP WHERE MODULE_ID = ?",
            version,
            getSchemaId()
        );

    }

    protected Integer tryGetVersion(Connection connection, String sql, Object... params) {
        return tryGetVersion(connection, sql, 1, params);
    }

    protected Integer tryGetVersion(Connection connection, String sql, Integer defaultVersion, Object... params) {
        try {
            Object result = JDBCUtils.executeQuery(connection, sql, params);
            return result == null ? defaultVersion : CommonUtils.toInt(result);
        } catch (Exception e) {
            try {
                connection.rollback();
            } catch (SQLException ex) {
                log.error("Can't rollback after unsuccessful try to get version of current schema", ex);
            }
            return null;
        }
    }


    protected String getSchemaId() {
        return schemaId;
    }
}
