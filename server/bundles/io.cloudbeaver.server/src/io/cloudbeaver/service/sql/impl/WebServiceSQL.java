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
package io.cloudbeaver.service.sql.impl;


import io.cloudbeaver.DBWConstants;
import io.cloudbeaver.DBWebException;
import io.cloudbeaver.model.WebAsyncTaskInfo;
import io.cloudbeaver.model.WebConnectionInfo;
import io.cloudbeaver.model.WebTransactionLogInfo;
import io.cloudbeaver.model.session.WebAsyncTaskProcessor;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.service.WebServiceBindingBase;
import io.cloudbeaver.service.sql.*;
import org.eclipse.jface.text.Document;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.*;
import org.jkiss.dbeaver.model.data.DBDAttributeBinding;
import org.jkiss.dbeaver.model.exec.DBCException;
import org.jkiss.dbeaver.model.exec.DBCLogicalOperator;
import org.jkiss.dbeaver.model.exec.DBExecUtils;
import org.jkiss.dbeaver.model.exec.trace.DBCTrace;
import org.jkiss.dbeaver.model.exec.trace.DBCTraceDynamic;
import org.jkiss.dbeaver.model.exec.trace.DBCTraceProperty;
import org.jkiss.dbeaver.model.impl.sql.BasicSQLDialect;
import org.jkiss.dbeaver.model.navigator.DBNModel;
import org.jkiss.dbeaver.model.navigator.DBNNode;
import org.jkiss.dbeaver.model.runtime.DBRProgressMonitor;
import org.jkiss.dbeaver.model.sql.*;
import org.jkiss.dbeaver.model.sql.completion.CompletionProposalBase;
import org.jkiss.dbeaver.model.sql.completion.SQLCompletionAnalyzer;
import org.jkiss.dbeaver.model.sql.completion.SQLCompletionRequest;
import org.jkiss.dbeaver.model.sql.format.SQLFormatUtils;
import org.jkiss.dbeaver.model.sql.generator.SQLGenerator;
import org.jkiss.dbeaver.model.sql.parser.SQLParserContext;
import org.jkiss.dbeaver.model.sql.parser.SQLScriptParser;
import org.jkiss.dbeaver.model.sql.registry.SQLGeneratorConfigurationRegistry;
import org.jkiss.dbeaver.model.sql.registry.SQLGeneratorDescriptor;
import org.jkiss.dbeaver.model.sql.semantics.completion.SQLCompletionProposalComparator;
import org.jkiss.dbeaver.model.sql.semantics.completion.SQLQueryCompletionAnalyzer;
import org.jkiss.dbeaver.model.sql.semantics.completion.SQLQueryCompletionContext;
import org.jkiss.dbeaver.model.struct.DBSDataContainer;
import org.jkiss.dbeaver.model.struct.DBSObject;
import org.jkiss.dbeaver.model.struct.DBSWrapper;
import org.jkiss.dbeaver.runtime.DBWorkbench;
import org.jkiss.dbeaver.utils.RuntimeUtils;
import org.jkiss.utils.CommonUtils;

import java.lang.reflect.InvocationTargetException;
import java.util.*;
import java.util.stream.Collectors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Web service implementation
 */
public class WebServiceSQL implements DBWServiceSQL {

    private static final Log log = Log.getLog(WebServiceSQL.class);
    public static final String DEFAULT_ENGINE_COMPLETION = "DEFAULT";
    private static final Pattern GROUP_FUNCTION = Pattern.compile(
        "(?is)\\s*(COUNT|SUM|AVG|MIN|MAX)\\s*\\(\\s*(DISTINCT\\s+)?(.+?)\\s*\\)\\s*"
    );
    private static final Pattern SIMPLE_GROUP_IDENTIFIER = Pattern.compile("[A-Za-z_][A-Za-z_0-9$]*");

    @Override
    public WebSQLContextInfo[] listContexts(
        @NotNull WebSession session,
        @Nullable String projectId,
        @Nullable String connectionId,
        @Nullable String contextId
    ) throws DBWebException {
        List<WebConnectionInfo> conToRead = new ArrayList<>();
        if (connectionId != null) {
            WebConnectionInfo webConnection = WebServiceBindingBase.getWebConnection(session, projectId, connectionId);
            conToRead.add(webConnection);
        } else {
            conToRead.addAll(session.getAccessibleProjects().stream().flatMap(p -> p.getConnections().stream()).toList());
        }

        List<WebSQLContextInfo> contexts = new ArrayList<>();
        for (WebConnectionInfo con : conToRead) {
            WebSQLProcessor sqlProcessor = WebServiceBindingSQL.getSQLProcessor(con, false);
            if (sqlProcessor != null) {
                WebSQLContextInfo[] conContexts = sqlProcessor.getContexts();
                contexts.addAll(Arrays.asList(conContexts));
            }
        }
        if (contextId != null) {
            contexts.removeIf(c -> !c.getId().equals(contextId));
        }
        return contexts.toArray(new WebSQLContextInfo[0]);
    }

