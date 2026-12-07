package com.hop.admin.service;

import com.hop.admin.dto.AdminMetricsResponse;
import com.hop.admin.dto.ReviewAssistanceRequest;
import com.hop.admin.dto.UserStatusUpdateRequest;
import com.hop.assistance.dto.AssistanceResponse;
import com.hop.assistance.entity.AssistanceRequest;
import com.hop.assistance.dto.DocumentResponse;
import com.hop.assistance.entity.AssistanceDocument;
import com.hop.assistance.repository.AssistanceDocumentRepository;
import com.hop.assistance.repository.AssistanceRequestRepository;
import com.hop.common.enums.RequestStatus;
import com.hop.common.exception.BadRequestException;
import com.hop.common.exception.ResourceNotFoundException;
import com.hop.notification.service.NotificationService;
import com.hop.user.dto.UserProfileResponse;
import com.hop.user.entity.Role;
import com.hop.user.entity.User;
import com.hop.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class AdminService {

    private final UserRepository userRepository;
    private final AssistanceRequestRepository assistanceRequestRepository;
    private final AssistanceDocumentRepository documentRepository;
    private final NotificationService notificationService;

    @Transactional(readOnly = true)
    public Page<UserProfileResponse> getAllUsers(int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.min(100, Math.max(1, size)), Sort.by("createdAt").descending());
        return userRepository.findAll(pageable).map(this::mapToUserProfile);
    }

    @Transactional
    public UserProfileResponse updateUserStatus(Long userId, UserStatusUpdateRequest request, String actingAdminEmail) {
        log.info("Admin {} updating status for user ID {} to {}", actingAdminEmail, userId, request.getStatus());
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));

        String nextStatus = request.getStatus().trim().toUpperCase();
        if ("SUSPENDED".equals(nextStatus)) {
            boolean isSelf = actingAdminEmail != null && actingAdminEmail.equalsIgnoreCase(user.getEmail());
            boolean isAdminTarget = user.getRoles().stream()
                    .anyMatch(r -> "ROLE_ADMIN".equalsIgnoreCase(r.getName()));
            if (isSelf || isAdminTarget) {
                throw new BadRequestException("Administrator accounts cannot be suspended from the dashboard.");
            }
        }

        user.setStatus(nextStatus);
        User updated = userRepository.save(user);
        return mapToUserProfile(updated);
    }

    @Transactional(readOnly = true)
    public Page<AssistanceResponse> getAssistanceRequestsForReview(String status, int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(0, page), Math.min(100, Math.max(1, size)), Sort.by("createdAt").descending());

        Page<AssistanceRequest> requests;
        if (status != null && !status.trim().isEmpty() && !"ALL".equalsIgnoreCase(status.trim())) {
            requests = assistanceRequestRepository.findByStatusOrderByCreatedAtDesc(status.trim().toUpperCase(), pageable);
        } else if ("ALL".equalsIgnoreCase(status)) {
            requests = assistanceRequestRepository.findAllByOrderByCreatedAtDesc(pageable);
        } else {
            requests = assistanceRequestRepository.findByStatusOrderByCreatedAtDesc(RequestStatus.PENDING.name(), pageable);
        }

        return requests.map(this::mapToAssistanceResponse);
    }

    @Transactional
    public AssistanceResponse reviewAssistanceRequest(Long requestId, ReviewAssistanceRequest request) {
        log.info("Admin reviewing assistance request ID {} with action: {}", requestId, request.getAction());
        AssistanceRequest assistanceRequest = assistanceRequestRepository.findById(requestId)
                .orElseThrow(() -> new ResourceNotFoundException("AssistanceRequest", "id", requestId));

        if ("APPROVE".equalsIgnoreCase(request.getAction())) {
            assistanceRequest.setStatus(RequestStatus.APPROVED.name());
        } else if ("REJECT".equalsIgnoreCase(request.getAction())) {
            assistanceRequest.setStatus(RequestStatus.REJECTED.name());
        }

        AssistanceRequest saved = assistanceRequestRepository.save(assistanceRequest);
        log.info("Assistance request ID {} status updated to: {}", saved.getId(), saved.getStatus());

        if (saved.getUser() != null) {
            boolean approved = RequestStatus.APPROVED.name().equalsIgnoreCase(saved.getStatus());
            notificationService.createNotification(
                    saved.getUser(),
                    approved ? "Assistance Request Approved!" : "Assistance Request Status Updated",
                    approved ? "Your request '" + saved.getTitle() + "' was approved and is now live on the public feed."
                            : "Your request '" + saved.getTitle() + "' was marked as " + saved.getStatus().toLowerCase() + ".",
                    "REQUEST_" + saved.getStatus(),
                    saved.getId(),
                    "/my-requests"
            );
        }

        return mapToAssistanceResponse(saved);
    }

    @Transactional(readOnly = true)
    public AdminMetricsResponse getSystemMetrics() {
        long totalUsers = userRepository.count();
        long totalRequests = assistanceRequestRepository.count();

        long pending = assistanceRequestRepository.countByStatus(RequestStatus.PENDING.name());
        long approved = assistanceRequestRepository.countByStatus(RequestStatus.APPROVED.name());
        long rejected = assistanceRequestRepository.countByStatus(RequestStatus.REJECTED.name());
        long fulfilled = assistanceRequestRepository.countByStatus(RequestStatus.FULFILLED.name());

        List<AssistanceRequest> allRequests = assistanceRequestRepository.findAll();
        BigDecimal totalTarget = allRequests.stream()
                .map(AssistanceRequest::getTargetAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalRaised = allRequests.stream()
                .map(AssistanceRequest::getRaisedAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        return AdminMetricsResponse.builder()
                .totalUsers(totalUsers)
                .totalRequests(totalRequests)
                .pendingRequests(pending)
                .approvedRequests(approved)
                .rejectedRequests(rejected)
                .fulfilledRequests(fulfilled)
                .totalTargetAmount(totalTarget)
                .totalRaisedAmount(totalRaised)
                .build();
    }

    private UserProfileResponse mapToUserProfile(User user) {
        return UserProfileResponse.builder()
                .id(user.getId())
                .email(user.getEmail())
                .firstName(user.getFirstName())
                .lastName(user.getLastName())
                .phone(user.getPhone())
                .status(user.getStatus())
                .roles(user.getRoles().stream().map(Role::getName).collect(Collectors.toSet()))
                .createdAt(user.getCreatedAt())
                .updatedAt(user.getUpdatedAt())
                .build();
    }

    private AssistanceResponse mapToAssistanceResponse(AssistanceRequest entity) {
        User user = entity.getUser();
        String userFullName = (user != null) ? user.getFirstName() + " " + user.getLastName() : "Anonymous";
        String userEmail = (user != null) ? user.getEmail() : null;
        Long userId = (user != null) ? user.getId() : null;

        List<DocumentResponse> documents = documentRepository.findByRequestId(entity.getId()).stream()
                .map(doc -> DocumentResponse.builder()
                        .id(doc.getId())
                        .requestId(entity.getId())
                        .fileName(doc.getFileName())
                        .fileUrl("/api/v1/documents/download/" + doc.getId())
                        .fileType(doc.getFileType())
                        .fileSizeBytes(doc.getFileSizeBytes())
                        .uploadedAt(doc.getUploadedAt())
                        .build())
                .collect(Collectors.toList());

        return AssistanceResponse.builder()
                .id(entity.getId())
                .userId(userId)
                .userFullName(userFullName)
                .userEmail(userEmail)
                .title(entity.getTitle())
                .description(entity.getDescription())
                .category(entity.getCategory())
                .targetAmount(entity.getTargetAmount())
                .raisedAmount(entity.getRaisedAmount())
                .status(entity.getStatus())
                .priority(entity.getPriority())
                .createdAt(entity.getCreatedAt())
                .updatedAt(entity.getUpdatedAt())
                .documents(documents)
                .build();
    }
}
