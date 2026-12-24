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

import graphql.GraphQLContext;
import graphql.schema.DataFetchingEnvironment;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.DBWebExceptionAccessDenied;
import io.cloudbeaver.DBWebExceptionServerNotInitialized;
import io.cloudbeaver.WebServiceUtils;
import io.cloudbeaver.WebSessionProjectImpl;
import io.cloudbeaver.model.WebConnectionConfig;
import io.cloudbeaver.model.cli.CloudbeaverCliConstants;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.server.WebAppUtils;
import io.cloudbeaver.server.WebApplication;
import io.cloudbeaver.service.DBWBindingContext;
import io.cloudbeaver.service.WebServiceBindingBase;
import io.cloudbeaver.service.core.DBWServiceCore;
import io.cloudbeaver.service.core.WebServiceBindingCore;
import io.cloudbeaver.utils.ServletAppUtils;
import io.cloudbeaver.utils.WebDataSourceUtils;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.connection.DBPConnectionConfiguration;
import org.jkiss.dbeaver.model.connection.DBPDriver;
import org.jkiss.dbeaver.registry.DataSourceDescriptor;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.Map;

public class ConfigurationModeAccessTest {

    @Test
    public void disabledDriverStopsBeforePreparingNewOrSavedConnections() throws Exception {
        WebSession session = Mockito.mock(WebSession.class);
        WebSessionProjectImpl project = Mockito.mock(WebSessionProjectImpl.class);
        Mockito.when(session.getProjectById("project")).thenReturn(project);
        Mockito.when(project.getConnectionConfigInput(Mockito.anyMap())).thenCallRealMethod();
        DBPDriver driver = Mockito.mock(DBPDriver.class);
        Mockito.when(driver.getFullId()).thenReturn("test:disabled");
        DataSourceDescriptor saved = Mockito.mock(DataSourceDescriptor.class);
        Mockito.when(saved.getDriver()).thenReturn(driver);
        WebApplication application = Mockito.mock(WebApplication.class, Mockito.RETURNS_DEEP_STUBS);
        Mockito.when(application.getAppConfiguration().getDisabledDrivers()).thenReturn(new String[] {"test:disabled"});
        class CoreBinding extends WebServiceBindingCore {
            @NotNull
            @Override
            public DBWServiceCore getServiceImpl() {
                return super.getServiceImpl();
            }
        }
        DBWServiceCore service = new CoreBinding().getServiceImpl();
        try (var apps = Mockito.mockStatic(WebAppUtils.class, Mockito.withSettings().mockMaker("mock-maker-inline"));
             var sources = Mockito.mockStatic(WebDataSourceUtils.class, Mockito.withSettings().mockMaker("mock-maker-inline"))) {
            apps.when(WebAppUtils::getWebApplication).thenReturn(application);
            sources.when(() -> WebDataSourceUtils.getDriverById("test:disabled")).thenReturn(driver);
            sources.when(() -> WebDataSourceUtils.getLocalOrGlobalDataSource(session, "project", "saved")).thenReturn(saved);
            Assertions.assertEquals(0, service.getDriverProperties(session, "project", Map.of("driverId", "test:disabled")).length);
            Assertions.assertEquals(0, service.getDriverProperties(session, "project", Map.of("connectionId", "saved")).length);
            sources.verify(() -> WebDataSourceUtils.getDriverById("test:disabled"));
            Mockito.verify(saved).getDriver();
            Mockito.verify(project, Mockito.never()).getDataSourceContainerFromInput(Mockito.any(WebConnectionConfig.class));
            Mockito.verify(saved, Mockito.never()).isCredentialsSaved();
            Mockito.verify(session, Mockito.never()).provideAuthParameters(Mockito.any(), Mockito.any(), Mockito.any());
        }
    }

    @Test
    public void disabledDriverPropertiesDoNotLoadProvider() throws Exception {
        DBPDriver driver = Mockito.mock(DBPDriver.class);
        Mockito.when(driver.getFullId()).thenReturn("test:disabled");
        WebApplication application = Mockito.mock(WebApplication.class, Mockito.RETURNS_DEEP_STUBS);
        Mockito.when(application.getAppConfiguration().getDisabledDrivers()).thenReturn(new String[] {"test:disabled"});
        try (var apps = Mockito.mockStatic(WebAppUtils.class, Mockito.withSettings().mockMaker("mock-maker-inline"))) {
            apps.when(WebAppUtils::getWebApplication).thenReturn(application);
            var properties = WebServiceUtils.getDriverProperties(
                Mockito.mock(WebSession.class), driver, null, new DBPConnectionConfiguration()
            );
            Assertions.assertEquals(0, properties.length);
            Mockito.verify(driver, Mockito.never()).getDataSourceProvider();
        }
    }

