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
package io.cloudbeaver.service.admin;

import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.model.DBPPage;
import org.jkiss.dbeaver.model.data.json.JSONUtils;
import org.jkiss.dbeaver.model.security.user.SMUserFilter;
import org.jkiss.dbeaver.model.security.user.SortOrder;

import java.util.Map;
import java.util.Set;

public class AdminUserInfoFilter {
    @NotNull
    private final SMUserFilter filter;

    public AdminUserInfoFilter(@NotNull Map<String, Object> params, @NotNull Map<String, Object> pageParams) {
        this(
            params,
            null,
            new DBPPage(
                JSONUtils.getInteger(pageParams, "offset", 0),
                JSONUtils.getInteger(pageParams, "limit", Integer.MAX_VALUE)
            )
        );
    }

    public AdminUserInfoFilter(
        @Nullable Map<String, Object> params,
        @Nullable SortOrder<SMUserFilter.SortField> sort,
        @NotNull DBPPage page
    ) {
        this.filter = new SMUserFilter(
            params == null ? null : JSONUtils.getString(params, "userIdMask"),
            params == null ? null : (Boolean) params.get("enabledState"),
            page
        );
        if (params != null) {
            filter.setAuthRoles(Set.copyOf(JSONUtils.getStringList(params, "authRoles")));
        }
        filter.setSort(sort);
    }

    @NotNull
    public SMUserFilter getFilter() {
        return filter;
    }
}
