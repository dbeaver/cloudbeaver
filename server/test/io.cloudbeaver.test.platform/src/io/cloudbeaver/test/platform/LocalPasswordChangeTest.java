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
package io.cloudbeaver.test.platform;

import io.cloudbeaver.auth.provider.local.LocalAuthProviderConstants;
import io.cloudbeaver.model.app.ServletAuthApplication;
import io.cloudbeaver.model.app.ServletAuthConfiguration;
import io.cloudbeaver.model.session.WebAuthInfo;
import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.model.user.WebUser;
import io.cloudbeaver.service.auth.WebUserInfo;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.auth.SMAuthConfigurationReference;
import org.jkiss.dbeaver.model.auth.SMAuthInfo;
import org.jkiss.dbeaver.model.security.user.SMAuthPermissions;
import org.jkiss.dbeaver.model.security.user.SMUser;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;

import java.util.Map;
import java.util.Set;

public class LocalPasswordChangeTest {
    private static final String SSO_PROVIDER_ID = "sso";
    private static final String LOCAL = LocalAuthProviderConstants.PROVIDER_ID;
    private static final String LOCAL_V2 = LocalAuthProviderConstants.PROVIDER_V2_ID;
    private static final Map<SMAuthConfigurationReference, Object> LOCAL_AUTH_DATA =
        Map.of(new SMAuthConfigurationReference(LOCAL, null), Map.of());

    @ParameterizedTest
    @ValueSource(strings = {LOCAL, LOCAL_V2})
    public void usesTheLocalProviderThatAuthenticatedTheSession(@NotNull String providerId) {
        Assertions.assertEquals(providerId, WebUserInfo.findLocalPasswordChangeProviderId(session(
            providerId, mainAuth(Map.of(new SMAuthConfigurationReference(providerId, null), Map.of())), LOCAL, LOCAL_V2
        )));
    }

    @Test
    public void rejectsSsoEvenIfBothLocalProvidersAreEnabled() {
        Assertions.assertNull(WebUserInfo.findLocalPasswordChangeProviderId(session(
            SSO_PROVIDER_ID,
            mainAuth(Map.of(new SMAuthConfigurationReference(SSO_PROVIDER_ID, "sso-config"), Map.of())),
            LOCAL, LOCAL_V2
        )));
    }

    @Test
    public void rejectsDisabledPrimaryProviderEvenIfTheOtherLocalProviderIsEnabled() {
        Assertions.assertNull(WebUserInfo.findLocalPasswordChangeProviderId(session(LOCAL, mainAuth(LOCAL_AUTH_DATA), LOCAL_V2)));
    }

    @Test
    public void doesNotTreatAmbiguousRestoredCredentialsAsPrimary() {
        var auth = mainAuth(Map.of(
            new SMAuthConfigurationReference(LOCAL, null), Map.of(),
            new SMAuthConfigurationReference(SSO_PROVIDER_ID, "sso-config"), Map.of()
        ));
        Assertions.assertNull(WebUserInfo.findLocalPasswordChangeProviderId(session(LOCAL, auth, LOCAL, LOCAL_V2)));
    }

    @NotNull
    private static SMAuthInfo mainAuth(@NotNull Map<SMAuthConfigurationReference, Object> authData) {
        return SMAuthInfo.successMainSession(
            "test-attempt", "access-token", null, new SMAuthPermissions("test-user", "sm-session", Set.of()),
            authData, null, "session"
        );
    }

    @NotNull
    private static WebSession session(
        @NotNull String principalProviderId,
        @NotNull SMAuthInfo auth,
        @NotNull String... enabledProviders
    ) {
        var session = Mockito.mock(WebSession.class);
        var principal = Mockito.mock(WebAuthInfo.class);
        var application = Mockito.mock(ServletAuthApplication.class);
        var configuration = Mockito.mock(ServletAuthConfiguration.class);
        Mockito.when(session.getUser()).thenReturn(new WebUser(new SMUser("test-user", true, null)));
        Mockito.when(session.getAuthInfo(null)).thenReturn(principal);
        Mockito.when(principal.getAuthProvider()).thenReturn(principalProviderId);
        Mockito.when(principal.getAuthInfo()).thenReturn(auth);
        Mockito.when(session.getApplication()).thenReturn(application);
        Mockito.when(application.getAuthConfiguration()).thenReturn(configuration);
        for (String providerId : enabledProviders) {
            Mockito.when(configuration.isAuthProviderEnabled(providerId)).thenReturn(true);
        }
        return session;
    }
}
