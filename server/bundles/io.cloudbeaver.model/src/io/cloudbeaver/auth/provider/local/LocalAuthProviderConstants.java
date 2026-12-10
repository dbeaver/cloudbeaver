/*
 * DBeaver - Universal Database Manager
 * Copyright (C) 2010-2024 DBeaver Corp and others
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

package io.cloudbeaver.auth.provider.local;

import io.cloudbeaver.model.app.ServletAuthConfiguration;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;

import java.util.List;

//TODO remove after CBDatabase refactoring
public class LocalAuthProviderConstants {
    public static final String PROVIDER_ID = "local";
    public static final String PROVIDER_V2_ID = "local-v2";
    public static final String CRED_USER = "user";
    public static final String CRED_DISPLAY_NAME = "displayName";
    public static final String CRED_PASSWORD = "password";

    public static boolean isLocalProvider(@Nullable String providerId) {
        return PROVIDER_ID.equals(providerId) || PROVIDER_V2_ID.equals(providerId);
    }

    @Nullable
    public static String getBootstrapLocalProvider(@NotNull ServletAuthConfiguration configuration) {
        List<String> enabledProviders = getEnabledLocalProviders(configuration);
        String defaultProvider = configuration.getDefaultAuthProvider();
        if (defaultProvider != null && enabledProviders.contains(defaultProvider)) {
            return defaultProvider;
        }
        return enabledProviders.isEmpty() ? null : enabledProviders.getFirst();
    }

    @NotNull
    public static List<String> getEnabledLocalProviders(@NotNull ServletAuthConfiguration configuration) {
        return List.of(PROVIDER_V2_ID, PROVIDER_ID).stream().filter(configuration::isAuthProviderEnabled).toList();
    }
}
