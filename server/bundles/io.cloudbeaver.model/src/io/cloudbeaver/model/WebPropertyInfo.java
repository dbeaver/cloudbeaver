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
package io.cloudbeaver.model;

import io.cloudbeaver.model.session.WebSession;
import io.cloudbeaver.server.CBConstants;
import org.jkiss.code.NotNull;
import org.jkiss.code.Nullable;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.*;
import org.jkiss.dbeaver.model.connection.DBPDriverConfigurationType;
import org.jkiss.dbeaver.model.impl.PropertyDescriptor;
import org.jkiss.dbeaver.model.impl.ProviderPropertyDescriptor;
import org.jkiss.dbeaver.model.meta.IPropertyValueListProvider;
import org.jkiss.dbeaver.model.meta.Property;
import org.jkiss.dbeaver.model.meta.PropertyConstraints;
import org.jkiss.dbeaver.model.meta.PropertyLength;
import org.jkiss.dbeaver.model.preferences.DBPPropertyDescriptor;
import org.jkiss.dbeaver.model.preferences.DBPPropertySource;
import org.jkiss.dbeaver.registry.settings.ProductSettingDescriptor;
import org.jkiss.dbeaver.runtime.properties.ObjectPropertyDescriptor;
import org.jkiss.utils.ArrayUtils;
import org.jkiss.utils.CommonUtils;

import java.lang.reflect.Array;
import java.util.*;

/**
 * Web connection info
 */
public class WebPropertyInfo {
    @NotNull
    private final WebSession session;
    @NotNull
    private final DBPPropertyDescriptor property;
    @Nullable
    private final DBPPropertySource propertySource;
    @Nullable
    private final String groupId;

    public WebPropertyInfo(
        @NotNull WebSession session,
        @NotNull DBPPropertyDescriptor property,
        @Nullable DBPPropertySource propertySource
    ) {
        this(session, property, propertySource, null);
    }

    public WebPropertyInfo(
        @NotNull WebSession session,
        @NotNull DBPPropertyDescriptor property,
        @Nullable DBPPropertySource propertySource,
        @Nullable String groupId
    ) {
        this.groupId = groupId;
        this.session = session;
        this.property = property;
        this.propertySource = propertySource;
    }

    public WebPropertyInfo(@NotNull WebSession session, @NotNull DBPPropertyDescriptor property) {
        this(session, property, null);
    }

    ///////////////////////////////////
    // General properties
    ///////////////////////////////////

    @NotNull
    @Property
    public String getId() {
        return CommonUtils.toString(property.getId());
    }

    @NotNull
    @Property
    public String getDisplayName() {
        if (property instanceof DBPNamedObjectLocalized localized) {
            return localized.getLocalizedName(session.getLocale());
        } else {
            return property.getDisplayName();
        }
    }

    @Nullable
    @Property
    public String getDescription() {
        if (property instanceof DBPObjectWithDescriptionLocalized localized) {
            return localized.getLocalizedDescription(session.getLocale());
        } else {
            return property.getDescription();
        }
    }

    @Nullable
    @Property
    public String getDocumentationPath() {
        if (property instanceof ProductSettingDescriptor productSettingDescriptor) {
            return productSettingDescriptor.getDocumentationPath();
        }
        return null;
    }

    @Nullable
    @Property
    public String getHint() {
        return property.getHint();
    }

    @Property
    public int getOrder() {
        return property instanceof ObjectPropertyDescriptor ? ((ObjectPropertyDescriptor) property).getOrderNumber() : -1;
    }

    @Nullable
    @Property
    public String getGroupId() {
        return groupId;
    }

    @Nullable
    @Property
    public String getCategory() {
        if (property instanceof PropertyDescriptor descriptor) {
            return descriptor.getLocalizedCategory(session.getLocale());
        }
        return property.getCategory();
    }

    @Nullable
    @Property
    public String getType() {
        return getDataType();
    }

    @Nullable
    @Property
    public String getDataType() {
        Class<?> dataType = property.getDataType();
        return dataType == null ? null : dataType.getSimpleName();
    }

    @NotNull
    @Property
    public PropertyLength getLength() {
        return property.getLength();
    }

    @Nullable
    @Property
    public Object getDefaultValue() throws DBException {
        Object defaultValue = property.getDefaultValue();
        if (property instanceof ObjectPropertyDescriptor && defaultValue == null) {
            return getValue();
        }
        return defaultValue;
    }

    @Nullable
    @Property
    public PropertyConstraints getConstraints() {
        return property instanceof ObjectPropertyDescriptor descriptor ? descriptor.getConstraints() : null;
    }

    @Nullable
    @Property
    public Object getValue() throws DBException {
        Object value = propertySource == null ? null : propertySource.getPropertyValue(session.getProgressMonitor(), property.getId());
        if (property instanceof ObjectPropertyDescriptor opd &&
            (opd.isPassword() || opd.isHidden())
        ) {
            return maskValue(value);
        } else if (property instanceof PropertyDescriptor pd) {
            String[] features = pd.getFeatures();
            if (features != null && ArrayUtils.contains(features, DBConstants.PROP_FEATURE_PASSWORD)) {
                return maskValue(value);
            }
        }
        return value == null ? null : makePropertyValue(value);
    }

