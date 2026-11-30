package com.hop.assistance.service;

import com.hop.common.exception.BadRequestException;
import com.hop.common.exception.ResourceNotFoundException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

@Slf4j
@Service
public class FileStorageService {

    private final Path fileStorageLocation;
    private static final List<String> ALLOWED_EXTENSIONS = Arrays.asList(
            "pdf", "jpg", "jpeg", "png", "webp", "gif", "doc", "docx",
            "mp4", "webm", "mov", "avi", "mkv",
            "mp3", "wav", "ogg", "m4a", "aac"
    );

    public FileStorageService(@Value("${app.upload.dir:uploads/documents}") String uploadDir) {
        Path primary = Paths.get(uploadDir).toAbsolutePath().normalize();
        // Fallback: If running from root directory HOP but files are in backend/uploads/documents
        if (!Files.exists(primary) && Files.exists(Paths.get("backend", uploadDir).toAbsolutePath().normalize())) {
            primary = Paths.get("backend", uploadDir).toAbsolutePath().normalize();
        }
        this.fileStorageLocation = primary;
        try {
            Files.createDirectories(this.fileStorageLocation);
            log.info("Document storage directory initialized at: {}", this.fileStorageLocation);
        } catch (IOException ex) {
            throw new BadRequestException("Could not create directory for uploaded files: " + uploadDir, ex);
        }
    }

    public String storeFile(MultipartFile file) {
        if (file.isEmpty()) {
            throw new BadRequestException("Failed to upload document: file is empty.");
        }

        String originalFilename = StringUtils.cleanPath(Objects.requireNonNull(file.getOriginalFilename()));

        if (originalFilename.contains("..")) {
            throw new BadRequestException("Filename contains invalid relative path sequence: " + originalFilename);
        }

        String extension = getFileExtension(originalFilename).toLowerCase();
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new BadRequestException(String.format("File extension '%s' is not allowed. Supported formats: %s",
                    extension, String.join(", ", ALLOWED_EXTENSIONS)));
        }

        String uniqueFilename = UUID.randomUUID() + "_" + originalFilename;

        try {
            Path targetLocation = this.fileStorageLocation.resolve(uniqueFilename);
            Files.copy(file.getInputStream(), targetLocation, StandardCopyOption.REPLACE_EXISTING);
            log.info("File successfully stored at: {}", targetLocation);
            return uniqueFilename;
        } catch (IOException ex) {
            throw new BadRequestException("Could not store file " + originalFilename + ". Please try again.", ex);
        }
    }

    public Resource loadFileAsResource(String fileName) {
        try {
            Path filePath = this.fileStorageLocation.resolve(fileName).normalize();
            if (!Files.exists(filePath)) {
                // Check alternative relative paths in case working directory shifted
                Path[] alternatives = new Path[]{
                        Paths.get("backend/uploads/documents", fileName).toAbsolutePath().normalize(),
                        Paths.get("uploads/documents", fileName).toAbsolutePath().normalize(),
                        Paths.get("../uploads/documents", fileName).toAbsolutePath().normalize(),
                        Paths.get("../backend/uploads/documents", fileName).toAbsolutePath().normalize()
                };
                for (Path alt : alternatives) {
                    if (Files.exists(alt)) {
                        filePath = alt;
                        break;
                    }
                }
            }

            Resource resource = new UrlResource(filePath.toUri());
            if (resource.exists() && resource.isReadable()) {
                return resource;
            } else {
                throw new ResourceNotFoundException("Document file", "filename", fileName);
            }
        } catch (MalformedURLException ex) {
            throw new ResourceNotFoundException("Document file", "filename", fileName);
        }
    }

    public void deleteFile(String fileName) {
        if (fileName == null || fileName.isBlank()) return;
        try {
            Path filePath = this.fileStorageLocation.resolve(fileName).normalize();
            Files.deleteIfExists(filePath);
            log.info("File successfully deleted: {}", filePath);
        } catch (IOException ex) {
            log.warn("Could not delete file {}: {}", fileName, ex.getMessage());
        }
    }

    private String getFileExtension(String filename) {
        int dotIndex = filename.lastIndexOf('.');
        return (dotIndex > 0 && dotIndex < filename.length() - 1) ? filename.substring(dotIndex + 1) : "";
    }
}
