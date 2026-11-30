package com.hop.admin.bootstrap;

import com.hop.user.entity.Role;
import com.hop.user.entity.User;
import com.hop.user.repository.RoleRepository;
import com.hop.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.util.Collections;
import java.util.HashSet;

/**
 * Startup bootstrapper for the initial HOP administrator account.
 * Runs idempotently only when explicitly enabled via configuration (hop.admin.bootstrap-enabled=true).
 * Never overwrites or resets existing users and never exposes credentials in logs.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AdminBootstrap implements ApplicationRunner {

    private static final int MIN_PASSWORD_LENGTH = 12;

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${hop.admin.bootstrap-enabled:false}")
    private boolean bootstrapEnabled;

    @Value("${hop.admin.email:}")
    private String adminEmail;

    @Value("${hop.admin.password:}")
    private String adminPassword;

    @Value("${hop.admin.name:admin}")
    private String adminName;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!bootstrapEnabled) {
            log.debug("Admin bootstrap is disabled (hop.admin.bootstrap-enabled=false).");
            return;
        }

        if (!StringUtils.hasText(adminEmail) || !StringUtils.hasText(adminPassword)) {
            log.warn("Admin bootstrap is enabled, but hop.admin.email or hop.admin.password is missing or blank. Skipping admin creation.");
            return;
        }

        if (adminPassword.length() < MIN_PASSWORD_LENGTH) {
            log.warn("Admin bootstrap failed: configured password does not meet the minimum security requirement of {} characters. Skipping admin creation.", MIN_PASSWORD_LENGTH);
            return;
        }

        String normalizedEmail = adminEmail.trim().toLowerCase();

        if (userRepository.existsByEmail(normalizedEmail)) {
            log.info("Admin user with email '{}' already exists. Skipping bootstrap.", normalizedEmail);
            return;
        }

        Role adminRole = roleRepository.findByName("ROLE_ADMIN")
                .orElseGet(() -> roleRepository.save(Role.builder()
                        .name("ROLE_ADMIN")
                        .description("System administrator with oversight and moderation permissions")
                        .build()));

        String displayName = StringUtils.hasText(adminName) ? adminName.trim() : "admin";

        User adminUser = User.builder()
                .email(normalizedEmail)
                .passwordHash(passwordEncoder.encode(adminPassword))
                .firstName(displayName)
                .lastName("Admin")
                .status("ACTIVE")
                .roles(new HashSet<>(Collections.singletonList(adminRole)))
                .build();

        userRepository.save(adminUser);
        log.info("Successfully bootstrapped initial admin user with email '{}' and role ROLE_ADMIN.", normalizedEmail);
    }
}
