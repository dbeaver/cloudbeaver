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
package io.cloudbeaver.service.security.db;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.Strictness;
import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.auth.provider.local.LocalAuthProviderConstants;
import io.cloudbeaver.model.app.ServletApplication;
import io.cloudbeaver.model.config.WebDatabaseConfig;
import io.cloudbeaver.registry.WebAuthProviderDescriptor;
import io.cloudbeaver.registry.WebAuthProviderRegistry;
import io.cloudbeaver.utils.ServletAppUtils;
import org.apache.commons.dbcp2.*;
import org.apache.commons.pool2.impl.GenericObjectPool;
import org.apache.commons.pool2.impl.GenericObjectPoolConfig;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.auth.SMAuthConfiguration;
import org.jkiss.dbeaver.model.connection.DBPDriver;
import org.jkiss.dbeaver.model.impl.app.ApplicationRegistry;
import org.jkiss.dbeaver.model.impl.jdbc.JDBCUtils;
import org.jkiss.dbeaver.model.impl.jdbc.exec.JDBCTransaction;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.runtime.LoggingProgressMonitor;
import org.jkiss.dbeaver.model.security.SMAdminController;
import org.jkiss.dbeaver.model.security.SMTeamGrantType;
import org.jkiss.dbeaver.model.security.user.SMTeam;
import org.jkiss.dbeaver.model.security.user.SMUser;
import org.jkiss.dbeaver.model.sql.db.InternalDB;
import org.jkiss.dbeaver.model.sql.db.InternalProxyConnection;
import org.jkiss.dbeaver.model.sql.schema.SQLInitialSchemaFiller;
import org.jkiss.dbeaver.model.sql.schema.SQLSchemaConfig;
import org.jkiss.dbeaver.registry.DataSourceProviderRegistry;
import org.jkiss.dbeaver.registry.storage.H2Migrator;
import org.jkiss.dbeaver.runtime.DBWorkbench;
import org.jkiss.dbeaver.utils.GeneralUtils;
import org.jkiss.dbeaver.utils.RuntimeUtils;
import org.jkiss.utils.CommonUtils;
import org.jkiss.utils.SecurityUtils;

import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Driver;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.*;
import java.util.stream.Collectors;
import javax.sql.DataSource;

/**
 * Database management
 */
public class CBDatabase extends InternalDB<WebDatabaseConfig> {
    private static final Log log = Log.getLog(CBDatabase.class);

    private static final int DIRECT_READ_PERMISSION_SCHEMA_VERSION = 32;
    private static final int CURRENT_SCHEMA_VERSION = DIRECT_READ_PERMISSION_SCHEMA_VERSION;
    private static final String SCHEMA_ID = "CB_CE";
    private static final String INITIAL_DATA_GRANTOR = "initial-data-configuration";
    private static final String DEFAULT_DB_USER_NAME = "cb-data";
    private static final String DEFAULT_DB_PWD_FILE = ".database-credentials.dat";
    private static final String V1_DB_NAME = "cb.h2.dat";
    private static final String V2_DB_NAME = "cb.h2v2.dat";

    private final ServletApplication application;
    private CBDatabaseInitialData initialData;

    private transient volatile Connection exclusiveConnection;

    private String instanceId;
    private SMAdminController adminSecurityController;

    public CBDatabase(@NotNull ServletApplication application, @NotNull WebDatabaseConfig databaseConfiguration) {
        this(application, databaseConfiguration, Collections.emptyList());
    }

    public CBDatabase(
        @NotNull ServletApplication application,
        @NotNull WebDatabaseConfig databaseConfiguration,
        @NotNull List<SQLSchemaConfig> sqlSchemaConfigList
    ) {
        super("Security Manager", databaseConfiguration, appendSchemaConfig(application, sqlSchemaConfigList));
        this.application = application;
        getSchemaConfigList().getFirst().setInitialSchemaFiller(this::fillInitialSchemaData);
    }

