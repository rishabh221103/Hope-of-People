package com.hop.admin;

import com.hop.admin.bootstrap.AdminBootstrap;
import com.hop.user.entity.Role;
import com.hop.user.entity.User;
import com.hop.user.repository.RoleRepository;
import com.hop.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.HashSet;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
public class AdminBootstrapTest {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RoleRepository roleRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private AdminBootstrap adminBootstrap;

    @BeforeEach
    void setUp() {
        adminBootstrap = new AdminBootstrap(userRepository, roleRepository, passwordEncoder);
    }

    @Test
    @DisplayName("Creates admin when enabled and valid variables are set")
    void testCreatesAdminWhenEnabledAndConfigured() {
        String email = "bootstrap_admin_" + System.currentTimeMillis() + "@example.com";
        String plainPassword = "SuperSecurePassword123!";

        ReflectionTestUtils.setField(adminBootstrap, "bootstrapEnabled", true);
        ReflectionTestUtils.setField(adminBootstrap, "adminEmail", email);
        ReflectionTestUtils.setField(adminBootstrap, "adminPassword", plainPassword);
        ReflectionTestUtils.setField(adminBootstrap, "adminName", "admin");

        adminBootstrap.run(new DefaultApplicationArguments());

        Optional<User> createdOpt = userRepository.findByEmail(email);
        assertTrue(createdOpt.isPresent(), "Admin user should have been created in database.");

        User admin = createdOpt.get();
        assertEquals("admin", admin.getFirstName());
        assertEquals("Admin", admin.getLastName());
        assertEquals("ACTIVE", admin.getStatus());

        // Verify role format in separate user_roles table mapping
        assertTrue(admin.getRoles().stream().anyMatch(r -> "ROLE_ADMIN".equals(r.getName())),
                "User must have ROLE_ADMIN assigned.");

        // Verify password is encrypted with PasswordEncoder
        assertTrue(passwordEncoder.matches(plainPassword, admin.getPasswordHash()),
                "Password hash must match plain password via PasswordEncoder.");
        assertNotEquals(plainPassword, admin.getPasswordHash(),
                "Password must be stored as a hash, not in plain text.");
    }

    @Test
    @DisplayName("Does nothing when bootstrap-enabled is false")
    void testDoesNothingWhenDisabled() {
        String email = "disabled_admin_" + System.currentTimeMillis() + "@example.com";

        ReflectionTestUtils.setField(adminBootstrap, "bootstrapEnabled", false);
        ReflectionTestUtils.setField(adminBootstrap, "adminEmail", email);
        ReflectionTestUtils.setField(adminBootstrap, "adminPassword", "SuperSecurePassword123!");
        ReflectionTestUtils.setField(adminBootstrap, "adminName", "admin");

        adminBootstrap.run(new DefaultApplicationArguments());

        assertFalse(userRepository.existsByEmail(email),
                "No user should be created when bootstrap-enabled is false.");
    }

    @Test
    @DisplayName("Does not overwrite existing user with the same email (password and roles remain untouched)")
    void testDoesNotOverwriteExistingUser() {
        String email = "existing_user_" + System.currentTimeMillis() + "@example.com";
        String originalPassword = "OriginalUserPassword123!";

        Role userRole = roleRepository.findByName("ROLE_USER")
                .orElseGet(() -> roleRepository.save(Role.builder()
                        .name("ROLE_USER")
                        .description("Standard user")
                        .build()));

        User existingUser = User.builder()
                .email(email)
                .passwordHash(passwordEncoder.encode(originalPassword))
                .firstName("Regular")
                .lastName("Member")
                .status("ACTIVE")
                .roles(new HashSet<>(Collections.singletonList(userRole)))
                .build();
        userRepository.save(existingUser);

        // Attempt bootstrap with same email but new admin credentials
        ReflectionTestUtils.setField(adminBootstrap, "bootstrapEnabled", true);
        ReflectionTestUtils.setField(adminBootstrap, "adminEmail", email);
        ReflectionTestUtils.setField(adminBootstrap, "adminPassword", "AttemptedOverwrite123!");
        ReflectionTestUtils.setField(adminBootstrap, "adminName", "admin");

        adminBootstrap.run(new DefaultApplicationArguments());

        User after = userRepository.findByEmail(email).orElseThrow();
        assertEquals("Regular", after.getFirstName(), "First name must not be changed.");
        assertTrue(passwordEncoder.matches(originalPassword, after.getPasswordHash()),
                "Original password hash must be retained.");
        assertFalse(passwordEncoder.matches("AttemptedOverwrite123!", after.getPasswordHash()),
                "Password must not be overwritten.");
        assertFalse(after.getRoles().stream().anyMatch(r -> "ROLE_ADMIN".equals(r.getName())),
                "Roles of existing user must not be altered.");
    }

