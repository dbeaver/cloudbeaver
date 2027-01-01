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
package io.cloudbeaver.service.ai.model;

import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.model.DBUtils;
import org.jkiss.dbeaver.model.ai.AIScopeNavigator.Type;
import org.jkiss.dbeaver.model.struct.DBSEntity;
import org.jkiss.dbeaver.model.struct.DBSObject;
import org.jkiss.dbeaver.model.struct.rdb.DBSSchema;

public record WebAIScopeObject(
    @NotNull String id,
    @NotNull String name,
    @NotNull String fullName,
    @Nullable String description,
    @NotNull Type type,
    boolean system
) {
    public WebAIScopeObject(@NotNull String id, @NotNull DBSObject object, @NotNull Type type) {
        this(id, object.getName(), getFullName(object), object.getDescription(), type, isSystemObject(object));
    }

    @NotNull
    private static String getFullName(@NotNull DBSObject object) {
        if (object instanceof DBSEntity && object.getParentObject() instanceof DBSSchema schema) {
            return DBUtils.getSimpleQualifiedName(schema.getName(), object.getName());
        }
        return object.getName();
    }

    private static boolean isSystemObject(@NotNull DBSObject object) {
        for (DBSObject current = object; current != null; current = current.getParentObject()) {
            if (DBUtils.isSystemObject(current)) {
                return true;
            }
        }
        return false;
    }
}
