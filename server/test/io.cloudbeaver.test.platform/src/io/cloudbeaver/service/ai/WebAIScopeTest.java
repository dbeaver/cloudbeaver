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
package io.cloudbeaver.service.ai;

import io.cloudbeaver.DBWebException;
import io.cloudbeaver.WebPage;
import io.cloudbeaver.WebSessionProjectImpl;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.session.WebSessionWorkspace;
import io.cloudbeaver.service.ai.model.WebAIScopeObject;
import io.cloudbeaver.test.platform.CloudbeaverDBTest;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.DBPDataSource;
import org.jkiss.dbeaver.model.DBPDataSourceContainer;
import org.jkiss.dbeaver.model.DBPRefreshableObject;
import org.jkiss.dbeaver.model.ai.AIContextSettingsDataSource;
import org.jkiss.dbeaver.model.ai.AIDatabaseScope;
import org.jkiss.dbeaver.model.ai.AIScopeNavigator;
import org.jkiss.dbeaver.model.app.DBPDataSourceRegistry;
import org.jkiss.dbeaver.model.auth.impl.AbstractSessionPersistent;
import org.jkiss.dbeaver.model.connection.DBPDriver;
import org.jkiss.dbeaver.registry.DataSourceNavigatorSettings;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.mockito.AdditionalAnswers;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

public class WebAIScopeTest {
    @Nested
    class ScopeQuery extends CloudbeaverDBTest {
        @Test
        void chatRejectsEmptyCustomSelection() throws Exception {
            var source = Map.of("projectId", globalProject.getId(), "connectionId", databaseContainer.getId());
            Map<String, String> chat = client.sendQuery("""
                mutation create($source: DataSourceIdInput!) {
                    result: aiCreateChatConversation(config: {dataSourceId: $source}) { id }
                }""", Map.of("source", source));
            String update = """
                mutation update($id: ID!) {
                    result: aiUpdateChatConversation(
                        conversationId: $id, config: {settings: {scope: CUSTOM, customObjectIds: []}}
                    ) { id }
                }""";
            var error = assertThrows(DBException.class, () -> client.sendQuery(update, Map.of("id", chat.get("id"))));
            assertTrue(error.getMessage().contains("AI chat scope requires at least one object"), error.getMessage());
        }

        @Test
        void pagesTablesAndViewsTogether() throws Exception {
            try (var statement = databaseSession.createStatement()) {
                statement.execute("CREATE SCHEMA AI_SCOPE");
                statement.execute("CREATE TABLE AI_SCOPE.B (ID INT)");
                statement.execute("CREATE VIEW AI_SCOPE.A AS SELECT * FROM AI_SCOPE.B");
            }
            ((DBPRefreshableObject) databaseContainer.getDataSource()).refreshObject(monitor);
            String query = """
                query scope($source: DataSourceIdInput!, $parent: ID, $page: PageInput! = {}) {
                    result: aiScopeObjects(dataSourceId: $source, parentId: $parent, page: $page) {
                        id name type
                    }
                }""";
            var source = Map.of("projectId", globalProject.getId(), "connectionId", databaseContainer.getId());
            List<Map<String, String>> schemas = client.sendQuery(query, Map.of("source", source));
            String parent = schemas.stream().filter(row -> "AI_SCOPE".equals(row.get("name")))
                .findFirst().orElseThrow(() -> new AssertionError(schemas)).get("id");
            List<Map<String, String>> first = client.sendQuery(
                query, Map.of("source", source, "parent", parent, "page", Map.of("limit", 1))
            );
            List<Map<String, String>> next = client.sendQuery(
                query, Map.of("source", source, "parent", parent, "page", Map.of("offset", 1))
            );
            assertEquals(List.of("VIEW"), first.stream().map(row -> row.get("type")).toList());
            assertEquals(List.of("TABLE"), next.stream().map(row -> row.get("type")).toList());
            String path = next.getFirst().get("id");
            var ids = WebAIUtils.convertNodePathsToObjectIds(webSession, databaseContainer, new String[] {path}, false);
            assertEquals(List.of(path), WebAIUtils.convertObjectIdsToNodePaths(webSession, databaseContainer, ids));

            // Refresh replaces the driver's metadata while the session keeps its AI navigator.
            ((DBPRefreshableObject) databaseContainer.getDataSource()).refreshObject(monitor);
            assertEquals(List.of(path), WebAIUtils.convertObjectIdsToNodePaths(webSession, databaseContainer, ids));
            var selected = WebAIUtils.resolveScopeObjects(webSession, databaseContainer, ids).getFirst();
            assertEquals("AI_SCOPE.B", selected.fullName());
            assertEquals("B", selected.name());
        }
    }