    @Test
    @DisplayName("Skips with warning when password is too short (< 12 characters)")
    void testSkipsWhenPasswordTooShort() {
        String email = "short_pwd_" + System.currentTimeMillis() + "@example.com";

        ReflectionTestUtils.setField(adminBootstrap, "bootstrapEnabled", true);
        ReflectionTestUtils.setField(adminBootstrap, "adminEmail", email);
        ReflectionTestUtils.setField(adminBootstrap, "adminPassword", "short123"); // only 8 chars
        ReflectionTestUtils.setField(adminBootstrap, "adminName", "admin");

        adminBootstrap.run(new DefaultApplicationArguments());

        assertFalse(userRepository.existsByEmail(email),
                "User must not be created when password length is below 12 characters.");
    }

    @Test
    @DisplayName("Skips when email or password is missing or blank")
    void testSkipsWhenEmailOrPasswordMissing() {
        ReflectionTestUtils.setField(adminBootstrap, "bootstrapEnabled", true);
        ReflectionTestUtils.setField(adminBootstrap, "adminEmail", "");
        ReflectionTestUtils.setField(adminBootstrap, "adminPassword", "SuperSecurePassword123!");
        ReflectionTestUtils.setField(adminBootstrap, "adminName", "admin");

        adminBootstrap.run(new DefaultApplicationArguments());

        String email = "no_pwd_" + System.currentTimeMillis() + "@example.com";
        ReflectionTestUtils.setField(adminBootstrap, "adminEmail", email);
        ReflectionTestUtils.setField(adminBootstrap, "adminPassword", "   ");

        adminBootstrap.run(new DefaultApplicationArguments());

        assertFalse(userRepository.existsByEmail(email),
                "User must not be created when password is blank.");
    }

    @Test
    @DisplayName("Password is stored hashed with BCrypt and role is in user_roles table")
    void testPasswordStoredHashedAndRoleStorage() {
        String email = "hash_test_" + System.currentTimeMillis() + "@example.com";
        String plainPassword = "ComplexPassword999!";

        ReflectionTestUtils.setField(adminBootstrap, "bootstrapEnabled", true);
        ReflectionTestUtils.setField(adminBootstrap, "adminEmail", email);
        ReflectionTestUtils.setField(adminBootstrap, "adminPassword", plainPassword);
        ReflectionTestUtils.setField(adminBootstrap, "adminName", "admin");

        adminBootstrap.run(new DefaultApplicationArguments());

        User admin = userRepository.findByEmail(email).orElseThrow();
        String hash = admin.getPasswordHash();

        assertNotNull(hash);
        assertNotEquals(plainPassword, hash);
        assertTrue(hash.startsWith("$2a$") || hash.startsWith("$2b$"),
                "Password must be hashed using BCrypt format.");
        assertTrue(passwordEncoder.matches(plainPassword, hash));

        assertEquals(1, admin.getRoles().size());
        assertEquals("ROLE_ADMIN", admin.getRoles().iterator().next().getName());
    }
}