    @NotNull
    private static List<SQLSchemaConfig> appendSchemaConfig(
        @NotNull ServletApplication application,
        @NotNull List<SQLSchemaConfig> sqlSchemaConfigList
    ) {
        List<SQLSchemaConfig> sqlSchemaConfigs = new ArrayList<>(sqlSchemaConfigList);
        sqlSchemaConfigs.add(0, new SQLSchemaConfig(
            SCHEMA_ID,
            "db/cb_schema_create",
            "db/cb_schema_update_",
            CURRENT_SCHEMA_VERSION,
            0,
            new CBSchemaVersionManager(CURRENT_SCHEMA_VERSION, SCHEMA_ID) {
                @Nullable
                @Override
                public SQLInitialSchemaFiller getDataMigration(int version) {
                    if (version != DIRECT_READ_PERMISSION_SCHEMA_VERSION) {
                        return null;
                    }
                    return (monitor, connection) -> {
                        if (!application.isMultiNode()) {
                            migrateDirectReadPermission(application, connection);
                        }
                    };
                }
            },
            CBDatabase.class.getClassLoader()
        ));
        return sqlSchemaConfigs;
    }

    private static void migrateDirectReadPermission(
        @NotNull ServletApplication application,
        @NotNull Connection connection
    ) throws SQLException {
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
        if (teams.isEmpty()) {
            return;
        }
        try (PreparedStatement statement = connection.prepareStatement("""
            INSERT INTO {table_prefix}CB_AUTH_PERMISSIONS (SUBJECT_ID, PERMISSION_ID, GRANT_TIME, GRANTED_BY)
            VALUES (?, ?, ?, ?)
            """)) {
            statement.setString(2, permission);
            statement.setTimestamp(3, new Timestamp(System.currentTimeMillis()));
            statement.setString(4, INITIAL_DATA_GRANTOR);
            for (String team : teams) {
                statement.setString(1, team);
                statement.addBatch();
            }
            statement.executeBatch();
        }
    }

    public void setAdminSecurityController(SMAdminController adminSecurityController) {
        this.adminSecurityController = adminSecurityController;
    }

    public String getInstanceId() {
        return instanceId;
    }

    public Connection openConnection() throws SQLException {
        if (exclusiveConnection != null) {
            return exclusiveConnection;
        }
        return new InternalProxyConnection(dataSource.getConnection(), databaseConfig);
    }

    public void initialize() throws DBException {
        log.debug("Initiate management database");
        var dataSourceProviderRegistry = DataSourceProviderRegistry.getInstance();
        DBPDriver driver = getDatabaseDriver(dataSourceProviderRegistry);
        if (isDefaultH2Configuration(databaseConfig)) {
            //force use default values even if they are explicitly specified
            databaseConfig.setUser(null);
            databaseConfig.setPassword(null);
            databaseConfig.setSchema(null);
        }

        setDefaultUserAndPassword(driver);

        LoggingProgressMonitor monitor = new LoggingProgressMonitor(log);
        driver = migrateDatabaseIfNeeded(monitor, dataSourceProviderRegistry);


        // read initial data before connecting to database
        // config file must be valid
        readInitialDataConfigurationFile();

        this.dataSource = initConnectionPool(driver.getDefaultDriverLoader().getDriverInstance(monitor), driver.getFullName());
        this.dialect = driver.getScriptDialect().createInstance();

        try (Connection connection = openConnection()) {
            initSchema(monitor, connection);
        } catch (Exception e) {
            throw new DBException("Error updating management database schema", e);
        }
        log.debug("\tManagement database connection established");
    }

    @NotNull
    private DBPDriver migrateDatabaseIfNeeded(
        @NotNull DBRProgressMonitor monitor,
        @NotNull DataSourceProviderRegistry dataSourceProviderRegistry
    ) throws DBException {
        if (H2Migrator.isH2Database(databaseConfig)) {
            var migrator = new H2Migrator(
                monitor,
                dataSourceProviderRegistry,
                databaseConfig,
                getProperties()
            );
            migrator.migrateDatabaseIfNeeded(V1_DB_NAME, V2_DB_NAME);
        }
        // reload the driver and url due to a possible configuration update
        return getDatabaseDriver(dataSourceProviderRegistry);
    }

