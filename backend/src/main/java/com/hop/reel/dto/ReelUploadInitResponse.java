package com.hop.reel.dto;

import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ReelUploadInitResponse {

    private Long reelId;
    private String videoGuid;
    private String libraryId;
    private String signature;
    private Long expire;
    private String tusEndpoint;
}
