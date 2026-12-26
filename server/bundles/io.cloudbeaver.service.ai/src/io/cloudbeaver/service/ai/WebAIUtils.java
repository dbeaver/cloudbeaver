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
package io.cloudbeaver.service.ai;

import io.cloudbeaver.DBWebException;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.ai.model.WebAIChatConversation;
import io.cloudbeaver.service.ai.model.WebAIMessage;
import io.cloudbeaver.service.ai.model.WebAIScopeObject;
import io.cloudbeaver.service.ai.model.WebAISendChatMessageInfo;
import io.cloudbeaver.service.ai.model.WebAiChatResponseConsumer;
import io.cloudbeaver.service.ai.model.events.WSAiChatMessageChunkEvent;
import io.cloudbeaver.service.ai.model.events.WSAiChatMessageEvent;
import io.cloudbeaver.utils.ServletAppUtils;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.Status;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.DBPDataSourceContainer;
import org.jkiss.dbeaver.model.DBUtils;
import org.jkiss.dbeaver.model.ai.*;
import org.jkiss.dbeaver.model.ai.qm.AIChatStorage;
import org.jkiss.dbeaver.model.ai.quota.UserTokenQuotaService;
import org.jkiss.dbeaver.model.ai.registry.AIAssistantRegistry;
import org.jkiss.dbeaver.model.ai.registry.AISettingsManager;
import org.jkiss.dbeaver.model.navigator.DBNDatabaseFolder;
import org.jkiss.dbeaver.model.navigator.DBNDatabaseItem;
import org.jkiss.dbeaver.model.navigator.DBNDatabaseNode;
import org.jkiss.dbeaver.model.navigator.DBNDataSource;
import org.jkiss.dbeaver.model.navigator.DBNNode;
import org.jkiss.dbeaver.model.runtime.AbstractJob;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.runtime.UnfilteredMetadataMonitor;
import org.jkiss.dbeaver.model.struct.DBSObject;
import org.jkiss.dbeaver.registry.DataSourceNavigatorSettings;
import org.jkiss.utils.CommonUtils;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CompletableFuture;

public class WebAIUtils {
    private static final Log log = Log.getLog(WebAIUtils.class);
    private static final String AI_WAITING_ATTR = "ai.waiting.";
    private static final String AI_RESPONSE_ATTR = "ai.response.";
    public static final String AI_CHAT_ATTR = "ai_chat";
    public static final String AI_CHAT_USER_ATTR = "ai_chat_user";

    @NotNull
    public static AIScopeNavigator getScopeNavigator(
        @NotNull WebSession session,
        @NotNull DBPDataSourceContainer connection
    ) throws DBWebException {
        if (connection.getDataSource() == null) {
            throw new DBWebException("Database metadata is unavailable");
        }
        var workspace = session.getWorkspace();
        var project = connection.getProject();
        if (workspace.getProjectById(project.getId()) != project) {
            throw new DBWebException("AI scope project is unavailable");
        }
        return session.getAttribute(
            AIScopeNavigator.class.getName(),
            key -> {
                var settings = new DataSourceNavigatorSettings(connection.getNavigatorSettings());
                settings.setShowOnlyEntities(true);
                settings.setHideFolders(true);
                return new AIScopeNavigator(workspace, settings);
            },
            AIScopeNavigator::dispose
        );
    }

