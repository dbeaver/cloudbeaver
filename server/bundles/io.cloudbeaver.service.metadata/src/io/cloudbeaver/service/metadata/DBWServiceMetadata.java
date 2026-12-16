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
package io.cloudbeaver.service.metadata;

import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.WebAction;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.DBWService;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;

import java.util.Map;

/**
 * Web service API
 */
public interface DBWServiceMetadata extends DBWService {

    @NotNull
    @WebAction(requirePermissions = DBWConstants.PERMISSION_READ_CONNECTION_METADATA)
    String getNodeDDL(
        @NotNull WebSession webSession,
        @NotNull String nodePath,
        @Nullable Map<String, Object> options
    ) throws DBWebException;

    @NotNull
    @WebAction(requirePermissions = DBWConstants.PERMISSION_READ_CONNECTION_METADATA)
    String getNodeExtendedDDL(@NotNull WebSession webSession, @NotNull String nodePath) throws DBWebException;

}
