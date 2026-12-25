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
package io.cloudbeaver.service.navigator;

import graphql.GraphQLContext;
import graphql.schema.DataFetcher;
import graphql.schema.DataFetchingEnvironment;
import graphql.schema.idl.RuntimeWiring;
import graphql.schema.idl.TypeRuntimeWiring;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.WebSessionProjectImpl;
import io.cloudbeaver.app.CEAppStarter;
import io.cloudbeaver.model.WebConnectionInfo;
import io.cloudbeaver.model.cli.CloudbeaverCliConstants;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.session.WebUserContext;
import io.cloudbeaver.server.WebApplication;
import io.cloudbeaver.server.events.WSObjectSettingsEventHandler;
import io.cloudbeaver.service.DBWBindingContext;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.*;
import org.jkiss.dbeaver.model.app.DBPDataSourceRegistry;
import org.jkiss.dbeaver.model.auth.SMObjectType;
import org.jkiss.dbeaver.model.auth.SMSessionContext;
import org.jkiss.dbeaver.model.connection.DBPConnectionConfiguration;
import org.jkiss.dbeaver.model.connection.DBPDriver;
import org.jkiss.dbeaver.model.data.json.JSONUtils;
import org.jkiss.dbeaver.model.navigator.DBNDatabaseNode;
import org.jkiss.dbeaver.model.navigator.DBNModel;
import org.jkiss.dbeaver.model.navigator.DBNNode;
import org.jkiss.dbeaver.model.navigator.meta.DBXTreeItem;
import org.jkiss.dbeaver.model.rm.RMController;
import org.jkiss.dbeaver.model.rm.RMProject;
import org.jkiss.dbeaver.model.security.SMController;
import org.jkiss.dbeaver.model.security.SMObjectSettings;
import org.jkiss.dbeaver.model.struct.DBSInstance;
import org.jkiss.dbeaver.model.struct.DBSObject;
import org.jkiss.dbeaver.model.struct.DBSObjectFilter;
import org.jkiss.dbeaver.model.struct.rdb.DBSSchema;
import org.jkiss.dbeaver.model.struct.rdb.DBSTable;
import org.jkiss.dbeaver.model.websocket.event.WSObjectSettingsEvent;
import org.jkiss.dbeaver.registry.*;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.io.StringWriter;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

public class WebServiceNavigatorTest {
    private static final String FILTER_KEY = UserDBSObjectFilterUtils.USER_FILTER_KEY;
    private final DBWServiceNavigator service = new WebServiceBindingNavigator() {
        DBWServiceNavigator navigatorService() {
            return getServiceImpl();
        }
    }.navigatorService();
    @BeforeAll
    static void startServer() throws Exception {
        CEAppStarter.startServerIfNotStarted();
    }

    @Test
    void personalUpdateRoundTripsAndPreservesOtherSettingsAndFilters() throws Exception {
        Fixture f = new Fixture(true);
        f.seedOtherSettings();
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", List.of("mine_%"), List.of("mine_hidden%")));

        DBSObjectFilter local = f.info().getUserFilter();
        assertNotNull(local);
        assertTrue(local.isUserFilter());
        assertTrue(local.isEnabled());
        assertEquals(List.of("mine_%"), local.getInclude());
        assertEquals(List.of("mine_hidden%"), local.getExclude());
        // The web API returns a snapshot of the registry entry.
        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
        assertNotSame(local, runtime);
        assertEquals(local, runtime);
        assertTrue(runtime.isUserFilter());
        assertNull(f.info().getFilter());
        var saved = f.serializer.deserializeObjectFilterConfig(f.savedFilters());
        assertEquals(2, saved.size());
        assertTrue(saved.stream().anyMatch(c -> DBSTable.class.getName().equals(c.typeName()) && "schema".equals(c.objectID())));
        assertFalse(f.savedFilters().contains("shared_%"));
        assertEquals("keep", f.settings().get("unrelated"));
        assertEquals(List.of("other_%"), f.dataSource.getObjectFilter(DBSSchema.class, null, true).getInclude());
        String savedFilters = f.savedFilters();
        verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection", Map.of(FILTER_KEY, savedFilters));
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", List.of("updated_%"), null));
        assertEquals(List.of("updated_%"), f.info().getUserFilter().getInclude());
        assertEquals(2, f.serializer.deserializeObjectFilterConfig(f.savedFilters()).size());
        assertFalse(f.savedFilters().contains("mine_%"));
        verify(f.registry, times(3)).refreshConfig(List.of("connection"));
        f.assertNoSharedSave();
    }

    @Test
    void localRemovalPreservesOtherPersonalFiltersAndLastRemovalRestoresShared() throws Exception {
        Fixture f = new Fixture(true);
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("mine_%"), null);
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", List.of(), null));
        assertNull(f.info().getUserFilter());
        assertEquals(1, f.serializer.deserializeObjectFilterConfig(f.savedFilters()).size());
        assertSame(f.shared, f.dataSource.getObjectFilter(DBSTable.class, null, true));

