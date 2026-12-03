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
package io.cloudbeaver.server.websockets;

import io.cloudbeaver.DBWebException;
import io.cloudbeaver.model.session.BaseWebSession;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.websocket.WSTopicSubscribedEvent;
import io.cloudbeaver.websocket.event.client.*;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.websocket.WSConstants;
import org.jkiss.dbeaver.model.websocket.WSUtils;
import org.jkiss.dbeaver.model.websocket.event.WSClientEvent;
import org.jkiss.dbeaver.model.websocket.event.WSEvent;
import org.jkiss.dbeaver.model.websocket.registry.WSClientEventDescriptor;
import org.jkiss.dbeaver.model.websocket.registry.WSEventRegistry;
import org.jkiss.utils.CommonUtils;

import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

public class CBClientEventProcessor {

    private static final Log log = Log.getLog(CBClientEventProcessor.class);

    volatile BaseWebSession webSession;
    @Nullable
    private final Consumer<WSEvent> reply;
    // Zero uses the legacy session filter, positive is a live lease, negative is a released lease.
    private final AtomicLong taskTopicLease = new AtomicLong();

    public CBClientEventProcessor(@NotNull BaseWebSession webSession) {
        this(webSession, null);
    }

    public CBClientEventProcessor(@NotNull BaseWebSession webSession, @Nullable Consumer<WSEvent> reply) {
        this.webSession = webSession;
        this.reply = reply;
    }

    @Nullable
    Boolean getConnectionSubscription(@Nullable String topicId) {
        long lease = taskTopicLease.get();
        return lease != 0 && WSConstants.TOPIC_SESSION_TASK.equals(topicId) ? lease > 0 : null;
    }

    private void updateTaskTopicLease(@NotNull String requestId, boolean subscribe) {
        long revision;
        try {
            revision = Long.parseLong(requestId);
        } catch (NumberFormatException e) {
            return;
        }
        if (revision <= 0) {
            return;
        }

        // Long-poll POSTs can arrive out of order. An old release cannot cancel a newer subscription,
        // and a subscribe that arrives after its own release must not recreate the subscription.
        long lease = taskTopicLease.updateAndGet(previous -> {
            if (revision < Math.abs(previous) || previous == -revision) {
                return previous;
            }
            return subscribe ? revision : -revision;
        });
        if (subscribe && lease == revision && reply != null) {
            reply.accept(new WSTopicSubscribedEvent(WSConstants.TOPIC_SESSION_TASK, requestId));
        }
    }

    void setWebSession(@NotNull BaseWebSession webSession) {
        this.webSession = webSession;
    }

    public void process(@Nullable String message) {
        if (CommonUtils.isEmpty(message)) {
            return;
        }
        WSClientEvent clientEvent;
        try {
            clientEvent =  WSUtils.clientGson.fromJson(message, WSClientEvent.class);
        } catch (Exception e) {
            log.error("Error parsing event: " + e.getMessage(), e);
            webSession.addSessionError(new DBWebException("Invalid event: " + e.getMessage()));
            return;
        }

        // Handle with custom handlers
         WSClientEventDescriptor ced = WSEventRegistry.getInstance().getClientEvent(clientEvent.getId());
        if (ced != null && ced.getHandler() != null) {
            try {
                ced.getHandler().handleEvent(webSession, clientEvent);
            } catch (Exception e) {
                log.error("Error handling event '" + clientEvent.getId() + "'", e);
            }
            return;
        }

        switch (clientEvent.getId()) {
            case WSSubscribeOnTopicClientEvent.ID: {
                var subscribe = (WSSubscribeOnTopicClientEvent) clientEvent;
                var topicId = subscribe.getTopicId();
                var requestId = subscribe.getRequestId();
                if (requestId != null && reply != null && WSConstants.TOPIC_SESSION_TASK.equals(topicId)) {
                    updateTaskTopicLease(requestId, true);
                } else {
                    webSession.getEventsFilter().subscribeOnEventTopic(topicId);
                }
                break;
            }
            case WSUnsubscribeFromTopicClientEvent.ID: {
                var unsubscribe = (WSUnsubscribeFromTopicClientEvent) clientEvent;
                var topicId = unsubscribe.getTopicId();
                var requestId = unsubscribe.getRequestId();
                if (requestId != null && reply != null && WSConstants.TOPIC_SESSION_TASK.equals(topicId)) {
                    updateTaskTopicLease(requestId, false);
                } else {
                    webSession.getEventsFilter().unsubscribeFromEventTopic(topicId);
                }
                break;
            }
            case WSUpdateActiveProjectsClientEvent.ID: {
                var projectEvent = (WSUpdateActiveProjectsClientEvent) clientEvent;
                webSession.getEventsFilter().setSubscribedProjects(projectEvent.getProjectIds());
                break;
            }
            case WSSessionPingClientEvent.ID: {
                if (webSession instanceof WebSession session) {
                    session.updateInfo(true);
                }
                break;
            }
            case WSSessionTaskConfirmationEvent.ID: {
                if (webSession instanceof WebSession session) {
                    var taskConfirmationEvent = (WSSessionTaskConfirmationEvent) clientEvent;
                    session.handleTaskConfirmation(
                        taskConfirmationEvent.getTaskId(),
                        taskConfirmationEvent.isConfirmed(),
                        taskConfirmationEvent.isSkipConfirmations()
                    );
                }
                break;
            }
            case WSSessionTaskWithParametersConfirmationEvent.ID: {
                if (webSession instanceof WebSession session) {
                    var taskParamsConfirmationEvent = (WSSessionTaskWithParametersConfirmationEvent) clientEvent;
                    session.handleTaskConfirmationWithParameters(
                        taskParamsConfirmationEvent.getTaskId(),
                        taskParamsConfirmationEvent.getParameters()
                    );
                }
                break;
            }
            case WSSessionCancelActionClientEvent.ID: {
                if (webSession instanceof WebSession session) {
                    var cancelActionEvent = (WSSessionCancelActionClientEvent) clientEvent;
                    session.handleActionCancelledEvent(cancelActionEvent.getActionId());
                }
                break;
            }
            default:
                var e = new DBWebException("Unknown client event: " + clientEvent.getId());
                log.error(e.getMessage(), e);
                webSession.addSessionError(e);
        }
    }
}
