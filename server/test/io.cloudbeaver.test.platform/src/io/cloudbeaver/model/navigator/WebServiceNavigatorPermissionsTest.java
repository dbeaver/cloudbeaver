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
package io.cloudbeaver.model.navigator;

import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.model.rm.DBNResourceManagerResource;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.navigator.DBWServiceNavigator;
import io.cloudbeaver.service.navigator.WebServiceBindingNavigator;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.navigator.DBNDatabaseNode;
import org.jkiss.dbeaver.model.navigator.DBNModel;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.Set;

public class WebServiceNavigatorPermissionsTest {
    @Test
    public void databaseMetadataAccessFollowsCurrentPermissions() throws Exception {
        var session = Mockito.mock(WebSession.class);
        var model = Mockito.mock(DBNModel.class);
        var databaseNode = Mockito.mock(DBNDatabaseNode.class);
        var resourceNode = Mockito.mock(DBNResourceManagerResource.class);
        DBWServiceNavigator navigator = new TestNavigatorBinding().getNavigator();
        String tablePath = "node://project/connection/table";
        String resourcePath = "node://project/resources/dataset";
        String permission = DBWConstants.PERMISSION_READ_CONNECTION_METADATA;

        Mockito.when(session.getNavigatorModelOrThrow()).thenReturn(model);
        Mockito.when(model.getNodeByPath(Mockito.any(), Mockito.eq(tablePath))).thenReturn(databaseNode);
        Mockito.when(model.getNodeByPath(Mockito.any(), Mockito.eq(resourcePath))).thenReturn(resourceNode);
        Mockito.when(session.hasPermission(Mockito.anyString())).thenCallRealMethod();
        Mockito.when(session.getSessionPermissions()).thenReturn(Set.of(permission));
        Assertions.assertSame(databaseNode, navigator.getNavigatorNodeInfo(session, tablePath).getNode());

        Mockito.when(session.getSessionPermissions()).thenReturn(Set.of(DBWConstants.PERMISSION_READ_DATA_FROM_CONNECTION));
        Assertions.assertThrows(DBWebException.class, () -> navigator.getNavigatorNodeInfo(session, tablePath));
        Assertions.assertThrows(DBWebException.class, () -> navigator.getNavigatorNodeChildren(session, tablePath, null, null, null));
        Assertions.assertThrows(DBWebException.class, () -> navigator.getNavigatorNodeParents(session, tablePath));
        Assertions.assertThrows(DBWebException.class, () -> navigator.refreshNavigatorNode(session, tablePath, false));
        Assertions.assertSame(resourceNode, navigator.getNavigatorNodeInfo(session, resourcePath).getNode());

        Mockito.when(session.getSessionPermissions()).thenReturn(Set.of(permission));
        Assertions.assertSame(databaseNode, navigator.getNavigatorNodeInfo(session, tablePath).getNode());
    }

    private static final class TestNavigatorBinding extends WebServiceBindingNavigator {
        @NotNull
        DBWServiceNavigator getNavigator() {
            return getServiceImpl();
        }
    }
}
