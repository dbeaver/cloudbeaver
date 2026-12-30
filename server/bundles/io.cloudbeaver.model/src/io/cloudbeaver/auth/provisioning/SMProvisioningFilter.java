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
package io.cloudbeaver.auth.provisioning;

import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.model.data.json.JSONUtils;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class SMProvisioningFilter {
    @Nullable
    private final Integer offset;
    @Nullable
    private final Integer limit;

    @NotNull
    private Map<String, List<String>> teamIdsByGroup = Map.of();

    @NotNull
    public Set<String> getMappedGroupIds() {
        return teamIdsByGroup.keySet();
    }

    public void setTeamIdsByGroup(@NotNull Map<String, List<String>> teamIdsByGroup) {
        this.teamIdsByGroup = teamIdsByGroup;
    }

    @NotNull
    public List<String> resolveTeamIds(@NotNull Collection<String> groupIds) {
        return groupIds.stream()
            .flatMap(groupId -> teamIdsByGroup.getOrDefault(groupId, List.of()).stream())
            .distinct()
            .toList();
    }

    public SMProvisioningFilter(Map<String, Object> params) {
        this.offset = JSONUtils.getInteger(params, "offset");
        this.limit = JSONUtils.getInteger(params, "limit");
    }

    @Nullable
    public Integer getOffset() {
        return offset;
    }

    @Nullable
    public Integer getLimit() {
        return limit;
    }
}
