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

import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.ModelPreferences;
import org.jkiss.dbeaver.model.DBUtils;
import org.jkiss.dbeaver.model.exec.DBCDDLTransactionBehavior;
import org.jkiss.dbeaver.model.exec.DBCExecutionContext;
import org.jkiss.dbeaver.model.exec.DBCSavepoint;
import org.jkiss.dbeaver.model.exec.DBCSession;
import org.jkiss.dbeaver.model.exec.DBCTransactionListener;
import org.jkiss.dbeaver.model.exec.DBCTransactionManager;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.sql.SQLMetadataRefreshTargetResolver;
import org.jkiss.dbeaver.model.sql.SQLMetadataRefreshTargetResolver.RefreshTarget;
import org.jkiss.dbeaver.model.sql.SQLObjectOperation;
import org.jkiss.dbeaver.model.sql.SQLQuery;
import org.jkiss.dbeaver.model.sql.SQLSyntaxManager;
import org.jkiss.dbeaver.model.sql.SQLUtils;
import org.jkiss.dbeaver.model.sql.semantics.SQLObjectOperationRecognizer;
import org.jkiss.dbeaver.model.struct.DBSObject;
import org.jkiss.dbeaver.model.struct.DBSObjectContainer;
import org.jkiss.dbeaver.model.struct.rdb.DBSCatalog;
import org.jkiss.dbeaver.model.struct.rdb.DBSSchema;

