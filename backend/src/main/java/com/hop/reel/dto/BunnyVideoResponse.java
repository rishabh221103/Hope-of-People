package com.hop.reel.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@JsonIgnoreProperties(ignoreUnknown = true)
public class BunnyVideoResponse {

    private String videoLibraryId;
    private String guid;
    private String title;
    private Integer length; // duration in seconds
    private Integer status;
    private Boolean isAvailable;
    private Long totalSize;
}
