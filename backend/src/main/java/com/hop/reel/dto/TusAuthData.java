package com.hop.reel.dto;

public record TusAuthData(
        String libraryId,
        String videoGuid,
        String signature,
        long expire,
        String tusEndpoint
) {
}
