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
package io.cloudbeaver.service.ai;

import io.cloudbeaver.CloudbeaverMockTest;
import io.cloudbeaver.app.CEAppStarter;
import io.cloudbeaver.test.WebGQLClient;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.model.ai.AIConstants;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

public class WebServiceAIModelListTest extends CloudbeaverMockTest {
    private static final String LIST_MODELS = """
        query listModels($engineId: ID!, $profileId: ID, $settings: AIEngineConfig, $refreshCatalog: Boolean) {
          result: aiListEngineModels(engineId: $engineId, profileId: $profileId, settings: $settings, refreshCatalog: $refreshCatalog) {
            id
          }
        }
        """;
    private static final String LIST_MODELS_LEGACY = """
        query getEngineModels($engineId: ID!, $profileId: ID, $settings: AIEngineConfig) {
          result: aiListEngineModels(engineId: $engineId, profileId: $profileId, settings: $settings) {
            id
            contextWindowSize
            defaultTemperature
            features
          }
        }
        """;
    private static final String CREATE_PROFILE = """
        mutation createProfile($config: AIConfigurationProfileInput!) {
          result: aiCreateProfile(config: $config) { id }
        }
        """;
    private static final String DELETE_PROFILE = """
        mutation deleteProfile($profileId: ID!) {
          result: aiDeleteProfile(profileId: $profileId)
        }
        """;
    private static final String LIST_ENGINES = """
        query {
          result: aiListEngines { id modelDiscoverySource }
        }
        """;
    private static final String OLLAMA_ENDPOINT = "http://127.0.0.1:1";

    @ParameterizedTest
    @CsvSource({"true,true", "true,false", "false,true", "false,false"})
    public void unsavedOllamaProfileDoesNotContactEndpoint(boolean global, boolean refresh) throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);

        List<Map<String, Object>> models = client.sendQuery(LIST_MODELS, Map.of(
            "engineId", "ollama",
            "settings", Map.of("properties", Map.of(
                AIConstants.AI_GLOBAL_PROPERTY, global,
                AIConstants.AI_MODEL_PROPERTY, "manual-model",
                AIConstants.AI_CONTEXT_SIZE_PROPERTY, 4096,
                "hostname", OLLAMA_ENDPOINT,
                "timeout", 1
            )),
            "refreshCatalog", refresh
        ));

        Assertions.assertTrue(models.isEmpty());
    }

    @Test
    public void ollamaDiscoveryUsesSavedEndpointOnlyOnExplicitRefresh() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        String profileId = UUID.randomUUID().toString();

        try (ServerSocket ollama = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
            ollama.setSoTimeout(10_000);
            String endpoint = "http://127.0.0.1:" + ollama.getLocalPort();
            client.sendQuery(CREATE_PROFILE, Map.of("config", Map.of(
                "profileId", profileId,
                "profileName", "Ollama model list " + profileId,
                "engineId", "ollama",
                "configuration", Map.of("properties", Map.of(
                    AIConstants.AI_GLOBAL_PROPERTY, true,
                    AIConstants.AI_MODEL_PROPERTY, "manual-model",
                    AIConstants.AI_CONTEXT_SIZE_PROPERTY, 4096,
                    "hostname", endpoint,
                    "timeout", 2
                ))
            )));
            try {
                CompletableFuture<String> requestLine = CompletableFuture.supplyAsync(() -> respondToModelRequest(ollama));
                List<Map<String, Object>> automaticModels = client.sendQuery(LIST_MODELS_LEGACY, Map.of(
                    "engineId", "ollama",
                    "profileId", profileId,
                    "settings", Map.of("properties", Map.of("hostname", OLLAMA_ENDPOINT))
                ));
                Assertions.assertTrue(automaticModels.isEmpty());
                Assertions.assertFalse(requestLine.isDone());

                List<Map<String, Object>> refreshedModels = client.sendQuery(LIST_MODELS, Map.of(
                    "engineId", "ollama",
                    "profileId", profileId,
                    "refreshCatalog", true,
                    "settings", Map.of("properties", Map.of("hostname", OLLAMA_ENDPOINT))
                ));
                Assertions.assertEquals(List.of(Map.of("id", "installed-model:latest")), refreshedModels);
                Assertions.assertEquals("GET /api/tags HTTP/1.1", requestLine.get(5, TimeUnit.SECONDS));
            } finally {
                client.sendQuery(DELETE_PROFILE, Map.of("profileId", profileId));
            }
        }
    }

    @Test
    public void engineListIncludesModelDiscoverySource() throws Exception {
        WebGQLClient client = CEAppStarter.createClient();
        CEAppStarter.authenticateTestUser(client);
        List<Map<String, Object>> engines = client.sendQuery(LIST_ENGINES, Map.of());

        Assertions.assertTrue(engines.contains(Map.of("id", "ollama", "modelDiscoverySource", "ENDPOINT")));
        Assertions.assertTrue(engines.contains(Map.of("id", "openai", "modelDiscoverySource", "CATALOG")));
    }

    @NotNull
    private static String respondToModelRequest(@NotNull ServerSocket server) {
        try (var socket = server.accept()) {
            socket.setSoTimeout(5_000);
            BufferedReader request = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
            String requestLine = request.readLine();
            for (String line; (line = request.readLine()) != null && !line.isEmpty();) {
                // Consume the headers before sending the model list.
            }
            String body = "{\"models\":[{\"name\":\"installed-model:latest\"}]}";
            String response = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                + body.length() + "\r\nConnection: close\r\n\r\n" + body;
            socket.getOutputStream().write(response.getBytes(StandardCharsets.US_ASCII));
            return requestLine;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
