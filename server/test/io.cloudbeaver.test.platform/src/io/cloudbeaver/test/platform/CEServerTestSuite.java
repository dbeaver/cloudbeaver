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

package io.cloudbeaver.test.platform;

import io.cloudbeaver.WebConnectionConfigInputHandlerTest;
import io.cloudbeaver.app.CEAppStarter;
import io.cloudbeaver.model.WebConnectionInfoTest;
import io.cloudbeaver.model.WebGroupPropertiesInfoTest;
import io.cloudbeaver.model.WebServerConfigTest;
import io.cloudbeaver.model.navigator.WebDatabaseObjectInfoTest;
import io.cloudbeaver.model.navigator.WebNavigatorNodeInfoTest;
import io.cloudbeaver.model.navigator.WebServiceNavigatorPermissionsTest;
import io.cloudbeaver.model.rm.RMNIOTest;
import io.cloudbeaver.model.rm.local.LocalResourceControllerTest;
import io.cloudbeaver.model.rm.lock.RMLockTest;
import io.cloudbeaver.model.session.WebSessionProjectTest;
import io.cloudbeaver.model.session.WebSessionTest;
import io.cloudbeaver.server.events.WSEventHandlerWorkspaceConfigUpdateTest;
import io.cloudbeaver.service.ai.AIProfileCopyTest;
import io.cloudbeaver.service.ai.WebAIConfigurationProfileTest;
import io.cloudbeaver.service.ai.WebAIProfileUtilsTest;
import io.cloudbeaver.service.ai.WebServiceAIModelListTest;
import io.cloudbeaver.service.navigator.WebServiceNavigatorTest;
import io.cloudbeaver.test.platform.admin.AdminAuthProviderConfigurationTest;
import io.cloudbeaver.test.platform.admin.AdminCreateUserTest;
import io.cloudbeaver.test.platform.admin.AdminImportUsersTest;
import io.cloudbeaver.test.platform.admin.AdminLastLoginTimeTest;
import io.cloudbeaver.test.platform.admin.AdminTeamPermissionsTest;
import io.cloudbeaver.test.platform.admin.AdminUserTeamGrantTest;
import io.cloudbeaver.test.platform.admin.StandaloneReadPermissionMigrationTest;
import io.cloudbeaver.test.platform.admin.UserTeamGrantMigrationTest;
import io.cloudbeaver.test.platform.fs.FileSystemMutationTest;
import io.cloudbeaver.test.platform.fs.FileSystemSecurityTest;
import io.cloudbeaver.test.platform.sql.*;
import io.cloudbeaver.utils.WebDataSourceUtilsTest;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.platform.suite.api.SelectClasses;
import org.junit.platform.suite.api.Suite;

@Suite
@SelectClasses(
    {
        // ConnectionsTest.class,
        AuthenticationTest.class,
        LocalPasswordTest.class,
        ExternalUserTeamSynchronizationTest.class,
        WebAuthUtilsTest.class,
        TrustedTeamsUtilsTest.class,
        LdapAuthenticationTest.class,
        LdapProfileFillTest.class,
        ResourceManagerTest.class,
        RMLockTest.class,
        RMNIOTest.class,
        LocalResourceControllerTest.class,
        NoSessionTest.class,
        ConfigurationModeAccessTest.class,
        ConnectionMetadataLocalizationTest.class,
        FileSystemMutationTest.class,
        FileSystemSecurityTest.class,
        CBEventOriginFilterTest.class,
        CBWebSocketTicketTest.class,
        CBWebSocketTicketIntegrationTest.class,
        CBEventsLongPollingServletTest.class,
        CBSecretControllerEmbeddedTest.class,
        WebSessionTest.class,
        WebSessionProjectTest.class,
        WebConnectionConfigInputHandlerTest.class,
        WebConnectionInfoTest.class,
        WebGroupPropertiesInfoTest.class,
        WebServerConfigTest.class,
        WebDataSourceUtilsTest.class,
        WSEventHandlerWorkspaceConfigUpdateTest.class,
        WebNavigatorNodeInfoTest.class,
        WebServiceNavigatorTest.class,
        WebServiceNavigatorPermissionsTest.class,
        WebDatabaseObjectInfoTest.class,
        AIProfileCopyTest.class,
        WebAIConfigurationProfileTest.class,
        WebAIProfileUtilsTest.class,
        WebServiceAIModelListTest.class,
        AdminAuthProviderConfigurationTest.class,
        AdminCreateUserTest.class,
        AdminImportUsersTest.class,
        AdminLastLoginTimeTest.class,
        AdminTeamPermissionsTest.class,
        AdminUserTeamGrantTest.class,
        StandaloneReadPermissionMigrationTest.class,
        UserTeamGrantMigrationTest.class,
        BlankLineDelimiterTest.class,
        SQLParameterPreferencesTest.class,
        GenerateSQLResultSetTest.class,
        DirectDataReadPermissionTest.class,
        WebSQLDataUpdateTest.class,
        WebSQLMetadataRefreshTest.class,
        WebSQLQueryDataContainerTest.class,
        WebSQLResultsInfoTest.class,
        WebSQLResultServletTest.class,
        RowIdResultSetTest.class,
        GroupingEndpointTest.class,
        ForeignKeyNavigationEndpointTest.class,
        DataFilterConstraintsTest.class,
        DataTransferImportTest.class,
        WebServiceSQLPermissionsTest.class,
        GroupingFunctionValidationTest.class
    }
)
public class CEServerTestSuite {

    @BeforeAll
    public static void startServer() throws Exception {
        CEAppStarter.startServerIfNotStarted();
        Assertions.assertFalse(CEAppStarter.getTestApp().isConfigurationMode());
    }

    @AfterAll
    public static void shutdownServer() {
        CEAppStarter.shutdownServer();
    }
}