import java.util.Collection;
import java.util.IdentityHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class WebSQLMetadataRefresh {
    private static final Log log = Log.getLog(WebSQLMetadataRefresh.class);
    private final WebSQLContextInfo context;
    private final Map<DBCExecutionContext, PendingTransaction> transactions = new IdentityHashMap<>();
    private boolean disposed;

    WebSQLMetadataRefresh(@NotNull WebSQLContextInfo context) {
        this.context = context;
    }

    void statementSucceeded(
        @NotNull DBCSession session,
        @NotNull SQLSyntaxManager syntaxManager,
        @NotNull SQLQuery query,
        @NotNull Set<String> immediatePaths
    ) {
        try {
            if (query.getFirstKeyword() == null) {
                query.setFirstKeyword(SQLUtils.getFirstKeyword(syntaxManager.getDialect(), query.getText()));
            }
            if (!query.mayBeDDLStatement()) {
                return;
            }
            var executionContext = session.getExecutionContext();
            var dataSource = executionContext.getDataSource();
            List<SQLObjectOperation> operations =
                SQLObjectOperationRecognizer.recognizeAll(dataSource, syntaxManager.getDialect(), syntaxManager, query);
            if (operations.isEmpty()) {
                SQLObjectOperation fallback = query.getObjectOperation();
                if (fallback == null) {
                    return;
                }
                operations = List.of(fallback);
            }
            DBCTransactionManager manager = DBUtils.getTransactionManager(executionContext);
            DBCDDLTransactionBehavior behavior = getBehavior(executionContext, manager);
            if (behavior == DBCDDLTransactionBehavior.IGNORED) {
                return;
            }
            Set<String> paths = new LinkedHashSet<>();
            for (SQLObjectOperation operation : operations) {
                DBRProgressMonitor monitor = session.getProgressMonitor();
                RefreshTarget target = SQLMetadataRefreshTargetResolver.createTarget(monitor, executionContext, operation);
                String path = resolvePath(monitor, executionContext, target);
                if (path != null) {
                    paths.add(path);
                }
            }
            if (!paths.isEmpty()) {
                if (behavior != DBCDDLTransactionBehavior.IMMEDIATE && manager != null && manager.supportsTransactionListeners()) {
                    defer(executionContext, manager, paths);
                } else {
                    // Without a commit callback, refresh on a best-effort basis instead of dropping the event.
                    immediatePaths.addAll(paths);
                }
            }
        } catch (DBException | RuntimeException e) {
            log.debug("Could not collect navigator metadata changes after DDL", e);
        }
    }

    private static DBCDDLTransactionBehavior getBehavior(
        @NotNull DBCExecutionContext executionContext,
        @Nullable DBCTransactionManager manager
    ) throws DBException {
        if (manager == null || !manager.isSupportsTransactions() || manager.isAutoCommit()) {
            return DBCDDLTransactionBehavior.IMMEDIATE;
        }
        var configured = DBCDDLTransactionBehavior.parse(executionContext.getDataSource().getContainer().getPreferenceStore()
            .getString(ModelPreferences.TRANSACTIONS_DDL_BEHAVIOR));
        return configured == DBCDDLTransactionBehavior.AUTO ? manager.getDDLTransactionBehavior() : configured;
    }

    @Nullable
    private String resolvePath(
        @NotNull DBRProgressMonitor monitor,
        @NotNull DBCExecutionContext executionContext,
        @NotNull RefreshTarget target
    ) throws DBException {
        var navigator = context.getWebSession().getNavigatorModel();
        if (navigator == null) {
            return null;
        }
        var dataSource = executionContext.getDataSource();
        if (target instanceof RefreshTarget.DataSource) {
            var node = navigator.getNodeByObject(dataSource.getContainer());
            return node == null || node.isDisposed() ? null : node.getNodeUri();
        }
        var defaults = executionContext.getContextDefaults();
        DBSCatalog defaultCatalog = defaults == null ? null : defaults.getDefaultCatalog();
        DBSSchema defaultSchema = defaults == null ? null : defaults.getDefaultSchema();
        DBSObjectContainer root = DBUtils.getAdapter(DBSObjectContainer.class, dataSource);
        String catalogName = switch (target) {
            case RefreshTarget.Catalog catalog -> catalog.catalogName();
            case RefreshTarget.Schema schema -> schema.catalogName();
            case RefreshTarget.DataSource ignored -> throw new IllegalStateException();
        };

        DBSObject catalog = null;
        if (catalogName != null) {
            catalog = defaultCatalog != null && catalogName.equals(defaultCatalog.getName())
                ? defaultCatalog : root == null ? null : root.getChild(monitor, catalogName);
            if (catalog == null) {
                return null;
            }
        }
        DBSObject container = catalog;
        if (target instanceof RefreshTarget.Schema schema) {
            if (defaultSchema != null && schema.schemaName().equals(defaultSchema.getName()) &&
                (catalog == null || catalog == defaultCatalog)) {
                container = defaultSchema;
            } else {
                DBSObjectContainer parent = catalog instanceof DBSObjectContainer c ? c : catalog == null ? root : null;
                container = parent == null ? null : parent.getChild(monitor, schema.schemaName());
            }
        }
        var node = navigator.getNodeByObject(monitor, container, false);
        return node == null || node.isDisposed() ? null : node.getNodeUri();
    }

    private synchronized void defer(DBCExecutionContext executionContext, DBCTransactionManager manager, Set<String> paths) {
        if (disposed) {
            return;
        }
        PendingTransaction pending = transactions.get(executionContext);
        if (pending == null) {
            pending = new PendingTransaction(executionContext, manager);
            pending.paths.addAll(paths);
            transactions.put(executionContext, pending);
            manager.addTransactionListener(pending);
        } else {
            pending.paths.addAll(paths);
        }
    }

    void publish(@NotNull Collection<String> paths) {
        if (!paths.isEmpty()) {
            try {
                context.getWebSession().addSessionEvent(new WSNavigatorMetadataChangedEvent(context, paths));
            } catch (RuntimeException e) {
                log.debug("Could not send navigator metadata changes after DDL", e);
            }
        }
    }

    synchronized void dispose() {
        disposed = true;
        transactions.values().forEach(pending -> pending.manager.removeTransactionListener(pending));
        transactions.clear();
    }

    private final class PendingTransaction implements DBCTransactionListener {
        private final DBCExecutionContext executionContext;
        private final DBCTransactionManager manager;
        private final Set<String> paths = new LinkedHashSet<>();

        private PendingTransaction(DBCExecutionContext executionContext, DBCTransactionManager manager) {
            this.executionContext = executionContext;
            this.manager = manager;
        }

        @Override
        public void transactionCommitted() {
            complete(true);
        }

        @Override
        public void transactionRolledBack(@Nullable DBCSavepoint savepoint) {
            if (savepoint == null) {
                complete(false);
            }
        }

        @Override
        public void autoCommitChanged(boolean autoCommit) {
            if (autoCommit) {
                complete(true);
            }
        }

        @Override
        public void transactionContextClosed() {
            complete(false);
        }

        private void complete(boolean committed) {
            List<String> ready;
            synchronized (WebSQLMetadataRefresh.this) {
                if (!transactions.remove(executionContext, this)) {
                    return;
                }
                ready = committed ? List.copyOf(paths) : List.of();
            }
            manager.removeTransactionListener(this);
            publish(ready);
        }
    }
}
