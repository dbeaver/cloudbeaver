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
import io.cloudbeaver.service.sql.WebServiceBindingSQL;
import io.cloudbeaver.test.platform.CloudbeaverDBTest;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.auth.SMObjectType;
import org.jkiss.dbeaver.model.security.SMConstants;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.ArrayList;
import java.util.Set;

public class DirectDataReadPermissionTest extends CloudbeaverDBTest {
    private final WebSession session = Mockito.mock(WebSession.class);

    @Test
    public void deniesDirectSqlInSameContextAfterRevocation() throws Exception {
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
        String taskId = clientWrapper.asyncSqlExecute(globalProject, context, databaseContainer.getId(), "SELECT 1");
        clientWrapper.waitTaskCompleted(taskId);
        Assertions.assertNotNull(clientWrapper.readTaskResultId(taskId));

        try {
            controller.setSubjectPermissions(team, restricted, "test");
            webSession.refreshUserPermissions();
            Assertions.assertFalse(webSession.hasPermission(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION));

            DBException denied = Assertions.assertThrows(DBException.class, () ->
                clientWrapper.asyncSqlExecute(globalProject, context, databaseContainer.getId(), "SELECT 1"));
            Assertions.assertEquals("Access denied", denied.getMessage());
        } finally {
            controller.setSubjectPermissions(team, original, "test");
            controller.deleteAllObjectPermissions(databaseContainer.getId(), SMObjectType.datasource);
            webSession.refreshUserPermissions();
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
