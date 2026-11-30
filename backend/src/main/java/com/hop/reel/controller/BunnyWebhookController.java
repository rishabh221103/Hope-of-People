package com.hop.reel.controller;

import com.hop.reel.service.ReelService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StreamUtils;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.Map;

/**
 * Public webhook endpoint for Bunny Stream notifications.
 * Protected via strict HMAC-SHA256 signature verification over raw incoming body bytes.
 */
@Slf4j
@RestController
@RequestMapping({"/api/v1/webhooks/bunny-stream", "/api/webhooks/bunny-stream"})
@RequiredArgsConstructor
public class BunnyWebhookController {

    private final ReelService reelService;

    @PostMapping
    public ResponseEntity<Map<String, Object>> handleBunnyWebhook(HttpServletRequest request) throws IOException {
        String version = request.getHeader("X-BunnyStream-Signature-Version");
        String algorithm = request.getHeader("X-BunnyStream-Signature-Algorithm");
        String signature = request.getHeader("X-BunnyStream-Signature");

        // Read raw body bytes without JSON parsing or re-serialization
        byte[] rawBody = StreamUtils.copyToByteArray(request.getInputStream());

        reelService.processWebhookEvent(rawBody, version, algorithm, signature);

        return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Webhook event processed successfully."
        ));
    }
}