        doReturn(DBSSchema.class).when(f.node).getChildrenOrFolderClass(f.meta);
        when(f.node.getValueObject()).thenReturn(null);
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", null, List.of()));
        assertFalse(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        assertEquals(Map.of("unrelated", "keep"), f.settings());
        assertSame(f.shared, f.dataSource.getObjectFilter(DBSTable.class, null, true));
        verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection",
            java.util.Collections.singletonMap(FILTER_KEY, null));
        f.assertNoSharedSave();
    }

    @Test
    void removalWithoutLocalPersonalFilterDoesNotWriteOrRemoveSharedOrInheritedFilter() throws Exception {
        Fixture f = new Fixture(true);
        f.dataSource.setObjectFilter(DBSTable.class, f.parent, f.shared);
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", null, null));
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        f.dataSource.setObjectFilter(DBSTable.class, f.parent, null);
        f.dataSource.setObjectFilter(DBSTable.class, null, filter("global_%", true));
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", null, null));
        assertEquals(List.of("global_%"), f.node.getNodeFilter(f.meta, false).getInclude());
        assertNull(f.info().getUserFilter());
        verifyNoInteractions(f.security);
        verify(f.registry, never()).refreshConfig(any());
        f.assertNoSharedSave();
    }

    @Test
    void resetUsesExistingSettingsClearAndRestoresOriginalSharedConfiguration() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", null, List.of("hidden_%"));
        DBSObjectFilter connectionBeforeReset = f.info().getFilter();
        assertFilter(connectionBeforeReset, false, "shared_%", "shared_hidden%");
        assertFilter(f.info().getUserFilter(), true, null, "hidden_%");
        WebConnectionInfo connection = mock(WebConnectionInfo.class);
        when(connection.getDataSourceContainer()).thenReturn(f.dataSource);
        assertTrue(service.resetUserNavigatorFilters(f.session, connection, null));
        assertFalse(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        assertEquals(Map.of("unrelated", "keep"), f.settings());
        assertNull(f.dataSource.getObjectFilter(DBSSchema.class, null, true));
        assertSame(f.shared, f.node.getNodeFilter(f.meta, false));
        assertNull(f.info().getUserFilter());
        assertEquals(connectionBeforeReset, f.info().getFilter());
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        f.assertNoSharedSave();
    }

    @Test
    void nodeResetPreservesOtherNodesObjectTypesAndUnrelatedSettings() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        DBNDatabaseNode second = f.node("second", "other_schema");
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("first_%"), null);
        service.setUserNavigatorNodeFilter(f.session, "second", List.of("second_%"), List.of("second_hidden%"));
        clearInvocations(f.security, f.registry);

        assertTrue(service.resetUserNavigatorFilters(f.session, f.connection(), "node"));

        assertNull(f.info().getUserFilter());
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        assertFilter(f.info().getFilter(), false, "shared_%", "shared_hidden%");
        assertFilter(new WebNavigatorNodeInfo(f.session, second).getUserFilter(), true, "second_%", "second_hidden%");
        assertFilter(second.getNodeFilter(f.meta, true), true, "second_%", "second_hidden%");
        assertFilter(f.dataSource.getObjectFilter(DBSSchema.class, null, true), true, "other_%", null);
        var saved = f.serializer.deserializeObjectFilterConfig(f.savedFilters());
        assertEquals(2, saved.size());
        assertTrue(saved.stream().anyMatch(c -> DBSTable.class.getName().equals(c.typeName()) && "other_schema".equals(c.objectID())));
        assertTrue(saved.stream().anyMatch(c -> DBSSchema.class.getName().equals(c.typeName()) && c.objectID() == null));
        assertFalse(f.savedFilters().contains("shared_%"));
        assertEquals("keep", f.settings().get("unrelated"));
        assertTrue(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection", Map.of(FILTER_KEY, f.savedFilters()));
        verify(f.registry).refreshConfig(List.of("connection"));
        f.assertNoSharedSave();
    }

    @Test
    void nodeResetOfLastPersonalFilterClearsFlagAndRestoresSharedThroughSettingsReload() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.savePersonalFilters(List.of(filterConfig("schema", "personal_%", null)));
        f.project.getProjectSettings().setObjectSettings(SMObjectType.datasource, "connection", Map.of("unrelated", "keep"));
        clearInvocations(f.security, f.registry, f.node);

        assertTrue(service.resetUserNavigatorFilters(f.session, f.connection(), "node"));

        assertFalse(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        assertNull(f.savedFilters());
        assertEquals(Map.of("unrelated", "keep"), f.settings());
        assertNull(f.info().getUserFilter());
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection",
            java.util.Collections.singletonMap(FILTER_KEY, null));
        verify(f.registry).refreshConfig(List.of("connection"));
        verify(f.node, never()).setNodeFilter(any(), any(), anyBoolean());
        f.assertNoSharedSave();
    }

    @Test
    void nodeResetWithoutSavedLocalFilterPreservesSharedAndGlobalPersonalFiltersWithoutWriting() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.seedOtherSettings();
        f.savePersonalFilters(List.of(
            filterConfig(null, "personal_global_%", null),
            filterConfig("other_schema", "other_personal_%", null)));
        Map<String, String> before = Map.copyOf(f.settings());
        DBSObjectFilter global = f.dataSource.getObjectFilter(DBSTable.class, null, true);
        clearInvocations(f.security, f.registry, f.node, f.dataSource);

        assertTrue(service.resetUserNavigatorFilters(f.session, f.connection(), "node"));
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", null, null));

        assertEquals(before, f.settings());
        assertTrue(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        assertSame(global, f.dataSource.getObjectFilter(DBSTable.class, null, true));
        assertFilter(global, true, "personal_global_%", null);
        assertNull(f.info().getUserFilter());
        verifyNoInteractions(f.security);
        verify(f.registry, never()).refreshConfig(any());
        verify(f.node, never()).setNodeFilter(any(), any(), anyBoolean());
        verify(f.dataSource, never()).setObjectFilter(any(Class.class), any(), any());
        f.assertNoSharedSave();
    }

    @Test
    void nodeResetAndNullIncludeDeletionRemoveDisabledSavedLocalFilter() throws Exception {
        Map<String, Object> disabled = filterConfig("schema", "disabled_%", null);
        disabled.put("enabled", false);
        assertInactiveSavedFilterRemoval(disabled);
    }

    @Test
    void nodeResetAndNullIncludeDeletionRemoveStoredEmptyLocalFilter() throws Exception {
        assertInactiveSavedFilterRemoval(filterConfig("schema", null, null));
    }

    private void assertInactiveSavedFilterRemoval(Map<String, Object> inactive) throws Exception {
        for (boolean reset : List.of(true, false)) {
            Fixture f = new Fixture(true);
            f.localShared();
            f.savePersonalFilters(List.of(filterConfig(null, "personal_global_%", null), inactive));
            DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
            assertNotNull(runtime);
            assertTrue(runtime.isEmpty() || !runtime.isEnabled());
            assertNull(f.info().getUserFilter());
            clearInvocations(f.security, f.registry);

            assertTrue(reset
                ? service.resetUserNavigatorFilters(f.session, f.connection(), "node")
                : service.setUserNavigatorNodeFilter(f.session, "node", null, null));

            var saved = f.serializer.deserializeObjectFilterConfig(f.savedFilters());
            assertEquals(1, saved.size());
            assertNull(saved.getFirst().objectID());
            assertFilter(saved.getFirst().filter(), false, "personal_global_%", null);
            assertNull(f.info().getUserFilter());
            assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
            assertFilter(f.dataSource.getObjectFilter(DBSTable.class, null, true), true, "personal_global_%", null);
            assertTrue(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
            verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection", Map.of(FILTER_KEY, f.savedFilters()));
            verify(f.registry).refreshConfig(List.of("connection"));
            f.assertNoSharedSave();
        }
    }

    @Test
    void nodeResetAndNullIncludeDeletionUsePersonalFilterAfterConnectionEdit() throws Exception {
        for (boolean reset : List.of(true, false)) {
            Fixture f = new Fixture(true);
            f.localShared();
            f.savePersonalFilters(List.of(filterConfig("schema", "saved_personal_%", "saved_hidden%")));
            f.dataSource.setConnectionFilter(DBSTable.class, f.parent, filter("edited_%", false));
            assertSame(f.dataSource.getUserFilter(DBSTable.class, f.parent), f.node.getNodeFilter(f.meta, true));
            assertFilter(f.info().getUserFilter(), true, "saved_personal_%", "saved_hidden%");
            clearInvocations(f.security, f.registry, f.node);

            assertTrue(reset
                ? service.resetUserNavigatorFilters(f.session, f.connection(), "node")
                : service.setUserNavigatorNodeFilter(f.session, "node", null, null));

            assertNull(f.savedFilters());
            assertFalse(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
            assertNull(f.info().getUserFilter());
            assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
            assertFilter(f.info().getFilter(), false, "shared_%", "shared_hidden%");
            verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection",
                java.util.Collections.singletonMap(FILTER_KEY, null));
            verify(f.registry).refreshConfig(List.of("connection"));
            verify(f.node, never()).setNodeFilter(any(), any(), anyBoolean());
            f.assertNoSharedSave();
        }
    }

    @Test
    void nodeResetRejectsMissingInvalidNonDatabaseAndEmptyPathsWithoutClearingConnection() throws Exception {
        Fixture f = new Fixture(true);
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), null);
        when(f.model.getNodeByPath(f.session.getProgressMonitor(), "plain")).thenReturn(mock(DBNNode.class));
        Map<String, String> before = Map.copyOf(f.settings());
        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
        clearInvocations(f.security, f.registry);

        for (String path : List.of("missing", "not/a/valid/node", "plain", "")) {
            assertThrows(DBWebException.class, () -> service.resetUserNavigatorFilters(f.session, f.connection(), path), path);
            assertEquals(before, f.settings(), path);
            assertSame(runtime, f.node.getNodeFilter(f.meta, true), path);
            assertTrue(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        }
        verifyNoInteractions(f.security);
        verify(f.registry, never()).refreshConfig(any());
        f.assertNoSharedSave();
    }

    @Test
    void nodeResetRejectsUnsupportedDatabaseNodeWithoutClearingConnection() throws Exception {
        Fixture f = new Fixture(true);
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), null);
        Map<String, String> before = Map.copyOf(f.settings());
        doReturn(null).when(f.node).getChildrenOrFolderClass(f.meta);
        clearInvocations(f.security, f.registry);

        assertThrows(DBWebException.class, () -> service.resetUserNavigatorFilters(f.session, f.connection(), "node"));

        assertEquals(before, f.settings());
        verifyNoInteractions(f.security);
        verify(f.registry, never()).refreshConfig(any());
        f.assertNoSharedSave();
    }

    @Test
    void nodeResetRejectsForeignConnectionWithoutWritingEitherConnectionsSettings() throws Exception {
        assertForeignNodeResetRejected("project", "other_connection");
    }

    @Test
    void nodeResetRejectsSameConnectionIdInForeignProjectWithoutWritingEitherProjectsSettings() throws Exception {
        assertForeignNodeResetRejected("other_project", "connection");
    }

    private void assertForeignNodeResetRejected(String projectId, String connectionId) throws Exception {
        Fixture f = new Fixture(true);
        Fixture foreign = new Fixture(true, projectId, connectionId);
        f.seedOtherSettings();
        foreign.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), null);
        service.setUserNavigatorNodeFilter(foreign.session, "node", List.of("foreign_%"), null);
        when(f.model.getNodeByPath(f.session.getProgressMonitor(), "foreign")).thenReturn(foreign.node);
        Map<String, String> before = Map.copyOf(f.settings());
        Map<String, String> foreignBefore = Map.copyOf(foreign.settings());
        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
        DBSObjectFilter foreignRuntime = foreign.node.getNodeFilter(foreign.meta, true);
        clearInvocations(f.security, foreign.security, f.registry, foreign.registry);

        assertThrows(DBWebException.class, () -> service.resetUserNavigatorFilters(f.session, f.connection(), "foreign"));

        assertEquals(before, f.settings());
        assertEquals(foreignBefore, foreign.settings());
        assertSame(runtime, f.node.getNodeFilter(f.meta, true));
        assertSame(foreignRuntime, foreign.node.getNodeFilter(foreign.meta, true));
        verifyNoInteractions(f.security, foreign.security);
        verify(f.registry, never()).refreshConfig(any());
        verify(foreign.registry, never()).refreshConfig(any());
        f.assertNoSharedSave();
        foreign.assertNoSharedSave();
    }

    @Test
    void failedNodeResetAndNullIncludeDeletionPreserveSavedSettingsAndRuntimeFilters() throws Exception {
        for (boolean reset : List.of(true, false)) {
            for (boolean lastFilter : List.of(true, false)) {
                Fixture f = new Fixture(true);
                f.localShared();
                f.project.getProjectSettings().setObjectSettings(SMObjectType.datasource, "connection", Map.of("unrelated", "keep"));
                if (!lastFilter) {
                    f.seedOtherSettings();
                }
                service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), List.of("hidden%"));
                Map<String, String> before = Map.copyOf(f.settings());
                DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
                DBSObjectFilter other = f.dataSource.getObjectFilter(DBSSchema.class, null, true);
                clearInvocations(f.security, f.registry, f.node, f.dataSource);
                DBException failure = new DBException("storage unavailable");
                doThrow(failure).when(f.security).setObjectSettings(anyString(), any(), anyString(), anyMap());

                DBWebException error = assertThrows(DBWebException.class, () -> {
                    if (reset) {
                        service.resetUserNavigatorFilters(f.session, f.connection(), "node");
                    } else {
                        service.setUserNavigatorNodeFilter(f.session, "node", null, null);
                    }
                });

                assertSame(failure, error.getCause());
                assertEquals(before, f.settings());
                assertTrue(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
                assertSame(runtime, f.node.getNodeFilter(f.meta, true));
                assertFilter(runtime, true, "personal_%", "hidden%");
                assertSame(other, f.dataSource.getObjectFilter(DBSSchema.class, null, true));
                assertFilter(f.info().getUserFilter(), true, "personal_%", "hidden%");
                assertFilter(f.shared, false, "shared_%", "shared_hidden%");
                verify(f.registry, never()).refreshConfig(any());
                verify(f.node, never()).setNodeFilter(any(), any(), anyBoolean());
                verify(f.dataSource, never()).setObjectFilter(any(Class.class), any(), any());
                verify(f.security).setObjectSettings(eq("project"), eq(SMObjectType.datasource), eq("connection"), anyMap());
                f.assertNoSharedSave();
            }
        }
    }

    @Test
    void bindingWithOmittedNodePathUsesFullConnectionReset() throws Exception {
        assertBindingFullReset(Map.of());
    }

    @Test
    void bindingWithExplicitNullNodePathUsesFullConnectionReset() throws Exception {
        assertBindingFullReset(java.util.Collections.singletonMap("nodePath", null));
    }

    private void assertBindingFullReset(Map<String, Object> arguments) throws Exception {
        Fixture f = new Fixture(true);
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), null);
        clearInvocations(f.security, f.registry);

        assertEquals(true, invokeBoundReset(f, arguments));

        assertFalse(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        assertNull(f.info().getUserFilter());
        assertNull(f.dataSource.getObjectFilter(DBSSchema.class, null, true));
        assertEquals(Map.of("unrelated", "keep"), f.settings());
        assertSame(f.shared, f.node.getNodeFilter(f.meta, false));
        verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection",
            java.util.Collections.singletonMap(FILTER_KEY, null));
        verify(f.registry).refreshConfig(List.of("connection"));
        f.assertNoSharedSave();
    }

    @Test
    void bindingWithNodePathResetsOnlyTargetNode() throws Exception {
        Fixture f = new Fixture(true);
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), null);
        clearInvocations(f.security, f.registry);

        assertEquals(true, invokeBoundReset(f, Map.of("nodePath", "node")));

        assertNull(f.info().getUserFilter());
        assertSame(f.shared, f.node.getNodeFilter(f.meta, false));
        assertFilter(f.dataSource.getObjectFilter(DBSSchema.class, null, true), true, "other_%", null);
        assertEquals(1, f.serializer.deserializeObjectFilterConfig(f.savedFilters()).size());
        assertTrue(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        assertEquals("keep", f.settings().get("unrelated"));
        verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection", Map.of(FILTER_KEY, f.savedFilters()));
        verify(f.registry).refreshConfig(List.of("connection"));
        f.assertNoSharedSave();
    }

    @Test
    void bindingWithEmptyNodePathRejectsItWithoutFallingBackToConnectionReset() throws Exception {
        Fixture f = new Fixture(true);
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), null);
        Map<String, String> before = Map.copyOf(f.settings());
        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
        clearInvocations(f.security, f.registry);

        assertThrows(DBWebException.class, () -> invokeBoundReset(f, Map.of("nodePath", "")));

        assertEquals(before, f.settings());
        assertSame(runtime, f.node.getNodeFilter(f.meta, true));
        verifyNoInteractions(f.security);
        verify(f.registry, never()).refreshConfig(any());
        f.assertNoSharedSave();
    }

    private Object invokeBoundReset(Fixture f, Map<String, Object> optionalArguments) throws Exception {
        WebApplication application = mock(WebApplication.class);
        // As in ConfigurationModeAccessTest, supply the application while retaining the real service proxy.
        WebServiceBindingNavigator binding = new WebServiceBindingNavigator() {
            @NotNull
            @Override
            protected WebApplication getApplication() {
                return application;
            }
        };
        DBWBindingContext context = mock(DBWBindingContext.class);
        TypeRuntimeWiring.Builder mutations = TypeRuntimeWiring.newTypeWiring("Mutation");
        when(context.getMutationType()).thenReturn(mutations);
        when(context.getQueryType()).thenReturn(TypeRuntimeWiring.newTypeWiring("Query"));
        when(context.getRuntimeWiring()).thenReturn(RuntimeWiring.newRuntimeWiring());
        binding.bindWiring(context);
        DataFetcher<?> reset = mutations.build().getFieldDataFetchers().get("navResetUserFilters");
        assertNotNull(reset);

        Map<String, Object> arguments = new LinkedHashMap<>(optionalArguments);
        arguments.put("projectId", f.projectId);
        arguments.put("connectionId", f.connectionId);
        DataFetchingEnvironment environment = mock(DataFetchingEnvironment.class);
        when(environment.getArgument(anyString())).thenAnswer(invocation -> arguments.get(invocation.getArgument(0)));
        when(environment.getGraphQlContext()).thenReturn(GraphQLContext.newContext()
            .of(CloudbeaverCliConstants.CLI_MODE, true, WebSession.class.getName(), f.session).build());
        when(f.session.isAuthorizedInSecurityManager()).thenReturn(true);
        when(f.session.getAccessibleProjectById(f.projectId)).thenReturn(f.project);
        f.bindingConnection = f.connection();
        return reset.get(environment);
    }

    @Test
    void failedPersonalSaveRestoresLocalSharedFilterWithoutMutatingIt() throws Exception {
        Fixture f = new Fixture(true);
        f.dataSource.setObjectFilter(DBSTable.class, f.parent, f.shared);
        DBException failure = new DBException("storage unavailable");
        doThrow(failure).when(f.security).setObjectSettings(anyString(), any(), anyString(), anyMap());
        DBWebException error = assertThrows(DBWebException.class,
            () -> service.setUserNavigatorNodeFilter(f.session, "node", List.of("mine_%"), null));
        assertSame(failure, error.getCause());
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        assertEquals(List.of("shared_%"), f.shared.getInclude());
        assertFalse(f.shared.isUserFilter());
        assertFalse(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        verify(f.registry, never()).refreshConfig(any());
        f.assertNoSharedSave();
    }

    @Test
    void anonymousPersonalFiltersRemainSessionLocalAndResettable() throws Exception {
        Fixture first = new Fixture(false);
        Fixture second = new Fixture(false);
        assertTrue(service.setUserNavigatorNodeFilter(first.session, "node", List.of("session_%"), null));
        assertEquals(List.of("session_%"), first.info().getUserFilter().getInclude());
        assertTrue(UserDBSObjectFilterUtils.hasUserFilters(first.dataSource));
        assertNull(second.info().getUserFilter());
        assertSame(second.shared, second.node.getNodeFilter(second.meta, false));
        assertTrue(service.setUserNavigatorNodeFilter(first.session, "node", null, null));
        assertFalse(UserDBSObjectFilterUtils.hasUserFilters(first.dataSource));
        assertSame(first.shared, first.node.getNodeFilter(first.meta, false));
        verifyNoInteractions(first.security, second.security);
        first.assertNoSharedSave();
        second.assertNoSharedSave();
    }

    @Test
    void connectionFilterTracksSharedEditsButIgnoresPersonalAndInheritedFilters() throws Exception {
        Fixture f = new Fixture(true);
        DBSObjectFilter global = filter("global_%", true);
        f.dataSource.setObjectFilter(DBSTable.class, null, global);
        assertSame(global, f.node.getNodeFilter(f.meta, false));
        assertNull(f.info().getUserFilter());
        assertNull(f.info().getFilter());
        DBSObjectFilter disabled = filter("disabled_%", true);
        disabled.setEnabled(false);
        DBSObjectFilter empty = new DBSObjectFilter();
        empty.setUserFilter(true);
        for (DBSObjectFilter inactive : List.of(disabled, empty)) {
            f.dataSource.setObjectFilter(DBSTable.class, f.parent, inactive);
            f.dataSource.setObjectFilter(DBSTable.class, null, f.shared);
            assertSame(f.shared, f.node.getNodeFilter(f.meta, false));
            assertSame(inactive, f.node.getNodeFilter(f.meta, true));
            assertNull(f.info().getUserFilter());
            assertNull(f.info().getFilter());
        }
        f.dataSource.setObjectFilter(DBSTable.class, f.parent, f.shared);
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        assertEquals(filter("shared_%", false), f.info().getFilter());
        f.dataSource.setObjectFilter(DBSTable.class, f.parent, null);
        assertNull(f.info().getFilter());
        assertNull(f.info().getUserFilter());
    }

    @Test
    void unsupportedNodesAndMissingSettingsFailBeforeChangingSharedFilter() throws Exception {
        Fixture f = new Fixture(true);
        doReturn(null).when(f.node).getChildrenOrFolderClass(f.meta);
        assertThrows(DBWebException.class,
            () -> service.setUserNavigatorNodeFilter(f.session, "node", List.of("mine_%"), null));
        doReturn(DBSTable.class).when(f.node).getChildrenOrFolderClass(f.meta);
        f.settingsAvailable = false;
        assertThrows(DBWebException.class,
            () -> service.setUserNavigatorNodeFilter(f.session, "node", List.of("mine_%"), null));
        assertSame(f.shared, f.dataSource.getObjectFilter(DBSTable.class, null, true));
        verifyNoInteractions(f.security);
        f.assertNoSharedSave();
        DBNNode plain = mock(DBNNode.class);
        when(f.model.getNodeByPath(f.session.getProgressMonitor(), "plain")).thenReturn(plain);
        WebNavigatorNodeInfo info = new WebNavigatorNodeInfo(f.session, plain);
        assertNull(info.getUserFilter());
        assertThrows(DBWebException.class, info::getFilter);
        assertThrows(DBWebException.class,
            () -> service.setUserNavigatorNodeFilter(f.session, "plain", List.of("mine_%"), null));
        assertThrows(DBWebException.class,
            () -> service.setNavigatorNodeFilter(f.session, "plain", null, null));
    }

    @Test
    void sharedMutationRequiresConnectionEditPermissionOnFolderNodes() throws Exception {
        Fixture f = new Fixture(false);
        assertEquals("Connection edit access is required to change shared navigator filters",
            assertThrows(DBWebException.class,
                () -> service.setNavigatorNodeFilter(f.session, "node", List.of("shared_%"), null)).getMessage());
        assertThrows(DBWebException.class, () -> service.setNavigatorNodeFilter(f.session, "node", null, null));
        verify(f.rm, never()).updateProjectDataSources(anyString(), anyString(), anyList());
        verify(f.registry, never()).refreshConfig(anyList());
        verify(f.node, never()).setNodeFilter(any(), any(), anyBoolean());
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", List.of("mine_%"), null));
        verifyNoInteractions(f.security);
        f.assertNoSharedSave();
    }

    @Test
    void objectSettingsEventsReachOnlyOtherSessionsOfTheSameUser() throws Exception {
        Fixture origin = new Fixture(true);
        Fixture sibling = new Fixture(true);
        Fixture other = new Fixture(true);
        origin.identity("alice", "origin");
        sibling.identity("alice", "sibling");
        other.identity("bob", "other");
        service.setUserNavigatorNodeFilter(origin.session, "node", List.of("alice_%"), null);
        sibling.settings(); // Load the real BaseProjectSettings cache before a remote update.
        var remoteSettings = new SMObjectSettings(SMObjectType.datasource, "connection", Map.of(FILTER_KEY, origin.savedFilters()));
        when(sibling.security.getObjectSettings(eq("project"), eq(SMObjectType.datasource), eq("connection"), any()))
            .thenReturn(List.of(remoteSettings));
        var handler = new WSObjectSettingsEventHandler() {
            void deliverToSessions(WSObjectSettingsEvent event) {
                for (WebSession session : List.of(origin.session, sibling.session, other.session)) {
                    if (isAcceptableInSession(session, event)) {
                        updateSessionData(session, event);
                    }
                }
            }
        };
        var update = WSObjectSettingsEvent.update("origin", "alice", SMObjectType.datasource,
            "project", "connection", Set.of(FILTER_KEY));
        handler.deliverToSessions(update);
        assertEquals(List.of("alice_%"), sibling.info().getUserFilter().getInclude());
        assertNull(other.info().getUserFilter());
        verify(sibling.session).addSessionEvent(update);
        verify(origin.session, never()).addSessionEvent(any());
        verify(other.session, never()).addSessionEvent(any());
        verifyNoInteractions(other.security);
        var delete = WSObjectSettingsEvent.delete("origin", "alice", SMObjectType.datasource,
            "project", "connection", Set.of(FILTER_KEY));
        handler.deliverToSessions(delete);
        assertNull(sibling.info().getUserFilter());
        assertSame(sibling.shared, sibling.node.getNodeFilter(sibling.meta, false));
        assertNotNull(origin.info().getUserFilter());
        verify(sibling.session).addSessionEvent(delete);
        sibling.assertNoSharedSave();
        other.assertNoSharedSave();
    }

    @Test
    void personalOnlyDoesNotAppearAsConnectionFilter() throws Exception {
        Fixture f = new Fixture(true);
        f.connectionFilters(List.of());
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", List.of("personal_%"), List.of("personal_hidden%")));

        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
        assertFilter(runtime, true, "personal_%", "personal_hidden%");
        assertFilter(f.info().getUserFilter(), true, "personal_%", "personal_hidden%");
        assertNull(f.info().getFilter());
        assertSame(runtime, f.node.getNodeFilter(f.meta, true));
        assertNull(f.dataSource.getObjectFilter(DBSTable.class, null, true));
        f.assertNoSharedSave();
    }

    @Test
    void connectionAndPersonalFiltersAtSameParentKeepDistinctMasksAndPersonalRuntime() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.savePersonalFilters(List.of(filterConfig("schema", "personal_%", "personal_hidden%")));
        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);

        DBSObjectFilter connection = f.info().getFilter();
        DBSObjectFilter personal = f.info().getUserFilter();
        assertFilter(connection, false, "shared_%", "shared_hidden%");
        assertFilter(personal, true, "personal_%", "personal_hidden%");
        assertNotSame(connection, personal);
        assertNotSame(runtime, personal);
        assertFilter(runtime, true, "personal_%", "personal_hidden%");
        assertSame(runtime, f.node.getNodeFilter(f.meta, true));
        assertEquals("schema", f.serializer.deserializeObjectFilterConfig(f.savedFilters()).getFirst().objectID());
        verifyNoInteractions(f.rm);
        f.assertNoSharedSave();
    }

    @Test
    void sharedOnlyReadsCanonicalLocalTableFilterAmongOtherAdminFilters() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();

        assertFilter(f.info().getFilter(), false, "shared_%", "shared_hidden%");
        assertNull(f.info().getUserFilter());
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
        assertFalse(f.shared.isUserFilter());
        verifyNoInteractions(f.security);
        verify(f.registry, never()).refreshConfig(any());
        f.assertNoSharedSave();
    }

    @Test
    void twoNodesResolveTheirOwnLocalScopesFromBothSavedSources() throws Exception {
        Fixture f = new Fixture(true);
        DBNDatabaseNode second = f.node("second", "other_schema");
        WebNavigatorNodeInfo secondInfo = new WebNavigatorNodeInfo(f.session, second);
        f.connectionFilters(List.of(
            filterConfig("schema", "shared_first_%", "shared_first_hidden%"),
            filterConfig("other_schema", "shared_second_%", "shared_second_hidden%")));
        f.savePersonalFilters(List.of(
            filterConfig("schema", "personal_first_%", "personal_first_hidden%"),
            filterConfig("other_schema", "personal_second_%", "personal_second_hidden%")));

        assertFilter(f.info().getFilter(), false, "shared_first_%", "shared_first_hidden%");
        assertFilter(f.info().getUserFilter(), true, "personal_first_%", "personal_first_hidden%");
        assertFilter(secondInfo.getFilter(), false, "shared_second_%", "shared_second_hidden%");
        assertFilter(secondInfo.getUserFilter(), true, "personal_second_%", "personal_second_hidden%");
        DBSObjectFilter secondRuntime = second.getNodeFilter(f.meta, true);
        assertFilter(f.node.getNodeFilter(f.meta, true), true, "personal_first_%", "personal_first_hidden%");
        assertFilter(secondRuntime, true, "personal_second_%", "personal_second_hidden%");
        assertTrue(service.setUserNavigatorNodeFilter(f.session, "node", List.of("updated_first_%"), null));
        assertFilter(f.info().getUserFilter(), true, "updated_first_%", null);
        assertFilter(f.node.getNodeFilter(f.meta, true), true, "updated_first_%", null);
        assertFilter(secondInfo.getUserFilter(), true, "personal_second_%", "personal_second_hidden%");
        assertEquals(secondRuntime, second.getNodeFilter(f.meta, true));
        assertEquals(2, f.serializer.deserializeObjectFilterConfig(f.savedFilters()).size());
        assertFilter(f.info().getFilter(), false, "shared_first_%", "shared_first_hidden%");
        assertFilter(secondInfo.getFilter(), false, "shared_second_%", "shared_second_hidden%");
        f.assertNoSharedSave();
    }

    @Test
    void creatingPersonalFilterPreservesUnrelatedOverride() throws Exception {
        assertPersonalWritePreservesUnrelatedOverride(false);
    }

    @Test
    void updatingPersonalFilterPreservesUnrelatedOverride() throws Exception {
        assertPersonalWritePreservesUnrelatedOverride(true);
    }

    private void assertPersonalWritePreservesUnrelatedOverride(boolean update) throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        DBNDatabaseNode second = f.node("second", "other_schema");
        WebNavigatorNodeInfo secondInfo = new WebNavigatorNodeInfo(f.session, second);
        f.seedOtherSettings();
        service.setUserNavigatorNodeFilter(f.session, "node", List.of("saved_a_%"), List.of("saved_a_hidden%"));
        if (update) {
            service.setUserNavigatorNodeFilter(f.session, "second", List.of("old_b_%"), null);
        }
        f.dataSource.setConnectionFilter(DBSTable.class, f.parent, filter("edited_%", false));
        assertSame(f.dataSource.getUserFilter(DBSTable.class, f.parent), f.node.getNodeFilter(f.meta, true));
        assertFilter(f.info().getUserFilter(), true, "saved_a_%", "saved_a_hidden%");
        clearInvocations(f.security, f.registry, f.node, second);

        assertTrue(service.setUserNavigatorNodeFilter(
            f.session, "second", List.of("new_b_%"), List.of("new_b_hidden%")));

        var saved = f.serializer.deserializeObjectFilterConfig(f.savedFilters());
        assertEquals(3, saved.size());
        assertTrue(saved.stream().anyMatch(c -> DBSTable.class.getName().equals(c.typeName()) && "schema".equals(c.objectID())));
        assertTrue(saved.stream().anyMatch(c -> DBSTable.class.getName().equals(c.typeName()) && "other_schema".equals(c.objectID())));
        assertTrue(saved.stream().anyMatch(c -> DBSSchema.class.getName().equals(c.typeName()) && c.objectID() == null));
        assertFilter(f.info().getUserFilter(), true, "saved_a_%", "saved_a_hidden%");
        assertFilter(secondInfo.getUserFilter(), true, "new_b_%", "new_b_hidden%");
        // Existing settings callbacks reapply both saved personal filters to the runtime map.
        assertFilter(f.node.getNodeFilter(f.meta, true), true, "saved_a_%", "saved_a_hidden%");
        assertFilter(second.getNodeFilter(f.meta, true), true, "new_b_%", "new_b_hidden%");
        assertFilter(f.dataSource.getObjectFilter(DBSSchema.class, null, true), true, "other_%", null);
        assertFilter(f.info().getFilter(), false, "shared_%", "shared_hidden%");
        assertEquals("keep", f.settings().get("unrelated"));
        assertFalse(f.savedFilters().contains("old_b_%"));
        assertFalse(f.savedFilters().contains("shared_%"));
        verify(f.security).setObjectSettings("project", SMObjectType.datasource, "connection", Map.of(FILTER_KEY, f.savedFilters()));
        verify(f.registry).refreshConfig(List.of("connection"));
        verify(f.node, never()).setNodeFilter(any(), any(), anyBoolean());
        verify(second, never()).setNodeFilter(any(), any(), anyBoolean());
        f.assertNoSharedSave();
    }

    @Test
    void failedPersonalWriteDoesNotMutateRuntimeOrLoseUnrelatedSavedFilters() throws Exception {
        for (boolean update : List.of(false, true)) {
            Fixture f = new Fixture(true);
            f.localShared();
            DBNDatabaseNode second = f.node("second", "other_schema");
            WebNavigatorNodeInfo secondInfo = new WebNavigatorNodeInfo(f.session, second);
            f.seedOtherSettings();
            service.setUserNavigatorNodeFilter(f.session, "node", List.of("saved_a_%"), null);
            if (update) {
                service.setUserNavigatorNodeFilter(f.session, "second", List.of("old_b_%"), null);
            }
            DBSObjectFilter previousA = f.node.getNodeFilter(f.meta, true);
            f.dataSource.setConnectionFilter(DBSTable.class, f.parent, filter("edited_%", false));
            Map<String, String> before = Map.copyOf(f.settings());
            DBSObjectFilter previousB = second.getNodeFilter(f.meta, true);
            clearInvocations(f.security, f.registry, f.node, second, f.dataSource);
            DBException failure = new DBException("storage unavailable");
            doThrow(failure).when(f.security).setObjectSettings(anyString(), any(), anyString(), anyMap());

            DBWebException error = assertThrows(DBWebException.class,
                () -> service.setUserNavigatorNodeFilter(f.session, "second", List.of("new_b_%"), null));

            assertSame(failure, error.getCause());
            assertEquals(before, f.settings());
            assertSame(previousA, f.node.getNodeFilter(f.meta, true));
            assertSame(previousB, second.getNodeFilter(f.meta, true));
            assertFilter(f.info().getUserFilter(), true, "saved_a_%", null);
            if (update) {
                assertFilter(secondInfo.getUserFilter(), true, "old_b_%", null);
            } else {
                assertNull(secondInfo.getUserFilter());
            }
            verify(f.registry, never()).refreshConfig(any());
            verify(f.node, never()).setNodeFilter(any(), any(), anyBoolean());
            verify(second, never()).setNodeFilter(any(), any(), anyBoolean());
            verify(f.dataSource, never()).setObjectFilter(any(Class.class), any(), any());
            f.assertNoSharedSave();
        }
    }

    @Test
    void localConnectionFilterPrecedesInheritedUserFilterUntilOverridden() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.savePersonalFilters(List.of(filterConfig(null, "personal_global_%", null)));
        assertSame(f.shared, f.node.getNodeFilter(f.meta, false));
        assertNull(f.dataSource.getUserFilter(DBSTable.class, f.parent));

        DBSObjectFilter disabled = filter("disabled_%", true);
        disabled.setEnabled(false);
        f.dataSource.setUserFilter(DBSTable.class, f.parent, disabled);
        assertSame(disabled, f.node.getNodeFilter(f.meta, true));
        assertSame(f.dataSource.getUserFilter(DBSTable.class, null), f.node.getNodeFilter(f.meta, false));
        f.dataSource.setUserFilter(DBSTable.class, f.parent, null);
        assertSame(f.shared, f.node.getNodeFilter(f.meta, false));
    }

    @Test
    void savedGlobalFiltersRemainEffectiveButDoNotLeakIntoLocalGetters() throws Exception {
        Fixture f = new Fixture(true);
        f.connectionFilters(List.of(filterConfig(null, "shared_global_%", null)));
        f.savePersonalFilters(List.of(filterConfig(null, "personal_global_%", "global_hidden%")));
        DBSObjectFilter inherited = f.node.getNodeFilter(f.meta, false);

        assertFilter(inherited, true, "personal_global_%", "global_hidden%");
        assertNull(f.info().getUserFilter());
        assertNull(f.info().getFilter());
        assertNull(f.node.getNodeFilter(f.meta, true));
        assertSame(inherited, f.node.getNodeFilter(f.meta, false));
        f.assertNoSharedSave();
    }

    @Test
    void personalGetterAndPresenceFlagUseRegistryWithoutReadingSavedSettings() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.savePersonalFilters(List.of(filterConfig("schema", "saved_personal_%", "saved_hidden%")));
        String saved = f.savedFilters();
        DBSObjectFilter personal = filter("in_memory_%", true);
        f.dataSource.setUserFilter(DBSTable.class, f.parent, personal);
        f.settingsAvailable = false;

        assertTrue(UserDBSObjectFilterUtils.hasUserFilters(f.dataSource));
        assertEquals(personal, f.info().getUserFilter());
        assertFilter(f.info().getFilter(), false, "shared_%", "shared_hidden%");
        f.settingsAvailable = true;
        assertEquals(saved, f.savedFilters());
        assertSame(personal, f.node.getNodeFilter(f.meta, true));
        f.assertNoSharedSave();
    }

    @Test
    void inactiveSavedLocalFiltersDoNotFallBackToActiveGlobalFilters() throws Exception {
        Fixture f = new Fixture(true);
        Map<String, Object> disabled = filterConfig("schema", "disabled_%", null);
        disabled.put("enabled", false);
        Map<String, Object> empty = filterConfig("schema", null, null);
        for (Map<String, Object> inactive : List.of(disabled, empty)) {
            f.connectionFilters(List.of(filterConfig(null, "shared_global_%", null), inactive));
            f.savePersonalFilters(List.of(filterConfig(null, "personal_global_%", null), inactive));
            assertNull(f.info().getFilter());
            assertNull(f.info().getUserFilter());
            DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
            assertNotNull(runtime);
            assertTrue(runtime.isUserFilter());
            assertTrue(runtime.isEmpty() || !runtime.isEnabled());
            assertFilter(f.node.getNodeFilter(f.meta, false), true, "personal_global_%", null);
        }
        f.assertNoSharedSave();
    }

    @Test
    void repeatedGettersDoNotChangeLiveStateRefreshRegistryOrCopyCredentials() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.savePersonalFilters(List.of(filterConfig("schema", "personal_%", "personal_hidden%")));
        DBPConnectionConfiguration credentials = f.dataSource.getConnectionConfiguration();
        credentials.setUserName("live-user");
        credentials.setUserPassword("live-password");
        credentials.setUrl("jdbc:test:live");
        credentials.setProperty("live-property", "live-value");
        credentials.setAuthProperties(Map.of("live-auth", "live-secret"));
        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
        List<FilterMapping> mappings = List.copyOf(f.dataSource.getObjectFilters());
        Map<String, String> settings = Map.copyOf(f.settings());
        var navigatorSettings = f.dataSource.getNavigatorSettings();
        clearInvocations(f.dataSource, f.registry, f.security, f.rm);
        doThrow(new AssertionError("Filter reads must not access live credentials"))
            .when(f.dataSource).getConnectionConfiguration();

        for (int i = 0; i < 3; i++) {
            DBSObjectFilter connection = f.info().getFilter();
            DBSObjectFilter personal = f.info().getUserFilter();
            assertFilter(connection, false, "shared_%", "shared_hidden%");
            assertFilter(personal, true, "personal_%", "personal_hidden%");
            assertSame(runtime, f.node.getNodeFilter(f.meta, true));
            // Mutating a returned snapshot must affect neither the next read nor the runtime mapping.
            connection.setInclude(List.of("changed_shared_%"));
            personal.setInclude(List.of("changed_personal_%"));
        }

        List<FilterMapping> after = List.copyOf(f.dataSource.getObjectFilters());
        assertEquals(mappings, after);
        assertSame(runtime, f.dataSource.getUserFilter(DBSTable.class, f.parent));
        assertSame(f.shared, f.dataSource.getConnectionFilter(DBSTable.class, f.parent));
        assertEquals(settings, f.settings());
        assertSame(navigatorSettings, f.dataSource.getNavigatorSettings());
        assertFilter(runtime, true, "personal_%", "personal_hidden%");
        assertSame(runtime, f.node.getNodeFilter(f.meta, true));
        assertEquals("live-user", credentials.getUserName());
        assertEquals("live-password", credentials.getUserPassword());
        assertEquals("jdbc:test:live", credentials.getUrl());
        assertEquals(Map.of("live-property", "live-value"), credentials.getProperties());
        assertEquals(Map.of("live-auth", "live-secret"), credentials.getAuthProperties());
        verify(f.dataSource, never()).getConnectionConfiguration();
        verify(f.dataSource, never()).setObjectFilter(any(Class.class), any(), any());
        verify(f.registry, never()).getPreferenceStore();
        verify(f.registry, atLeastOnce()).getProject();
        verifyNoMoreInteractions(f.registry);
        verifyNoInteractions(f.rm);
        verifyNoInteractions(f.security);
        f.assertNoSharedSave();
    }

    @Test
    void sharedEditsUseRegistryAndKeepPersonalFilterActive() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.savePersonalFilters(List.of(filterConfig("schema", "personal_%", null)));
        DBSObjectFilter personal = f.node.getNodeFilter(f.meta, true);
        clearInvocations(f.registry);

        WebNavigatorFilterUtils.setConnectionFilter(f.node, f.meta, filter("edited_%", false));
        assertEquals(filter("edited_%", false), f.info().getFilter());
        assertSame(personal, f.node.getNodeFilter(f.meta, true));
        WebNavigatorFilterUtils.setConnectionFilter(f.node, f.meta, null);
        assertNull(f.info().getFilter());
        assertSame(personal, f.node.getNodeFilter(f.meta, true));
        verify(f.registry, times(2)).updateDataSource(f.dataSource, false);
        verify(f.registry, never()).refreshConfig(anyList());
        verifyNoInteractions(f.rm);
    }

    @Test
    void failedSharedSaveRestoresConnectionFilter() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        doThrow(new DBException("storage unavailable")).when(f.registry).checkForErrors();

        assertThrows(DBException.class,
            () -> WebNavigatorFilterUtils.setConnectionFilter(f.node, f.meta, filter("edited_%", false)));
        assertFilter(f.info().getFilter(), false, "shared_%", "shared_hidden%");
        assertSame(f.shared, f.node.getNodeFilter(f.meta, true));
    }

    @Test
    void connectionSerializationPreservesSharedFilterUnderPersonalOverride() throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        f.savePersonalFilters(List.of(filterConfig("schema", "personal_%", null)));
        DBSObjectFilter runtime = f.node.getNodeFilter(f.meta, true);
        assertFilter(runtime, true, "personal_%", null);

        var buffer = new StringWriter();
        try (var writer = JSONUtils.GSON.newJsonWriter(buffer)) {
            f.serializer.saveObjectFilters(writer, null, f.dataSource, false);
        }
        var saved = f.serializer.deserializeObjectFilterConfig(buffer.toString());
        assertTrue(saved.stream().noneMatch(entry -> entry.filter().getInclude().contains("personal_%")));
        var local = saved.stream().filter(entry -> "schema".equals(entry.objectID())).findFirst().orElseThrow();
        assertFilter(local.filter(), false, "shared_%", "shared_hidden%");
        assertFilter(f.info().getFilter(), false, "shared_%", "shared_hidden%");
        verifyNoInteractions(f.rm);
        assertSame(runtime, f.node.getNodeFilter(f.meta, true));
        assertFilter(f.info().getUserFilter(), true, "personal_%", null);
        f.assertNoSharedSave();
    }

    @Test
    void hiddenDraftReturnsOnlyACopyOfNonPersonalLocalRuntimeFilter() throws Exception {
        assertSessionOnlyConnectionFilter(true);
    }

    @Test
    void inMemoryProjectReturnsOnlyACopyOfNonPersonalLocalRuntimeFilter() throws Exception {
        assertSessionOnlyConnectionFilter(false);
    }

    private void assertSessionOnlyConnectionFilter(boolean hidden) throws Exception {
        Fixture f = new Fixture(true);
        f.localShared();
        if (hidden) {
            f.dataSource.setHidden(true);
        } else {
            f.inMemory = true;
        }
        DBSObjectFilter connection = f.info().getFilter();
        assertFilter(connection, false, "shared_%", "shared_hidden%");
        assertNotSame(f.shared, connection);
        connection.setInclude(List.of("changed_%"));
        assertEquals(List.of("shared_%"), f.shared.getInclude());
        f.savePersonalFilters(List.of(filterConfig("schema", "personal_%", null)));
        assertNull(f.info().getFilter());
        assertFilter(f.info().getUserFilter(), true, "personal_%", null);
        assertFilter(f.node.getNodeFilter(f.meta, true), true, "personal_%", null);
        f.dataSource.setObjectFilter(DBSTable.class, f.parent, null);
        assertNull(f.info().getFilter()); // The remaining shared global filter is not local.
        assertNull(f.node.getNodeFilter(f.meta, true));
        assertSame(f.shared, f.node.getNodeFilter(f.meta, false));
        verifyNoInteractions(f.rm);
        f.assertNoSharedSave();
    }

    private static void assertFilter(DBSObjectFilter filter, boolean personal, String include, String exclude) {
        assertNotNull(filter);
        assertEquals(personal, filter.isUserFilter());
        assertTrue(filter.isEnabled());
        assertEquals(include == null ? List.of() : List.of(include), filter.getInclude());
        assertEquals(exclude == null ? List.of() : List.of(exclude), filter.getExclude());
    }

    private static Map<String, Object> filterConfig(String parent, String include, String exclude) {
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("type", DBSTable.class.getName());
        if (parent != null) {
            config.put("id", parent);
        }
        config.put("enabled", true);
        config.put("include", include == null ? List.of() : List.of(include));
        config.put("exclude", exclude == null ? List.of() : List.of(exclude));
        return config;
    }

    private static DBSObjectFilter filter(String include, boolean personal) {
        DBSObjectFilter filter = new DBSObjectFilter();
        filter.addInclude(include);
        filter.setUserFilter(personal);
        return filter;
    }

    // Mockito creates the spy in a separate OSGi class loader.
    public static class TestDataSource extends DataSourceDescriptor {
        public TestDataSource(@NotNull DataSourceRegistry<?> registry, @NotNull String id) {
            super(registry, mock(DBPDataSourceConfigurationStorage.class), DataSourceOriginLocal.INSTANCE,
                id, mock(DBPDriver.class), new DBPConnectionConfiguration());
        }

        void loadFilters(@NotNull List<FilterSerializer.FilterConfiguration> filters) {
            clearFilters();
            for (var entry : filters) {
                setObjectFilter(entry.typeName(), entry.objectID(), entry.filter());
            }
        }
    }

    private static class Fixture {
        final WebSession session = mock(WebSession.class);
        final WebUserContext user = mock(WebUserContext.class);
        final SMController security = mock(SMController.class);
        final RMController rm = mock(RMController.class);
        final DBNModel model = mock(DBNModel.class);
        final DBNDatabaseNode node = mock(DBNDatabaseNode.class);
        final DBXTreeItem meta = mock(DBXTreeItem.class);
        final DataSourceRegistry<?> registry = mock(DataSourceRegistry.class);
        final FilterSerializer<DataSourceDescriptor> serializer = new FilterSerializer<>();
        final DBSObjectFilter shared = filter("shared_%", false);
        final DBSObject parent = mock(DBSObject.class, withSettings().extraInterfaces(DBPQualifiedObject.class));
        final WebSessionProjectImpl project;
        final TestDataSource dataSource;
        final String projectId;
        final String connectionId;
        List<FilterSerializer.FilterConfiguration> sharedFilters;
        boolean settingsAvailable = true;
        boolean inMemory;
        WebConnectionInfo bindingConnection;

        Fixture(boolean authorized) throws Exception {
            this(authorized, "project", "connection");
        }

        Fixture(boolean authorized, String projectId, String connectionId) throws Exception {
            this.projectId = projectId;
            this.connectionId = connectionId;
            when(session.getUserContext()).thenReturn(user);
            when(user.isNonAnonymousUserAuthorizedInSM()).thenReturn(authorized);
            when(session.getSecurityController()).thenReturn(security);
            when(session.getRmController()).thenReturn(rm);
            when(session.getSessionContext()).thenReturn(mock(SMSessionContext.class));
            RMProject rmProject = mock(RMProject.class);
            when(rmProject.getId()).thenReturn(projectId);
            project = new WebSessionProjectImpl(session, rmProject, Path.of("navigator-test")) {
                @Override
                public DBPDataSourceRegistry getDataSourceRegistry() {
                    return registry;
                }

                @Override
                public <T> T getAdapter(@NotNull Class<T> adapter) {
                    return settingsAvailable ? super.getAdapter(adapter) : null;
                }

                @Override
                public boolean isInMemory() {
                    return inMemory;
                }

                @NotNull
                @Override
                public WebConnectionInfo getWebConnectionInfo(@NotNull String connectionId) throws DBWebException {
                    if (bindingConnection != null && Fixture.this.connectionId.equals(connectionId)) {
                        return bindingConnection;
                    }
                    return super.getWebConnectionInfo(connectionId);
                }
            };
            when(registry.getProject()).thenReturn(project);
            dataSource = spy(new TestDataSource(registry, connectionId));
            when(registry.getDataSource(connectionId)).thenReturn(dataSource);
            sharedFilters = List.of(new FilterSerializer.FilterConfiguration(DBSTable.class.getName(), null, shared));
            dataSource.loadFilters(sharedFilters);
            // Model the registry's configuration reload: shared config first, then the actual saved personal JSON.
            doAnswer(invocation -> {
                dataSource.loadFilters(sharedFilters);
                UserDBSObjectFilterUtils.setUserObjectFilters(dataSource, settings());
                return null;
            }).when(registry).refreshConfig(List.of(connectionId));
            when(session.getProjectById(projectId)).thenReturn(project);
            when(session.getNavigatorModelOrThrow()).thenReturn(model);
            when(model.getNodeByPath(session.getProgressMonitor(), "node")).thenReturn(node);
            when(node.getDataSourceContainer()).thenReturn(dataSource);
            when(node.getValueObject()).thenReturn(parent);
            when(node.getItemsMeta()).thenReturn(meta);
            doReturn(DBSTable.class).when(node).getChildrenOrFolderClass(meta);
            when(node.getNodeId()).thenReturn("node");
            doCallRealMethod().when(node).getNodeFilter(any(), anyBoolean());
            doCallRealMethod().when(node).setNodeFilter(any(), any(), anyBoolean());
            doCallRealMethod().when(node).getFilterObject();
            DBPDataSource database = mock(DBPDataSource.class);
            DBSInstance instance = mock(DBSInstance.class);
            when(database.getName()).thenReturn("database");
            when(instance.getName()).thenReturn("database");
            when(parent.getDataSource()).thenReturn(database);
            when(parent.getParentObject()).thenReturn(instance);
            when(((DBPQualifiedObject) parent).getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("schema");
        }

        WebNavigatorNodeInfo info() {
            return new WebNavigatorNodeInfo(session, node);
        }

        WebConnectionInfo connection() {
            WebConnectionInfo connection = mock(WebConnectionInfo.class);
            when(connection.getId()).thenReturn(connectionId);
            when(connection.getDataSourceContainer()).thenReturn(dataSource);
            return connection;
        }

        Map<String, String> settings() {
            Map<String, String> settings = project.getProjectSettings().getObjectSettings(SMObjectType.datasource, connectionId);
            return settings == null ? Map.of() : settings;
        }

        String savedFilters() {
            return settings().get(FILTER_KEY);
        }

        void connectionFilters(@NotNull List<Map<String, Object>> filters) {
            sharedFilters = filters.stream().map(serializer::deserializeObjectFilterConfig).toList();
            dataSource.loadFilters(sharedFilters);
        }

        void localShared() {
            shared.addExclude("shared_hidden%");
            sharedFilters = List.of(
                new FilterSerializer.FilterConfiguration(DBSTable.class.getName(), null, shared),
                serializer.deserializeObjectFilterConfig(filterConfig("unrelated_schema", "other_shared_%", null)),
                new FilterSerializer.FilterConfiguration(DBSTable.class.getName(), "schema", shared));
            dataSource.loadFilters(sharedFilters);
        }

        void savePersonalFilters(List<Map<String, Object>> filters) throws Exception {
            settings();
            project.getProjectSettings().setObjectSettings(SMObjectType.datasource, connectionId,
                Map.of(FILTER_KEY, JSONUtils.GSON.toJson(filters)));
        }

        DBNDatabaseNode node(String path, String schema) throws Exception {
            DBNDatabaseNode other = mock(DBNDatabaseNode.class);
            DBSObject otherParent = mock(DBSObject.class, withSettings().extraInterfaces(DBPQualifiedObject.class));
            DBPDataSource database = parent.getDataSource();
            DBSObject instance = parent.getParentObject();
            when(otherParent.getDataSource()).thenReturn(database);
            when(otherParent.getParentObject()).thenReturn(instance);
            when(((DBPQualifiedObject) otherParent).getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn(schema);
            when(model.getNodeByPath(session.getProgressMonitor(), path)).thenReturn(other);
            when(other.getDataSourceContainer()).thenReturn(dataSource);
            when(other.getValueObject()).thenReturn(otherParent);
            when(other.getItemsMeta()).thenReturn(meta);
            doReturn(DBSTable.class).when(other).getChildrenOrFolderClass(meta);
            when(other.getNodeId()).thenReturn(path);
            doCallRealMethod().when(other).getNodeFilter(any(), anyBoolean());
            doCallRealMethod().when(other).setNodeFilter(any(), any(), anyBoolean());
            doCallRealMethod().when(other).getFilterObject();
            return other;
        }

        void seedOtherSettings() throws Exception {
            settings();
            dataSource.setObjectFilter(DBSSchema.class, null, filter("other_%", true));
            project.getProjectSettings().setObjectSettings(SMObjectType.datasource, connectionId,
                Map.of("unrelated", "keep", FILTER_KEY, serializer.serializeCustomUserFilters(dataSource)));
        }

        void identity(String userId, String sessionId) {
            when(user.getUserId()).thenReturn(userId);
            when(user.getSmSessionId()).thenReturn(sessionId);
        }

        void assertNoSharedSave() throws Exception {
            verify(registry, never()).updateDataSource(any(), anyBoolean());
        }

    }
}