    @Override
    @NotNull
    public WebSQLDialectInfo getDialectInfo(@NotNull WebConnectionInfo connectionInfo) {
        DBPDataSourceContainer dataSourceContainer = connectionInfo.getDataSourceContainer();
        SQLDialect dialect = getSqlDialectFromConnection(dataSourceContainer);
        return new WebSQLDialectInfo(dataSourceContainer.getDataSource(), dialect);
    }

    @NotNull
    public SQLDialect getSqlDialectFromConnection(DBPDataSourceContainer dataSourceContainer) {
        DBPDataSource dataSource = dataSourceContainer.getDataSource();
        SQLDialect dialect;
        if (dataSource != null) {
            dialect = SQLUtils.getDialectFromDataSource(dataSource);
        } else {
            try {
                dialect = dataSourceContainer.getScriptDialect().createInstance();
            } catch (DBException e) {
                log.debug(e);
                try {
                    dialect = dataSourceContainer.getDriver().getProviderDescriptor().getScriptDialect().createInstance();
                } catch (DBException e1) {
                    dialect = BasicSQLDialect.INSTANCE;
                }
            }
        }
        return dialect;
    }

    @NotNull
    public WebSQLCompletionProposal[] getCompletionProposals(
        @NotNull WebSQLContextInfo sqlContext,
        @NotNull String query,
        Integer position,
        Integer maxResults,
        Boolean simpleMode) throws DBWebException
    {
        try {
            DBPDataSource dataSource = sqlContext.getProcessor().getConnection().getDataSourceContainer().getDataSource();
            Document document = new Document();
            document.set(query);
            WebSQLCompletionContext completionContext = new WebSQLCompletionContext(sqlContext);
            SQLScriptElement activeQuery;
            if (position != null) {
                SQLParserContext parserContext = new SQLParserContext(
                    sqlContext.getProcessor().getConnection().getDataSource(),
                    completionContext.getSyntaxManager(),
                    completionContext.getRuleManager(),
                    document);
                activeQuery = SQLScriptParser.extractActiveQuery(parserContext, position, 0);
            } else {
                activeQuery = new SQLQuery(dataSource, query);
            }

            SQLCompletionRequest request = new SQLCompletionRequest(
                completionContext,
                document,
                position == null ? 0 : position,
                activeQuery,
                CommonUtils.getBoolean(simpleMode, false)
            );

            List<CompletionProposalBase> proposals = new ArrayList<>();
            WebSession webSession = sqlContext.getWebSession();
            boolean useDefaultCompletionEngine = DEFAULT_ENGINE_COMPLETION.equalsIgnoreCase(webSession.getUserPreferenceStore()
                .getString(SQLModelPreferences.AUTOCOMPLETION_MODE));

            if (!useDefaultCompletionEngine) {
                SQLQueryCompletionContext queryCompletionContext = WebSQLCompletionContextScriptParser.obtainCompletionContext(
                    webSession, activeQuery, position, request
                );
                SQLQueryCompletionAnalyzer analyzer = new SQLQueryCompletionAnalyzer(
                    m -> queryCompletionContext,
                    request,
                    request::getDocumentOffset
                );
                analyzer.run(webSession.getProgressMonitor());
                proposals.addAll(analyzer.getResult());
            } else {
                SQLCompletionAnalyzer analyzer = new SQLCompletionAnalyzer(request);
                analyzer.setCheckNavigatorNodes(false);
                analyzer.runAnalyzer(sqlContext.getProcessor().getWebSession().getProgressMonitor());
                proposals.addAll(analyzer.getProposals());
            }
            if (maxResults == null) {
                maxResults = 200;
            }
            if (proposals.size() > maxResults) {
                proposals = proposals.subList(0, maxResults);
            }

            WebSQLCompletionProposal[] result = new WebSQLCompletionProposal[proposals.size()];
            for (int i = 0; i < proposals.size(); i++) {
                result[i] = new WebSQLCompletionProposal(proposals.get(i));
            }
            SQLCompletionProposalComparator sqlCompletionProposalComparator = new SQLCompletionProposalComparator(
                completionContext.isSortAlphabetically(),
                completionContext.isSearchInsideNames()
            );
            Arrays.sort(result, (o1, o2) -> sqlCompletionProposalComparator.compare(o1.getProposal(), o2.getProposal()));
            return result;
        } catch (Exception e) {
            throw new DBWebException("Error processing SQL proposals", e);
        }
    }

