/*
 * DBeaver - Universal Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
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

import io.cloudbeaver.DBWebException;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.model.data.DBDAttributeBinding;
import org.jkiss.dbeaver.model.sql.SQLDialect;
import org.jkiss.dbeaver.model.sql.SQLGroupingQueryGenerator;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class WebSQLGroupingFunctions {
    private static final Pattern FUNCTION = Pattern.compile(
        "(?is)\\s*(COUNT|SUM|AVG|MIN|MAX)\\s*\\(\\s*(DISTINCT\\s+)?(.+?)\\s*\\)\\s*"
    );
    private static final Pattern SIMPLE_IDENTIFIER = Pattern.compile("[A-Za-z_][A-Za-z_0-9$]*");

    private WebSQLGroupingFunctions() {
    }

    @NotNull
    public static List<String> validateOrDefault(
        @Nullable List<String> functions,
        @NotNull DBDAttributeBinding[] attributes,
        @NotNull SQLDialect dialect
    ) throws DBWebException {
        if (functions == null) {
            return List.of(SQLGroupingQueryGenerator.DEFAULT_FUNCTION);
        }
        for (String function : functions) {
            Matcher match = FUNCTION.matcher(function);
            if (!match.matches() || !isValidArgument(match, attributes, dialect)) {
                throw new DBWebException("Invalid grouping function: " + function);
            }
        }
        return functions;
    }

    private static boolean isValidArgument(
        @NotNull Matcher match,
        @NotNull DBDAttributeBinding[] attributes,
        @NotNull SQLDialect dialect
    ) {
        String argument = match.group(3).trim();
        if ("*".equals(argument)) {
            return SQLGroupingQueryGenerator.FUNCTION_COUNT.equalsIgnoreCase(match.group(1)) && match.group(2) == null;
        }
        boolean simple = SIMPLE_IDENTIFIER.matcher(argument).matches();
        for (DBDAttributeBinding attribute : attributes) {
            String column = WebSQLUtils.getColumnName(attribute);
            if (simple && (column.equals(dialect.storesUnquotedCase().transform(argument))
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
        }
        return false;
    }
}
