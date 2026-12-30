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
import io.cloudbeaver.test.WebGQLClient;
import org.jkiss.dbeaver.DBException;
import org.jkiss.dbeaver.model.data.json.JSONUtils;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

public class AdminListPageTest extends CloudbeaverMockTest {
    @Test
    public void testUserPages() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        var controller = CEAppStarter.getTestApp().getSecurityController();
        List<String> ids = List.of("page-test-a", "page-test-b", "page-test-c");
        try {
            for (String id : ids) {
                String role = id.equals(ids.getLast()) ? "admin" : "user";
                controller.createUser(id, Map.of(), !id.equals(ids.getFirst()), role);
            }
            String query = """
                query($page: PageInput) {
                    result: adminListUsersPage(
                        filter: {userIdMask: "page-test-"}
                        sort: {field: "enabled", desc: true}
                        page: $page
                    ) { hasMore objects { userId } }
                }""";
            for (boolean desc : List.of(false, true)) {
                Map<String, Object> users = client.sendQuery("""
                    query($desc: Boolean!) {
                        result: adminListUsersPage(sort: {field: "lastLoginTime", desc: $desc}) {
                            hasMore objects { userId lastLoginTime }
                        }
                    }""", Map.of("desc", desc));
                Assertions.assertEquals(false, users.get("hasMore"));
                var objects = JSONUtils.getObjectList(users, "objects");
                Assertions.assertNotNull(objects.getFirst().get("lastLoginTime"));
                Assertions.assertNull(objects.getLast().get("lastLoginTime"));
            }
            var a = Map.of("userId", ids.get(0));
            var b = Map.of("userId", ids.get(1));
            var c = Map.of("userId", ids.get(2));
            Assertions.assertEquals(
                Map.of("hasMore", false, "objects", List.of(b)),
                client.sendQuery("""
                    query {
                        result: adminListUsersPage(
                            filter: {userIdMask: "page-test-", enabledState: true, authRoles: ["user"]}
                            page: {limit: 1}
                        ) { hasMore objects { userId } }
                    }""", Map.of())
            );
            Assertions.assertEquals(
                List.of(c),
                client.sendQuery("""
                    query {
                        result: listUsers(filter: {userIdMask: "page-test-", authRoles: ["admin"]}, page: {}) { userId }
                    }""", Map.of())
            );
            Assertions.assertEquals(
                Map.of("hasMore", false, "objects", List.of(b, c, a)),
                client.sendQuery(query, Map.of())
            );
            Assertions.assertEquals(
                Map.of("hasMore", true, "objects", List.of(b, c)),
                client.sendQuery(query, Map.of("page", Map.of("limit", 2)))
            );
            Assertions.assertEquals(
                Map.of("hasMore", false, "objects", List.of(a)),
                client.sendQuery(query, Map.of("page", Map.of("limit", 1, "offset", 2)))
            );
            Assertions.assertEquals(
                Map.of("hasMore", false, "objects", List.of(c, b)),
                client.sendQuery("""
                    query {
                        result: adminListUsersPage(
                            filter: {userIdMask: "page-test-", enabledState: true}
                            sort: {field: "userId", desc: true}
                        ) { hasMore objects { userId } }
                    }""", Map.of())
            );
            Assertions.assertEquals(
                List.of(a, b, c),
                client.sendQuery("""
                    query { result: listUsers(filter: {userIdMask: "page-test-", authRoles: []}, page: {}) { userId } }
                    """, Map.of())
            );
        } finally {
            for (String id : ids) {
                controller.deleteUser(id);
            }
        }
    }

    @Test
    public void testUnsupportedSortField() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        DBException error = Assertions.assertThrows(DBException.class, () -> client.sendQuery("""
            query($field: String!) {
                result: adminListUsersPage(sort: {field: $field}) { hasMore }
            }""", Map.of("field", "teamName")));
        Assertions.assertTrue(error.getMessage().contains("Unsupported sort field: teamName"));
    }

    @Test
    public void testLargeUserTeamLookup() throws Exception {
        var controller = CEAppStarter.getTestApp().getSecurityController();
        var ids = new LinkedHashSet<String>();
        for (int i = 0; i < 1000; i++) {
            ids.add("missing-user-" + i);
        }
        ids.add("test");
        var teams = controller.getUsersTeams(ids);
        Assertions.assertEquals(ids, teams.keySet());
        Assertions.assertTrue(teams.get("test").length > 0);
        Assertions.assertEquals(0, teams.get("missing-user-0").length);
    }

    @Test
    public void testTeamPages() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        var controller = CEAppStarter.getTestApp().getSecurityController();
        String first = "page-team-a";
        String second = "page-team-b";
        controller.createTeam(first, "Page Z", null, "test");
        try {
            controller.createTeam(second, "Page A", null, "test");
            String query = """
                query($page: PageInput, $id: ID) {
                    result: adminListTeamsPage(teamId: $id, sort: {field: "teamName"}, page: $page) {
                        hasMore objects { teamId }
                    }
                }""";
            Map<String, Object> all = client.sendQuery(query, Map.of());
            Assertions.assertEquals(false, all.get("hasMore"));
            var teams = JSONUtils.getObjectList(all, "objects");
            var a = Map.of("teamId", first);
            var b = Map.of("teamId", second);
            Assertions.assertEquals(List.of(b, a), teams.stream().filter(t -> t.equals(a) || t.equals(b)).toList());
            List<?> legacy = client.sendQuery("query { result: listTeams { teamId } }", Map.of());
            Assertions.assertEquals(legacy.size(), teams.size());
            Assertions.assertEquals(
                Map.of("hasMore", false, "objects", legacy.reversed()),
                client.sendQuery("""
                    query {
                        result: adminListTeamsPage(sort: {field: "teamId", desc: true}) { hasMore objects { teamId } }
                    }
                    """, Map.of())
            );
            for (int i = 0; i < teams.size(); i++) {
                Assertions.assertEquals(
                    Map.of("hasMore", i + 1 < teams.size(), "objects", List.of(teams.get(i))),
                    client.sendQuery(query, Map.of("page", Map.of("offset", i, "limit", 1)))
                );
            }
            Assertions.assertEquals(
                Map.of("hasMore", false, "objects", List.of()),
                client.sendQuery(query, Map.of("id", first, "page", Map.of("offset", 1)))
            );
        } finally {
            controller.deleteTeam(first, true);
            controller.deleteTeam(second, true);
        }
    }
}