    @NotNull
    public String formatQuery(@NotNull WebSQLContextInfo sqlContext, @NotNull String query) throws DBWebException {
        DBPDataSource dataSource = sqlContext.getProcessor().getConnection().getDataSourceContainer().getDataSource();
        if (dataSource == null) {
            throw new DBWebException("DataSource is null: can't format SQL query");
        }
        String indent = RuntimeUtils.isWindows() ? null : "\t";
        return SQLFormatUtils.formatSQL(dataSource, query, indent);
    }

    @Override
    public DBCLogicalOperator[] getSupportedOperations(@NotNull WebSQLContextInfo contextInfo, @NotNull String resultsId, int attributeIndex) throws DBWebException {
        WebSQLResultsInfo results = contextInfo.getResults(resultsId);
        if (attributeIndex < 0 || attributeIndex >= results.getAttributes().length) {
            throw new DBWebException("Invalid attribute index (" + attributeIndex + ")");
        }
        DBDAttributeBinding attribute = results.getAttributes()[attributeIndex];
        return attribute.getValueHandler().getSupportedOperators(attribute);
    }

    @Override
    public SQLGeneratorDescriptor[] getEntityQueryGenerators(
        @NotNull WebSession session,
        @NotNull List<String> nodePathList)
        throws DBWebException
    {
        List<DBSObject> objectList = getObjectListFromNodeIds(session, nodePathList);
        return SQLGeneratorConfigurationRegistry.getInstance().getApplicableGenerators(objectList, session).toArray(new SQLGeneratorDescriptor[0]);
    }

    @NotNull
    @Override
    public String generateEntityQuery(
        @NotNull WebSession session,
        @NotNull String generatorId,
        @NotNull List<String> nodePathList,
        @NotNull WebSQLGeneratorOptions options
    ) throws DBWebException {
        List<DBSObject> objectList = getObjectListFromNodeIds(session, nodePathList);
        return createAndRunGenerator(session, generatorId, objectList, options);
    }

    @NotNull
    @Override
    public WebAsyncTaskInfo asyncGenerateEntityQuery(
        @NotNull WebSession session,
        @NotNull String generatorId,
        @NotNull List<String> nodePathList,
        @NotNull WebSQLGeneratorOptions options
    ) throws DBWebException {
        WebAsyncTaskProcessor<String> runnable = new WebAsyncTaskProcessor<>() {
            @Override
            public void run(@NotNull DBRProgressMonitor monitor) throws InvocationTargetException {
                try {
                    monitor.beginTask("Generate SQL", 1);
                    monitor.subTask("Generate '" + generatorId + "' SQL");
                    List<DBSObject> objectList = getObjectListFromNodeIds(session, monitor, nodePathList);
                    this.result = createAndRunGenerator(monitor, generatorId, objectList, options);
                } catch (Throwable e) {
                    throw new InvocationTargetException(e);
                } finally {
                    monitor.done();
                }
            }
        };
        return session.createAndRunAsyncTask("Generate SQL", runnable);
    }

    @NotNull
    @Override
    public String sqlGenerateResultSetQuery(
        @NotNull WebSession webSession,
        @NotNull WebSQLContextInfo sqlContext,
        @NotNull String generatorId,
        @NotNull String resultsId,
        @NotNull List<WebSQLResultsRow> selectedRows,
        @NotNull WebSQLGeneratorOptions options
    ) throws DBWebException {
        checkAndFillTruncatedData(sqlContext, resultsId, selectedRows);
        WebSQLResultsInfo resultsInfo = sqlContext.getResults(resultsId);
        WebDBDResultSetDataProvider dataProvider = new WebDBDResultSetDataProvider(sqlContext, resultsInfo, selectedRows);
        return createAndRunGenerator(webSession, generatorId, Collections.singletonList(dataProvider), options);
    }

    private void checkAndFillTruncatedData(
        @NotNull WebSQLContextInfo sqlContext,
        @NotNull String resultsId,
        @NotNull List<WebSQLResultsRow> selectedRows
    ) throws DBWebException {
        DBDAttributeBinding[] attributes = sqlContext.getResults(resultsId).getAttributes();
        for (WebSQLResultsRow row : selectedRows) {
            Object[] data = row.getValues();
            for (int position = 0; position < attributes.length; position++) {
                DBDAttributeBinding attribute = attributes[position];
                if (!canBeTruncated(attribute.getDataKind())) {
                    continue;
                }
                boolean valueIsTruncated = data[position] != null &&
                    data[position].toString().length() == WebSQLConstants.TEXT_PREVIEW_MAX_LENGTH;
                if (valueIsTruncated) {
                    data[position] = getCellValue(sqlContext, resultsId, position, row);
                }
            }
        }
    }

    private boolean canBeTruncated(@NotNull DBPDataKind dataKind) {
        return dataKind.equals(DBPDataKind.STRING) ||
            dataKind.equals(DBPDataKind.CONTENT) ||
            dataKind.equals(DBPDataKind.BINARY);
    }

