package com.hop.reel.dto;

import java.util.List;

public record ReelMigrationResponse(
        int found,
        int migrated,
        int failed,
        boolean dryRun,
        List<MigratedItemSummary> items,
        List<MigrationError> errors
) {
    public record MigratedItemSummary(
            Long id,
            String caption,
            String storageKey,
            String status
    ) {}

    public record MigrationError(
            Long reelId,
            String reason
    ) {}
}
