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

package io.cloudbeaver.model.session;

import io.cloudbeaver.model.app.ServletApplication;
import io.cloudbeaver.model.user.WebUser;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.Log;
import org.jkiss.dbeaver.model.DBFileController;
import org.jkiss.dbeaver.model.app.DBPWorkspace;
import org.jkiss.dbeaver.model.auth.SMAuthInfo;
import org.jkiss.dbeaver.model.auth.SMAuthStatus;
import org.jkiss.dbeaver.model.auth.SMCredentials;
import org.jkiss.dbeaver.model.auth.SMCredentialsProvider;
import org.jkiss.dbeaver.model.exec.DBCException;
import org.jkiss.dbeaver.model.rm.RMController;
import org.jkiss.dbeaver.model.rm.RMProject;
import org.jkiss.dbeaver.model.secret.DBSSecretController;
import org.jkiss.dbeaver.model.security.SMAdminController;
import org.jkiss.dbeaver.model.security.SMController;
import org.jkiss.dbeaver.model.security.user.SMAuthPermissions;
import org.jkiss.dbeaver.runtime.DBWorkbench;
import org.jkiss.utils.CommonUtils;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Web user context.
 * Contains user state and services based on available permissions
 */
//TODO: split to authenticated and non authenticated context
public class WebUserContext implements SMCredentialsProvider {
    private static final Log log = Log.getLog(WebUserContext.class);

    private final ServletApplication application;
    private final DBPWorkspace workspace;

    private volatile WebUser user;
    private volatile Set<String> userPermissions;
    private volatile SMCredentials smCredentials = null;
    private String smSessionId;
    private String refreshToken;

    private SMController securityController;
    private SMAdminController adminSecurityController;
    private DBSSecretController secretController;
    private RMController rmController;
    private final DBFileController fileController;
    private final Set<String> accessibleProjectIds = new HashSet<>();
    private final WebSessionPreferenceStore preferenceStore;

    public WebUserContext(
        @NotNull ServletApplication application,
        @NotNull DBPWorkspace workspace
    ) throws DBException {
        this.application = application;
        this.workspace = workspace;
        this.securityController = application.createSecurityController(this);
        this.rmController = application.createResourceController(this, workspace);
        this.fileController = application.createFileController(this);
        this.preferenceStore = new WebSessionPreferenceStore(this, DBWorkbench.getPlatform().getPreferenceStore());
        setUserPermissions(getDefaultPermissions());
    }

    /**
     * refresh context state based on new token from security manager
     *
     * @param smAuthInfo - auth info from security manager
     * @return - true if context changed
     * @throws DBException - if user already authorized and new token come from another user
     */
    public synchronized boolean refresh(@NotNull SMAuthInfo smAuthInfo) throws DBException {
        if (smAuthInfo.getAuthPermissions() == null && !isAuthorizedInSecurityManager()) {
            throw new DBCException("Required information about session permissions is missing");
        }
        boolean sessionChanged = !CommonUtils.equalObjects(smSessionId, smAuthInfo.getAuthPermissions().getSessionId());
        if (smAuthInfo.getAuthStatus() != SMAuthStatus.SUCCESS || (sessionChanged && smAuthInfo.getSmAccessToken() == null)) {
            throw new DBCException("Authorization did not complete successfully");
        }
        if (sessionChanged) {
            return refresh(smAuthInfo.getSmAccessToken(), smAuthInfo.getSmRefreshToken(), smAuthInfo.getAuthPermissions());
        }
        return false;
    }

    public synchronized boolean refresh(
        @NotNull String smAccessToken,
        @Nullable String smRefreshToken,
        @NotNull SMAuthPermissions smAuthPermissions
    ) throws DBException {
        var isNonAnonymousUserAuthorized = isNonAnonymousUserAuthorizedInSM();
        var isSessionChanged = !CommonUtils.equalObjects(smSessionId, smAuthPermissions.getSessionId());
        if (isNonAnonymousUserAuthorized && isSessionChanged && !Objects.equals(getUserId(), smAuthPermissions.getUserId())) {
            throw new DBCException("Another user is already logged in");
        }
        var proposedCredentials = new SMCredentials(
            smAccessToken,
            smAuthPermissions.getUserId(),
            smAuthPermissions.getSessionId(),
            smAuthPermissions.getPermissions()
        );
        // Validate without publishing candidate credentials or permissions to this context.
        // The synchronized session-ID getter makes a concurrent close event wait for activation:
        // either revocation already committed and this check fails, or the event sees the installed ID.
        var verifiedPermissions = application.createSecurityController(() -> proposedCredentials).getTokenPermissions();
        if (!Objects.equals(smAuthPermissions.getSessionId(), verifiedPermissions.getSessionId()) ||
            !Objects.equals(smAuthPermissions.getUserId(), verifiedPermissions.getUserId())
        ) {
            throw new DBCException("Token identity does not match the authentication result");
        }
        try {
            this.smCredentials = new SMCredentials(
                smAccessToken,
                verifiedPermissions.getUserId(),
                verifiedPermissions.getSessionId(),
                verifiedPermissions.getPermissions()
            );
            this.smSessionId = verifiedPermissions.getSessionId();
            setRefreshToken(smRefreshToken);
            setUserPermissions(verifiedPermissions.getPermissions());
            this.adminSecurityController = application.getAdminSecurityController(this);
            this.rmController = application.createResourceController(this, workspace);
            if (isSessionChanged) {
                if (smAuthPermissions.getUserId() != null) {
                    this.preferenceStore.updateAllUserPreferences(securityController.getCurrentUserParameters());
                } else {
                    this.preferenceStore.updateAllUserPreferences(Map.of());
                }
                setUser(smAuthPermissions.getUserId() == null ? null : new WebUser(securityController.getCurrentUser()));
                refreshAccessibleProjects();
            }
        } catch (DBException | RuntimeException e) {
            // Never retain partially installed authorization if initialization fails after token verification.
            try {
                reset();
            } catch (DBException resetError) {
                e.addSuppressed(resetError);
            }
            throw e;
        }
        return isSessionChanged;
    }