    @NotNull
    private String createAndRunGenerator(
        @NotNull WebSession session,
        @NotNull String generatorId,
        @NotNull List<DBSObject> objectList,
        @NotNull WebSQLGeneratorOptions options
    ) throws DBWebException {
        return createAndRunGenerator(session.getProgressMonitor(), generatorId, objectList, options);
    }

    @NotNull
    private String createAndRunGenerator(
        @NotNull DBRProgressMonitor monitor,
        @NotNull String generatorId,
        @NotNull List<DBSObject> objectList,
        @NotNull WebSQLGeneratorOptions options
    ) throws DBWebException {
        SQLGeneratorDescriptor generator = SQLGeneratorConfigurationRegistry.getInstance().getGenerator(generatorId);
        if (generator == null) {
            throw new DBWebException("Generator '" + generatorId + "' not found");
        }
        try {
            SQLGenerator<DBSObject> generatorInstance = generator.createGenerator(objectList);
            generatorInstance.setFullyQualifiedNames(options.useFullyQualifiedNames());
            generatorInstance.setCompactSQL(options.compactSql());
            if (options.showFullDdl()) {
                generatorInstance.setShowFullDdl(true);
                generatorInstance.setShowComments(true);
                generatorInstance.setShowPermissions(true);
                // Include CREATE TABLE ... PARTITION OF for every partition level (multi-level partitioning)
                generatorInstance.setShowPartitionsDDL(true);
            }
            generatorInstance.run(monitor);
            return generatorInstance.getResult();
        } catch (DBException e) {
            throw new DBWebException("Error creating SQL generator", e);
        } catch (InvocationTargetException e) {
            throw new DBWebException("Error generating SQL", e.getTargetException());
        } catch (InterruptedException e) {
            return "-- Interrupted";
        }
    }

    @NotNull
    private List<DBSObject> getObjectListFromNodeIds(
        @NotNull WebSession session,
        @NotNull List<String> nodePathList
    ) throws DBWebException {
        return getObjectListFromNodeIds(session, session.getProgressMonitor(), nodePathList);
    }

    @NotNull
    private List<DBSObject> getObjectListFromNodeIds(
        @NotNull WebSession session,
        @NotNull DBRProgressMonitor monitor,
        @NotNull List<String> nodePathList
    ) throws DBWebException {
        try {
            List<DBSObject> objectList = new ArrayList<>(nodePathList.size());
            DBNModel navigatorModel = session.getNavigatorModelOrThrow();
            for (String nodePath : nodePathList) {
                DBNNode node = navigatorModel.getNodeByPath(monitor, nodePath);
                if (node == null) {
                    throw new DBException("Node '" + nodePath + "' not found");
                }
                if (node instanceof DBSWrapper) {
                    DBSObject object = ((DBSWrapper) node).getObject();
                    if (object != null) {
                        objectList.add(object);
                    }
                }
            }
            return objectList;
        } catch (DBException e) {
            throw new DBWebException("Error getting objects from node IDs", e);
        }
    }

    @Override
    public WebSQLContextInfo createContext(
        @NotNull WebSQLProcessor processor, String projectId, String defaultCatalog, String defaultSchema
    ) throws DBWebException {
        try {
            return processor.createContext(defaultCatalog, defaultSchema, projectId);
        } catch (DBCException e) {
            throw new DBWebException("Error creating execution context", e);
        }
    }

    @Override
    public void destroyContext(@NotNull WebSQLContextInfo sqlContext) {
        sqlContext.getProcessor().destroyContext(sqlContext);
    }

    @Override
    public void setContextDefaults(@NotNull WebSQLContextInfo sqlContext, String catalogName, String schemaName) throws DBWebException {
        try {
            sqlContext.setDefaults(catalogName, schemaName);
        } catch (DBCException e) {
            throw new DBWebException("Error changing context default schema/catalog", e);
        }
    }

    @Override
    public Boolean closeResult(@NotNull WebSQLContextInfo sqlContext, @NotNull String resultId) throws DBWebException {
        if (!sqlContext.closeResult(resultId)) {
            throw new DBWebException("Invalid result ID " + resultId);
        }
        return true;
    }

    @NotNull
    @Override
    public WebAsyncTaskInfo asyncUpdateResultsDataBatch(
        @NotNull WebSession webSession,
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String resultsId,
        @Nullable List<WebSQLResultsRow> updatedRows,
        @Nullable List<WebSQLResultsRow> deletedRows,
        @Nullable List<WebSQLResultsRow> addedRows,
        @Nullable WebDataFormat dataFormat
    ) throws DBWebException {
        if (DBWorkbench.isDistributed() && !webSession.hasPermission(DBWConstants.PERMISSION_SQL_RESULT_UPDATE)) {
            throw new DBWebException("Permission denied");
        }
        WebAsyncTaskProcessor<String> runnable = new WebAsyncTaskProcessor<>() {
            @Override
            public void run(DBRProgressMonitor monitor) throws InvocationTargetException {
                try {
                    monitor.beginTask("Update result set data", 1);
                    monitor.subTask("Update result set data from id " + resultsId);
                    WebSQLExecuteInfo executeResults = updateResultsDataBatch(
                        monitor,
                        contextInfo,
                        resultsId,
                        updatedRows,
                        deletedRows,
                        addedRows,
                        dataFormat
                    );
                    this.result = executeResults.getStatusMessage();
                    this.extendedResults = executeResults;
                } catch (Throwable e) {
                    throw new InvocationTargetException(e);
                } finally {
                    monitor.done();
                }
            }
        };
        return webSession.createAndRunAsyncTask("Updating result set data from " + resultsId, runnable);
    }

