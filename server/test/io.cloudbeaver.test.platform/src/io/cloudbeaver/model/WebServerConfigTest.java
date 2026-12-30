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

import io.cloudbeaver.server.WebApplication;
import org.jkiss.dbeaver.utils.GeneralUtils;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.osgi.framework.Version;

public class WebServerConfigTest {
    @Test
    public void serverAndProductVersionsIncludeInstalledPatchBeforeBuildQualifier() {
        var config = new WebServerConfig(Mockito.mock(WebApplication.class));
        try (var product = Mockito.mockStatic(GeneralUtils.class, Mockito.withSettings().mockMaker("mock-maker-inline"))) {
            product.when(GeneralUtils::getProductVersion).thenReturn(new Version("26.3.0.202612220925"));
            Assertions.assertEquals("26.3.0.202612220925", config.getVersion());
            Assertions.assertEquals("26.3.0.202612220925", config.getProductInfo().getVersion());

            product.when(GeneralUtils::getProductPatchNumber).thenReturn(1);
            Assertions.assertEquals("26.3.0.1.202612220925", config.getVersion());
            Assertions.assertEquals("26.3.0.1.202612220925", config.getProductInfo().getVersion());

            product.when(GeneralUtils::getProductVersion).thenReturn(new Version("26.3.0"));
            Assertions.assertEquals("26.3.0.1", config.getVersion());
            Assertions.assertEquals("26.3.0.1", config.getProductInfo().getVersion());
        }
    }
}