    @Test
    void sessionReusesNavigatorAcrossConnectionsAndReleasesItOnReset() throws Exception {
        var attributes = mock(
            AbstractSessionPersistent.class,
            withSettings().useConstructor().defaultAnswer(CALLS_REAL_METHODS)
        );
        WebSession session = mock(WebSession.class);
        doAnswer(AdditionalAnswers.delegatesTo(attributes)).when(session).getAttribute(anyString(), any(), any());
        var workspace = mock(WebSessionWorkspace.class);
        when(session.getWorkspace()).thenReturn(workspace);
        var project = mock(WebSessionProjectImpl.class);
        when(project.getId()).thenReturn("project");
        when(workspace.getProjectById("project")).thenReturn(project);
        when(workspace.getProjects()).thenReturn(List.of(project));
        var registry = mock(DBPDataSourceRegistry.class);
        when(project.getDataSourceRegistry()).thenReturn(registry);
        var first = mock(DBPDataSourceContainer.class);
        var second = mock(DBPDataSourceContainer.class);
        when(first.getId()).thenReturn("first");
        when(second.getId()).thenReturn("second");
        for (var connection : List.of(first, second)) {
            when(connection.getProject()).thenReturn(project);
            when(connection.getNavigatorSettings()).thenReturn(DataSourceNavigatorSettings.PRESET_ADVANCED.getSettings());
            when(connection.getDataSource()).thenReturn(mock(DBPDataSource.class));
            when(connection.getDriver()).thenReturn(mock(DBPDriver.class));
        }
        doReturn(List.of(first, second)).when(registry).getDataSources();
        try {
            var navigator = WebAIUtils.getScopeNavigator(session, first);
            assertSame(navigator, WebAIUtils.getScopeNavigator(session, second));
            var a = navigator.withConnection(first, null, node -> node);
            var b = navigator.withConnection(second, null, node -> node);
            assertSame(first, a.getDataSourceContainer());
            assertSame(second, b.getDataSourceContainer());

            var view = new DataSourceNavigatorSettings(first.getNavigatorSettings());
            view.setShowOnlyEntities(true);
            view.setHideFolders(true);
            assertSame(a, navigator.withConnection(first, view, node -> node));
            view.setHideFolders(false);
            view.setShowSystemObjects(true);
            var grouped = navigator.withConnection(first, view, node -> node);
            assertNotSame(a, grouped);
            assertSame(navigator, grouped.getModel());
            assertNotSame(b, navigator.withConnection(second, null, node -> node));
            assertSame(grouped, navigator.withConnection(first, new DataSourceNavigatorSettings(view), node -> node));
            assertFalse(second.getNavigatorSettings().isHideFolders());
            view.setShowSystemObjects(false);
            assertTrue(WebAIUtils.getScopeNavigator(session, second).isShowSystemObjects());
            var other = navigator.withConnection(second, view, node -> node);
            assertFalse(WebAIUtils.getScopeNavigator(session, first).isShowSystemObjects());
            assertSame(grouped, navigator.withConnection(first, null, node -> node));

            when(first.getDataSource()).thenReturn(null);
            assertThrows(DBWebException.class, () -> WebAIUtils.getScopeNavigator(session, first));
            assertSame(other, navigator.withConnection(second, null, node -> node));

            var replacement = mock(WebSessionProjectImpl.class);
            when(replacement.getId()).thenReturn("project");
            when(replacement.getDataSourceRegistry()).thenReturn(registry);
            when(workspace.getProjectById("project")).thenReturn(replacement);
            when(workspace.getProjects()).thenReturn(List.of(replacement));
            assertThrows(DBWebException.class, () -> WebAIUtils.getScopeNavigator(session, second));
            when(second.getProject()).thenReturn(replacement);
            var updated = navigator.withConnection(second, null, node -> node);
            assertNotSame(other, updated);
            assertSame(navigator, updated.getModel());
            verify(registry, times(2)).removeDataSourceListener(any());

            attributes.close();
            verify(registry, times(3)).removeDataSourceListener(any());
            assertNotSame(navigator, WebAIUtils.getScopeNavigator(session, second));
        } finally {
            attributes.close();
        }
    }