    @Test
    public void unauthorizedSessionCannotRefreshConnectionsOrReadDriverProperties() {
        WebSession session = Mockito.mock(WebSession.class);
        DBWServiceCore delegate = Mockito.mock(DBWServiceCore.class);
        DBWServiceCore service = createSessionService(session, delegate);

        Assertions.assertThrows(DBWebExceptionAccessDenied.class, () -> service.refreshSessionConnections(null, null));
        Assertions.assertThrows(DBWebExceptionAccessDenied.class, () -> service.getDriverProperties(session, "project", Map.of()));
        Mockito.verifyNoInteractions(delegate);
    }

    @Test
    public void readingDriverPropertiesRequiresProjectEditPermission() throws Exception {
        WebSession session = Mockito.mock(WebSession.class, Mockito.RETURNS_DEEP_STUBS);
        Mockito.when(session.isAuthorizedInSecurityManager()).thenReturn(true);
        DBWServiceCore delegate = Mockito.mock(DBWServiceCore.class);
        DBWServiceCore service = createSessionService(session, delegate);
        WebApplication application = Mockito.mock(WebApplication.class, Mockito.RETURNS_DEEP_STUBS);
        try (var apps = Mockito.mockStatic(ServletAppUtils.class, Mockito.withSettings().mockMaker("mock-maker-inline"))) {
            apps.when(ServletAppUtils::getServletApplication).thenReturn(application);
            Assertions.assertThrows(DBWebExceptionAccessDenied.class, () -> service.getDriverProperties(session, "project", Map.of()));
            Mockito.verify(session).getProjectById("project");
            Mockito.verifyNoInteractions(delegate);
        }
    }

    @NotNull
    private static DBWServiceCore createSessionService(@NotNull WebSession session, @NotNull DBWServiceCore delegate) {
        DataFetchingEnvironment environment = Mockito.mock(DataFetchingEnvironment.class);
        Mockito.when(environment.getGraphQlContext()).thenReturn(GraphQLContext.newContext()
            .of(CloudbeaverCliConstants.CLI_MODE, true)
            .of(WebSession.class.getName(), session)
            .build());
        return new TestBinding(delegate, Mockito.mock(WebApplication.class)).getServiceProxy(environment);
    }

    @Test
    public void configurationModeAccessIsDeniedByDefault() {
        DBWServiceCore service = createService(false);
        DBWebExceptionAccessDenied exception = Assertions.assertThrows(
            DBWebExceptionAccessDenied.class,
            () -> service.getUserConnections(null, null, null, null)
        );
        Assertions.assertEquals("Action is not available in server configuration mode", exception.getMessage());
        Assertions.assertThrows(
            DBWebExceptionAccessDenied.class,
            () -> service.createConnection(null, null, Map.of())
        );
    }

    @Test
    public void explicitlyAllowedActionIsAvailableInConfigurationMode() {
        DBWServiceCore service = createService(false);
        Assertions.assertDoesNotThrow(() -> service.getServerConfig(null));
    }

    @Test
    public void objectMethodsAreAvailableInConfigurationMode() {
        DBWServiceCore service = createService(false);
        Assertions.assertAll(
            () -> Assertions.assertDoesNotThrow(service::toString),
            () -> Assertions.assertDoesNotThrow(service::hashCode),
            () -> Assertions.assertDoesNotThrow(() -> service.equals(service))
        );
    }

    @Test
    public void initializationCheckIsAppliedToConfigurationModeActions() {
        DBWServiceCore service = createService(true);
        Assertions.assertThrows(
            DBWebExceptionServerNotInitialized.class,
            () -> service.getDriverList(null, null)
        );
    }

    @NotNull
    private static DBWServiceCore createService(boolean initializationMode) {
        DataFetchingEnvironment environment = Mockito.mock(DataFetchingEnvironment.class);
        Mockito.when(environment.getGraphQlContext()).thenReturn(GraphQLContext.newContext().build());

        WebApplication application = Mockito.mock(WebApplication.class);
        Mockito.when(application.isConfigurationMode()).thenReturn(true);
        Mockito.when(application.isInitializationMode()).thenReturn(initializationMode);
        Mockito.when(application.getInitActions()).thenReturn(Map.of());

        return new TestBinding(Mockito.mock(DBWServiceCore.class), application).getServiceProxy(environment);
    }

    private static class TestBinding extends WebServiceBindingBase<DBWServiceCore> {
        private final WebApplication application;

        private TestBinding(@NotNull DBWServiceCore service, @NotNull WebApplication application) {
            super(DBWServiceCore.class, service, null);
            this.application = application;
        }

        @NotNull
        @Override
        protected WebApplication getApplication() {
            return application;
        }

        @NotNull
        private DBWServiceCore getServiceProxy(@NotNull DataFetchingEnvironment environment) {
            return getService(environment);
        }

        @Override
        public void bindWiring(@NotNull DBWBindingContext model) throws DBWebException {
            // No GraphQL wiring is needed to exercise the service proxy.
        }
    }
}