    @Override
    public WebSQLExecuteInfo updateResultsDataBatch(
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String resultsId,
        @Nullable List<WebSQLResultsRow> updatedRows,
        @Nullable List<WebSQLResultsRow> deletedRows,
        @Nullable List<WebSQLResultsRow> addedRows,
        @Nullable WebDataFormat dataFormat
    ) throws DBWebException {
        if (DBWorkbench.isDistributed() && !contextInfo.getWebSession().hasPermission(DBWConstants.PERMISSION_SQL_RESULT_UPDATE)) {
            throw new DBWebException("Permission denied");
        }
        try {
            return updateResultsDataBatch(
                contextInfo.getWebSession().getProgressMonitor(),
                contextInfo,
                resultsId,
                updatedRows,
                deletedRows,
                addedRows,
                dataFormat
            );
        } catch (DBException e) {
            throw new DBWebException("Error updating resultset data", e);
        }
    }

    private WebSQLExecuteInfo updateResultsDataBatch(
        @NotNull DBRProgressMonitor monitor,
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String resultsId,
        @Nullable List<WebSQLResultsRow> updatedRows,
        @Nullable List<WebSQLResultsRow> deletedRows,
        @Nullable List<WebSQLResultsRow> addedRows,
        @Nullable WebDataFormat dataFormat
    ) throws DBException {
        checkDataEditPermission(contextInfo);
        WebSQLExecuteInfo[] result = new WebSQLExecuteInfo[1];

        DBExecUtils.tryExecuteRecover(
            monitor,
            contextInfo.getProcessor().getConnection().getDataSource(),
            monitor1 ->
                result[0] = contextInfo.getProcessor().updateResultsDataBatch(
                    monitor1, contextInfo, resultsId, updatedRows, deletedRows, addedRows, dataFormat)
        );
        return result[0];
    }

    private void checkDataEditPermission(@NotNull WebSQLContextInfo contextInfo) throws DBWebException {
        if (!contextInfo.getProcessor().getConnection().getDataSourceContainer()
            .hasModifyPermission(DBPDataSourcePermission.PERMISSION_EDIT_DATA)) {
            throw new DBWebException("Data edit is restricted for this connection");
        }
    }

    @FunctionalInterface
    private interface ThrowableFunction<T, R> {
        R apply(T obj) throws DBException;
    }

    @Override
    public String readLobValue(
            @NotNull WebSQLContextInfo contextInfo,
            @NotNull String resultsId,
            @NotNull Integer lobColumnIndex,
            @NotNull WebSQLResultsRow row) throws DBWebException
    {
        ThrowableFunction<DBRProgressMonitor, String> function = monitor -> contextInfo.getProcessor().readLobValue(
            monitor, contextInfo, resultsId, lobColumnIndex, row);
        return readValue(function, contextInfo.getProcessor());
    }

    @NotNull
    @Override
    public String getCellValue(
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String resultsId,
        @NotNull Integer lobColumnIndex,
        @NotNull WebSQLResultsRow row
    ) throws DBWebException {
        WebSQLProcessor processor = contextInfo.getProcessor();
        ThrowableFunction<DBRProgressMonitor, String> function = monitor -> processor.readStringValue(
            monitor, contextInfo, resultsId, lobColumnIndex, row);
        return readValue(function, processor);
    }

    @NotNull
    private String readValue(
        @NotNull ThrowableFunction<DBRProgressMonitor, String> function,
        @NotNull WebSQLProcessor processor
    ) throws DBWebException {
        try {
            var result = new StringBuilder();

            DBExecUtils.tryExecuteRecover(
                processor.getWebSession().getProgressMonitor(),
                processor.getConnection().getDataSource(),
                monitor -> result.append(function.apply(monitor))
            );
            return result.toString();
        } catch (DBException e) {
            throw new DBWebException("Error reading value ", e);
        }
    }

