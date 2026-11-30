package com.hop.reel.service;

import com.hop.assistance.entity.AssistanceRequest;
import com.hop.assistance.repository.AssistanceRequestRepository;
import com.hop.common.exception.BadRequestException;
import com.hop.common.exception.ResourceNotFoundException;
import com.hop.common.exception.UnauthorizedException;
import com.hop.common.pagination.CursorCodec;
import com.hop.common.pagination.CursorPage;
import com.hop.notification.service.NotificationService;
import com.hop.reel.dto.*;
import com.hop.reel.entity.*;
import com.hop.reel.repository.ReelCommentRepository;
import com.hop.reel.repository.ReelLikeRepository;
import com.hop.reel.repository.ReelReportRepository;
import com.hop.reel.repository.ReelRepository;
import com.hop.reel.security.StreamTokenService;
import com.hop.reel.storage.StoredVideo;
import com.hop.reel.storage.VideoProviderRegistry;
import com.hop.reel.storage.VideoStorageProvider;
import com.hop.reel.storage.BunnyVideoStorageProvider;
import com.hop.reel.storage.LocalVideoStorageProvider;
import com.hop.user.entity.User;
import com.hop.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.annotation.Scheduled;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class ReelService {

    private final ReelRepository reelRepository;
    private final ReelLikeRepository reelLikeRepository;
    private final ReelCommentRepository reelCommentRepository;
    private final ReelReportRepository reelReportRepository;
    private final UserRepository userRepository;
    private final AssistanceRequestRepository assistanceRequestRepository;
    private final VideoProviderRegistry videoProviderRegistry;
    private final StreamTokenService streamTokenService;
    private final NotificationService notificationService;

    private static final int DEFAULT_FEED_LIMIT = 10;
    private static final int MAX_FEED_LIMIT = 20;

    /**
     * Upload and publish a new reel. Status is initially PENDING_REVIEW.
     */
    @Transactional
    public ReelFeedItemResponse uploadReel(
            MultipartFile file,
            String caption,
            String category,
            String sourceLocation,
            String supplierLink,
            Boolean consentGiven,
            Integer durationSeconds,
            Long assistanceRequestId,
            Long businessIdeaId,
            Long userId) {

        if (consentGiven == null || !consentGiven) {
            throw new BadRequestException("You must confirm that this video does not expose personal details without consent.");
        }

        if (caption == null || caption.trim().isBlank()) {
            throw new BadRequestException("Caption cannot be blank.");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + userId));

        // Store video through the storage provider abstraction
        StoredVideo stored = videoProviderRegistry.getActiveProvider().store(file, userId);

        AssistanceRequest assistance = null;
        if (assistanceRequestId != null) {
            assistance = assistanceRequestRepository.findById(assistanceRequestId).orElse(null);
        }

        Reel reel = Reel.builder()
                .user(user)
                .storageProvider(stored.storageProvider())
                .storageKey(stored.storageKey())
                .mimeType(stored.mimeType())
                .sizeBytes(stored.sizeBytes())
                .videoUrl("/api/v1/reels/" + stored.storageKey())
                .caption(caption.trim())
                .category(category != null && !category.isBlank() ? category.trim() : "GENERAL")
                .sourceLocation(sourceLocation != null ? sourceLocation.trim() : null)
                .supplierLink(supplierLink != null ? supplierLink.trim() : null)
                .businessIdeaId(businessIdeaId)
                .assistanceRequest(assistance)
                .durationSec(durationSeconds != null ? durationSeconds : 15)
                .durationSeconds(durationSeconds != null ? durationSeconds : 15)
                .status(ReelStatus.PENDING_REVIEW)
                .consentGiven(true)
                .viewsCount(0L)
                .likesCount(0)
                .commentCount(0)
                .sharesCount(0)
                .build();

        Reel saved = reelRepository.save(reel);
        log.info("Created new Reel ID: {} (status=PENDING_REVIEW) for user: {}", saved.getId(), user.getEmail());
        return mapToFeedItem(saved, userId);
    }

    /**
     * Create a reel directly with a URL. Status is initially PENDING_REVIEW.
     */
    @Transactional
    public ReelFeedItemResponse createReel(CreateReelRequest request, Long userId) {
        if (request.getCaption() == null || request.getCaption().trim().isBlank()) {
            throw new BadRequestException("Caption cannot be blank.");
        }
        if (request.getVideoUrl() == null || request.getVideoUrl().trim().isBlank()) {
            throw new BadRequestException("Video URL cannot be blank.");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + userId));

        AssistanceRequest assistance = null;
        if (request.getAssistanceRequestId() != null) {
            assistance = assistanceRequestRepository.findById(request.getAssistanceRequestId()).orElse(null);
        }

        Reel reel = Reel.builder()
                .user(user)
                .storageProvider("url")
                .storageKey("url-" + java.util.UUID.randomUUID())
                .videoUrl(request.getVideoUrl().trim())
                .thumbnailUrl(request.getThumbnailUrl())
                .caption(request.getCaption().trim())
                .category("GENERAL")
                .durationSec(request.getDurationSeconds() != null ? request.getDurationSeconds() : 15)
                .durationSeconds(request.getDurationSeconds() != null ? request.getDurationSeconds() : 15)
                .assistanceRequest(assistance)
                .status(ReelStatus.PENDING_REVIEW)
                .consentGiven(true)
                .viewsCount(0L)
                .likesCount(0)
                .commentCount(0)
                .sharesCount(0)
                .build();

        Reel saved = reelRepository.save(reel);
        log.info("Created new URL Reel ID: {} (status=PENDING_REVIEW) for user: {}", saved.getId(), user.getEmail());
        return mapToFeedItem(saved, userId);
    }

    /**
     * Get active upload configuration ("bunny" or "local").
     */
    public ReelUploadConfigResponse getUploadConfig() {
        return new ReelUploadConfigResponse(videoProviderRegistry.getActiveProviderName());
    }

    /**
     * Initialize a direct client TUS upload to Bunny Stream.
     * Capped at 5 UPLOADING status reels per user to protect quota.
     */
    @Transactional
    public ReelUploadInitResponse initUpload(ReelUploadInitRequest request, Long userId) {
        if (request.getConsentGiven() == null || !request.getConsentGiven()) {
            throw new BadRequestException("You must confirm that this video does not expose personal details without consent.");
        }

        if (request.getCaption() == null || request.getCaption().trim().isBlank()) {
            throw new BadRequestException("Caption cannot be blank.");
        }

        long uploadingCount = reelRepository.countByUserIdAndStatus(userId, ReelStatus.UPLOADING);
        if (uploadingCount >= 5) {
            throw new BadRequestException("You have reached the maximum cap of 5 in-progress video uploads. Please wait for current uploads to finish processing.");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + userId));

        BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();
        String videoGuid = bunny.createVideo(request.getCaption().trim());

        AssistanceRequest assistance = null;
        if (request.getAssistanceRequestId() != null) {
            assistance = assistanceRequestRepository.findById(request.getAssistanceRequestId()).orElse(null);
        }

        Reel reel = Reel.builder()
                .user(user)
                .storageProvider("bunny")
                .storageKey(videoGuid)
                .caption(request.getCaption().trim())
                .category(request.getCategory() != null && !request.getCategory().isBlank() ? request.getCategory().trim() : "GENERAL")
                .sourceLocation(request.getSourceLocation() != null ? request.getSourceLocation().trim() : null)
                .supplierLink(request.getSupplierLink() != null ? request.getSupplierLink().trim() : null)
                .businessIdeaId(request.getBusinessIdeaId())
                .assistanceRequest(assistance)
                .durationSec(15)
                .durationSeconds(15)
                .status(ReelStatus.UPLOADING)
                .consentGiven(true)
                .viewsCount(0L)
                .likesCount(0)
                .commentCount(0)
                .sharesCount(0)
                .build();

        reel.setVideoUrl(bunny.getPlaybackUrl(reel));
        reel.setThumbnailUrl(bunny.getThumbnailUrl(reel));

        Reel saved = reelRepository.save(reel);
        TusAuthData tus = bunny.generateTusAuth(videoGuid);
        log.info("Initialized Bunny direct TUS upload: Reel ID={}, guid={}", saved.getId(), videoGuid);

        return ReelUploadInitResponse.builder()
                .reelId(saved.getId())
                .videoGuid(videoGuid)
                .libraryId(tus.libraryId())
                .signature(tus.signature())
                .expire(tus.expire())
                .tusEndpoint(tus.tusEndpoint())
                .build();
    }

    /**
     * Process incoming Bunny Stream webhook notifications.
     * Verifies raw HMAC-SHA256 signature against library Read-Only API key.
     */
    @Transactional
    public void processWebhookEvent(byte[] rawBody, String signatureVersion, String signatureAlgorithm, String signatureHeader) {
        if (!"v1".equalsIgnoreCase(signatureVersion) || !"hmac-sha256".equalsIgnoreCase(signatureAlgorithm)) {
            throw new UnauthorizedException("Invalid or unsupported webhook signature headers.");
        }

        BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();
        if (!bunny.verifyWebhookSignature(rawBody, signatureHeader)) {
            throw new UnauthorizedException("Webhook signature verification failed.");
        }

        BunnyWebhookPayload payload;
        try {
            payload = new ObjectMapper().readValue(rawBody, BunnyWebhookPayload.class);
        } catch (Exception ex) {
            log.error("Failed to parse Bunny webhook JSON: {}", ex.getMessage());
            throw new BadRequestException("Invalid webhook JSON payload.");
        }

        if (payload == null || payload.getVideoLibraryId() == null || payload.getVideoGuid() == null) {
            log.warn("Ignoring malformed Bunny webhook payload (missing libraryId or videoGuid)");
            return;
        }

        if (!payload.getVideoLibraryId().toString().equals(bunny.getLibraryId())) {
            log.warn("Ignoring Bunny webhook event for foreign library ID: {}", payload.getVideoLibraryId());
            return;
        }

        String guid = payload.getVideoGuid();
        Integer status = payload.getStatus();
        log.info("Processing verified Bunny Stream webhook: guid={}, status={}, eventId={}", guid, status, payload.getEventId());

        applyBunnyStatusUpdate(guid, status);
    }

    /**
     * Manual sync fallback if a webhook was missed.
     */
    @Transactional
    public ReelFeedItemResponse syncReel(Long reelId, Long currentUserId, boolean isAdmin) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));

        if (!isAdmin && (currentUserId == null || !reel.getUser().getId().equals(currentUserId))) {
            throw new UnauthorizedException("You are not authorized to sync this reel.");
        }

        if (!"bunny".equalsIgnoreCase(reel.getStorageProvider())) {
            return mapToFeedItem(reel, currentUserId);
        }

        BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();
        BunnyVideoResponse video = bunny.getVideo(reel.getStorageKey());
        if (video != null && video.getStatus() != null) {
            applyBunnyStatusUpdate(reel.getStorageKey(), video.getStatus());
        }

        Reel refreshed = reelRepository.findById(reelId).orElse(reel);
        return mapToFeedItem(refreshed, currentUserId);
    }

    /**
     * Shared idempotent lifecycle state machine for Bunny video status codes.
     */
    @Transactional
    public void applyBunnyStatusUpdate(String guid, Integer status) {
        if (status == null || guid == null) return;

        Reel reel = reelRepository.findByStorageKey(guid).orElse(null);
        if (reel == null) {
            log.info("No matching Reel found in DB for Bunny videoGuid: {}", guid);
            return;
        }

        BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();

        switch (status) {
            case 3, 4 -> {
                // 3: Finished, 4: Resolution finished (video is ready to stream)
                try {
                    BunnyVideoResponse videoDetails = bunny.getVideo(guid);
                    int duration = (videoDetails != null && videoDetails.getLength() != null) ? videoDetails.getLength() : 0;
                    if (duration > 90) {
                        log.warn("Reel ID {} exceeds 90s limit (length={}s). Marking REJECTED and deleting from Bunny.", reel.getId(), duration);
                        reel.setStatus(ReelStatus.REJECTED);
                        reel.setRejectionReason("Duration exceeds 90 seconds maximum limit.");
                        bunny.delete(guid);
                    } else {
                        reel.setDurationSec(duration > 0 ? duration : reel.getDurationSec());
                        reel.setDurationSeconds(duration > 0 ? duration : reel.getDurationSeconds());
                        // Only transition if currently UPLOADING or PROCESSING, never downgrade LIVE or REJECTED
                        if (reel.getStatus() == ReelStatus.UPLOADING || reel.getStatus() == ReelStatus.PROCESSING) {
                            reel.setStatus(ReelStatus.PENDING_REVIEW);
                            log.info("Reel ID {} transitioned to PENDING_REVIEW (duration={}s)", reel.getId(), duration);
                        }
                    }
                } catch (Exception ex) {
                    log.error("Failed to query video details for GUID {}: {}", guid, ex.getMessage());
                    if (reel.getStatus() == ReelStatus.UPLOADING || reel.getStatus() == ReelStatus.PROCESSING) {
                        reel.setStatus(ReelStatus.PENDING_REVIEW);
                    }
                }
            }
            case 5, 8 -> {
                // 5: Failed, 8: PresignedUploadFailed
                log.warn("Reel ID {} failed processing on Bunny (status={}). Marking REJECTED.", reel.getId(), status);
                reel.setStatus(ReelStatus.REJECTED);
                reel.setRejectionReason("Processing failed on cloud provider.");
            }
            case 0, 1, 2, 6, 7 -> {
                // In-progress encoding states: transition to PROCESSING if currently UPLOADING
                if (reel.getStatus() == ReelStatus.UPLOADING) {
                    reel.setStatus(ReelStatus.PROCESSING);
                    log.info("Reel ID {} transitioned from UPLOADING to PROCESSING", reel.getId());
                }
            }
            default -> {
                log.info("Ignoring undocumented Bunny status code: {}", status);
            }
        }

        reelRepository.save(reel);
    }

    /**
     * Stale cleanup: reels stuck in UPLOADING for more than 24 hours are marked REJECTED
     * and their Bunny video is deleted to prevent orphaned quota usage.
     */
    @Scheduled(fixedDelay = 3600000)
    @Transactional
    public void cleanupStaleUploadingReels() {
        java.time.Instant cutoff = java.time.Instant.now().minus(24, java.time.temporal.ChronoUnit.HOURS);
        List<Reel> staleReels = reelRepository.findByStatusAndCreatedAtBefore(ReelStatus.UPLOADING, cutoff);
        if (staleReels.isEmpty()) return;

        log.info("Running stale cleanup: found {} reels stuck in UPLOADING for > 24 hours", staleReels.size());
        BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();

        for (Reel r : staleReels) {
            try {
                r.setStatus(ReelStatus.REJECTED);
                r.setRejectionReason("Upload timed out (exceeded 24 hours in UPLOADING status).");
                reelRepository.save(r);

                if ("bunny".equalsIgnoreCase(r.getStorageProvider()) && r.getStorageKey() != null) {
                    bunny.delete(r.getStorageKey());
                }
                log.info("Cleaned up stale reel ID {} (storageKey: {})", r.getId(), r.getStorageKey());
            } catch (Exception ex) {
                log.warn("Error cleaning up stale reel ID {}: {}", r.getId(), ex.getMessage());
            }
        }
    }

    /**
     * Migrate local disk reels to Bunny Stream cloud storage.
     * Sequentially processes each reel to prevent rate-limit exhaustion.
     * Local files are kept intact on disk as a safety measure.
     *
     * @param dryRun If true, previews migration candidates without changing DB or uploading.
     * @return Detailed migration report.
     */
    public ReelMigrationResponse migrateLocalReelsToBunny(boolean dryRun) {
        List<Reel> localReels = reelRepository.findByStorageProvider("local");
        int found = localReels.size();

        if (dryRun) {
            List<ReelMigrationResponse.MigratedItemSummary> items = localReels.stream()
                    .map(r -> new ReelMigrationResponse.MigratedItemSummary(
                            r.getId(),
                            r.getCaption(),
                            r.getStorageKey(),
                            "CANDIDATE"
                    ))
                    .toList();
            return new ReelMigrationResponse(found, 0, 0, true, items, List.of());
        }

        BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();
        LocalVideoStorageProvider local = videoProviderRegistry.getLocalProvider();

        int migrated = 0;
        int failed = 0;
        List<ReelMigrationResponse.MigratedItemSummary> items = new ArrayList<>();
        List<ReelMigrationResponse.MigrationError> errors = new ArrayList<>();

        for (Reel reel : localReels) {
            String originalKey = reel.getStorageKey();
            try {
                // 1. Read local file from disk
                Resource resource = local.load(originalKey);
                if (!resource.exists() || !resource.isReadable()) {
                    throw new IllegalStateException("Local video file not found or not readable: " + originalKey);
                }
                byte[] videoBytes = resource.getContentAsByteArray();

                // 2. Create video object in Bunny Stream
                String title = StringUtils.hasText(reel.getCaption()) ? reel.getCaption() : "HOP Reel " + reel.getId();
                String videoGuid = bunny.createVideo(title);

                // 3. Upload raw video bytes to Bunny Stream
                bunny.uploadRawVideoBytes(videoGuid, videoBytes);

                // 4. Poll getVideo until status >= 3 (ready) or 30s timeout
                long startTime = System.currentTimeMillis();
                boolean ready = false;
                while (System.currentTimeMillis() - startTime < 30_000) {
                    try {
                        BunnyVideoResponse resp = bunny.getVideo(videoGuid);
                        if (resp != null && resp.getStatus() != null && resp.getStatus() >= 3) {
                            ready = true;
                            if (resp.getLength() != null && resp.getLength() > 0) {
                                reel.setDurationSec(resp.getLength());
                            }
                            break;
                        }
                    } catch (Exception pollEx) {
                        log.debug("Polling Bunny video status: {}", pollEx.getMessage());
                    }
                    try {
                        Thread.sleep(2000);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }

                // 5. Update reel record in database (local file remains on disk safely)
                reel.setStorageProvider("bunny");
                reel.setStorageKey(videoGuid);
                reelRepository.save(reel);

                migrated++;
                items.add(new ReelMigrationResponse.MigratedItemSummary(
                        reel.getId(),
                        reel.getCaption(),
                        videoGuid,
                        ready ? "MIGRATED_READY" : "MIGRATED_PROCESSING"
                ));
                log.info("Successfully migrated reel ID {} (key: {}) to Bunny GUID {}", reel.getId(), originalKey, videoGuid);
            } catch (Exception ex) {
                log.error("Failed to migrate reel ID {} to Bunny: {}", reel.getId(), ex.getMessage(), ex);
                failed++;
                errors.add(new ReelMigrationResponse.MigrationError(reel.getId(), ex.getMessage()));
            }
        }

        return new ReelMigrationResponse(found, migrated, failed, false, items, errors);
    }

    /**
     * Keyset-paginated feed for LIVE reels.
     */
    @Transactional(readOnly = true)
    public CursorPage<ReelFeedItemResponse> getFeed(Integer limit, String cursor, String category, Long currentUserId) {
        int effectiveLimit = (limit == null || limit <= 0) ? DEFAULT_FEED_LIMIT : Math.min(limit, MAX_FEED_LIMIT);
        Long cursorId = CursorCodec.decode(cursor);

        // Fetch limit + 1 to check if hasMore without a COUNT query
        Pageable pageable = PageRequest.of(0, effectiveLimit + 1);
        List<Reel> reels = reelRepository.findFeedReels(ReelStatus.LIVE, cursorId, category, pageable);

        boolean hasMore = reels.size() > effectiveLimit;
        List<Reel> pageItems = hasMore ? reels.subList(0, effectiveLimit) : reels;

        String nextCursor = null;
        if (hasMore && !pageItems.isEmpty()) {
            Long lastId = pageItems.get(pageItems.size() - 1).getId();
            nextCursor = CursorCodec.encode(lastId);
        }

        List<ReelFeedItemResponse> responses = pageItems.stream()
                .map(reel -> mapToFeedItem(reel, currentUserId))
                .collect(Collectors.toList());

        return CursorPage.of(responses, nextCursor, hasMore);
    }

    /**
     * Retrieve single reel by ID.
     */
    @Transactional(readOnly = true)
    public ReelFeedItemResponse getReelById(Long reelId, Long currentUserId) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));

        // If not LIVE, only owner or admin may view
        if (reel.getStatus() != ReelStatus.LIVE) {
            if (currentUserId == null || (!reel.getUser().getId().equals(currentUserId) && !isAdmin(currentUserId))) {
                throw new ResourceNotFoundException("Reel not found or pending review.");
            }
        }

        return mapToFeedItem(reel, currentUserId);
    }

    /**
     * Load raw video resource for streaming.
     */
    @Transactional(readOnly = true)
    public Resource loadVideoResource(Long reelId, String streamToken, Long currentUserId) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));

        boolean tokenValid = streamTokenService.validateStreamToken(streamToken, reelId);

        if (!tokenValid) {
            // Check session authentication fallback
            if (reel.getStatus() == ReelStatus.LIVE) {
                // Live reels allow public or signed token access
            } else {
                if (currentUserId == null || (!reel.getUser().getId().equals(currentUserId) && !isAdmin(currentUserId))) {
                    throw new UnauthorizedException("Unauthorized to stream this pending video.");
                }
            }
        }

        return videoProviderRegistry.getProvider(reel.getStorageProvider()).load(reel.getStorageKey());
    }

    public Reel getReelEntity(Long reelId) {
        return reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));
    }

    /**
     * Toggle like on a reel.
     */
    @Transactional
    public ReelFeedItemResponse toggleLike(Long reelId, Long currentUserId) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));
        User user = userRepository.findById(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + currentUserId));

        boolean alreadyLiked = reelLikeRepository.existsByReelIdAndUserId(reelId, currentUserId);
        if (alreadyLiked) {
            reelLikeRepository.deleteByReelIdAndUserId(reelId, currentUserId);
            int newCount = Math.max(0, reel.getLikesCount() - 1);
            reel.setLikesCount(newCount);
            reelRepository.updateLikesCount(reelId, newCount);
        } else {
            ReelLike like = ReelLike.builder().reel(reel).user(user).build();
            reelLikeRepository.save(like);
            int newCount = reel.getLikesCount() + 1;
            reel.setLikesCount(newCount);
            reelRepository.updateLikesCount(reelId, newCount);

            // Send notification to creator
            if (!reel.getUser().getId().equals(currentUserId)) {
                try {
                    notificationService.createNotification(
                            reel.getUser(),
                            "New Reel Like",
                            user.getFullName() + " liked your reel: \"" + reel.getCaption() + "\"",
                            "REEL_LIKE",
                            reel.getId(),
                            "/reels"
                    );
                } catch (Exception e) {
                    log.warn("Could not dispatch reel like notification: {}", e.getMessage());
                }
            }
        }

        return mapToFeedItem(reel, currentUserId);
    }

    /**
     * Add a comment to a reel.
     */
    @Transactional
    public ReelCommentResponse addComment(Long reelId, ReelCommentRequest request, Long currentUserId) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));
        User user = userRepository.findById(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + currentUserId));

        ReelComment comment = ReelComment.builder()
                .reel(reel)
                .user(user)
                .content(request.getContent().trim())
                .build();

        ReelComment saved = reelCommentRepository.save(comment);

        int count = (int) reelCommentRepository.countByReelId(reelId);
        reel.setCommentCount(count);
        reelRepository.updateCommentCount(reelId, count);

        // Notify creator
        if (!reel.getUser().getId().equals(currentUserId)) {
            try {
                notificationService.createNotification(
                        reel.getUser(),
                        "New Reel Comment",
                        user.getFullName() + " commented on your reel: \"" + request.getContent().trim() + "\"",
                        "REEL_COMMENT",
                        reel.getId(),
                        "/reels"
                );
            } catch (Exception e) {
                log.warn("Could not dispatch comment notification: {}", e.getMessage());
            }
        }

        return mapToCommentResponse(saved);
    }

    /**
     * Keyset-paginated comments on a reel.
     */
    @Transactional(readOnly = true)
    public CursorPage<ReelCommentResponse> getComments(Long reelId, Integer limit, String cursor) {
        int effectiveLimit = (limit == null || limit <= 0) ? 15 : Math.min(limit, 30);
        Long cursorId = CursorCodec.decode(cursor);

        Pageable pageable = PageRequest.of(0, effectiveLimit + 1);
        List<ReelComment> comments = reelCommentRepository.findByReelIdWithCursor(reelId, cursorId, pageable);

        boolean hasMore = comments.size() > effectiveLimit;
        List<ReelComment> pageItems = hasMore ? comments.subList(0, effectiveLimit) : comments;

        String nextCursor = null;
        if (hasMore && !pageItems.isEmpty()) {
            Long lastId = pageItems.get(pageItems.size() - 1).getId();
            nextCursor = CursorCodec.encode(lastId);
        }

        List<ReelCommentResponse> responses = pageItems.stream()
                .map(this::mapToCommentResponse)
                .collect(Collectors.toList());

        return CursorPage.of(responses, nextCursor, hasMore);
    }

    /**
     * Submit a report for a reel.
     */
    @Transactional
    public void reportReel(Long reelId, ReelReportRequest request, Long currentUserId) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));
        User user = userRepository.findById(currentUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with ID: " + currentUserId));

        if (reelReportRepository.existsByReelIdAndReporterId(reelId, currentUserId)) {
            throw new BadRequestException("You have already reported this reel.");
        }

        ReelReport report = ReelReport.builder()
                .reel(reel)
                .reporter(user)
                .reason(request.getReason().trim())
                .build();

        reelReportRepository.save(report);
        log.info("User {} reported reel {}: {}", user.getEmail(), reelId, request.getReason());
    }

    /**
     * Increment view count.
     */
    @Transactional
    public void incrementView(Long reelId) {
        reelRepository.incrementViewsCount(reelId);
    }

    /**
     * Delete a reel and its underlying media file.
     */
    @Transactional
    public void deleteReel(Long reelId, Long currentUserId, boolean isAdmin) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));

        if (!isAdmin && !reel.getUser().getId().equals(currentUserId)) {
            throw new UnauthorizedException("You are not authorized to delete this reel.");
        }

        // 1. Delete media file via appropriate storage provider
        VideoStorageProvider provider = videoProviderRegistry.getProvider(reel.getStorageProvider());
        provider.delete(reel.getStorageKey());
        if (reel.getThumbnailKey() != null) {
            provider.delete(reel.getThumbnailKey());
        }

        // 2. Cascade delete database records
        reelLikeRepository.deleteByReelId(reelId);
        reelCommentRepository.deleteByReelId(reelId);
        reelReportRepository.deleteByReelId(reelId);
        reelRepository.delete(reel);

        log.info("Permanently deleted Reel ID: {} by user ID: {}", reelId, currentUserId);
    }

    // --- Admin Operations ---

    @Transactional
    public Page<ReelFeedItemResponse> getAdminReels(ReelStatus status, Pageable pageable, Long adminUserId) {
        // Auto-sync any cloud reels currently in UPLOADING or PROCESSING
        try {
            List<Reel> pendingCloud = reelRepository.findByStatusIn(List.of(ReelStatus.UPLOADING, ReelStatus.PROCESSING), Pageable.unpaged()).getContent();
            for (Reel r : pendingCloud) {
                if ("bunny".equalsIgnoreCase(r.getStorageProvider()) && r.getStorageKey() != null) {
                    try {
                        BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();
                        BunnyVideoResponse video = bunny.getVideo(r.getStorageKey());
                        if (video != null && video.getStatus() != null) {
                            applyBunnyStatusUpdate(r.getStorageKey(), video.getStatus());
                        }
                    } catch (Exception ex) {
                        log.debug("Bunny sync during admin queue fetch skipped for reel {}: {}", r.getId(), ex.getMessage());
                    }
                }
            }
        } catch (Exception e) {
            log.warn("Cloud reel auto-sync during admin queue fetch failed: {}", e.getMessage());
        }

        if (status == null || status == ReelStatus.PENDING_REVIEW) {
            return reelRepository.findByStatusIn(List.of(ReelStatus.PENDING_REVIEW, ReelStatus.PROCESSING, ReelStatus.UPLOADING), pageable)
                    .map(reel -> mapToFeedItem(reel, adminUserId));
        }
        return reelRepository.findByStatus(status, pageable)
                .map(reel -> mapToFeedItem(reel, adminUserId));
    }

    @Transactional
    public ReelFeedItemResponse approveReel(Long reelId, Long adminUserId) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));

        if ("bunny".equalsIgnoreCase(reel.getStorageProvider()) && reel.getStorageKey() != null) {
            try {
                BunnyVideoStorageProvider bunny = videoProviderRegistry.getBunnyProvider();
                BunnyVideoResponse videoDetails = bunny.getVideo(reel.getStorageKey());
                if (videoDetails != null && videoDetails.getLength() != null && videoDetails.getLength() > 0) {
                    reel.setDurationSec(videoDetails.getLength());
                    reel.setDurationSeconds(videoDetails.getLength());
                }
            } catch (Exception ex) {
                log.debug("Could not query Bunny video details on approval for reel {}: {}", reelId, ex.getMessage());
            }
        }

        reel.setStatus(ReelStatus.LIVE);
        reel.setRejectionReason(null);
        Reel updated = reelRepository.save(reel);

        log.info("Admin {} approved Reel ID: {}", adminUserId, reelId);

        try {
            notificationService.createNotification(
                    reel.getUser(),
                    "Reel Approved",
                    "Your reel \"" + reel.getCaption() + "\" has been approved and is now LIVE!",
                    "REEL_APPROVED",
                    reel.getId(),
                    "/reels"
            );
        } catch (Exception e) {
            log.warn("Notification dispatch failed: {}", e.getMessage());
        }

        return mapToFeedItem(updated, adminUserId);
    }

    @Transactional
    public ReelFeedItemResponse rejectReel(Long reelId, String reason, Long adminUserId) {
        Reel reel = reelRepository.findById(reelId)
                .orElseThrow(() -> new ResourceNotFoundException("Reel not found with ID: " + reelId));

        reel.setStatus(ReelStatus.REJECTED);
        reel.setRejectionReason(reason);
        Reel updated = reelRepository.save(reel);

        log.info("Admin {} rejected Reel ID: {} for reason: {}", adminUserId, reelId, reason);

        try {
            notificationService.createNotification(
                    reel.getUser(),
                    "Reel Rejected",
                    "Your reel \"" + reel.getCaption() + "\" was rejected: " + reason,
                    "REEL_REJECTED",
                    reel.getId(),
                    "/reels"
            );
        } catch (Exception e) {
            log.warn("Notification dispatch failed: {}", e.getMessage());
        }

        return mapToFeedItem(updated, adminUserId);
    }

    // --- Helpers ---

    private ReelFeedItemResponse mapToFeedItem(Reel reel, Long currentUserId) {
        boolean likedByMe = currentUserId != null && reelLikeRepository.existsByReelIdAndUserId(reel.getId(), currentUserId);

        VideoStorageProvider provider = videoProviderRegistry.getProvider(reel.getStorageProvider());
        String playbackUrl;
        if ("bunny".equalsIgnoreCase(reel.getStorageProvider())) {
            // Bunny HLS playback directly via CDN URL (no local stream token needed)
            playbackUrl = provider.getPlaybackUrl(reel);
        } else if ("url".equalsIgnoreCase(reel.getStorageProvider())) {
            playbackUrl = reel.getVideoUrl();
        } else {
            // Local storage uses signed stream token
            String streamToken = streamTokenService.generateStreamToken(reel.getId(), currentUserId);
            playbackUrl = provider.getPlaybackUrl(reel) + "?t=" + streamToken;
        }
        String thumbnailUrl = provider.getThumbnailUrl(reel);

        User creator = reel.getUser();
        String creatorName = (creator != null) ? creator.getFullName() : "Anonymous";
        String avatar = "https://api.dicebear.com/7.x/initials/svg?seed=" + creatorName;

        return ReelFeedItemResponse.builder()
                .id(reel.getId())
                .caption(reel.getCaption())
                .category(reel.getCategory())
                .playbackUrl(playbackUrl)
                .thumbnailUrl(thumbnailUrl)
                .durationSec(reel.getDurationSec() != null ? reel.getDurationSec() : reel.getDurationSeconds())
                .likeCount(reel.getLikesCount() != null ? reel.getLikesCount() : 0)
                .commentCount(reel.getCommentCount() != null ? reel.getCommentCount() : 0)
                .viewCount(reel.getViewsCount() != null ? reel.getViewsCount() : 0L)
                .likedByMe(likedByMe)
                .sourceLocation(reel.getSourceLocation())
                .supplierLink(reel.getSupplierLink())
                .businessIdeaId(reel.getBusinessIdeaId())
                .assistanceRequestId(reel.getAssistanceRequest() != null ? reel.getAssistanceRequest().getId() : null)
                .assistanceRequestTitle(reel.getAssistanceRequest() != null ? reel.getAssistanceRequest().getTitle() : null)
                .user(ReelFeedItemResponse.UserSummary.builder()
                        .id(creator != null ? creator.getId() : null)
                        .name(creatorName)
                        .avatar(avatar)
                        .build())
                .createdAt(reel.getCreatedAt())
                .status(reel.getStatus() != null ? reel.getStatus().name() : null)
                .build();
    }

    private ReelCommentResponse mapToCommentResponse(ReelComment comment) {
        User user = comment.getUser();
        String name = user != null ? user.getFullName() : "Community Member";
        String avatar = "https://api.dicebear.com/7.x/initials/svg?seed=" + name;

        return ReelCommentResponse.builder()
                .id(comment.getId())
                .reelId(comment.getReel().getId())
                .userId(user != null ? user.getId() : null)
                .userName(name)
                .userAvatar(avatar)
                .content(comment.getContent())
                .createdAt(comment.getCreatedAt())
                .build();
    }

    private boolean isAdmin(Long userId) {
        if (userId == null) return false;
        return userRepository.findById(userId)
                .map(u -> u.getRoles().stream().anyMatch(r -> r.getName().equals("ROLE_ADMIN")))
                .orElse(false);
    }
}
