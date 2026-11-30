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
package io.cloudbeaver.websocket;

import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.websocket.event.WSAbstractEvent;

public final class WSTopicSubscribedEvent extends WSAbstractEvent {
    public static final String ID = "cb_topic_subscribed";

    @NotNull
    private final String requestId;

    public WSTopicSubscribedEvent(@NotNull String topicId, @NotNull String requestId) {
        super(ID, topicId);
        this.requestId = requestId;
    }

    @NotNull
    public String getRequestId() {
        return requestId;
    }
}