    @NotNull
    @Override
    public String updateResultsDataBatchScript(@NotNull WebSQLContextInfo contextInfo, @NotNull String resultsId, @Nullable List<WebSQLResultsRow> updatedRows, @Nullable List<WebSQLResultsRow> deletedRows, @Nullable List<WebSQLResultsRow> addedRows, WebDataFormat dataFormat) throws DBWebException {
        checkDataEditPermission(contextInfo);
        try {
            return contextInfo.getProcessor().generateResultsDataUpdateScript(
                contextInfo.getProcessor().getWebSession().getProgressMonitor(),
                contextInfo, resultsId, updatedRows, deletedRows, addedRows
            );
        } catch (DBException e) {
            throw new DBWebException("Error genering update script", e);
        }
    }

    @NotNull
    @Override
    public WebAsyncTaskInfo asyncExecuteQuery(
        @NotNull WebSession webSession,
        @NotNull String projectId,
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String sql,
        @Nullable String resultId,
        @Nullable WebSQLDataFilter filter,
        @Nullable WebDataFormat dataFormat,
        boolean readLogs,
        boolean useEvents
    ) throws DBException {
        checkScriptExecutionPermissions(webSession, contextInfo);
        return WebSQLUtils.createAsyncTaskExecuteSqlQuery(
            webSession,
            contextInfo,
            sql,
            resultId,
            filter,
            dataFormat,
            readLogs,
            useEvents
        );
    }

    private static void checkFilterPermissions(
        @NotNull WebSQLContextInfo contextInfo,
        @Nullable WebSQLDataFilter filter
    ) throws DBWebException {
        if (filter != null) {
            filter.checkSqlPermissions(
                contextInfo.getWebSession(),
                contextInfo.getProcessor().getConnection().getDataSourceContainer()
            );
        }
    }

    private static void checkScriptExecutionPermissions(
        @NotNull WebSession webSession,
        @NotNull WebSQLContextInfo contextInfo
    ) throws DBWebException {
        if (DBWorkbench.isDistributed() && !webSession.hasPermission(DBWConstants.PERMISSION_SQL_EXECUTE_QUERY)) {
            throw new DBWebException("Permission denied");
        }
        if (!contextInfo.getProcessor().getConnection().getDataSourceContainer()
            .hasModifyPermission(DBPDataSourcePermission.PERMISSION_EXECUTE_SCRIPTS)) {
            throw new DBWebException("Script execution is restricted for this connection");
        }
    }

    @Override
    public WebAsyncTaskInfo asyncReadDataFromContainer(
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String nodePath,
        @Nullable String resultId,
        @Nullable WebSQLDataFilter filter,
        @Nullable WebDataFormat dataFormat
    ) throws DBWebException {
        checkFilterPermissions(contextInfo, filter);
        WebAsyncTaskProcessor<String> runnable = new WebAsyncTaskProcessor<>() {
            @Override
            public void run(DBRProgressMonitor monitor) throws InvocationTargetException {
                try {
                    monitor.beginTask("Read data", 1);
                    monitor.subTask("Extra data from " + nodePath);

                    DBSDataContainer dataContainer = contextInfo.getProcessor().getDataContainerByNodePath(
                        monitor, nodePath, DBSDataContainer.class);

                    WebSQLExecuteInfo executeResults = contextInfo.getProcessor().readDataFromContainer(
                        contextInfo,
                        monitor,
                        dataContainer,
                        resultId,
                        filter != null ? filter : new WebSQLDataFilter(),
                        dataFormat
                    );
                    this.result = executeResults.getStatusMessage();
                    this.extendedResults = executeResults;
                } catch (Throwable e) {
                    throw new InvocationTargetException(e);
                } finally {
                    monitor.done();
                }
            }
        };
        return contextInfo.getProcessor().getWebSession().createAndRunAsyncTask("Read data from container " + nodePath, runnable);
    }

    @NotNull
    @Override
    public List<WebSQLQueryResultAssociation> getSqlResultAssociations(
        @NotNull WebSession webSession,
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String resultsId,
        @Nullable Boolean isReference
    ) throws DBException {
        DBDAttributeBinding[] attributes = contextInfo.getResults(resultsId).getAttributes();
        if (isReference == null) {
            // Both forward associations and reverse references
            List<WebSQLQueryResultAssociation> associations =
                new ArrayList<>(WebSQLUtils.collectAssociations(webSession, attributes));
            associations.addAll(WebSQLUtils.collectReferences(webSession, attributes));
            return associations;
        }
        return isReference
            ? WebSQLUtils.collectReferences(webSession, attributes)
            : WebSQLUtils.collectAssociations(webSession, attributes);
    }

    @NotNull
    @Override
    public List<DBCTraceProperty> readDynamicTrace(
        @NotNull WebSession webSession,
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String resultsId
    ) throws DBException {
        WebSQLResultsInfo resultsInfo = contextInfo.getResults(resultsId);
        DBCTrace trace = resultsInfo.getTrace();
        if (trace instanceof DBCTraceDynamic traceDynamic) {
            return traceDynamic.getTraceProperties(webSession.getProgressMonitor());
        }
        throw new DBWebException("Dynamic trace is not found in provided results info");
    }