    @NotNull
    public static List<WebAIScopeObject> getScopePage(
        @NotNull List<WebAIScopeObject> objects,
        @Nullable Integer offset,
        @Nullable Integer limit
    ) throws DBWebException {
        if ((offset != null && offset < 0) || (limit != null && limit < 0)) {
            throw new DBWebException("AI scope offset and limit must be non-negative");
        }
        return objects.stream()
            .sorted(Comparator.comparing(WebAIScopeObject::name, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(WebAIScopeObject::id))
            .skip(offset == null ? 0 : offset)
            .limit(limit == null ? objects.size() : limit)
            .toList();
    }

    @NotNull
    public static List<String> convertObjectIdsToNodePaths(
        @NotNull WebSession session,
        @NotNull DBPDataSourceContainer connection,
        @NotNull String[] objectIds
    ) throws DBWebException {
        return resolveScopeObjects(session, connection, objectIds).stream().map(WebAIScopeObject::id).toList();
    }

    @NotNull
    public static List<WebAIScopeObject> resolveScopeObjects(
        @NotNull WebSession session,
        @NotNull DBPDataSourceContainer connection,
        @NotNull String[] objectIds
    ) throws DBWebException {
        try {
            return getScopeNavigator(session, connection).withConnection(connection, null, root -> {
                var monitor = new UnfilteredMetadataMonitor(session.getProgressMonitor());
                List<WebAIScopeObject> objects = new ArrayList<>(objectIds.length);
                for (String id : objectIds) {
                    if (id == null || !id.startsWith(connection.getId() + "/")) {
                        throw new DBWebException("Invalid AI scope connection");
                    }
                    DBSObject object = DBUtils.findObjectById(monitor, connection.getProject(), id);
                    var type = getScopeType(connection, object);
                    if (type == null) {
                        throw new DBWebException("Cannot restore saved AI scope object: " + id);
                    }
                    DBNDatabaseNode node = root.getModel().getNodeByObject(monitor, object, false);
                    if (node == null && !monitor.isCanceled()) {
                        // Explorer can replace driver objects while the isolated AI tree still holds their old instances.
                        root.cleanupNode();
                        node = root.getModel().getNodeByObject(monitor, object, false);
                    }
                    if (node == null) {
                        throw new DBWebException("Cannot resolve AI scope object: " + id);
                    }
                    objects.add(new WebAIScopeObject(node.getNodeUri(), object, type));
                }
                return objects;
            });
        } catch (DBException e) {
            throw new DBWebException("Error restoring AI scope", e);
        }
    }

    @NotNull
    public static String[] convertNodePathsToObjectIds(
        @NotNull WebSession session,
        @NotNull DBPDataSourceContainer connection,
        @NotNull String[] paths,
        boolean chat
    ) throws DBWebException {
        if (paths.length == 0) {
            return new String[0];
        }
        try {
            return getScopeNavigator(session, connection).withConnection(connection, null, root -> {
                var monitor = new UnfilteredMetadataMonitor(session.getProgressMonitor());
                var settings = chat ? new AIContextSettingsDataSource(connection) : null;
                String[] ids = new String[paths.length];
                for (int i = 0; i < paths.length; i++) {
                    DBNDatabaseNode node = resolveScopeNode(monitor, root, paths[i]);
                    if (!(node instanceof DBNDatabaseItem item)) {
                        throw new DBWebException("AI scope folders cannot be selected");
                    }
                    ids[i] = DBUtils.getObjectFullId(item.getObject());
                    if (settings != null && !isScopeObjectAllowed(settings, ids[i], false)) {
                        throw new DBWebException("Object is outside the connection AI scope");
                    }
                }
                return ids;
            });
        } catch (DBException e) {
            throw new DBWebException("Error resolving AI scope", e);
        }
    }

    @NotNull
    public static DBNDatabaseNode resolveScopeNode(
        @NotNull DBRProgressMonitor monitor,
        @NotNull DBNDataSource root,
        @Nullable String path
    ) throws DBException {
        if (path == null || !path.startsWith(root.getNodeUri() + "/")) {
            throw new DBWebException("Invalid AI scope connection");
        }
        DBPDataSourceContainer connection = root.getDataSourceContainer();
        DBNNode node = root.getModel().getNodeByPath(monitor, connection.getProject(), path);
        if (node instanceof DBNDatabaseFolder folder && folder.getDataSourceContainer() == connection &&
            AIScopeNavigator.isScopeFolder(folder)) {
            return folder;
        }
        if (node instanceof DBNDatabaseItem item && getScopeType(connection, item.getObject()) != null) {
            return item;
        }
        throw new DBWebException("Invalid database object path: " + path);
    }

    @Nullable
    private static AIScopeNavigator.Type getScopeType(@NotNull DBPDataSourceContainer connection, @Nullable DBSObject object) {
        return object != null && DBUtils.getContainer(object) == connection ? AIScopeNavigator.getType(object) : null;
    }

    public static boolean isScopeObjectAllowed(
        @NotNull AIContextSettingsDataSource settings,
        @NotNull String id,
        boolean includeParents
    ) {
        if (settings.getScope() != AIDatabaseScope.CUSTOM) {
            return true;
        }
        String[] allowed = settings.getCustomObjectIds();
        if (allowed == null) {
            return false;
        }
        for (String parent : allowed) {
            if (parent == null || parent.isEmpty()) {
                continue;
            }
            if (id.equals(parent) || id.startsWith(parent + "/") || (includeParents && parent.startsWith(id + "/"))) {
                return true;
            }
        }
        return false;
    }

    @Nullable
    public static AIChatSession findAiChatSession(@NotNull WebSession webSession) {
        return webSession.getAttribute(AI_CHAT_ATTR);
    }

    @Nullable
    public static AIContextSettingsChatConversation getConversationSettings(
        @NotNull AIChatSession chatSession,
        @NotNull AIChatConversation conversation
    ) {
        DBPDataSourceContainer container = conversation.getDataSource();
        if (container == null) {
            return null;
        }
        AIContextSettingsChatConversation chatContextSettings = conversation.getCustomSettings();
        if (chatContextSettings == null) {
            chatContextSettings = new AIContextSettingsChatConversation(chatSession, conversation);
            conversation.setCustomSettings(chatContextSettings);
        }
        chatContextSettings.loadDataSourceDefaults();
        chatSession.updateScopeSettingsIfNeeded(chatContextSettings, container);
        return chatContextSettings;
    }

    @NotNull
    public static CompletableFuture<AIChatConversation> scheduleConversationSubmission(
        @NotNull WebSession webSession,
        @NotNull AIChatSession aiChatSession,
        @NotNull AIChatConversation conversation,
        @Nullable AIConfirmation confirmation,
        @NotNull String jobName
    ) {
        CompletableFuture<AIChatConversation> result = new CompletableFuture<>();
        WebAiChatResponseConsumer subscriber;
        synchronized (conversation) {
            if (conversation.getState() == AIChatConversation.State.CANCELED) {
                result.cancel(false);
                return result;
            }
            subscriber = new WebAiChatResponseConsumer(conversation, webSession, aiChatSession);
            webSession.setAttribute(getResponseAttr(conversation), subscriber);
        }
        AbstractJob job = new AbstractJob(jobName) {
            @NotNull
            @Override
            protected IStatus run(@NotNull DBRProgressMonitor monitor) {
                try {
                    synchronized (conversation) {
                        if (monitor.isCanceled() || webSession.getAttribute(getResponseAttr(conversation)) != subscriber) {
                            result.cancel(false);
                            return Status.CANCEL_STATUS;
                        }
                    }
                    AIConfigurationProfile selectedProfile = conversation.getProfile();
                    if (selectedProfile == null) {
                        selectedProfile = AISettingsManager.getStaticSettings().getDefaultConfiguration();
                    }
                    AIConfigurationProfile effectiveProfile = WebAIProfileUtils.getEffectiveProfile(
                        webSession,
                        selectedProfile
                    );
                    if (!effectiveProfile.getConfiguration().isValidConfiguration()) {
                        throw new DBWebException("Invalid AI configuration");
                    }
                    conversation.setProfile(effectiveProfile);
                    aiChatSession.processAICompletion(
                        monitor,
                        conversation,
                        subscriber,
                        WebAIUtils.getConversationSettings(aiChatSession, conversation),
                        confirmation
                    ).whenComplete((submittedConversation, error) -> {
                        if (error != null) {
                            result.completeExceptionally(error);
                        } else {
                            result.complete(submittedConversation);
                        }
                    });
                } catch (DBException e) {
                    if (monitor.isCanceled()) {
                        log.debug("AI completion cancelled", e);
                    } else {
                        log.error("Error processing AI completion", e);
                        subscriber.error(e);
                        subscriber.complete(List.of(), true, false);
                    }
                    result.completeExceptionally(e);
                } finally {
                    // Only clear the flag if it still points to this job
                    if (webSession.getAttribute(getWaitingAttr(conversation)) == this) {
                        webSession.removeAttribute(getWaitingAttr(conversation));
                    }
                }
                return Status.OK_STATUS;
            }
        };
        webSession.setAttribute(getWaitingAttr(conversation), job);
        job.schedule();
        return result;
    }

    @NotNull
    public static String getWaitingAttr(@NotNull AIChatConversation conversation) {
        return AI_WAITING_ATTR + conversation.getId();
    }

    @NotNull
    public static String getResponseAttr(@NotNull AIChatConversation conversation) {
        return AI_RESPONSE_ATTR + conversation.getId();
    }

    @NotNull
    public static AIChatSession getAiChatSession(@NotNull WebSession webSession) throws DBWebException {
        validateAiPluginEnabled();
        String aiChatSessionUser = webSession.getAttribute(AI_CHAT_USER_ATTR);
        boolean sameUser = webSession.isAuthorizedInSecurityManager() &&
            CommonUtils.equalObjects(webSession.getUserId(), aiChatSessionUser);
        if (sameUser || webSession.getUserId() == null) {
            AIChatSession aiChatSession = webSession.getAttribute(AI_CHAT_ATTR);
            if (aiChatSession != null) {
                return aiChatSession;
            }
        }
        return createChatSession(webSession);
    }

    @NotNull
    public static AIChatSession createChatSession(@NotNull WebSession webSession) {
        AIAssistant assistant = AIAssistantRegistry.getInstance().getAssistant(webSession.getWorkspace());
        AIChatStorage qmChatStorage = assistant.createChatStorage();

        AIChatSession aiChatSession = new AIChatSession(
            webSession.getWorkspace(),
            dataSourceContainer -> DBUtils.getDefaultContext(dataSourceContainer, false),
            qmChatStorage,
            assistant.getChatSessionProvider(),
            new UserTokenQuotaService(Clock.systemUTC(), qmChatStorage)
        );
        aiChatSession.addListener(new AIChatListener() {
            @Override
            public void messageAdded(@NotNull AIChatConversation conversation, @NotNull AIChatMessage message) {
                if (message.message().getConfirmation() instanceof AIFunctionCallConfirmation fcc) {
                    for (AIFunctionCall fc : fcc.getFunctionCalls()) {
                        // functions are not resolved at the current step, we need to resolve them first
                        // otherwise no information about a function will be sent
                        AIFunctionDescriptor function = fc.getOrResolveFunction(aiChatSession.getAssistant().getToolboxManager());
                        if (function == null) {
                            log.warn("Function is not found for function call " + fc.getFunctionName());
                        }
                    }
                    WebAIMessage confirmationMessage = new WebAIMessage(message, conversation);
                    WSAiChatMessageEvent event = new WSAiChatMessageEvent(confirmationMessage);
                    webSession.addSessionEvent(event);
                }
            }

            @Override
            public void conversationCanceled(@NotNull AIChatConversation conversation) {
                if (webSession.getAttribute(getResponseAttr(conversation)) instanceof WebAiChatResponseConsumer subscriber) {
                    subscriber.complete(List.of(), true, true);
                    return;
                }
                webSession.addSessionEvent(new WSAiChatMessageChunkEvent(
                    conversation.getId(),
                    conversation.getNextMessageId(),
                    null,
                    true
                ));
            }
        });
        webSession.setAttribute(AI_CHAT_ATTR, aiChatSession);
        if (webSession.getUser() != null) {
            String userId = webSession.getUserId();
            webSession.setAttribute(AI_CHAT_USER_ATTR, userId);
        }
        return aiChatSession;
    }

    @NotNull
    public static AIChatConversation getAiChatConversation(
        @NotNull WebSession webSession,
        @NotNull String conversationId
    ) throws DBWebException {
        try {
            AIChatSession aiChatSession = getAiChatSession(webSession);
            AIChatConversation conversation = aiChatSession.getConversation(conversationId);
            if (conversation == null) {
                throw new DBWebException("Invalid chat conversation ID " + conversationId);
            }
            return conversation;
        } catch (DBException e) {
            throw new DBWebException(e.getMessage(), e);
        }
    }

    @NotNull
    public static WebAISendChatMessageInfo submitPrompt(
        @NotNull WebSession webSession,
        @NotNull AIChatSession aiChatSession,
        @NotNull AIChatConversation conversation,
        @NotNull AIMessage message
    ) throws DBException {
        if (!isMetaTransferConfirmed(conversation)) {
            throw new DBWebException("AI services restricted for '%s'. Please contact your administrator if you need it.".formatted(
                conversation.getDataSource()));
        }
        AIConfigurationProfile selectedProfile = conversation.getProfile();
        if (selectedProfile == null) {
            selectedProfile = AISettingsManager.getStaticSettings().getDefaultConfiguration();
        }
        AIConfigurationProfile effectiveProfile = WebAIProfileUtils.getEffectiveProfile(webSession, selectedProfile);
        if (!effectiveProfile.getConfiguration().isValidConfiguration()) {
            throw new DBWebException("Invalid AI configuration");
        }
        conversation.setProfile(effectiveProfile);
        AIChatMessage promptMessage;
        AIChatMessage result;
        synchronized (conversation) {
            String caption = conversation.getCaption();
            promptMessage = conversation.addMessage(message);
            webSession.addSessionEvent(new WSAiChatMessageEvent(new WebAIMessage(promptMessage, conversation)));
            aiChatSession.notifyMessageAdd(conversation, promptMessage);
            if (!CommonUtils.equalObjects(caption, conversation.getCaption())) {
                aiChatSession.notifyConversationRenamed(conversation, conversation.getCaption());
            }
            if (webSession.getAttribute(WebAIUtils.getWaitingAttr(conversation)) != null) {
                throw new DBWebException("Conversation is already waiting for response");
            }
            result = new AIChatMessage(conversation.getNextMessageId(), AIMessage.assistantMessage("", null));
            conversation.startConversation();
            WebAIUtils.scheduleConversationSubmission(webSession, aiChatSession, conversation, null, "AI completion");
        }
        return new WebAISendChatMessageInfo(
            new WebAIChatConversation(webSession, conversation),
            new WebAIMessage(promptMessage, conversation),
            new WebAIMessage(result, conversation)
        );
    }

    private static boolean isMetaTransferConfirmed(@NotNull AIChatConversation conversation) {
        DBPDataSourceContainer dataSourceContainer = conversation.getDataSource();
        if (dataSourceContainer == null) {
            return true;
        }
        AIContextSettingsDataSource dsSettings = new AIContextSettingsDataSource(dataSourceContainer);
        return dsSettings.isMetaTransferConfirmed();
    }


    public static void validateAiPluginEnabled() throws DBWebException {
        var isAiEnabled = ServletAppUtils.getServletApplication().getAppConfiguration()
            .isFeatureEnabled(WebAIFeatureProvider.AI_FEATURE_ID);
        if (!isAiEnabled) {
            throw new DBWebException("AI feature is disabled");
        }
    }
}
