package com.hop.reel.storage;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Registry resolving the appropriate VideoStorageProvider dynamically per reel.
 * Enables simultaneous support for existing local reels and new Bunny Stream reels.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class VideoProviderRegistry {

    private final LocalVideoStorageProvider localProvider;
    private final BunnyVideoStorageProvider bunnyProvider;

    @Value("${hop.video.provider:local}")
    private String activeProviderName;

    /**
     * Resolve provider for an existing reel based on its storage_provider column.
     * Guaranteed backward compatibility for existing local reels.
     */
    public VideoStorageProvider getProvider(String storageProvider) {
        if ("bunny".equalsIgnoreCase(storageProvider)) {
            return bunnyProvider;
        }
        return localProvider;
    }

    /**
     * Resolve active provider for new video uploads based on hop.video.provider config.
     */
    public VideoStorageProvider getActiveProvider() {
        if ("bunny".equalsIgnoreCase(activeProviderName)) {
            return bunnyProvider;
        }
        return localProvider;
    }

    /**
     * Return active upload mode: "bunny" or "local".
     */
    public String getActiveProviderName() {
        return "bunny".equalsIgnoreCase(activeProviderName) ? "bunny" : "local";
    }

    public BunnyVideoStorageProvider getBunnyProvider() {
        return bunnyProvider;
    }

    public LocalVideoStorageProvider getLocalProvider() {
        return localProvider;
    }
}
