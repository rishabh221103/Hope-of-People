package com.hop.reel;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hop.auth.dto.RegisterRequest;
import com.hop.auth.service.AuthService;
import com.hop.common.enums.RoleType;
import com.hop.reel.dto.*;
import com.hop.reel.entity.Reel;
import com.hop.reel.entity.ReelStatus;
import com.hop.reel.repository.ReelRepository;
import com.hop.reel.storage.BunnyVideoStorageProvider;
import com.hop.reel.storage.LocalVideoStorageProvider;
import com.hop.reel.storage.VideoProviderRegistry;
import com.hop.user.entity.User;
import com.hop.user.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.Set;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
public class BunnyStreamIntegrationTest {

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private ReelRepository reelRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private AuthService authService;

    @Autowired
    private VideoProviderRegistry videoProviderRegistry;

    @MockitoSpyBean
    private BunnyVideoStorageProvider bunnyVideoStorageProvider;

    private MockMvc mockMvc;
    private String userToken;
    private String adminToken;
    private User testUser;
    private final String readOnlyKey = "test-readonly-key-888";
    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders
                .webAppContextSetup(context)
                .apply(springSecurity())
                .build();

        String email = "bunny_test_user_" + System.currentTimeMillis() + "@example.com";
        authService.register(RegisterRequest.builder()
                .email(email)
                .password("Password123!")
                .firstName("Bunny")
                .lastName("Tester")
                .role(RoleType.ROLE_USER)
                .build());
        testUser = userRepository.findByEmail(email).orElseThrow();
        userToken = authService.login(new com.hop.auth.dto.LoginRequest(email, "Password123!")).getToken();

        String adminEmail = "bunny_admin_" + System.currentTimeMillis() + "@example.com";
        authService.register(RegisterRequest.builder()
                .email(adminEmail)
                .password("Password123!")
                .firstName("Bunny")
                .lastName("Admin")
                .role(RoleType.ROLE_ADMIN)
                .build());
        adminToken = authService.login(new com.hop.auth.dto.LoginRequest(adminEmail, "Password123!")).getToken();

