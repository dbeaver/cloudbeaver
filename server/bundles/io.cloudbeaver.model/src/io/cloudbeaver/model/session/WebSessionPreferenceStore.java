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

import org.eclipse.core.runtime.ListenerList;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.impl.preferences.AbstractUserPreferenceStore;
import org.jkiss.dbeaver.model.preferences.DBPPreferenceStore;
import org.jkiss.utils.CommonUtils;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;
import java.util.stream.Collectors;

public class WebSessionPreferenceStore extends AbstractUserPreferenceStore {

    @NotNull
    private final WebUserContext userContext;
    private final ListenerList<Consumer<Set<String>>> preferenceUpdateListeners = new ListenerList<>();

    public WebSessionPreferenceStore(
        @NotNull WebUserContext userContext,
        @NotNull DBPPreferenceStore parentStore
    ) {
        super(parentStore);
        this.userContext = userContext;
    }

    @NotNull
    public Map<String, Object> getCustomUserParameters() {
        return userPreferences;
    }

    public void addPreferenceUpdateListener(@NotNull Consumer<Set<String>> listener) {
        preferenceUpdateListeners.add(listener);
    }

    public void removePreferenceUpdateListener(@NotNull Consumer<Set<String>> listener) {
        preferenceUpdateListeners.remove(listener);
    }

    @Override
    public void updateAllUserPreferences(@NotNull Map<String, Object> newUserPreferences) {
        if (!userPreferences.equals(newUserPreferences)) {
            Map<String, String> previousValues = new HashMap<>();
            userPreferences.keySet().forEach(name -> previousValues.put(name, getString(name)));
            newUserPreferences.keySet().forEach(name -> previousValues.putIfAbsent(name, getString(name)));
            super.updateAllUserPreferences(newUserPreferences);
            firePreferenceChanges(previousValues);
        }
    }

    // to avoid redundant sm api call
    public void updatePreferenceValues(@NotNull Map<String, Object> newValues) throws DBException {
        if (userContext.getUser() != null) {
            userContext.getSecurityController().setCurrentUserParameters(newValues);
        }
        Map<String, String> previousValues = new HashMap<>();
        newValues.forEach((name, value) -> {
            previousValues.put(name, getString(name));
            if (value == null) {
                userPreferences.remove(name);
            } else {
                userPreferences.put(name, value);
            }
        });
        firePreferenceChanges(previousValues);
    }

    private void firePreferenceChanges(@NotNull Map<String, String> previousValues) {
        Set<String> changedProperties = previousValues.entrySet().stream()
            .filter(entry -> !Objects.equals(entry.getValue(), getString(entry.getKey())))
            .map(Map.Entry::getKey)
            .collect(Collectors.toUnmodifiableSet());
        if (!changedProperties.isEmpty()) {
            preferenceUpdateListeners.forEach(listener -> listener.accept(changedProperties));
        }
    }

    @Override
    protected void setUserPreference(String name, Object value) {
        throw new RuntimeException("Not implemented");
    }

    @Override
    public String getDefaultString(@NotNull String name) {
        return parentStore.getDefaultString(name);
    }

    @Override
    public boolean isDefault(@NotNull String name) {
        return !userPreferences.containsKey(name) && parentStore.isDefault(name);
    }

    @Override
    public boolean needsSaving() {
        return false;
    }

    @Override
    public void setToDefault(@NotNull String name) {
        throw new RuntimeException("Not implemented");
    }

    @Override
    public void save() throws IOException {
        throw new RuntimeException("Not implemented");
    }

    public boolean getUserPreferenceBoolean(@NotNull String name, boolean fallbackValue) {
        String value = CommonUtils.toString(userPreferences.get(name));
        if (value.isEmpty()) {
            return fallbackValue;
        } else {
            return toBoolean(value);
        }
    }
}
