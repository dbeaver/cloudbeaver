/*
 * CloudBeaver - Cloud Database Manager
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

import io.cloudbeaver.model.WebDatabaseDriverInfo;
import io.cloudbeaver.model.WebNetworkHandlerDescriptor;
import io.cloudbeaver.model.WebPropertyInfo;
import io.cloudbeaver.model.session.WebSession;
import org.eclipse.core.runtime.RegistryFactory;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.impl.PropertyDescriptor;
import org.jkiss.dbeaver.registry.DataSourceProviderRegistry;
import org.jkiss.dbeaver.registry.network.NetworkHandlerRegistry;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.Arrays;

class ConnectionMetadataLocalizationTest {
    @Test
    void sslPropertiesUseSessionLocale() {
        requireMultilingualRegistry();
        var descriptor = NetworkHandlerRegistry.getInstance().getDescriptor("postgre_ssl");
        Assertions.assertNotNull(descriptor);
        var english = new WebNetworkHandlerDescriptor(session("en"), descriptor);
        var russian = new WebNetworkHandlerDescriptor(session("ru"), descriptor);
        var portuguese = new WebNetworkHandlerDescriptor(session("pt_BR"), descriptor);
        var vietnamese = new WebNetworkHandlerDescriptor(session("vi"), descriptor);

        Assertions.assertEquals("SSL", english.getLabel());
        Assertions.assertEquals("Secure socket layer", english.getDescription());
        Assertions.assertEquals("Защищённое соединение SSL", russian.getDescription());
        assertMetadata(property(english.getProperties(), "ssl.ca.cert.value"),
            "CA Certificate", "Choose CA certificate file", "SSL Settings");
        assertMetadata(property(russian.getProperties(), "ssl.ca.cert.value"),
            "Корневой сертификат", "Выбрать файл корневого сертификата", "Настройки SSL");
        assertMetadata(property(portuguese.getProperties(), "ssl.ca.cert.value"),
            "Certificado CA", "Selecione o arquivo de certificado CA", "Configurações de SSL");
        assertMetadata(property(vietnamese.getProperties(), "ssl.ca.cert.value"),
            "Chứng chỉ CA", "Chọn tệp chứng chỉ CA", "Thiết lập SSL");
        Assertions.assertFalse(Arrays.stream(russian.getProperties()).anyMatch(p -> p.getId().equals("ssl.ca.cert")));
    }

    @Test
    void sslHandlersShareCommonMetadataButKeepDriverSpecificText() {
        requireMultilingualRegistry();
        var registry = NetworkHandlerRegistry.getInstance();
        var postgres = registry.getDescriptor("postgre_ssl");
        var mysql = registry.getDescriptor("mysql_ssl");
        Assertions.assertNotNull(postgres);
        Assertions.assertNotNull(mysql);
        for (var locale : new String[]{"en", "ru"}) {
            var session = session(locale);
            var postgresHandler = new WebNetworkHandlerDescriptor(session, postgres);
            var mysqlHandler = new WebNetworkHandlerDescriptor(session, mysql);
            var certificate = property(postgresHandler.getProperties(), "ssl.ca.cert.value");
            assertMetadata(property(mysqlHandler.getProperties(), "ssl.ca.cert.value"),
                certificate.getDisplayName(), certificate.getDescription(), certificate.getCategory());
            Assertions.assertEquals("SSL", mysqlHandler.getLabel());
        }
        var russian = new WebNetworkHandlerDescriptor(session("ru"), postgres);
        Assertions.assertEquals("Согласование SSL", property(russian.getProperties(), "sslNegotiation").getDisplayName());
    }

    @Test
    void connectionPropertiesUseSessionLocale() {
        requireMultilingualRegistry();
        var registry = DataSourceProviderRegistry.getInstance();
        var postgres = registry.findDriver("postgresql:postgres-jdbc");
        Assertions.assertNotNull(postgres);

        var russian = new WebDatabaseDriverInfo(session("ru"), postgres);
        assertMetadata(property(russian.getProviderProperties(), "@dbeaver-show-non-default-db@"),
            "Показывать все базы данных",
            "Показывать все базы данных на сервере. В противном случае показывать только текущую базу данных.",
            "Список баз данных");
        var unsupported = new WebDatabaseDriverInfo(session("und"), postgres);
        assertMetadata(property(unsupported.getProviderProperties(), "@dbeaver-show-non-default-db@"),
            "Show all databases",
            "Show all databases on server. Otherwise show current database only.",
            "Database list");
    }

    @Test
    void programmaticPropertiesKeepTheirMetadata() {
        var property = new PropertyDescriptor("Driver", "property", "Property", "Description", false, String.class, null, null);
        assertMetadata(new WebPropertyInfo(session("ru"), property), "Property", "Description", "Driver");
    }

    private static void requireMultilingualRegistry() {
        Assumptions.assumeTrue(RegistryFactory.getRegistry().isMultiLanguage(),
            "Requires an Equinox registry started with eclipse.registry.MultiLanguage=true");
    }

    @NotNull
    private static WebSession session(@NotNull String locale) {
        WebSession session = Mockito.mock(WebSession.class);
        Mockito.when(session.getLocale()).thenReturn(locale);
        return session;
    }

    @NotNull
    private static WebPropertyInfo property(WebPropertyInfo[] properties, String id) {
        return Arrays.stream(properties).filter(property -> id.equals(property.getId())).findFirst().orElseThrow();
    }

    private static void assertMetadata(WebPropertyInfo property, String name, String description, String category) {
        Assertions.assertEquals(name, property.getDisplayName());
        Assertions.assertEquals(description, property.getDescription());
        Assertions.assertEquals(category, property.getCategory());
    }
}
