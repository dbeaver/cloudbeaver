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

import io.cloudbeaver.DBWebException;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.navigator.DBNDatabaseNode;
import org.jkiss.dbeaver.model.navigator.meta.DBXTreeItem;
import org.jkiss.dbeaver.model.struct.DBSObject;
import org.jkiss.dbeaver.model.struct.DBSObjectFilter;
import org.jkiss.dbeaver.registry.DataSourceDescriptor;
import org.jkiss.dbeaver.registry.UserDBSObjectFilterUtils;

/**
 * Reads connection and personal filter settings independently, preserving the existing runtime filter mechanism.
 */
public final class WebNavigatorFilterUtils {
    private WebNavigatorFilterUtils() {
    }

    @Nullable
    public static DBSObjectFilter getUserFilter(
        @NotNull DBNDatabaseNode node,
        @Nullable DBXTreeItem itemsMeta
    ) {
        Class<?> childClass = node.getChildrenOrFolderClass(itemsMeta);
        if (childClass == null || !(node.getDataSourceContainer() instanceof DataSourceDescriptor dataSource)) {
            return null;
        }
        DBSObjectFilter filter = dataSource.getUserFilter(childClass, node.getFilterObject());
        return filter == null ? null : new DBSObjectFilter(filter);
    }

    @Nullable
    public static DBSObjectFilter getConnectionFilter(
        @NotNull DBNDatabaseNode node,
        @Nullable DBXTreeItem itemsMeta
    ) {
        Class<?> childClass = node.getChildrenOrFolderClass(itemsMeta);
        if (childClass == null || !(node.getDataSourceContainer() instanceof DataSourceDescriptor dataSource)) {
            return null;
        }
        if (dataSource.isHidden() || dataSource.getProject().isInMemory()) {
            // Draft/session-only connections have no saved configuration to query. Never return a personal
            // runtime filter as a connection filter.
            DBSObjectFilter filter = node.getNodeFilter(itemsMeta, true);
            return filter == null || filter.isUserFilter() ? null : new DBSObjectFilter(filter);
        }
        DBSObjectFilter filter = dataSource.getConnectionFilter(childClass, node.getFilterObject());
        return filter == null ? null : new DBSObjectFilter(filter);
    }

    public static void setConnectionFilter(
        @NotNull DBNDatabaseNode node,
        @Nullable DBXTreeItem itemsMeta,
        @Nullable DBSObjectFilter filter
    ) throws DBException {
        Class<?> childClass = node.getChildrenOrFolderClass(itemsMeta);
        if (childClass == null || !(node.getDataSourceContainer() instanceof DataSourceDescriptor dataSource)) {
            throw new DBWebException("Navigator node '" + node.getNodeUri() + "' does not support object filters");
        }
        if (dataSource.getProject().isInMemory() || dataSource.isHidden()) {
            throw new DBWebException("Shared navigator filters require a saved connection");
        }

        DBSObject parent = node.getFilterObject();
        DBSObjectFilter previous = dataSource.getConnectionFilter(childClass, parent);
        if (previous == null && filter == null) {
            return;
        }
        var registry = dataSource.getRegistry();
        dataSource.setConnectionFilter(childClass, parent, filter);
        try {
            registry.updateDataSource(dataSource, false);
            registry.checkForErrors();
        } catch (DBException e) {
            dataSource.setConnectionFilter(childClass, parent, previous);
            throw e;
        }
    }

    public static void setUserFilter(
        @NotNull DBNDatabaseNode node,
        @Nullable DBXTreeItem itemsMeta,
        @Nullable DBSObjectFilter filter
    ) throws DBException {
        Class<?> childClass = node.getChildrenOrFolderClass(itemsMeta);
        if (childClass == null ||
            !(node.getDataSourceContainer() instanceof DataSourceDescriptor dataSource)
        ) {
            throw new DBWebException("Navigator node '" + node.getNodeUri() + "' does not support object filters");
        }
        DBSObject parent = node.getFilterObject();
        DBSObjectFilter previous = dataSource.getUserFilter(childClass, parent);
        if (previous == null && filter == null) {
            return;
        }
        dataSource.setUserFilter(childClass, parent, filter);
        try {
            UserDBSObjectFilterUtils.updateUserObjectFilters(dataSource);
        } catch (DBException e) {
            dataSource.setUserFilter(childClass, parent, previous);
            throw e;
        }
    }
}
