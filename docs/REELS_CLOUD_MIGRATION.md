# HOP Reels Cloud Migration Guide: Bunny Stream

This guide documents the architecture, configuration, webhook setup, migration tool, and operational procedures for using Bunny Stream as the cloud video provider for HOP Reels.

---

## 1. Environment Configuration

To enable Bunny Stream in your environment, add the following environment variable **NAMES** to your `.env` or container runtime.

> [!IMPORTANT]
> Never commit actual API keys or secret values to version control. The application reads these through Spring Boot configuration properties mapped at runtime.

| Environment Variable Name | Purpose | Example / Format |
|---|---|---|
| `HOP_VIDEO_PROVIDER` | Determines the active provider for **NEW** video uploads (`local` or `bunny`). | `bunny` (or `local` for rollback) |
| `HOP_VIDEO_BUNNY_LIBRARY_ID` | Numeric Video Library ID created in Bunny dashboard. | `12345` |
| `HOP_VIDEO_BUNNY_API_KEY` | Bunny Stream Library API key (used for server-to-server operations). | *(your private library API key)* |
| `HOP_VIDEO_BUNNY_CDN_HOST` | Hostname of the Pull Zone CDN linked to the video library (without `https://`). | `vz-xxxx.b-cdn.net` |
| `HOP_VIDEO_BUNNY_READONLY_API_KEY` | Library Read-Only API key (used solely to verify incoming webhook signatures). | *(your read-only key)* |
| `HOP_VIDEO_BUNNY_TUS_EXPIRY_SECONDS` | Lifetime of presigned client-side TUS upload signatures (default: 3600). | `3600` |

---

## 2. Architecture & Co-existence Strategy

1. **Simultaneous Dual-Provider Support**:
   - Every reel record tracks `storage_provider` (`'local'` or `'bunny'`) and `storage_key`.
   - `VideoProviderRegistry` dynamically routes playback, thumbnail generation, and deletion to the reel's own provider.
   - Older local videos continue to stream with signed local tokens, while new Bunny reels stream adaptive multi-bitrate HLS (`.m3u8`) from the CDN.
2. **Direct Browser-to-Cloud Uploads (TUS)**:
   - When `HOP_VIDEO_PROVIDER=bunny`, the browser calls `POST /api/v1/reels/upload-init` to obtain a short-lived SHA256 signature:
     $$\text{signature} = \text{SHA256}(\text{libraryId} + \text{apiKey} + \text{expirationTime} + \text{videoGuid})$$
   - The master API key is **never sent to the client**.
   - The frontend uses `tus-js-client` to stream video chunks directly to `https://video.bunnycdn.com/tusupload`.
3. **Adaptive HLS Playback**:
   - Delivered via `https://{cdnHost}/{videoGuid}/playlist.m3u8`.
   - Rendered using `hls.js` with native Safari fallback.

---

## 3. Bunny Stream Dashboard Webhook Configuration

When Bunny finishes video encoding and resolution transcoding, it delivers an asynchronous webhook event.