    private void setDefaultUserAndPassword(@NotNull DBPDriver driver) throws DBException {
        if (!driver.isEmbedded() && CommonUtils.isEmpty(databaseConfig.getPassword())) {
            throw new DBException("Password must be specified for non-embedded database");
        }
        if (!CommonUtils.isEmpty(databaseConfig.getUser()) || !driver.isEmbedded()) {
            return;
        }
        // No database credentials specified
        databaseConfig.setUser(DEFAULT_DB_USER_NAME);

        if (driver.isAnonymousAccess()) {
            return;
        }
        Path pwdFile = application.getDataDirectory(true).resolve(DEFAULT_DB_PWD_FILE);
        // Load or generate random password
        if (Files.exists(pwdFile)) {
            try {
                databaseConfig.setPassword(Files.readString(pwdFile));
            } catch (Exception e) {
                log.error(e);
            }
        }
        if (CommonUtils.isEmpty(databaseConfig.getPassword())) {
            databaseConfig.setPassword(SecurityUtils.generatePassword(8));
            try {
                Files.writeString(pwdFile, databaseConfig.getPassword());
            } catch (IOException e) {
                log.error(e);
            }
        }
    }

    @Override
    protected void initializeSchema(@NotNull DBRProgressMonitor monitor, @Nullable Connection connection) throws Exception {
        if (connection == null) {
            throw new DBException("CB database connection is not defined");
        }
        createSchemaIfNotExists(connection);
        updateSchema(monitor, connection);

        validateInstancePersistentState(connection);
    }

    // TODO: use a common code for the connection pool init
    @NotNull
    protected DataSource initConnectionPool(@NotNull Driver driverInstance, @NotNull String driverName) {
        final String dbURL = databaseConfig.getResolvedUrl();
        // Create connection pool with custom connection factory
        log.debug("\tInitiate connection pool with management database (" + driverName + "; " + dbURL + ")");
        DriverConnectionFactory conFactory = new DriverConnectionFactory(driverInstance, dbURL, getProperties());
        PoolableConnectionFactory pcf = new PoolableConnectionFactory(conFactory, null);
        pcf.setValidationQuery(databaseConfig.getPool().getValidationQuery());

        GenericObjectPoolConfig<PoolableConnection> config = new GenericObjectPoolConfig<>();
        config.setMinIdle(databaseConfig.getPool().getMinIdleConnections());
        config.setMaxIdle(databaseConfig.getPool().getMaxIdleConnections());
        config.setMaxTotal(databaseConfig.getPool().getMaxConnections());
        GenericObjectPool<PoolableConnection> connectionPool = new GenericObjectPool<>(pcf, config);
        pcf.setPool(connectionPool);
        return new PoolingDataSource<>(connectionPool);
    }

    //TODO move out
    public void finishConfiguration(
        @NotNull String adminName,
        @Nullable String adminPassword,
        @NotNull List<SMAuthConfiguration> authInfoList
    ) throws DBException {
        if (!application.isConfigurationMode()) {
            throw new DBException("Database is already configured");
        }

        log.info("Configure CB database security");
        if (initialData != null && !CommonUtils.isEmpty(initialData.getAdminName())
            && !CommonUtils.equalObjects(initialData.getAdminName(), adminName)
        ) {
            // Delete old admin user
            adminSecurityController.deleteUser(initialData.getAdminName());
        }
        // Create new admin user
        createAdminUser(adminName, adminPassword);

        // Associate all auth credentials with admin user
        for (SMAuthConfiguration ai : authInfoList) {
            if (!ai.getAuthProvider().equals(LocalAuthProviderConstants.PROVIDER_ID)) {
                Map<String, Object> userCredentials = ai.getUserCredentials();
                if (!CommonUtils.isEmpty(userCredentials)) {
                    adminSecurityController.setUserCredentials(adminName, ai.getAuthProvider(), userCredentials);
                }
            }
        }
    }

    private void readInitialDataConfigurationFile() throws DBException {
        String initialDataPath = databaseConfig.getInitialDataConfiguration();
        if (CommonUtils.isEmpty(initialDataPath)) {
            return;
        }

        initialDataPath = ServletAppUtils.getRelativePath(
            databaseConfig.getInitialDataConfiguration(), application.getHomeDirectory());
        try (Reader reader = new InputStreamReader(new FileInputStream(initialDataPath), StandardCharsets.UTF_8)) {
            Gson gson = new GsonBuilder()
                .setStrictness(Strictness.LENIENT)
                .create();
            this.initialData = gson.fromJson(reader, CBDatabaseInitialData.class);
        } catch (Exception e) {
            throw new DBException("Error loading initial data configuration", e);
        }
    }

