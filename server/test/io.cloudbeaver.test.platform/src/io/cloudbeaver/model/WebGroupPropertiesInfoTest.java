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
import org.eclipse.core.runtime.IConfigurationElement;
import org.jkiss.dbeaver.model.impl.PropertyDescriptor;
import org.jkiss.dbeaver.model.impl.PropertyGroupDescriptor;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;

public class WebGroupPropertiesInfoTest {
    @Test
    public void groupIdIsIndependentOfLocalizedCategory() {
        WebSession session = Mockito.mock(WebSession.class);
        IConfigurationElement parent = Mockito.mock(IConfigurationElement.class, Mockito.RETURNS_DEEP_STUBS);
        Mockito.when(parent.getAttribute("id")).thenReturn("editor");
        IConfigurationElement config = Mockito.mock(IConfigurationElement.class, Mockito.RETURNS_DEEP_STUBS);
        Mockito.when(config.getAttribute("id")).thenReturn("data");
        var group = new PropertyGroupDescriptor<PropertyDescriptor>(config);
        group.setParentGroup(new PropertyGroupDescriptor<>(parent));
        PropertyDescriptor setting = Mockito.mock(PropertyDescriptor.class);
        Mockito.when(setting.getLocalizedCategory("en")).thenReturn("Data Editor");
        Mockito.when(setting.getLocalizedCategory("ru")).thenReturn("Редактор данных");
        group.addProperty(setting);

        var info = new WebGroupPropertiesInfo<>(session, List.of(group));
        var property = info.getSettings().getFirst();
        Assertions.assertEquals("editor/data", property.getGroupId());
        Mockito.when(session.getLocale()).thenReturn("en");
        Assertions.assertEquals("Data Editor", property.getCategory());
        Mockito.when(session.getLocale()).thenReturn("ru");
        Assertions.assertEquals("Редактор данных", property.getCategory());
        Assertions.assertEquals(info.getGroups().getFirst().getId(), property.getGroupId());
        Assertions.assertNull(new WebPropertyInfo(session, setting).getGroupId());
    }
}