    public synchronized void refreshAccessibleProjects() throws DBException {
        this.accessibleProjectIds.clear();
        this.accessibleProjectIds.addAll(
            Arrays.stream(rmController.listAccessibleProjects()).map(RMProject::getId).collect(Collectors.toSet())
        );
    }

    public synchronized void refreshSMSession() throws DBException {
        if (smCredentials == null || refreshToken == null) {
            return;
        }
        var newTokens = securityController.refreshSession(refreshToken);
        setRefreshToken(newTokens.getSmRefreshToken());
        this.smCredentials = new SMCredentials(
            newTokens.getSmAccessToken(),
            smCredentials.getUserId(),
            smCredentials.getSmSessionId(),
            smCredentials.getPermissions()
        );
    }

    /**
     * reset the state as if the user is not logged in
     */
    public synchronized void reset() throws DBException {
        try {
            if (this.smCredentials != null) {
                this.securityController.logout();
            }
        } catch (Exception e) {
            log.error("Error logging out user", e);
        }
        setUserPermissions(getDefaultPermissions());
        this.smCredentials = null;
        this.user = null;
        this.securityController = application.createSecurityController(this);
        this.adminSecurityController = null;
        this.secretController = null;
    }

    @NotNull
    public SMController getSecurityController() {
        return securityController;
    }

    @Nullable
    @Override
    public SMCredentials getActiveUserCredentials() {
        return smCredentials;
    }

    public boolean isAuthorizedInSecurityManager() {
        return smCredentials != null;
    }

    public boolean isNonAnonymousUserAuthorizedInSM() {
        return isAuthorizedInSecurityManager() && getUser() != null;
    }

    public boolean isAnonymousUserAuthorizedInSM() {
        return isAuthorizedInSecurityManager() && getUser() == null;
    }

    @Nullable
    public WebUser getUser() {
        return user;
    }

    @Nullable
    public String getUserId() {
        return user == null ? null : user.getUserId();
    }

    protected void setUser(@Nullable WebUser user) {
        this.user = user;
    }

    @NotNull
    public SMAdminController getAdminSecurityController() {
        return adminSecurityController;
    }

    @Nullable
    public Set<String> getUserPermissions() {
        return userPermissions;
    }

    /**
     * reread the current user's permissions
     */
    public void refreshPermissions() throws DBException {
        if (isAuthorizedInSecurityManager()) {
            log.debug("refresh permissions " + getUserId() + " " + getSmSessionId());
            setUserPermissions(securityController.getTokenPermissions().getPermissions());
        } else {
            setUserPermissions(getDefaultPermissions());
        }
    }

    private void setUserPermissions(Set<String> permissions) {
        this.userPermissions = permissions;
    }

    @NotNull
    public synchronized DBSSecretController getSecretController() throws DBException {
        if (this.secretController == null) {
            this.secretController = application.getSecretController(this, workspace.getAuthContext());
        }
        return secretController;
    }

    @Nullable
    public synchronized String getSmSessionId() {
        return smSessionId;
    }

    @Nullable
    private Set<String> getDefaultPermissions() {
        return application.isAnonymousAccessEnabled() ? null : Set.of();
    }

    @NotNull
    public RMController getRmController() {
        return rmController;
    }

    @NotNull
    public DBFileController getFileController() {
        return fileController;
    }

    @NotNull
    public Set<String> getAccessibleProjectIds() {
        return accessibleProjectIds;
    }

    private void setRefreshToken(@Nullable String refreshToken) {
        this.refreshToken = refreshToken;
    }

    @NotNull
    public WebSessionPreferenceStore getPreferenceStore() {
        return preferenceStore;
    }
}
