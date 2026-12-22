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
import io.cloudbeaver.WebSessionProjectImpl;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.session.WebSessionWorkspace;
import org.jkiss.dbeaver.model.DBPDataSource;
import org.jkiss.dbeaver.model.DBPDataSourceContainer;
import org.jkiss.dbeaver.model.ai.AIContextSettingsDataSource;
import org.jkiss.dbeaver.model.ai.AIDatabaseScope;
import org.jkiss.dbeaver.model.app.DBPDataSourceRegistry;
import org.jkiss.dbeaver.model.auth.impl.AbstractSessionPersistent;
import org.jkiss.dbeaver.model.connection.DBPDriver;
import org.jkiss.dbeaver.model.navigator.registry.DBNRegistry;
import org.jkiss.dbeaver.registry.DataSourceNavigatorSettings;
import org.junit.jupiter.api.Test;
import org.mockito.AdditionalAnswers;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class WebAIScopeTest {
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
        try (var extensions = mockStatic(DBNRegistry.class, withSettings().mockMaker("mock-maker-inline"))) {
            var emptyRegistry = mock(DBNRegistry.class);
            extensions.when(DBNRegistry::getInstance).thenReturn(emptyRegistry);
            var navigator = WebAIUtils.getScopeNavigator(session, first);
            assertSame(navigator, WebAIUtils.getScopeNavigator(session, second));
            var a = navigator.withConnection(first, null, node -> node);
            var b = navigator.withConnection(second, null, node -> node);
            assertSame(first, a.getDataSourceContainer());
            assertSame(second, b.getDataSourceContainer());

            var view = new DataSourceNavigatorSettings(first.getNavigatorSettings());
            assertSame(a, navigator.withConnection(first, view, node -> node));
            view.setHideFolders(true);
            view.setShowSystemObjects(true);
            var flat = navigator.withConnection(first, view, node -> node);
            assertNotSame(a, flat);
            assertSame(navigator, flat.getModel());
            assertNotSame(b, navigator.withConnection(second, null, node -> node));
            assertSame(flat, navigator.withConnection(first, new DataSourceNavigatorSettings(view), node -> node));
            assertFalse(second.getNavigatorSettings().isHideFolders());
            view.setShowSystemObjects(false);
            assertTrue(WebAIUtils.getScopeNavigator(session, second).isShowSystemObjects());
            var other = navigator.withConnection(second, view, node -> node);
            assertFalse(WebAIUtils.getScopeNavigator(session, first).isShowSystemObjects());
            assertSame(flat, navigator.withConnection(first, null, node -> node));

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