### 3.1 Setup on Bunny Dashboard
1. Log in to [Bunny Dashboard](https://dash.bunny.net/) and open **Stream** $\rightarrow$ **Video Libraries** $\rightarrow$ select your library.
2. Navigate to **Webhooks** in the library sidebar.
3. Add the Webhook URL:
   - Production URL: `https://yourdomain.com/api/webhooks/bunny-stream` (or `/api/v1/webhooks/bunny-stream`).
4. Ensure the webhook signing secret configured in your `.env` matches the library's **Read-Only API Key** (`HOP_VIDEO_BUNNY_READONLY_API_KEY`).
5. Webhook verification automatically computes the raw-body HMAC-SHA256 against headers `X-BunnyStream-Signature` and rejects invalid requests with HTTP 401.

### 3.2 Webhook Status Lifecycle
- **Status 3 (Finished) or 4 (Resolution finished)**:
  - Fetches video metadata (`length`).
  - If duration $> 90$ seconds: sets `REJECTED` (reason: "Too long") and immediately deletes the video from Bunny.
  - If duration $\le 90$ seconds: sets `PENDING_REVIEW` and records duration.
- **Status 5 or 8 (Failed)**:
  - Sets `REJECTED` (reason: "Processing failed").
- **Status 0, 1, 2, 6, 7 (In Progress)**:
  - Sets status to `PROCESSING` if currently `UPLOADING`.

### 3.3 Fallback Sync Endpoint
If a webhook is missed due to temporary network downtime, the reel owner or an admin can trigger a sync:
```bash
POST /api/v1/reels/{id}/sync
```
This queries Bunny's API directly and applies the lifecycle state transition.

---

## 4. Local Webhook Testing via Tunnel (ngrok / cloudflared)

Because Bunny Stream cannot reach `localhost:8080`, expose a temporary public tunnel during local development:

### Option A: Using ngrok
```bash
# 1. Start your local backend on port 8080
# 2. Expose port 8080 via ngrok
ngrok http 8080

# 3. Copy the Forwarding URL (e.g. https://abc1234.ngrok-free.app)
# 4. In Bunny Dashboard -> Stream -> Webhooks, configure:
#    https://abc1234.ngrok-free.app/api/webhooks/bunny-stream
```

### Option B: Using Cloudflare Tunnels (cloudflared)
```bash
# Expose port 8080 with a quick tunnel
cloudflared tunnel --url http://localhost:8080

# Copy the generated trycloudflare.com URL into your Bunny Stream Webhook settings
```

---

## 5. Migration Tool: Moving Existing Local Reels to Bunny

An admin-only migration endpoint is available to transition legacy reels stored on disk to Bunny Stream.

### 5.1 Step 1: Preview Candidates (Dry Run)
Execute a simulation to see which reels will be migrated. This makes **no changes** to disk or database:
```bash
curl -X POST "https://yourdomain.com/api/v1/admin/reels/migrate-to-bunny?dryRun=true" \
  -H "Authorization: Bearer <ADMIN_JWT_TOKEN>"
```
**Example Response:**
```json
{
  "success": true,
  "message": "Reel migration simulation completed.",
  "data": {
    "found": 3,
    "migrated": 0,
    "failed": 0,
    "dryRun": true,
    "items": [
      { "id": 12, "caption": "Mobility Workshop", "storageKey": "vid_12.mp4", "status": "CANDIDATE" }
    ],
    "errors": []
  }
}
```

### 5.2 Step 2: Live Migration
Execute sequential migration:
```bash
curl -X POST "https://yourdomain.com/api/v1/admin/reels/migrate-to-bunny?dryRun=false" \
  -H "Authorization: Bearer <ADMIN_JWT_TOKEN>"
```
**Behavior:**
- Reads the video file from local disk.
- Creates a new video object in Bunny Stream and uploads raw binary data.
- Polls Bunny until encoding is ready (up to 30s timeout).
- Updates database row: `storage_provider = 'bunny'`, `storage_key = <videoGuid>`.
- **Safety**: Local files on disk are **retained** as a safe fallback.
- **Resilience**: Any single failure is recorded in `errors` and does not stop subsequent reels.

---

## 6. Provider Toggle & Rollback Procedure

### To Activate Bunny Stream for New Uploads:
1. Ensure all `HOP_VIDEO_BUNNY_*` variables are set in `.env`.
2. Set:
   ```properties
   HOP_VIDEO_PROVIDER=bunny
   ```
3. Restart the backend service. All new uploads will use Bunny Stream.

### Instant Zero-Downtime Rollback:
If cloud services experience an outage or you wish to revert to local disk storage:
1. Set:
   ```properties
   HOP_VIDEO_PROVIDER=local
   ```
2. Restart the backend service.
3. New uploads immediately use local storage and signed stream tokens. Any reels already in Bunny or already local continue to play seamlessly.
