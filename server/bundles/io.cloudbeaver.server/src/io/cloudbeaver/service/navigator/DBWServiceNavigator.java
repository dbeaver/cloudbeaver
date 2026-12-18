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
package io.cloudbeaver.service.navigator;

import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.WebAction;
import io.cloudbeaver.model.WebConnectionInfo;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.DBWService;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;

import java.util.List;

/**
 * Web service API
 */
public interface DBWServiceNavigator extends DBWService {

    @WebAction
    List<WebNavigatorNodeInfo> getNavigatorNodeChildren(
        @NotNull WebSession session,
        @NotNull String parentPath,
        @Nullable Integer offset,
        @Nullable Integer limit,
        @Nullable Boolean onlyFolders) throws DBWebException;

    @WebAction
    List<WebNavigatorNodeInfo> getNavigatorNodeParents(
        @NotNull WebSession session,
        @NotNull String nodePath) throws DBWebException;

    @WebAction
    WebNavigatorNodeInfo getNavigatorNodeInfo(
        @NotNull WebSession session,
        @NotNull String nodePath) throws DBWebException;

    @WebAction
    boolean setNavigatorNodeFilter(
        @NotNull WebSession webSession,
        @NotNull String nodePath,
        @Nullable List<String> include,
        @Nullable List<String> exclude) throws DBWebException;

    @WebAction
    boolean setUserNavigatorNodeFilter(
        @NotNull WebSession webSession,
        @NotNull String nodePath,
        @Nullable List<String> include,
        @Nullable List<String> exclude) throws DBWebException;

    @WebAction
    boolean resetUserNavigatorFilters(
        @NotNull WebSession webSession,
        @NotNull WebConnectionInfo connectionInfo,
        @Nullable String nodePath) throws DBWebException;

    @WebAction
    WebNavigatorNodeInfo refreshNavigatorNode(
        @NotNull WebSession session,
        @NotNull String nodePath,
        @Nullable Boolean recursive) throws DBWebException;

    @WebAction(requirePermissions = DBWConstants.PERMISSION_READ_CONNECTION_METADATA)
    @NotNull
    WebStructContainers getStructContainers(
        @NotNull String projectId,
        @NotNull WebConnectionInfo connectionInfo,
        @NotNull String contextId,
        @Nullable String catalog) throws DBWebException;

    @WebAction
    String renameNode(
        @NotNull WebSession session,
        @NotNull String nodePath,
        @NotNull String newName) throws DBWebException;

    @WebAction
    int deleteNodes(
        @NotNull WebSession session,
        @NotNull List<String> nodePaths) throws DBWebException;

    @WebAction
    boolean moveNodesToFolder(
        @NotNull WebSession session,
        @NotNull List<String> nodePaths,
        @NotNull String folderPath) throws DBWebException;

}
