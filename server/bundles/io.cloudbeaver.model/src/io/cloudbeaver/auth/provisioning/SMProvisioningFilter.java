package io.cloudbeaver.auth.provisioning;

import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.model.data.json.JSONUtils;

import java.util.Map;
import java.util.Set;

public class SMProvisioningFilter {
    @Nullable
    private final Integer offset;
    @Nullable
    private final Integer limit;

    @NotNull
    private Set<String> mappedTeamIds = Set.of();

    @NotNull
    public Set<String> getMappedTeamIds() {
        return mappedTeamIds;
    }

    public void setMappedTeamIds(@NotNull Set<String> mappedTeamIds) {
        this.mappedTeamIds = mappedTeamIds;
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
