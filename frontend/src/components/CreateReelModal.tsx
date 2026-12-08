import React, { useState, useEffect, useRef } from 'react';
import { X, Upload, Video, AlertCircle, Film, CheckCircle, MapPin, ShieldCheck, Loader2, LogIn, RotateCcw } from 'lucide-react';
import * as tus from 'tus-js-client';
import { reelService, ReelItem } from '../services/reelService';
import { useAuth } from '../context/AuthContext';

interface CreateReelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (newReel: ReelItem) => void;
}

const CATEGORIES = [
  { value: 'GENERAL', label: 'General / Story' },
  { value: 'HEALTHCARE', label: 'Healthcare' },
  { value: 'EDUCATION', label: 'Education' },
  { value: 'MICRO_ENTERPRISE', label: 'Micro-Enterprise' },
  { value: 'HOUSING', label: 'Housing' },
  { value: 'EMERGENCY_AID', label: 'Emergency Aid' },
  { value: 'COMMUNITY', label: 'Community' },
];

export const CreateReelModal: React.FC<CreateReelModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const { isAuthenticated, user } = useAuth();
  const [activeTab, setActiveTab] = useState<'upload' | 'url'>('upload');
  const [uploadMode, setUploadMode] = useState<'local' | 'bunny'>('local');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  const [category, setCategory] = useState<string>('GENERAL');
  const [sourceLocation, setSourceLocation] = useState<string>('');
  const [consentGiven, setConsentGiven] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');
  const [videoDuration, setVideoDuration] = useState<number>(15);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const tusUploadRef = useRef<tus.Upload | null>(null);

  useEffect(() => {
    if (isOpen) {
      reelService.getUploadConfig()
        .then((config) => {
          if (config?.mode) {
            setUploadMode(config.mode);
          }
        })
        .catch((err) => {
          console.warn('Failed to load upload config, fallback to local:', err);
          setUploadMode('local');
        });
    }
  }, [isOpen]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('video/')) {
        setError('Please select a valid video file (MP4, WebM).');
        return;
      }
      if (file.size > 100 * 1024 * 1024) {
        setError('Video file exceeds maximum allowed limit of 100MB.');
        return;
      }

      // Check duration <= 90s
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.onloadedmetadata = () => {
        window.URL.revokeObjectURL(tempVideo.src);
        if (tempVideo.duration > 90) {
          setError('Video length exceeds 90 seconds limit. Please select a video under 90 seconds.');
          setVideoFile(null);
          setPreviewSrc(null);
          return;
        }
        setVideoDuration(tempVideo.duration);
        setError(null);
      };
      tempVideo.onerror = () => {
        // Tolerant if metadata cannot be parsed in browser
        setVideoDuration(15);
      };
      tempVideo.src = URL.createObjectURL(file);

      setVideoFile(file);
      setPreviewSrc(URL.createObjectURL(file));
      setError(null);
    }
  };

  const handleRetry = () => {
    if (tusUploadRef.current) {
      setError(null);
      setLoading(true);
      setUploadStatusText('Retrying upload...');
      tusUploadRef.current.start();
    } else {
      handleSubmit(new Event('submit') as any);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!caption.trim()) {
      setError('Please provide a caption or description for your reel.');
      return;
    }

    if (activeTab === 'upload' && !videoFile) {
      setError('Please choose a video file to upload.');
      return;
    }

    if (activeTab === 'url' && !videoUrl.trim()) {
      setError('Please enter a valid video URL.');
      return;
    }

    if (!consentGiven) {
      setError('You must confirm that this video does not expose personal details of beneficiaries without consent.');
      return;
    }

    setLoading(true);
    setError(null);
    setUploadProgress(0);
    setSuccessMessage(null);

    try {
      if (activeTab === 'upload' && videoFile) {
        if (uploadMode === 'bunny') {
          setUploadStatusText('Initializing secure cloud upload...');

          let initData;
          try {
            initData = await reelService.initUpload({
              caption: caption.trim(),
              category,
              sourceLocation: sourceLocation.trim() || undefined,
              consentGiven: true,
            });
          } catch (initErr: any) {
            if (initErr?.status === 401 || initErr?.message?.includes('401') || initErr?.message?.toLowerCase().includes('unauthorized')) {
              throw new Error('Your session has expired. Please sign in again.');
            }
            throw initErr;
          }

          setUploadStatusText('Uploading video to Bunny Stream CDN...');

          await new Promise<void>((resolve, reject) => {
            const upload = new tus.Upload(videoFile, {
              endpoint: initData.tusEndpoint || 'https://video.bunnycdn.com/tusupload',
              retryDelays: [0, 3000, 5000, 10000, 20000],
              headers: {
                AuthorizationSignature: initData.signature,
                AuthorizationExpire: String(initData.expire),
                VideoId: initData.videoGuid,
                LibraryId: String(initData.libraryId),
              },
              metadata: {
                filetype: videoFile.type,
                title: caption.trim() || 'HOP Reel',
              },
              onError: (tusErr) => {
                console.error('Bunny TUS upload error:', tusErr);
                reject(new Error('Cloud upload interrupted. Please check network connection and click Retry.'));
              },
              onProgress: (bytesUploaded, bytesTotal) => {
                const percentage = Math.round((bytesUploaded / bytesTotal) * 100);
                setUploadProgress(percentage);
                setUploadStatusText(`Uploading video... ${percentage}%`);
              },
              onSuccess: async () => {
                try {
                  await reelService.syncReel(initData.reelId);
                } catch (syncErr) {
                  console.warn('Sync reel after TUS upload:', syncErr);
                }
                resolve();
              },
            });

            tusUploadRef.current = upload;
            upload.start();
          });

          setSuccessMessage('Reel uploaded successfully! It is now pending admin review.');
          setUploadStatusText('Upload completed!');

          const createdItem: ReelItem = {
            id: initData.reelId,
            userId: user?.userId || 0,
            creatorName: user?.fullName || 'You',
            creatorEmail: user?.email || '',
            videoUrl: '',
            caption: caption.trim(),
            durationSeconds: Math.round(videoDuration || 15),
            viewsCount: 0,
            likesCount: 0,
            sharesCount: 0,
            isLikedByCurrentUser: false,
            createdAt: new Date().toISOString(),
            category,
            sourceLocation: sourceLocation.trim() || undefined,
          };

          onCreated(createdItem);
          setTimeout(() => {
            handleClose();
          }, 1500);
        } else {
          // Local mode
          setUploadStatusText('Uploading reel to server...');
          const formData = new FormData();
          formData.append('video', videoFile);
          formData.append('caption', caption.trim());
          formData.append('category', category);
          formData.append('consentGiven', 'true');
          if (sourceLocation.trim()) formData.append('sourceLocation', sourceLocation.trim());

          const created = await reelService.uploadReelVideo(formData);
          setSuccessMessage('Reel uploaded successfully! It is now pending admin review.');
          onCreated(created);
          setTimeout(() => {
            handleClose();
          }, 1200);
        }
      } else {
        const created = await reelService.createReel({
          videoUrl: videoUrl.trim(),
          caption: caption.trim(),
          durationSeconds: 15,
        });
        setSuccessMessage('Reel saved successfully!');
        onCreated(created);
        setTimeout(() => {
          handleClose();
        }, 1200);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to create reel.');
      setUploadStatusText('');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (tusUploadRef.current) {
      tusUploadRef.current.abort();
      tusUploadRef.current = null;
    }
    setVideoFile(null);
    setVideoUrl('');
    setCaption('');
    setCategory('GENERAL');
    setSourceLocation('');
    setConsentGiven(false);
    setPreviewSrc(null);
    setError(null);
    setUploadProgress(0);
    setUploadStatusText('');
    setSuccessMessage(null);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      zIndex: 1000,
      backgroundColor: 'rgba(0, 0, 0, 0.8)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
    }}>
      <div style={{
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '20px',
        width: '100%',
        maxWidth: '560px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.25)',
      }}>
        {/* Header */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid #e2e8f0',
          backgroundColor: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              backgroundColor: '#142D4E',
              padding: '0.45rem',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Film size={20} color="#ffffff" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
                Upload Impact Reel
              </h2>
              <p style={{ fontSize: '0.75rem', color: '#64748b', margin: 0 }}>
                Share video proof, source updates, or inspiring stories of recovery
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#64748b',
              cursor: 'pointer',
              padding: '4px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} style={{
          padding: '1.25rem 1.5rem',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          flex: 1,
          backgroundColor: '#ffffff',
        }}>
          {error && (
            <div style={{
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '12px',
              padding: '0.75rem 1rem',
              color: '#b91c1c',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
              {activeTab === 'upload' && videoFile && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="btn btn-primary btn-sm"
                  style={{
                    borderRadius: '6px',
                    padding: '0.3rem 0.6rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  <RotateCcw size={13} />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          {successMessage && (
            <div style={{
              backgroundColor: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '12px',
              padding: '0.75rem 1rem',
              color: '#15803d',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}>
              <CheckCircle size={18} style={{ flexShrink: 0 }} />
              <span>{successMessage}</span>
            </div>
          )}

          {loading && (
            <div style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              padding: '0.75rem 1rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#334155', marginBottom: '6px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Loader2 size={13} className="animate-spin" color="#142D4E" />
                  {uploadStatusText || 'Uploading...'}
                </span>
                {uploadProgress > 0 && <span style={{ fontWeight: 700, color: '#142D4E' }}>{uploadProgress}%</span>}
              </div>
              <div style={{ width: '100%', height: '6px', backgroundColor: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{
                  width: `${uploadProgress > 0 ? uploadProgress : 15}%`,
                  height: '100%',
                  backgroundColor: '#142D4E',
                  transition: 'width 0.2s ease',
                }} />
              </div>
            </div>
          )}

          {!isAuthenticated && (
            <div style={{
              backgroundColor: '#fefce8',
              border: '1px solid #fde047',
              borderRadius: '12px',
              padding: '0.75rem 1rem',
              color: '#854d0e',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
            }}>
              <LogIn size={18} style={{ flexShrink: 0 }} />
              <span>You must be signed in to upload reels. Please log in first.</span>
            </div>
          )}

          {/* Mode Switcher */}
          <div style={{
            display: 'flex',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            padding: '4px',
            borderRadius: '12px',
            gap: '6px',
          }}>
            <button
              type="button"
              onClick={() => setActiveTab('upload')}
              className={`btn ${activeTab === 'upload' ? 'btn-primary' : 'btn-secondary'}`}
              style={{
                flex: 1,
                padding: '0.55rem',
                borderRadius: '8px',
                fontSize: '0.8rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
              }}
            >
              <Upload size={14} />
              <span>Upload Video File</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('url')}
              className={`btn ${activeTab === 'url' ? 'btn-primary' : 'btn-secondary'}`}
              style={{
                flex: 1,
                padding: '0.55rem',
                borderRadius: '8px',
                fontSize: '0.8rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
              }}
            >
              <Video size={14} />
              <span>External Video URL</span>
            </button>
          </div>

          {/* File Picker */}
          {activeTab === 'upload' ? (
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Select Video File (MP4 or WebM • Max 100MB)
              </label>
              <label style={{
                border: '2px dashed #cbd5e1',
                borderRadius: '14px',
                padding: '1.5rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: '#f8fafc',
                transition: 'border-color 0.2s ease',
              }}>
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />
                {previewSrc ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', width: '100%' }}>
                    <video
                      src={previewSrc}
                      style={{ maxHeight: '160px', borderRadius: '10px', objectFit: 'contain', backgroundColor: '#000000' }}
                      controls
                    />
                    <span style={{ fontSize: '0.75rem', color: '#142D4E', fontWeight: 600 }}>Click to replace file</span>
                  </div>
                ) : (
                  <>
                    <Upload size={32} color="#64748b" style={{ marginBottom: '0.5rem' }} />
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>Click to select vertical video</span>
                    <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>MP4 or WebM up to 100MB</span>
                  </>
                )}
              </label>
            </div>
          ) : (
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Video Direct URL (MP4 / WebM)
              </label>
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://example.com/videos/impact-story.mp4"
                style={{
                  width: '100%',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '0.65rem 0.85rem',
                  fontSize: '0.82rem',
                  color: '#0f172a',
                  outline: 'none',
                }}
              />
            </div>
          )}

          {/* Caption */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Caption & Impact Story *
            </label>
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              rows={2}
              placeholder="Tell viewers what this video showcases (e.g. 'Prosthetic limb delivery and mobility training in Pune workshop')..."
              style={{
                width: '100%',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '10px',
                padding: '0.65rem 0.85rem',
                fontSize: '0.82rem',
                color: '#0f172a',
                outline: 'none',
                resize: 'none',
              }}
            />
          </div>

          {/* Category & Location */}
          <div className="grid-2" style={{ gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                style={{
                  width: '100%',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '0.65rem 0.75rem',
                  fontSize: '0.8rem',
                  color: '#0f172a',
                  outline: 'none',
                }}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <MapPin size={13} color="#142D4E" />
                <span>Location (Optional)</span>
              </label>
              <input
                type="text"
                value={sourceLocation}
                onChange={(e) => setSourceLocation(e.target.value)}
                placeholder="e.g. Pune, MH"
                style={{
                  width: '100%',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '0.65rem 0.75rem',
                  fontSize: '0.8rem',
                  color: '#0f172a',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          {/* Mandatory Dignity & Privacy Consent Checkbox */}
          <div style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem',
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: '12px',
            padding: '0.85rem 1rem',
          }}>
            <input
              type="checkbox"
              id="consentGiven"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              style={{
                marginTop: '3px',
                width: '16px',
                height: '16px',
                cursor: 'pointer',
                accentColor: '#142D4E',
                flexShrink: 0,
              }}
            />
            <label htmlFor="consentGiven" style={{ fontSize: '0.78rem', color: '#334155', lineHeight: 1.45, cursor: 'pointer' }}>
              <span style={{ fontWeight: 700, color: '#15803d', display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '2px' }}>
                <ShieldCheck size={14} /> Dignity & Consent Confirmation:
              </span>
              I confirm that this video does not expose personal, medical, or vulnerable details of assistance beneficiaries without their explicit consent, and complies with HOP dignity standards.
            </label>
          </div>
        </form>

        {/* Footer */}
        <div style={{
          padding: '1rem 1.5rem',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '0.75rem',
          backgroundColor: '#ffffff',
        }}>
          <button
            type="button"
            onClick={handleClose}
            className="btn btn-secondary"
            style={{
              borderRadius: '10px',
              padding: '0.6rem 1.2rem',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="btn btn-primary"
            style={{
              borderRadius: '10px',
              padding: '0.6rem 1.4rem',
              fontSize: '0.85rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            {loading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Uploading Reel...</span>
              </>
            ) : (
              <>
                <CheckCircle size={16} />
                <span>Submit for Review</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