    @Override
    public WebSQLExecuteInfo asyncGetQueryResults(@NotNull WebSession webSession, @NotNull String taskId) throws DBWebException {
        WebAsyncTaskInfo taskStatus = webSession.asyncTaskStatus(taskId, false);
        return (WebSQLExecuteInfo) taskStatus.getExtendedResult();
    }

    ////////////////////////////////////////////////////
    // Explain plan

    @Override
    public WebAsyncTaskInfo asyncSqlExplainExecutionPlan(
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String sql,
        @NotNull Map<String, Object> configuration
    ) throws DBWebException {
        WebSession webSession = contextInfo.getWebSession();
        checkScriptExecutionPermissions(webSession, contextInfo);
        WebAsyncTaskProcessor<String> runnable = new WebAsyncTaskProcessor<>() {
            @Override
            public void run(DBRProgressMonitor monitor) throws InvocationTargetException {
                try {
                    monitor.beginTask("Explain execution plan", 1);
                    monitor.subTask("Explain query [" + sql + "] execution plan");
                    WebSQLExecutionPlan executeResults = contextInfo.getProcessor().explainExecutionPlan(monitor, sql, configuration);
                    this.result = "Execution plan explain has been scheduled";
                    this.extendedResults = executeResults;
                } catch (Throwable e) {
                    throw new InvocationTargetException(e);
                } finally {
                    monitor.done();
                }
            }
        };
        return webSession.createAndRunAsyncTask("SQL query execution plan explain", runnable);
    }

    @Override
    public WebSQLExecutionPlan asyncSqlExplainExecutionPlanResult(@NotNull WebSession webSession, @NotNull String taskId) throws DBWebException {
        WebAsyncTaskInfo taskStatus = webSession.asyncTaskStatus(taskId, false);
        return (WebSQLExecutionPlan) taskStatus.getExtendedResult();
    }

    @Override
    public WebSQLScriptInfo parseSqlScript(@NotNull WebConnectionInfo connectionInfo, @NotNull String sqlScript) {
        SQLDialect dialect = getSqlDialectFromConnection(connectionInfo.getDataSourceContainer());
        List<SQLScriptElement> queries = SQLScriptParser.parseScript(
            connectionInfo.getDataSource(),
            dialect,
            connectionInfo.getDataSourceContainer().getPreferenceStore(),
            sqlScript);
        List<WebSQLQueryInfo> queriesInfo = queries.stream()
                .map(query -> new WebSQLQueryInfo(query.getOffset(), query.getOffset() + query.getText().length()))
                .collect(Collectors.toList());
        return new WebSQLScriptInfo(queriesInfo);
    }

    @Override
    public WebSQLQueryInfo parseSqlQuery(@NotNull WebConnectionInfo connectionInfo, @NotNull String sqlScript, int cursorPosition) {
        SQLDialect dialect = getSqlDialectFromConnection(connectionInfo.getDataSourceContainer());
        SQLScriptElement query = SQLScriptParser.parseQuery(
            connectionInfo.getDataSource(),
            dialect,
            connectionInfo.getDataSourceContainer().getPreferenceStore(),
            sqlScript,
            cursorPosition);
        return query == null ? new WebSQLQueryInfo(0, 0) : new WebSQLQueryInfo(query.getOffset(), query.getOffset() + query.getText().length());
    }

    @Override
    public String generateGroupByQuery(
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String resultsId,
        @NotNull List<String> columnsList,
        @Nullable List<String> functions,
        @Nullable Boolean showDuplicatesOnly
    ) throws DBWebException {
        try {

            WebSQLResultsInfo resultsInfo = contextInfo.getResults(resultsId);
            List<SQLGroupingAttribute> groupingAttributes = Arrays.stream(resultsInfo.getAttributes())
                .filter(attr -> columnsList.contains(WebSQLUtils.getColumnName(attr)))
                .map(SQLGroupingAttribute::makeBound)
                .toList();

            List<String> groupFunctions = functions == null
                ? List.of(SQLGroupingQueryGenerator.DEFAULT_FUNCTION) : functions;
            var dataSource = contextInfo.getProcessor().getConnection().getDataSource();
            SQLDialect dialect = getSqlDialectFromConnection(dataSource.getContainer());
            validateGroupingFunctions(groupFunctions, resultsInfo.getAttributes(), dialect);
            var groupingQueryGenerator = new SQLGroupingQueryGenerator(
                dataSource,
                resultsInfo.getDataContainer(),
                dialect,
                contextInfo.getProcessor().getSyntaxManager(),
                groupingAttributes,
                groupFunctions,
                CommonUtils.getBoolean(showDuplicatesOnly, false));
            return groupingQueryGenerator.generateGroupingQuery(resultsInfo.getQueryText());
        } catch (DBException e) {
            throw new DBWebException("Error on generating GROUP BY query", e);
        }
    }

