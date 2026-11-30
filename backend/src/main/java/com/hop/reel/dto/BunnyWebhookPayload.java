package com.hop.reel.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@JsonIgnoreProperties(ignoreUnknown = true)
public class BunnyWebhookPayload {

    @JsonProperty("IsLiveStreamWebhook")
    private Boolean isLiveStreamWebhook;

    @JsonProperty("VideoLibraryId")
    private Long videoLibraryId;

    @JsonProperty("VideoGuid")
    private String videoGuid;

    @JsonProperty("Status")
    private Integer status;

    @JsonProperty("EventId")
    private String eventId;

    @JsonProperty("Timestamp")
    private String timestamp;
}