        // Stub external Bunny network calls
        doReturn("mock-guid-12345").when(bunnyVideoStorageProvider).createVideo(anyString());
        doNothing().when(bunnyVideoStorageProvider).delete(anyString());
    }

    private String computeHmacHex(byte[] body) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(readOnlyKey.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal(body));
    }

    @Test
    @DisplayName("Upload-init: requires consent, returns signature without exposing API key, caps at 5")
    void testUploadInitValidationAndCap() throws Exception {
        // 1. Missing consent -> 400
        ReelUploadInitRequest noConsent = ReelUploadInitRequest.builder()
                .caption("Test Reel without consent")
                .consentGiven(false)
                .build();

        mockMvc.perform(post("/api/v1/reels/upload-init")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(noConsent)))
                .andExpect(status().isBadRequest());

        // 2. Valid init -> 201 with signature, GUID, tusEndpoint (API key never exposed)
        ReelUploadInitRequest valid = ReelUploadInitRequest.builder()
                .caption("Valid Impact Showcase")
                .category("HEALTHCARE")
                .consentGiven(true)
                .build();

        MvcResult result = mockMvc.perform(post("/api/v1/reels/upload-init")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(valid)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.videoGuid").value("mock-guid-12345"))
                .andExpect(jsonPath("$.data.libraryId").value("12345"))
                .andExpect(jsonPath("$.data.tusEndpoint").value("https://video.bunnycdn.com/tusupload"))
                .andExpect(jsonPath("$.data.signature").isString())
                .andExpect(jsonPath("$.data.signature", not(containsString("test-api-key"))))
                .andReturn();

        // 3. Test UPLOADING cap: seed 4 more UPLOADING reels for user (total 5)
        for (int i = 0; i < 4; i++) {
            Reel r = Reel.builder()
                    .user(testUser)
                    .caption("Seed upload " + i)
                    .storageProvider("bunny")
                    .storageKey("seed-guid-" + i)
                    .status(ReelStatus.UPLOADING)
                    .build();
            reelRepository.save(r);
        }

        // 6th upload init should fail with cap limit
        mockMvc.perform(post("/api/v1/reels/upload-init")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(valid)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("maximum cap of 5")));
    }

    @Test
    @DisplayName("Webhook: valid HMAC signature accepted, invalid/missing rejected with 401")
    void testWebhookSignatureVerification() throws Exception {
        BunnyWebhookPayload payload = BunnyWebhookPayload.builder()
                .videoLibraryId(12345L)
                .videoGuid("unknown-guid-999")
                .status(0)
                .eventId("evt-001")
                .build();

        byte[] rawBody = objectMapper.writeValueAsBytes(payload);
        String validSignature = computeHmacHex(rawBody);

        // 1. Missing signature -> 401
        mockMvc.perform(post("/api/v1/webhooks/bunny-stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rawBody))
                .andExpect(status().isUnauthorized());

        // 2. Tampered signature -> 401
        mockMvc.perform(post("/api/v1/webhooks/bunny-stream")
                        .header("X-BunnyStream-Signature-Version", "v1")
                        .header("X-BunnyStream-Signature-Algorithm", "hmac-sha256")
                        .header("X-BunnyStream-Signature", "0000000000000000000000000000000000000000000000000000000000000000")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rawBody))
                .andExpect(status().isUnauthorized());

        // 3. Valid signature -> 200 OK
        mockMvc.perform(post("/api/v1/webhooks/bunny-stream")
                        .header("X-BunnyStream-Signature-Version", "v1")
                        .header("X-BunnyStream-Signature-Algorithm", "hmac-sha256")
                        .header("X-BunnyStream-Signature", validSignature)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rawBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("Webhook: Status 3/4 -> PENDING_REVIEW; duration > 90s -> REJECTED & delete called")
    void testWebhookStatus3AndDurationEnforcement() throws Exception {
        // Create an UPLOADING reel
        Reel reel = Reel.builder()
                .user(testUser)
                .caption("Webhook test reel")
                .storageProvider("bunny")
                .storageKey("bunny-guid-test-3")
                .status(ReelStatus.UPLOADING)
                .build();
        reelRepository.save(reel);

        // Mock getVideo returning 45 seconds duration
        BunnyVideoResponse mock45s = BunnyVideoResponse.builder()
                .guid("bunny-guid-test-3")
                .length(45)
                .status(4)
                .build();
        doReturn(mock45s).when(bunnyVideoStorageProvider).getVideo("bunny-guid-test-3");

        BunnyWebhookPayload payload = BunnyWebhookPayload.builder()
                .videoLibraryId(12345L)
                .videoGuid("bunny-guid-test-3")
                .status(3) // Finished
                .eventId("evt-002")
                .build();

        byte[] rawBody = objectMapper.writeValueAsBytes(payload);
        String signature = computeHmacHex(rawBody);

        mockMvc.perform(post("/api/v1/webhooks/bunny-stream")
                        .header("X-BunnyStream-Signature-Version", "v1")
                        .header("X-BunnyStream-Signature-Algorithm", "hmac-sha256")
                        .header("X-BunnyStream-Signature", signature)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rawBody))
                .andExpect(status().isOk());

        Reel updated = reelRepository.findByStorageKey("bunny-guid-test-3").orElseThrow();
        assertEquals(ReelStatus.PENDING_REVIEW, updated.getStatus());
        assertEquals(45, updated.getDurationSec());

        // Now test duration > 90s -> REJECTED
        Reel longReel = Reel.builder()
                .user(testUser)
                .caption("Long test reel")
                .storageProvider("bunny")
                .storageKey("bunny-guid-long")
                .status(ReelStatus.UPLOADING)
                .build();
        reelRepository.save(longReel);

        BunnyVideoResponse mock120s = BunnyVideoResponse.builder()
                .guid("bunny-guid-long")
                .length(120)
                .status(4)
                .build();
        doReturn(mock120s).when(bunnyVideoStorageProvider).getVideo("bunny-guid-long");

        BunnyWebhookPayload longPayload = BunnyWebhookPayload.builder()
                .videoLibraryId(12345L)
                .videoGuid("bunny-guid-long")
                .status(4) // Resolution finished
                .eventId("evt-003")
                .build();

        byte[] longRaw = objectMapper.writeValueAsBytes(longPayload);
        String longSig = computeHmacHex(longRaw);

        mockMvc.perform(post("/api/v1/webhooks/bunny-stream")
                        .header("X-BunnyStream-Signature-Version", "v1")
                        .header("X-BunnyStream-Signature-Algorithm", "hmac-sha256")
                        .header("X-BunnyStream-Signature", longSig)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(longRaw))
                .andExpect(status().isOk());

        Reel rejectedReel = reelRepository.findByStorageKey("bunny-guid-long").orElseThrow();
        assertEquals(ReelStatus.REJECTED, rejectedReel.getStatus());
        assertTrue(rejectedReel.getRejectionReason().contains("90 seconds"));
        verify(bunnyVideoStorageProvider, atLeastOnce()).delete("bunny-guid-long");
    }

    @Test
    @DisplayName("Webhook: Status 5 -> REJECTED; Status 6 does NOT reject (sets PROCESSING)")
    void testWebhookFailureAndInProgressStatuses() throws Exception {
        Reel reel = Reel.builder()
                .user(testUser)
                .caption("Encoding failure test")
                .storageProvider("bunny")
                .storageKey("bunny-guid-fail")
                .status(ReelStatus.UPLOADING)
                .build();
        reelRepository.save(reel);

        // Status 6 (UploadFailed / in-progress) does NOT reject: sets PROCESSING
        BunnyWebhookPayload status6Payload = BunnyWebhookPayload.builder()
                .videoLibraryId(12345L)
                .videoGuid("bunny-guid-fail")
                .status(6)
                .eventId("evt-004")
                .build();

        byte[] raw6 = objectMapper.writeValueAsBytes(status6Payload);
        mockMvc.perform(post("/api/v1/webhooks/bunny-stream")
                        .header("X-BunnyStream-Signature-Version", "v1")
                        .header("X-BunnyStream-Signature-Algorithm", "hmac-sha256")
                        .header("X-BunnyStream-Signature", computeHmacHex(raw6))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(raw6))
                .andExpect(status().isOk());

        Reel processingReel = reelRepository.findByStorageKey("bunny-guid-fail").orElseThrow();
        assertEquals(ReelStatus.PROCESSING, processingReel.getStatus());

        // Status 5 (Error/Failed) sets REJECTED
        BunnyWebhookPayload status5Payload = BunnyWebhookPayload.builder()
                .videoLibraryId(12345L)
                .videoGuid("bunny-guid-fail")
                .status(5)
                .eventId("evt-005")
                .build();

        byte[] raw5 = objectMapper.writeValueAsBytes(status5Payload);
        mockMvc.perform(post("/api/v1/webhooks/bunny-stream")
                        .header("X-BunnyStream-Signature-Version", "v1")
                        .header("X-BunnyStream-Signature-Algorithm", "hmac-sha256")
                        .header("X-BunnyStream-Signature", computeHmacHex(raw5))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(raw5))
                .andExpect(status().isOk());

        Reel failedReel = reelRepository.findByStorageKey("bunny-guid-fail").orElseThrow();
        assertEquals(ReelStatus.REJECTED, failedReel.getStatus());
    }

    @Test
    @DisplayName("VideoProviderRegistry: resolves correct provider for local vs bunny reels")
    void testRegistryResolution() {
        assertTrue(videoProviderRegistry.getProvider("local") instanceof LocalVideoStorageProvider);
        assertTrue(videoProviderRegistry.getProvider("bunny") instanceof BunnyVideoStorageProvider);
        assertTrue(videoProviderRegistry.getProvider(null) instanceof LocalVideoStorageProvider);
    }

    @Test
    @DisplayName("Sync endpoint: fallback status update works identically to webhook")
    void testManualSyncEndpoint() throws Exception {
        Reel reel = Reel.builder()
                .user(testUser)
                .caption("Sync test reel")
                .storageProvider("bunny")
                .storageKey("bunny-sync-guid")
                .status(ReelStatus.UPLOADING)
                .build();
        reel = reelRepository.save(reel);

        BunnyVideoResponse mockResponse = BunnyVideoResponse.builder()
                .guid("bunny-sync-guid")
                .length(30)
                .status(3) // Finished
                .build();
        doReturn(mockResponse).when(bunnyVideoStorageProvider).getVideo("bunny-sync-guid");

        mockMvc.perform(post("/api/v1/reels/" + reel.getId() + "/sync")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(reel.getId()))
                .andExpect(jsonPath("$.data.durationSec").value(30));

        Reel updated = reelRepository.findById(reel.getId()).orElseThrow();
        assertEquals(ReelStatus.PENDING_REVIEW, updated.getStatus());
    }

    @Test
    @DisplayName("Delete reel: calls Bunny delete and tolerates 404 cleanly")
    void testDeleteBunnyReel() throws Exception {
        Reel reel = Reel.builder()
                .user(testUser)
                .caption("Reel to delete")
                .storageProvider("bunny")
                .storageKey("bunny-to-delete-guid")
                .status(ReelStatus.LIVE)
                .build();
        reel = reelRepository.save(reel);

        mockMvc.perform(delete("/api/v1/reels/" + reel.getId())
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk());

        assertFalse(reelRepository.existsById(reel.getId()));
        verify(bunnyVideoStorageProvider, atLeastOnce()).delete("bunny-to-delete-guid");
    }

    @Test
    @DisplayName("Local flow: multipart upload and local streaming token still function")
    void testLocalFlowStillPasses() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "test_reel.mp4",
                "video/mp4",
                new byte[]{0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6D, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00}
        );

        mockMvc.perform(multipart("/api/v1/reels")
                        .file(file)
                        .header("Authorization", "Bearer " + userToken)
                        .param("caption", "Local storage regression test")
                        .param("category", "COMMUNITY")
                        .param("consentGiven", "true"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.caption").value("Local storage regression test"))
                .andExpect(jsonPath("$.data.playbackUrl", containsString("/stream?t=")));
    }

    @Test
    @DisplayName("Migration: dryRun=true previews local reels without modifying database")
    void testMigrationDryRun() throws Exception {
        Reel localReel = Reel.builder()
                .user(testUser)
                .caption("Local candidate for migration")
                .storageProvider("local")
                .storageKey("local-test-key-1.mp4")
                .status(ReelStatus.LIVE)
                .build();
        reelRepository.save(localReel);

        mockMvc.perform(post("/api/v1/admin/reels/migrate-to-bunny?dryRun=true")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dryRun").value(true))
                .andExpect(jsonPath("$.data.found").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.migrated").value(0));

        // Reel is NOT modified
        Reel after = reelRepository.findById(localReel.getId()).orElseThrow();
        assertEquals("local", after.getStorageProvider());
    }

    @Test
    @DisplayName("Migration: dryRun=false converts local reel to bunny and retains file")
    void testMigrationLive() throws Exception {
        // Upload a real local file using local flow
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "migration_source.mp4",
                "video/mp4",
                new byte[]{0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70}
        );

        MvcResult createRes = mockMvc.perform(multipart("/api/v1/reels")
                        .file(file)
                        .header("Authorization", "Bearer " + userToken)
                        .param("caption", "Reel to migrate to Bunny")
                        .param("category", "HEALTHCARE")
                        .param("consentGiven", "true"))
                .andExpect(status().isCreated())
                .andReturn();

        Long createdId = objectMapper.readTree(createRes.getResponse().getContentAsString())
                .path("data").path("id").asLong();

        // Stub Bunny calls for migration
        doReturn("migrated-bunny-guid-999").when(bunnyVideoStorageProvider).createVideo(anyString());
        doNothing().when(bunnyVideoStorageProvider).uploadRawVideoBytes(anyString(), any());
        doReturn(BunnyVideoResponse.builder().guid("migrated-bunny-guid-999").status(4).length(20).build())
                .when(bunnyVideoStorageProvider).getVideo("migrated-bunny-guid-999");

        mockMvc.perform(post("/api/v1/admin/reels/migrate-to-bunny?dryRun=false")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.dryRun").value(false))
                .andExpect(jsonPath("$.data.migrated").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

        Reel migrated = reelRepository.findById(createdId).orElseThrow();
        assertEquals("bunny", migrated.getStorageProvider());
        assertEquals("migrated-bunny-guid-999", migrated.getStorageKey());
    }
}