    @Test
    void scopePagesUseStableOrderAcrossTablesAndViews() throws DBWebException {
        var a = new WebAIScopeObject("1", "Orders", "Orders", null, AIScopeNavigator.Type.VIEW, false);
        var b = new WebAIScopeObject("2", "orders", "orders", null, AIScopeNavigator.Type.TABLE, false);
        var c = new WebAIScopeObject("3", "Users", "Users", null, AIScopeNavigator.Type.TABLE, false);
        var items = List.of(c, b, a);

        assertEquals(List.of(a, b, c), WebAIUtils.getScopePage(items, new WebPage(Map.of())));
        assertEquals(List.of(a, b), WebAIUtils.getScopePage(items, new WebPage(Map.of("limit", 2))));
        assertEquals(List.of(c), WebAIUtils.getScopePage(items, new WebPage(Map.of("offset", 2, "limit", 2))));
        assertEquals(List.of(b, c), WebAIUtils.getScopePage(items, new WebPage(Map.of("offset", 1))));
        assertTrue(WebAIUtils.getScopePage(items, new WebPage(Map.of("offset", 4))).isEmpty());
        assertTrue(WebAIUtils.getScopePage(items, new WebPage(Map.of("limit", 0))).isEmpty());
        assertThrows(DBWebException.class, () -> WebAIUtils.getScopePage(items, new WebPage(Map.of("offset", -1))));
        assertThrows(DBWebException.class, () -> WebAIUtils.getScopePage(items, new WebPage(Map.of("limit", -1))));
    }

    @Test
    void chatMayBrowseButNotSelectAncestorsOfAllowedTables() {
        AIContextSettingsDataSource settings = mock(AIContextSettingsDataSource.class);
        when(settings.getScope()).thenReturn(AIDatabaseScope.CUSTOM);
        when(settings.getCustomObjectIds()).thenReturn(new String[]{"db/public/users", "db/archive"});
        assertTrue(WebAIUtils.isScopeObjectAllowed(settings, "db/public", true));
        assertFalse(WebAIUtils.isScopeObjectAllowed(settings, "db/public", false));
        assertTrue(WebAIUtils.isScopeObjectAllowed(settings, "db/public/users", false));
        assertFalse(WebAIUtils.isScopeObjectAllowed(settings, "db/public/users2", true));
        assertTrue(WebAIUtils.isScopeObjectAllowed(settings, "db/archive/orders", false));
        assertFalse(WebAIUtils.isScopeObjectAllowed(settings, "db/private", true));
    }

    @Test
    void emptyCustomScopeAllowsNothing() {
        AIContextSettingsDataSource settings = mock(AIContextSettingsDataSource.class);
        when(settings.getScope()).thenReturn(AIDatabaseScope.CUSTOM);
        assertFalse(WebAIUtils.isScopeObjectAllowed(settings, "db/public", true));
        when(settings.getCustomObjectIds()).thenReturn(new String[0]);
        assertFalse(WebAIUtils.isScopeObjectAllowed(settings, "db/public", false));
    }
}