    @NotNull
    private SMUser createAdminUser(
        @NotNull String adminName,
        @Nullable String adminPassword
    ) throws DBException {
        SMUser adminUser = adminSecurityController.getUserById(adminName);

        if (adminUser == null) {
            adminUser = new SMUser(adminName, true, "ADMINISTRATOR");
            adminSecurityController.createUser(adminUser.getUserId(),
                adminUser.getMetaParameters(),
                true,
                adminUser.getAuthRole());
        }

        if (!CommonUtils.isEmpty(adminPassword)) {
            // This is how client password will be transmitted from client
            String clientPassword = SecurityUtils.makeDigest(adminPassword);

            Map<String, Object> credentials = new LinkedHashMap<>();
            credentials.put(LocalAuthProviderConstants.CRED_USER, adminUser.getUserId());
            credentials.put(LocalAuthProviderConstants.CRED_PASSWORD, clientPassword);

            WebAuthProviderDescriptor authProvider = WebAuthProviderRegistry.getInstance()
                .getAuthProvider(LocalAuthProviderConstants.PROVIDER_ID);
            if (authProvider != null) {
                adminSecurityController.setUserCredentials(adminUser.getUserId(), authProvider.getId(), credentials);
            }
        }

        grantAdminPermissionsToUser(adminUser.getUserId());

        return adminUser;
    }

    private void grantAdminPermissionsToUser(String userId) throws DBException {
        // Grant all teams
        SMTeam[] allTeams = adminSecurityController.readAllTeams();
        adminSecurityController.setUserTeams(
            userId,
            Arrays.stream(allTeams).map(SMTeam::getTeamId).toArray(String[]::new),
            userId);
    }

    public void shutdown() {
        closeConnection();
    }


    public void fillInitialSchemaData(DBRProgressMonitor monitor, Connection connection) throws DBException, SQLException {
        // Set exclusive connection. Otherwise security controller will open a new one and won't see new schema objects.
        exclusiveConnection = new DelegatingConnection<Connection>(connection) {
            @Override
            public void close() throws SQLException {
                // do nothing
            }
        };

        try {
            // Fill initial data


            if (initialData == null) {
                return;
            }

            String adminName = initialData.getAdminName();
            String adminPassword = initialData.getAdminPassword();
            List<SMTeam> initialTeams = initialData.getTeams();
            String defaultTeam = application.getAppConfiguration().getDefaultUserTeam();
            if (CommonUtils.isNotEmpty(defaultTeam)) {
                Set<String> initialTeamNames = initialTeams == null
                    ? Set.of()
                    : initialTeams.stream().map(SMTeam::getTeamId).collect(Collectors.toSet());
                if (!initialTeamNames.contains(defaultTeam)) {
                    throw new DBException("Initial teams configuration doesn't contain default team " + defaultTeam);
                }
            }
            if (!CommonUtils.isEmpty(initialTeams)) {
                // Create teams
                for (SMTeam team : initialTeams) {
                    adminSecurityController.createTeam(
                        team.getTeamId(),
                        team.getName(),
                        team.getDescription(),
                        adminName
                    );
                    if (!application.isMultiNode()) {
                        adminSecurityController.setSubjectPermissions(
                            team.getTeamId(),
                            new ArrayList<>(team.getPermissions()),
                            INITIAL_DATA_GRANTOR
                        );
                    }
                }
            }

            if (!CommonUtils.isEmpty(adminName)) {
                // Create admin user
                createAdminUser(adminName, adminPassword);
            }
        } finally {
            exclusiveConnection = null;
        }
    }
    //////////////////////////////////////////
    // Persistence


    protected void validateInstancePersistentState(Connection connection) throws IOException, SQLException, DBException {
        try (JDBCTransaction txn = new JDBCTransaction(connection)) {
            checkInstanceRecord(connection);
            var defaultTeamId = application.getAppConfiguration().getDefaultUserTeam();
            if (CommonUtils.isNotEmpty(defaultTeamId)) {
                var team = adminSecurityController.findTeam(defaultTeamId);
                if (team == null) {
                    log.warn("Default users team not found, create :" + defaultTeamId);
                    adminSecurityController.createTeam(defaultTeamId, defaultTeamId, null,
                        ApplicationRegistry.getInstance().getApplication().getName());
                }
                int updatedRows = JDBCUtils.executeUpdate(
                    connection,
                    "UPDATE {table_prefix}CB_USER_TEAM " +
                        "SET GRANT_TYPE=? WHERE TEAM_ID=? AND GRANT_TYPE<>?",
                    SMTeamGrantType.DEFAULT.name(),
                    defaultTeamId,
                    SMTeamGrantType.DEFAULT.name()
                );
                if (updatedRows > 0) {
                    log.info("Normalized " + updatedRows + " default team grant(s)");
                }
            }
            txn.commit();
        }
    }

