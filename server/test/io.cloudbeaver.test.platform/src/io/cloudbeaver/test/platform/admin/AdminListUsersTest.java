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
package io.cloudbeaver.test.platform.admin;

import io.cloudbeaver.CloudbeaverMockTest;
import io.cloudbeaver.app.CEAppStarter;
import io.cloudbeaver.auth.provider.local.LocalAuthProvider;
import io.cloudbeaver.test.WebGQLClient;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.DBPPage;
import org.jkiss.dbeaver.model.auth.SMAuthStatus;
import org.jkiss.dbeaver.model.security.user.SMUserFilter;
import org.jkiss.utils.SecurityUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

public class AdminListUsersTest extends CloudbeaverMockTest {
    private static final String LIST_USERS = """
        query listUsers($page: PageInput!, $filter: AdminUserFilterInput!, $order: AdminUserOrderInput) {
          result: listUsers(page: $page, filter: $filter, order: $order) { userId }
        }""";

    private final String prefix = UUID.randomUUID() + "-";
    private final List<String> createdUsers = new ArrayList<>();
    private final WebGQLClient client = CEAppStarter.createClient();

    @BeforeEach
    void authenticate() throws Exception {
        CEAppStarter.authenticateTestUser(client);
    }

    @AfterEach
    void deleteUsers() throws Exception {
        for (String id : createdUsers) {
            CEAppStarter.getTestApp().getSecurityController().deleteUser(id);
        }
    }

    @Test
    void filterByMultipleRolesAndStatusBeforePaging() throws Exception {
        String a = createUser("a", true, "viewer");
        String b = createUser("b", true, "editor");
        String c = createUser("c", true, "viewer");
        createUser("d", false, "editor");
        createUser("e", true, "other");

        var filter = Map.of("userIdMask", prefix, "enabledState", true, "authRoles", List.of("editor", "viewer"));
        assertEquals(List.of(b, a), listUsers(filter, Map.of("field", "authRole"), 0, 2));
        assertEquals(List.of(c), listUsers(filter, Map.of("field", "authRole"), 2, 2));
        assertEquals(List.of(a, c, b), listUsers(filter, Map.of("field", "authRole", "ascending", false), 0, 3));
    }

    @Test
    void emptyRoleFilterIncludesAllUsers() throws Exception {
        String a = createUser("a", true, "viewer");
        String b = createUser("b", false, "editor");
        var filter = Map.of("userIdMask", prefix, "authRoles", List.of());

        assertEquals(List.of(b, a), listUsers(filter, Map.of("field", "enabled"), 0, 2));
        assertEquals(List.of(b, a), listUsers(filter, Map.of("field", "userId", "ascending", false), 0, 2));
    }

    @Test
    void rejectUnsupportedOrderField() throws Exception {
        var controller = CEAppStarter.getTestApp().getSecurityController();
        var filter = new SMUserFilter(new DBPPage(0, 2));
        filter.setOrderField("disabledBy");
        DBException error = assertThrows(DBException.class, () -> controller.findUsers(filter));
        assertEquals("Unsupported user ordering field", error.getMessage());
    }

    @Test
    void missingLastLoginIsAlwaysLast() throws Exception {
        String neverLoggedIn = createUser("a", true, "user");
        String loggedIn = createUser("b", true, "user");
        String password = SecurityUtils.makeDigest(UUID.randomUUID().toString());
        client.sendQuery("""
            query setUserCredentials($userId: ID!, $credentials: Object!) {
              result: setUserCredentials(userId: $userId, providerId: "local", credentials: $credentials)
            }""", Map.of("userId", loggedIn, "credentials", Map.of(LocalAuthProvider.CRED_PASSWORD, password)));
        var auth = CEAppStarter.authenticateTestUser(CEAppStarter.createClient(), Map.of(
            LocalAuthProvider.CRED_USER, loggedIn, LocalAuthProvider.CRED_PASSWORD, password
        ));
        assertEquals(SMAuthStatus.SUCCESS.name(), auth.get("authStatus"));

        for (boolean ascending : List.of(true, false)) {
            assertEquals(List.of(loggedIn, neverLoggedIn), listUsers(
                Map.of("userIdMask", prefix), Map.of("field", "lastLoginTime", "ascending", ascending), 0, 2
            ));
        }
    }

    @NotNull
    private String createUser(@NotNull String suffix, boolean enabled, @NotNull String role) throws Exception {
        String id = prefix + suffix;
        CEAppStarter.getTestApp().getSecurityController().createUser(id, Map.of(), enabled, role);
        createdUsers.add(id);
        return id;
    }

    @NotNull
    private List<String> listUsers(
        @NotNull Map<String, ?> filter,
        @NotNull Map<String, ?> order,
        int offset,
        int limit
    ) throws Exception {
        List<Map<String, String>> users = client.sendQuery(LIST_USERS, Map.of(
            "filter", filter, "order", order, "page", Map.of("offset", offset, "limit", limit)
        ));
        assertNotNull(users);
        return users.stream().map(user -> user.get("userId")).toList();
    }
}
