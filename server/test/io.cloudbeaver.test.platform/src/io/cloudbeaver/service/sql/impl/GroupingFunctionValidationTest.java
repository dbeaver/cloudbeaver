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
package io.cloudbeaver.service.sql.impl;

import io.cloudbeaver.DBWebException;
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
    public void matchesUnquotedColumnsUsingDialectCase() throws Exception {
        var attribute = Mockito.mock(DBDAttributeBinding.class);
        var dialect = Mockito.mock(SQLDialect.class);

        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("SALARY");
        Mockito.when(dialect.storesUnquotedCase()).thenReturn(DBPIdentifierCase.UPPER);
        Assertions.assertDoesNotThrow(() -> WebServiceSQL.validateGroupingFunctions(
            List.of("SUM(salary)"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("salary");
        Mockito.when(dialect.storesUnquotedCase()).thenReturn(DBPIdentifierCase.LOWER);
        Assertions.assertDoesNotThrow(() -> WebServiceSQL.validateGroupingFunctions(
            List.of("AVG(SALARY)"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(dialect.storesUnquotedCase()).thenReturn(DBPIdentifierCase.UPPER);
        Assertions.assertThrows(DBWebException.class, () -> WebServiceSQL.validateGroupingFunctions(
            List.of("SUM(salary)"), new DBDAttributeBinding[]{attribute}, dialect));
    }

    @Test
    public void acceptsDialectQuotedColumns() throws Exception {
        var attribute = Mockito.mock(DBDAttributeBinding.class);
        var dialect = Mockito.mock(SQLDialect.class);
        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("Order Total");
        Mockito.when(dialect.getIdentifierQuoteStrings()).thenReturn(new String[][]{{"`", "`"}});
        Assertions.assertDoesNotThrow(() -> WebServiceSQL.validateGroupingFunctions(
            List.of("SUM(`Order Total`)"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(dialect.getIdentifierQuoteStrings()).thenReturn(new String[][]{{"[", "]"}});
        Assertions.assertDoesNotThrow(() -> WebServiceSQL.validateGroupingFunctions(
            List.of("AVG([Order Total])"), new DBDAttributeBinding[]{attribute}, dialect));

        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("A]B");
        Assertions.assertDoesNotThrow(() -> WebServiceSQL.validateGroupingFunctions(
            List.of("MAX([A]]B])"), new DBDAttributeBinding[]{attribute}, dialect));
    }

    @Test
    public void rejectsExpressionsInsideAggregate() throws Exception {
        var attribute = Mockito.mock(DBDAttributeBinding.class);
        var dialect = Mockito.mock(SQLDialect.class);
        Mockito.when(attribute.getFullyQualifiedName(DBPEvaluationContext.UI)).thenReturn("Order Total");
        Mockito.when(dialect.getIdentifierQuoteStrings()).thenReturn(new String[][]{{"`", "`"}});
        for (String function : List.of("SUM(`Order Total` + 1)", "SUM((SELECT 1))", "COUNT(pg_sleep(1))", "MAX(id) + 1")) {
            Assertions.assertThrows(DBWebException.class, () -> WebServiceSQL.validateGroupingFunctions(
                List.of(function), new DBDAttributeBinding[]{attribute}, dialect));
        }
    }
}
