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
package io.cloudbeaver.test.platform.sql;

import io.cloudbeaver.DBWebException;
import io.cloudbeaver.service.sql.WebSQLGroupingFunctions;
import org.jkiss.dbeaver.model.DBPEvaluationContext;
import org.jkiss.dbeaver.model.DBPIdentifierCase;
import org.jkiss.dbeaver.model.data.DBDAttributeBinding;
import org.jkiss.dbeaver.model.sql.SQLDialect;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;

public class GroupingFunctionValidationTest {
    @Test
    public void distinguishesOmittedFunctionsFromEmptyList() throws DBWebException {
        var dialect = Mockito.mock(SQLDialect.class);
        var attributes = new DBDAttributeBinding[0];
        Assertions.assertEquals(List.of("COUNT(*)"), WebSQLGroupingFunctions.validateOrDefault(null, attributes, dialect));
        Assertions.assertEquals(List.of(), WebSQLGroupingFunctions.validateOrDefault(List.of(), attributes, dialect));
    }

    @Test
    public void onlyCountAcceptsWildcardWithoutDistinct() throws DBWebException {
        var dialect = Mockito.mock(SQLDialect.class);
        var attributes = new DBDAttributeBinding[0];
        var functions = List.of("count(*)");
        Assertions.assertEquals(functions, WebSQLGroupingFunctions.validateOrDefault(functions, attributes, dialect));
        for (String function : List.of("COUNT(DISTINCT *)", "SUM(*)", "UNKNOWN(*)")) {
            Assertions.assertThrows(DBWebException.class, () ->
                WebSQLGroupingFunctions.validateOrDefault(List.of("COUNT(*)", function), attributes, dialect));
        }
    }

    @Test
    public void matchesUnquotedColumnsUsingDialectCase() throws Exception {
        var attribute = Mockito.mock(DBDAttributeBinding.class);
        var dialect = Mockito.mock(SQLDialect.class);

        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("SALARY");
        Mockito.when(dialect.storesUnquotedCase()).thenReturn(DBPIdentifierCase.UPPER);
        Assertions.assertDoesNotThrow(() -> WebSQLGroupingFunctions.validateOrDefault(
            List.of("SUM(salary)"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("salary");
        Mockito.when(dialect.storesUnquotedCase()).thenReturn(DBPIdentifierCase.LOWER);
        Assertions.assertDoesNotThrow(() -> WebSQLGroupingFunctions.validateOrDefault(
            List.of("AVG(SALARY)"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(dialect.storesUnquotedCase()).thenReturn(DBPIdentifierCase.UPPER);
        Assertions.assertThrows(DBWebException.class, () -> WebSQLGroupingFunctions.validateOrDefault(
            List.of("SUM(salary)"), new DBDAttributeBinding[]{attribute}, dialect));
    }

    @Test
    public void acceptsDialectQuotedColumns() throws Exception {
        var attribute = Mockito.mock(DBDAttributeBinding.class);
        var dialect = Mockito.mock(SQLDialect.class);
        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("Order Total");
        Mockito.when(dialect.getIdentifierQuoteStrings()).thenReturn(new String[][]{{"`", "`"}});
        Assertions.assertDoesNotThrow(() -> WebSQLGroupingFunctions.validateOrDefault(
            List.of("SUM(`Order Total`)"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(dialect.getIdentifierQuoteStrings()).thenReturn(new String[][]{{"[", "]"}});
        Assertions.assertDoesNotThrow(() -> WebSQLGroupingFunctions.validateOrDefault(
            List.of("AVG([Order Total])"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("A]B");
        Assertions.assertDoesNotThrow(() -> WebSQLGroupingFunctions.validateOrDefault(
            List.of("MAX([A]]B])"), new DBDAttributeBinding[]{attribute}, dialect));
    }

    @Test
    public void rejectsExpressionsInsideAggregate() throws Exception {
        var attribute = Mockito.mock(DBDAttributeBinding.class);
        var dialect = Mockito.mock(SQLDialect.class);
        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("Order Total");
        Mockito.when(dialect.getIdentifierQuoteStrings()).thenReturn(new String[][]{{"`", "`"}});
        for (String function : List.of("SUM(`Order Total` + 1)", "SUM((SELECT 1))", "COUNT(pg_sleep(1))", "MAX(id) + 1")) {
            Assertions.assertThrows(DBWebException.class, () -> WebSQLGroupingFunctions.validateOrDefault(
                List.of(function), new DBDAttributeBinding[]{attribute}, dialect));
        }
    }
}