    @Nullable
    @Property
    public Object[] getValidValues() {
        if (property instanceof IPropertyValueListProvider) {
            Object[] possibleValues = ((IPropertyValueListProvider) property).getPossibleValues(
                propertySource == null ? null : propertySource.getEditableValue());
            if (possibleValues != null) {
                Object[] validValues = new Object[possibleValues.length];
                for (int i = 0; i < possibleValues.length; i++) {
                    validValues[i] = makePropertyValue(possibleValues[i]);
                }
                return validValues;
            }
        }
        return null;
    }

    @Property
    public boolean isAllowCustomValue() {
        return property instanceof IPropertyValueListProvider<?> valueListProvider &&
            valueListProvider.allowCustomValue();
    }

    @NotNull
    @Property
    public String[] getFeatures() {
        String[] features = property.getFeatures();
        return features == null ? new String[0] : features;
    }

    @NotNull
    @Property
    public String[] getSupportedConfigurationTypes() {
        if (property instanceof ProviderPropertyDescriptor) {
            return ((ProviderPropertyDescriptor) property).getConfigurationTypes().stream()
                .map(DBPDriverConfigurationType::toString)
                .toArray(String[]::new);
        }
        return new String[0];
    }

    @Property
    public boolean isRequired() {
        return property.isRequired();
    }

    public boolean hasFeature(@NotNull String feature) {
        return property.hasFeature(feature);
    }

    public boolean hasAnyFeature(@NotNull List<String> features) {
        for (String feature : features) {
            if (hasFeature(feature)) {
                return true;
            }
        }
        return false;
    }

    @NotNull
    @Override
    public String toString() {
        return CommonUtils.toString(property.getId());
    }

    @Nullable
    private Object makePropertyValue(@Nullable Object value) {
        if (value == null) {
            return null;
//        } else if (value instanceof DBSObject) {
//            return new WebDatabaseObjectInfo(session, (DBSObject) value);
        } else if (value instanceof DBPObject) {
            Map<String, Object> basicInfo = new LinkedHashMap<>();
            //WebBasicObjectInfo objectInfo = new WebBasicObjectInfo();
            if (value instanceof DBPNamedObject) {
                basicInfo.put("displayName", ((DBPNamedObject) value).getName());
            } else {
                basicInfo.put("value", CommonUtils.toString(value));
            }
            if (value instanceof DBPObjectWithDescription) {
                String description = ((DBPObjectWithDescription) value).getDescription();
                if (!CommonUtils.isEmpty(description)) {
                    basicInfo.put("description", description);
                }
            }
            if (value instanceof DBPObjectWithLongId) {
                basicInfo.put("id", ((DBPObjectWithLongId) value).getObjectId());
            }
            if (value instanceof DBPQualifiedObject) {
                basicInfo.put("fullName", ((DBPQualifiedObject) value).getFullyQualifiedName(DBPEvaluationContext.UI));
            }
            if (value instanceof DBPUniqueObject) {
                basicInfo.put("uniqueName", ((DBPUniqueObject) value).getUniqueName());
            }
            return basicInfo;
        } else if (value instanceof Collection) {
            List<Object> result = new ArrayList<>();
            for (Object item : (Collection<?>)value) {
                result.add(makePropertyValue(item));
            }
            return result;
        } else if (value.getClass().isArray()) {
            List<Object> result = new ArrayList<>();
            int length = Array.getLength(value);
            for (int i = 0; i < length; i++) {
                result.add(makePropertyValue(Array.get(value, i)));
            }
            return result;
        } else if (value instanceof Enum<?> enumValue) {
            return new WebBasicEnumObjectInfo(enumValue.toString(), enumValue.name());
        }
        Class<?> dataType = property.getDataType();
        if (dataType == Boolean.class || dataType == Boolean.TYPE) {
            return Boolean.valueOf(value.toString());
        }
        return CommonUtils.toString(value);
    }

    @Nullable
    @Property
    public List<String> getScopes() {
        if (property instanceof ProductSettingDescriptor productSettingDescriptor) {
            return productSettingDescriptor.getScopes();
        }
        return null;
    }

    /**
     * Returns expression for a visibility of a property.
     */
    @Nullable
    @Property
    public List<Condition> getConditions() {
        if (!(property instanceof DBPConditionalProperty conditionalProperty)) {
            return null;
        }
        List<Condition> conditions = new ArrayList<>();
        String visibleExpr = conditionalProperty.getHideExpression();
        if (CommonUtils.isNotEmpty(visibleExpr)) {
            conditions.add(new Condition(visibleExpr, Condition.Type.HIDE));
        }
        String activeExpr = conditionalProperty.getReadOnlyExpression();
        if (CommonUtils.isNotEmpty(activeExpr)) {
            conditions.add(new Condition(activeExpr, Condition.Type.READ_ONLY));
        }
        return conditions;
    }

    public record Condition(@NotNull String expression, @NotNull Type conditionType) {
        public enum Type {
            HIDE,
            READ_ONLY
        }
    }

    @NotNull
    private static String maskValue(@Nullable Object value) {
        if (value == null || value.toString().isEmpty()) {
            return "";
        } else {
            return CBConstants.SECURED_VALUE;
        }
    }
}