    private void checkInstanceRecord(Connection connection) throws SQLException, IOException {
        String hostName;
        try {
            hostName = InetAddress.getLocalHost().getHostName();
        } catch (UnknownHostException e) {
            hostName = "localhost";
        }

        byte[] hardwareAddress = RuntimeUtils.getLocalMacAddress();
        String macAddress = CommonUtils.toHexString(hardwareAddress);

        instanceId = getCurrentInstanceId();

        String productName = CommonUtils.truncateString(GeneralUtils.getProductName(), 100);
        String versionName = CommonUtils.truncateString(GeneralUtils.getProductVersion().toString(), 32);

        boolean hasInstanceRecord = JDBCUtils.queryString(connection,
            "SELECT HOST_NAME FROM {table_prefix}CB_INSTANCE WHERE INSTANCE_ID=?",
            instanceId) != null;
        if (!hasInstanceRecord) {
            JDBCUtils.executeSQL(
                connection,
                "INSERT INTO {table_prefix}CB_INSTANCE " +
                    "(INSTANCE_ID,MAC_ADDRESS,HOST_NAME,PRODUCT_NAME,PRODUCT_VERSION,UPDATE_TIME)" +
                    " VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
                instanceId,
                macAddress,
                hostName,
                productName,
                versionName);
        } else {
            JDBCUtils.executeSQL(
                connection,
                "UPDATE {table_prefix}CB_INSTANCE " +
                    "SET HOST_NAME=?,PRODUCT_NAME=?,PRODUCT_VERSION=?,UPDATE_TIME=CURRENT_TIMESTAMP " +
                    "WHERE INSTANCE_ID=?",
                hostName,
                productName,
                versionName,
                instanceId);
        }
        JDBCUtils.executeSQL(
            connection,
            "DELETE FROM {table_prefix}CB_INSTANCE_DETAILS WHERE INSTANCE_ID=?",
            instanceId);

        Map<String, String> instanceDetails = new LinkedHashMap<>();
        for (Map.Entry<Object, Object> spe : System.getProperties().entrySet()) {
            instanceDetails.put(
                CommonUtils.truncateString(CommonUtils.toString(spe.getKey()), 32),
                CommonUtils.truncateString(CommonUtils.toString(spe.getValue()), 255));
        }

        try (PreparedStatement dbStat = connection.prepareStatement(
            "INSERT INTO {table_prefix}CB_INSTANCE_DETAILS(INSTANCE_ID,FIELD_NAME,FIELD_VALUE) VALUES(?,?,?)")
        ) {
            dbStat.setString(1, instanceId);
            for (Map.Entry<String, String> ide : instanceDetails.entrySet()) {
                dbStat.setString(2, ide.getKey());
                dbStat.setString(3, ide.getValue());
                dbStat.execute();
            }
        }
    }

    private String getCurrentInstanceId() throws IOException {
        // 16 chars - workspace ID
        String workspaceId = DBWorkbench.getPlatform().getWorkspace().getWorkspaceId();
        if (workspaceId.length() > 16) {
            workspaceId = workspaceId.substring(0, 16);
        }

        StringBuilder id = new StringBuilder(36);
        id.append("000000000000"); // there was mac address, but it generates dynamically when docker is used
        id.append(":").append(workspaceId).append(":");
        while (id.length() < 36) {
            id.append("X");
        }
        return id.toString();
    }

    public static boolean isDefaultH2Configuration(WebDatabaseConfig databaseConfiguration) {
        var workspace = ServletAppUtils.getServletApplication().getWorkspacePath();
        var v1Path = workspace.resolve(".data").resolve(V1_DB_NAME);
        var v2Path = workspace.resolve(".data").resolve(V2_DB_NAME);
        var v1DefaultUrl = "jdbc:h2:" + v1Path;
        var v2DefaultUrl = "jdbc:h2:" + v2Path;
        return v1DefaultUrl.equals(databaseConfiguration.getUrl())
            || v2DefaultUrl.equals(databaseConfiguration.getUrl());
    }

    protected ServletApplication getApplication() {
        return application;
    }

    protected SMAdminController getAdminSecurityController() {
        return adminSecurityController;
    }
}
