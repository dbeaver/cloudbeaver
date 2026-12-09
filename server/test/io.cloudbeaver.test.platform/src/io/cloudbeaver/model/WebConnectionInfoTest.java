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
package io.cloudbeaver.model;

import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.utils.WebDataSourceUtils;
import org.eclipse.core.runtime.IAdaptable;
import org.jkiss.dbeaver.model.DBPDataSource;
import org.jkiss.dbeaver.model.DBPDataSourceContainer;
import org.jkiss.dbeaver.model.access.DBAUserPasswordManager;
import org.jkiss.dbeaver.model.connection.DBPConnectionConfiguration;
import org.jkiss.dbeaver.model.connection.DBPDriver;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.Arrays;
import java.util.Map;

public class WebConnectionInfoTest {
    @Test
    public void idleConnectionSettingsRoundTripThroughExpertSettings() {
        DBPConnectionConfiguration configuration = new DBPConnectionConfiguration();
        configuration.setCloseIdleConnection(true);
        configuration.setCloseIdleInterval(600);
        DBPDataSourceContainer container = Mockito.mock(DBPDataSourceContainer.class);
        Mockito.when(container.getConnectionConfiguration()).thenReturn(configuration);
        DBPDriver driver = Mockito.mock(DBPDriver.class);
        WebConnectionInfo connection = new WebConnectionInfo(Mockito.mock(WebSession.class), container);
        Map<String, Object> expertSettings = connection.getExpertSettingsValues();
        var copy = new DBPConnectionConfiguration();
        copy.setCloseIdleConnection(false);
        WebDataSourceUtils.setConnectionConfiguration(driver, copy, new WebConnectionConfig(Map.of(
            "expertSettingsValues", Map.of(
                "closeIdleConnection", expertSettings.get("closeIdleConnection"),
                "closeIdle", expertSettings.get("closeIdle")
            )
        )));
        Assertions.assertTrue(copy.isCloseIdleConnection());
        Assertions.assertEquals(600, copy.getCloseIdleInterval());

        WebDataSourceUtils.setConnectionConfiguration(driver, copy, new WebConnectionConfig(Map.of(
            "expertSettingsValues", Map.of("keepAliveInterval", 30)
        )));
        Assertions.assertTrue(copy.isCloseIdleConnection());
        Assertions.assertEquals(600, copy.getCloseIdleInterval());

        WebDataSourceUtils.setConnectionConfiguration(driver, copy, new WebConnectionConfig(Map.of(
            "expertSettingsValues", Map.of("closeIdleConnection", false, "closeIdle", "0")
        )));
        Assertions.assertFalse(copy.isCloseIdleConnection());
        Assertions.assertEquals(0, copy.getCloseIdleInterval());
    }

    @Test
    public void flatFeatureFollowsDriverProvider() {
        DBPDriver driver = Mockito.mock(DBPDriver.class);
        DBPDataSourceContainer container = Mockito.mock(DBPDataSourceContainer.class);
        Mockito.when(container.getDriver()).thenReturn(driver);
        WebConnectionInfo connection = new WebConnectionInfo(Mockito.mock(WebSession.class), container);

        Mockito.when(driver.getProviderId()).thenReturn("jdbc-files-ee");
        Assertions.assertTrue(Arrays.asList(connection.getFeatures()).contains("flat"));

        Mockito.when(driver.getProviderId()).thenReturn("postgresql");
        Assertions.assertFalse(Arrays.asList(connection.getFeatures()).contains("flat"));
    }

    @Test
    public void passwordChangeFeatureFollowsConnectedDataSourceSupport() {
        DBPDriver driver = Mockito.mock(DBPDriver.class);
        DBPDataSourceContainer container = Mockito.mock(DBPDataSourceContainer.class);
        Mockito.when(container.getDriver()).thenReturn(driver);
        WebConnectionInfo connection = new WebConnectionInfo(Mockito.mock(WebSession.class), container);
        Mockito.when(container.isConnected()).thenReturn(true);

        Assertions.assertFalse(Arrays.asList(connection.getFeatures()).contains("userPasswordChange"));

        Mockito.when(container.getDataSource()).thenReturn(Mockito.mock(DBPDataSource.class));
        Assertions.assertFalse(Arrays.asList(connection.getFeatures()).contains("userPasswordChange"));

        AdaptableDataSource dataSource = Mockito.mock(AdaptableDataSource.class);
        Mockito.when(container.getDataSource()).thenReturn(dataSource);
        Assertions.assertFalse(Arrays.asList(connection.getFeatures()).contains("userPasswordChange"));

        Mockito.when(dataSource.getAdapter(DBAUserPasswordManager.class))
            .thenReturn(Mockito.mock(DBAUserPasswordManager.class));
        Assertions.assertTrue(Arrays.asList(connection.getFeatures()).contains("userPasswordChange"));

        Mockito.when(container.isConnected()).thenReturn(false);
        Assertions.assertFalse(Arrays.asList(connection.getFeatures()).contains("userPasswordChange"));
    }

    public interface AdaptableDataSource extends DBPDataSource, IAdaptable {
    }
}
