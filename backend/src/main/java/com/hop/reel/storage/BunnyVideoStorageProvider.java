package com.hop.reel.storage;

import com.hop.common.exception.BadRequestException;
import com.hop.common.exception.ResourceNotFoundException;
import com.hop.reel.dto.BunnyVideoResponse;
import com.hop.reel.dto.TusAuthData;
import com.hop.reel.entity.Reel;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.multipart.MultipartFile;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;

/**
 * Cloud Video Storage Provider for Bunny Stream.
 * Integrates with Bunny Stream REST API, TUS resumable uploads, webhooks, and HLS playback delivery.
 *
 * NOTE: CDN Token Authentication on the Bunny library can be enabled later for private/paid videos.
 */
@Slf4j
@Component("bunnyVideoStorageProvider")
public class BunnyVideoStorageProvider implements VideoStorageProvider {

    @Value("${hop.video.provider:local}")
    private String activeProvider;

    @Value("${hop.video.bunny.library-id:}")
    private String libraryId;

    @Value("${hop.video.bunny.api-key:}")
    private String apiKey;

    @Value("${hop.video.bunny.cdn-host:}")
    private String cdnHost;

    @Value("${hop.video.bunny.readonly-api-key:}")
    private String readonlyApiKey;

    @Value("${hop.video.bunny.tus-expiry-seconds:3600}")
    private long tusExpirySeconds;

    private RestClient restClient;

    public BunnyVideoStorageProvider() {
        this.restClient = RestClient.builder()
                .baseUrl("https://video.bunnycdn.com")
                .build();
    }

    public void setRestClient(RestClient restClient) {
        this.restClient = restClient;
    }

    /**
     * Fail fast with a clear message at startup ONLY when hop.video.provider=bunny
     * and a required property is missing (never prints secret values).
     */
    @PostConstruct
    public void validateConfiguration() {
        if ("bunny".equalsIgnoreCase(activeProvider)) {
            if (!StringUtils.hasText(libraryId) ||
                !StringUtils.hasText(apiKey) ||
                !StringUtils.hasText(cdnHost) ||
                !StringUtils.hasText(readonlyApiKey)) {
                throw new IllegalStateException(
                        "Bunny Stream provider is configured as active (hop.video.provider=bunny) but one or more required " +
                        "properties (library-id, api-key, cdn-host, readonly-api-key) are missing or blank. Please check your configuration."
                );
            }
            log.info("BunnyVideoStorageProvider successfully initialized and validated for library ID: {}", libraryId);
        } else {
            log.info("BunnyVideoStorageProvider registered in standby mode (active provider: '{}')", activeProvider);
        }
    }

    public String getLibraryId() {
        return libraryId;
    }

    public String getCdnHost() {
        return cdnHost;
    }

    /**
     * Create video object placeholder in Bunny Stream library.
     * POST https://video.bunnycdn.com/library/{libraryId}/videos
     * Returns the generated video GUID.
     */
    public String createVideo(String title) {
        if (!StringUtils.hasText(libraryId) || !StringUtils.hasText(apiKey)) {
            throw new BadRequestException("Bunny Stream library ID or API key is not configured.");
        }

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restClient.post()
                    .uri("/library/{libraryId}/videos", libraryId)
                    .header("AccessKey", apiKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(Map.of("title", title != null ? title : "HOP Reel"))
                    .retrieve()
                    .body(Map.class);

            if (response == null || !response.containsKey("guid")) {
                throw new BadRequestException("Failed to create video in Bunny Stream: empty response or missing guid.");
            }

            String guid = response.get("guid").toString();
            log.info("Created Bunny Stream video object with GUID: {}", guid);
            return guid;
        } catch (Exception ex) {
            log.error("Error creating video object in Bunny Stream: {}", ex.getMessage());
            throw new BadRequestException("Failed to initialize video upload on cloud provider: " + ex.getMessage(), ex);
        }
    }

