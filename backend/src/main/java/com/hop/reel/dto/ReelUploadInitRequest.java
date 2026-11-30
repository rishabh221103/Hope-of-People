package com.hop.reel.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ReelUploadInitRequest {

    @NotBlank(message = "Caption cannot be blank.")
    private String caption;

    private String category;

    private String sourceLocation;

    private String supplierLink;

    @NotNull(message = "You must confirm that this video does not expose personal details without consent.")
    private Boolean consentGiven;

    private Long assistanceRequestId;

    private Long businessIdeaId;
}
