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
package io.cloudbeaver.service.sql;

import io.cloudbeaver.utils.WebEventUtils;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.websocket.event.WSProjectResourceEvent;

import java.util.Collection;
import java.util.List;

public final class WSNavigatorMetadataChangedEvent extends WSProjectResourceEvent {
    public static final String ID = "cb_navigator_metadata_changed";
    static final String TOPIC = "cb_navigator_metadata";

    private final List<String> nodePaths;

    WSNavigatorMetadataChangedEvent(@NotNull WebSQLContextInfo context, @NotNull Collection<String> nodePaths) {
        super(ID, TOPIC, WebEventUtils.getSmSessionId(context.getWebSession()), context.getWebSession().getUserId(),
            context.getProjectId());
        this.nodePaths = List.copyOf(nodePaths);
    }

    @NotNull
    public List<String> getNodePaths() {
        return nodePaths;
    }
}
