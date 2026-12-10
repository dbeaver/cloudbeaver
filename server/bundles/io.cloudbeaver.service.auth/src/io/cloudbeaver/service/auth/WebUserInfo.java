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
package io.cloudbeaver.service.auth;

import io.cloudbeaver.DBWebException;
import io.cloudbeaver.DBWebExceptionAccessDenied;
import io.cloudbeaver.auth.provider.local.LocalAuthProviderConstants;
import io.cloudbeaver.model.app.ServletAuthApplication;
import io.cloudbeaver.model.session.WebAuthInfo;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.user.WebUser;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.meta.Property;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * WebUserInfo
 */
public class WebUserInfo {

    private static final Log log = Log.getLog(WebUserInfo.class);

    private final WebSession session;
    private final WebUser user;
    private String[] linkedProviders;

    public WebUserInfo(WebSession session, WebUser user) {
        this.session = session;
        this.user = user;
    }

    @Property
    public String getUserId() {
        return user == null ? null : user.getUserId();
    }

    @Property
    public String getDisplayName() {
        return user == null ? null : user.getDisplayName();
    }

    @Property
    public String getAuthRole() {
        return user == null ? null : user.getAuthRole();
    }

    @Property
    public List<WebUserAuthToken> getAuthTokens() {
        return session.getAllAuthInfo().stream()
            .map(ai -> new WebUserAuthToken(session, user, ai))
            .collect(Collectors.toList());
    }

    @Nullable
    @Property
    public String getLocalPasswordChangeProviderId() {
        return findLocalPasswordChangeProviderId(session);
    }

    @Nullable
    public static String findLocalPasswordChangeProviderId(@NotNull WebSession session) {
        if (session.getUser() == null) {
            return null;
        }
        WebAuthInfo principal = session.getAuthInfo(null);
        if (principal == null || !LocalAuthProviderConstants.isLocalProvider(principal.getAuthProvider())) {
            return null;
        }
        // A restored session can merge several providers without preserving the original primary provider.
        if (!principal.getAuthInfo().isMainAuth() || principal.getAuthInfo().getAuthData().size() != 1) {
            return null;
        }
        String providerId = principal.getAuthProvider();
        return session.getApplication() instanceof ServletAuthApplication application
            && application.getAuthConfiguration().isAuthProviderEnabled(providerId)
            ? providerId
            : null;
    }

    @Property
    public List<String> getLinkedAuthProviders() throws DBWebException {
        if (isAnonymous()) {
            return List.of();
        }
        if (linkedProviders == null) {
            try {
                linkedProviders = session.getSecurityController().getCurrentUserLinkedProviders();
            } catch (DBException e) {
                throw new DBWebException("Error reading user linked providers", e);
            }
        }
        return Arrays.asList(linkedProviders);
    }

    @Property
    public Map<String, String> getMetaParameters() {
        return session.getUserMetaParameters();
    }

    @Property
    public Map<String, Object> getConfigurationParameters() throws DBWebException {
        return session.getUserContext().getPreferenceStore().getCustomUserParameters();
    }

    @NotNull
    @Property
    public Map<String, Object> getUserConfiguration() throws DBWebException {
        if (!session.getUserContext().isNonAnonymousUserAuthorizedInSM()) {
            throw new DBWebExceptionAccessDenied("Access denied: user not authenticated");
        }
        try {
            return session.getSecurityController().getCurrentUserUISettings();
        } catch (DBException e) {
            throw new DBWebException("Error reading user configuration", e);
        }
    }

    @NotNull
    @Property
    public List<WebUserTeamInfo> getTeams() throws DBWebException {
        if (session.getUserContext().isNonAnonymousUserAuthorizedInSM()) {
            try {
                return Arrays.stream(session.getSecurityController().getCurrentUserTeams())
                    .map(WebUserTeamInfo::new)
                    .toList();
            } catch (DBException e) {
                throw new DBWebException("Error reading user's teams", e);
            }
        } else {
            return List.of();
        }
    }

    @Property
    public boolean isAnonymous() {
        return session.getUser() == null;
    }
}