    static void validateGroupingFunctions(
        @NotNull List<String> functions,
        @NotNull DBDAttributeBinding[] attributes,
        @NotNull SQLDialect dialect
    ) throws DBWebException {
        for (String function : functions) {
            Matcher match = GROUP_FUNCTION.matcher(function);
            if (!match.matches()) {
                throw new DBWebException("Invalid grouping function: " + function);
            }
            String argument = match.group(3).trim();
            if ("*".equals(argument)
                ? !"COUNT".equalsIgnoreCase(match.group(1)) || match.group(2) != null
                : Arrays.stream(attributes).noneMatch(attribute -> matchesGroupingColumn(argument, WebSQLUtils.getColumnName(attribute), dialect))) {
                throw new DBWebException("Invalid grouping function: " + function);
            }
        }
    }

    private static boolean matchesGroupingColumn(@NotNull String argument, @NotNull String column, @NotNull SQLDialect dialect) {
        if (SIMPLE_GROUP_IDENTIFIER.matcher(argument).matches()
            && (column.equals(dialect.storesUnquotedCase().transform(argument))
                || (dialect.useCaseInsensitiveNameLookup() && column.equalsIgnoreCase(argument)))) {
            return true;
        }
        String[][] quoteStrings = dialect.getIdentifierQuoteStrings();
        if (quoteStrings != null) {
            for (String[] quote : quoteStrings) {
                if ((quote[0] + column.replace(quote[1], quote[1] + quote[1]) + quote[1]).equals(argument)) {
                    return true;
                }
            }
        }
        return false;
    }

    @Override
    public WebAsyncTaskInfo getGroupingSqlResultSet(
        @NotNull WebSession webSession,
        @NotNull WebSQLContextInfo contextInfo,
        @NotNull String originalResultsId,
        @Nullable String currentResultsId,
        @NotNull List<String> columnsList,
        @Nullable List<String> functions,
        @Nullable Boolean showDuplicatesOnly,
        @Nullable WebSQLDataFilter filter,
        @Nullable WebDataFormat dataFormat,
        boolean isInteractive
    ) throws DBException {
        checkFilterPermissions(contextInfo, filter);
        return WebSQLUtils.createAsyncTaskExecuteSqlQuery(
            webSession,
            contextInfo,
            generateGroupByQuery(contextInfo, originalResultsId, columnsList, functions, showDuplicatesOnly),
            currentResultsId,
            filter,
            dataFormat,
            false,
            isInteractive
        );
    }

    @Override
    public WebAsyncTaskInfo getRowDataCount(@NotNull WebSession webSession, @NotNull WebSQLContextInfo contextInfo, @NotNull String resultsId) {
        WebAsyncTaskProcessor<String> runnable = new WebAsyncTaskProcessor<>() {
            @Override
            public void run(DBRProgressMonitor monitor) throws InvocationTargetException {
                try {
                    monitor.beginTask("Get row data count", 1);
                    WebSQLResultsInfo results = contextInfo.getResults(resultsId);
                    long rowCount = DBUtils.readRowCount(
                        monitor,
                        contextInfo.getProcessor().getExecutionContext(),
                        results.getDataContainer(),
                        results.getDataFilter(),
                        this
                    );
                    this.result = "Row data count completed";
                    this.extendedResults = rowCount;
                } catch (Throwable e) {
                    throw new InvocationTargetException(e);
                } finally {
                    monitor.done();
                }
            }
        };
        return contextInfo.getProcessor().getWebSession().createAndRunAsyncTask("SQL result set count rows", runnable);
    }

    @Override
    @Nullable
    public Long getRowDataCountResult(@NotNull WebSession webSession, @NotNull String taskId) throws DBWebException {
        WebAsyncTaskInfo taskStatus = webSession.asyncTaskStatus(taskId, false);
        return (Long) taskStatus.getExtendedResult();
    }

    @Override
    public WebAsyncTaskInfo asyncSqlSetAutoCommit(@NotNull WebSession webSession, @NotNull WebSQLContextInfo contextInfo, boolean autoCommit) {
        return contextInfo.setAutoCommit(autoCommit);
    }

    @Override
    public WebAsyncTaskInfo asyncSqlRollbackTransaction(@NotNull WebSession webSession, @NotNull WebSQLContextInfo contextInfo) {
        return contextInfo.rollbackTransaction();
    }

    @Override
    public WebAsyncTaskInfo asyncSqlCommitTransaction(@NotNull WebSession webSession, @NotNull WebSQLContextInfo contextInfo) {
        return contextInfo.commitTransaction();
    }

    @Override
    public WebTransactionLogInfo getTransactionLogInfo(@NotNull WebSession webSession, @NotNull WebSQLContextInfo sqlContext) {
        return sqlContext.getTransactionLogInfo();
    }
}
