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
package io.cloudbeaver.websocket.event.client;

import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.model.websocket.event.WSClientEvent;

/**
 * Unsubscribe from event topic
 */
public class WSUnsubscribeFromTopicClientEvent extends WSClientEvent {
    public static final String ID = "cb_client_topic_unsubscribe";

    @Nullable
    private final String requestId;

    public WSUnsubscribeFromTopicClientEvent(@NotNull String topicId) {
        this(topicId, null);
    }

    public WSUnsubscribeFromTopicClientEvent(@NotNull String topicId, @Nullable String requestId) {
        super(ID, topicId);
        this.requestId = requestId;
    }

    @Nullable
    public String getRequestId() {
        return requestId;
    }
}
