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
package io.cloudbeaver.auth.provider.local;

import org.bouncycastle.crypto.generators.Argon2BytesGenerator;
import org.bouncycastle.crypto.params.Argon2Parameters;
import org.jkiss.code.NotNull;
import org.jkiss.dbeaver.DBException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.regex.Pattern;

public class LocalV2AuthProvider extends LocalAuthProvider {
    private static final String PREHASH_PREFIX = "v2:";
    private static final byte[] PREHASH_CONTEXT = "CloudBeaver local-v2\0".getBytes(StandardCharsets.UTF_8);
    private static final Pattern PREHASH = Pattern.compile(PREHASH_PREFIX + "[0-9a-f]{64}");
    private static final int SALT_BYTES = 16;
    private static final int HASH_BYTES = 32;
    private static final int MEMORY_KIB = 19 * 1024;
    private static final int ITERATIONS = 2;
    private static final int PARALLELISM = 1;
    private static final String STORAGE_PREFIX = "$argon2id$v=19$m=" + MEMORY_KIB + ",t=" + ITERATIONS + ",p=" + PARALLELISM + "$";
    private static final SecureRandom RANDOM = new SecureRandom();

    @NotNull
    @Override
    protected String getProviderId() {
        return LocalAuthProviderConstants.V2_PROVIDER_ID;
    }

    @Override
    protected boolean matchesLoginPassword(
        @NotNull String userName,
        @NotNull String clientPassword,
        @NotNull String storedPasswordHash
    ) {
        return matchesPassword(userName, clientPassword, storedPasswordHash);
    }

    @Override
    protected boolean matchesPassword(
        @NotNull String userName,
        @NotNull String clientPassword,
        @NotNull String storedPasswordHash
    ) {
        return verifyPassword(clientPassword, storedPasswordHash);
    }

    @NotNull
    public static String prehashPassword(@NotNull String password) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(PREHASH_CONTEXT);
            return PREHASH_PREFIX + HexFormat.of().formatHex(digest.digest(password.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }

    @NotNull
    public static String hashPassword(@NotNull String clientPassword) throws DBException {
        if (!PREHASH.matcher(clientPassword).matches()) {
            throw new DBException("Invalid local-v2 password format");
        }
        byte[] salt = new byte[SALT_BYTES];
        RANDOM.nextBytes(salt);
        Base64.Encoder encoder = Base64.getEncoder().withoutPadding();
        return STORAGE_PREFIX + encoder.encodeToString(salt) + "$" + encoder.encodeToString(deriveHash(clientPassword, salt));
    }

    public static boolean verifyPassword(@NotNull String clientPassword, @NotNull String storedHash) {
        if (!PREHASH.matcher(clientPassword).matches() || !storedHash.startsWith(STORAGE_PREFIX)) {
            return false;
        }
        // Only accept the supported parameter set; never allocate memory using values read from the database.
        String[] fields = storedHash.substring(STORAGE_PREFIX.length()).split("\\$", -1);
        if (fields.length != 2 || fields[0].length() != 22 || fields[1].length() != 43) {
            return false;
        }
        try {
            byte[] salt = Base64.getDecoder().decode(fields[0]);
            byte[] expected = Base64.getDecoder().decode(fields[1]);
            return MessageDigest.isEqual(expected, deriveHash(clientPassword, salt));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    @NotNull
    private static byte[] deriveHash(@NotNull String clientPassword, @NotNull byte[] salt) {
        Argon2BytesGenerator generator = new Argon2BytesGenerator();
        generator.init(new Argon2Parameters.Builder(Argon2Parameters.ARGON2_id)
            .withVersion(Argon2Parameters.ARGON2_VERSION_13)
            .withMemoryAsKB(MEMORY_KIB)
            .withIterations(ITERATIONS)
            .withParallelism(PARALLELISM)
            .withSalt(salt)
            .build());
        byte[] output = new byte[HASH_BYTES];
        generator.generateBytes(HexFormat.of().parseHex(clientPassword.substring(PREHASH_PREFIX.length())), output);
        return output;
    }
}