    /**
     * Generate client-side TUS authentication headers.
     * signature = SHA256(libraryId + apiKey + expirationTime + videoGuid)
     * Real API key is NEVER exposed to the client.
     */
    public TusAuthData generateTusAuth(String videoGuid) {
        if (!StringUtils.hasText(libraryId) || !StringUtils.hasText(apiKey)) {
            throw new BadRequestException("Bunny Stream credentials are not configured.");
        }

        long expire = Instant.now().getEpochSecond() + tusExpirySeconds;
        String rawToHash = libraryId + apiKey + expire + videoGuid;

        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashBytes = digest.digest(rawToHash.getBytes(StandardCharsets.UTF_8));
            String signature = HexFormat.of().formatHex(hashBytes);

            return new TusAuthData(
                    libraryId,
                    videoGuid,
                    signature,
                    expire,
                    "https://video.bunnycdn.com/tusupload"
            );
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm not available in environment", e);
        }
    }

    /**
     * Query video details from Bunny Stream.
     * GET https://video.bunnycdn.com/library/{libraryId}/videos/{videoGuid}
     */
    public BunnyVideoResponse getVideo(String videoGuid) {
        try {
            return restClient.get()
                    .uri("/library/{libraryId}/videos/{videoGuid}", libraryId, videoGuid)
                    .header("AccessKey", apiKey)
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(BunnyVideoResponse.class);
        } catch (HttpClientErrorException.NotFound ex) {
            throw new ResourceNotFoundException("Video not found on Bunny Stream with GUID: " + videoGuid);
        } catch (Exception ex) {
            log.error("Failed to fetch video details from Bunny Stream for GUID {}: {}", videoGuid, ex.getMessage());
            throw new BadRequestException("Failed to query video status from cloud provider: " + ex.getMessage(), ex);
        }
    }

    /**
     * Verify raw incoming webhook signature against Read-Only API key using HMAC-SHA256.
     * X-BunnyStream-Signature is lowercase hex HMAC-SHA256 of raw body bytes.
     */
    public boolean verifyWebhookSignature(byte[] rawBody, String signatureHeader) {
        if (!StringUtils.hasText(signatureHeader) || !StringUtils.hasText(readonlyApiKey) || rawBody == null) {
            return false;
        }

        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            SecretKeySpec secretKey = new SecretKeySpec(readonlyApiKey.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
            mac.init(secretKey);
            byte[] computedHmac = mac.doFinal(rawBody);
            String computedHex = HexFormat.of().formatHex(computedHmac);

            return MessageDigest.isEqual(
                    computedHex.toLowerCase().getBytes(StandardCharsets.UTF_8),
                    signatureHeader.trim().toLowerCase().getBytes(StandardCharsets.UTF_8)
            );
        } catch (Exception ex) {
            log.error("Error verifying Bunny Stream webhook signature: {}", ex.getMessage());
            return false;
        }
    }

    @Override
    public StoredVideo store(MultipartFile file, Long userId) {
        // Direct server-side upload to Bunny Stream (used by Migration Tool)
        String videoGuid = createVideo(file.getOriginalFilename());
        try {
            restClient.put()
                    .uri("/library/{libraryId}/videos/{videoGuid}", libraryId, videoGuid)
                    .header("AccessKey", apiKey)
                    .contentType(MediaType.APPLICATION_OCTET_STREAM)
                    .body(file.getBytes())
                    .retrieve()
                    .toBodilessEntity();

            return new StoredVideo(videoGuid, file.getContentType(), file.getSize(), getProviderName());
        } catch (IOException ex) {
            delete(videoGuid);
            throw new BadRequestException("Failed to read video bytes for Bunny Stream upload: " + ex.getMessage(), ex);
        } catch (Exception ex) {
            delete(videoGuid);
            throw new BadRequestException("Failed to upload video stream to Bunny: " + ex.getMessage(), ex);
        }
    }

    /**
     * Upload an existing byte buffer directly to Bunny (for migration of local disk files).
     */
    public void uploadRawVideoBytes(String videoGuid, byte[] bytes) {
        restClient.put()
                .uri("/library/{libraryId}/videos/{videoGuid}", libraryId, videoGuid)
                .header("AccessKey", apiKey)
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(bytes)
                .retrieve()
                .toBodilessEntity();
    }

    @Override
    public Resource load(String storageKey) {
        throw new UnsupportedOperationException("Bunny Stream videos stream directly via CDN, not through backend load()");
    }

    @Override
    public String getPlaybackUrl(Reel reel) {
        return "https://" + cleanCdnHost(cdnHost) + "/" + reel.getStorageKey() + "/playlist.m3u8";
    }

    @Override
    public String getThumbnailUrl(Reel reel) {
        return "https://" + cleanCdnHost(cdnHost) + "/" + reel.getStorageKey() + "/thumbnail.jpg";
    }

    @Override
    public void delete(String storageKey) {
        if (!StringUtils.hasText(storageKey)) return;

        try {
            restClient.delete()
                    .uri("/library/{libraryId}/videos/{videoGuid}", libraryId, storageKey)
                    .header("AccessKey", apiKey)
                    .retrieve()
                    .onStatus(status -> status.value() == 404, (req, resp) -> {
                        log.info("Video {} already absent on Bunny Stream (404 treated as success)", storageKey);
                    })
                    .toBodilessEntity();
            log.info("Successfully deleted video {} from Bunny Stream", storageKey);
        } catch (HttpClientErrorException.NotFound ex) {
            log.info("Video {} already deleted on Bunny Stream (404)", storageKey);
        } catch (Exception ex) {
            log.warn("Could not delete video {} from Bunny Stream: {}", storageKey, ex.getMessage());
        }
    }

    @Override
    public String getProviderName() {
        return "bunny";
    }

    private String cleanCdnHost(String host) {
        if (host == null) return "";
        return host.replace("https://", "").replace("http://", "").replaceAll("/+$", "");
    }
}
