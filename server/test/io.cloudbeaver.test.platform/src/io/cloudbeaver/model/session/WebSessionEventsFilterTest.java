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
package io.cloudbeaver.model.session;

import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.websocket.event.task.WSSessionTaskInfoEvent;
import org.jkiss.dbeaver.model.websocket.WSConstants;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WebSessionEventsFilterTest {
    @Test
    void taskCompletionPassesBetweenTaskSubscriptions() {
        var filter = new WebSessionEventsFilter(Mockito.mock(BaseWebSession.class));
        filter.subscribeOnEventTopic(WSConstants.TOPIC_SESSION);
        filter.subscribeOnEventTopic(WSConstants.TOPIC_SESSION_TASK);
        filter.unsubscribeFromEventTopic(WSConstants.TOPIC_SESSION_TASK);

        assertFalse(filter.isEventAllowed(new WSSessionTaskInfoEvent("2", null, true)));
        assertTrue(filter.isEventAllowed(new WSSessionTaskInfoEvent("2", DBWConstants.TASK_STATUS_FINISHED, false)));
        assertTrue(filter.isEventAllowed(new WSSessionTaskInfoEvent("2", null, false)));
    }
}
