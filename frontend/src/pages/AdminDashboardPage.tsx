import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { adminService, AdminMetrics } from '../services/adminService';
import { AssistanceRequestItem } from '../services/assistanceService';
import { UserProfile } from '../services/userService';
import { reelService, ReelFeedItem } from '../services/reelService';
import { podcastService, PodcastItem } from '../services/podcastService';
import { resolveApiUrl } from '../services/api';
import { useDialog } from '../context/DialogContext';
import { useAuth } from '../context/AuthContext';
import { 
  Shield, 
  CheckCircle, 
  Users, 
  DollarSign, 
  RefreshCw, 
  Film, 
  ThumbsUp, 
  ThumbsDown, 
  ExternalLink,
  Headphones,
  AlertCircle,
  HeartHandshake,
  Trash2,
  Paperclip,
  FileText,
  Image as ImageIcon,
  Video,
  Download,
  Eye,
  Play,
  X,
  Volume2,
  Search
} from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class AdminErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error('Admin Panel rendering error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ maxWidth: '900px', margin: '4rem auto', padding: '2rem', backgroundColor: '#ffffff', border: '1px solid #fecaca', borderRadius: '16px', color: '#0f172a', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <AlertCircle size={28} color="#dc2626" />
            <h2 style={{ color: '#dc2626', margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>Admin Panel Alert</h2>
          </div>
          <p style={{ color: '#475569', lineHeight: 1.5 }}>
            A client-side display error occurred while rendering the administrative dashboard:
          </p>
          <pre style={{ backgroundColor: '#fef2f2', padding: '1rem', borderRadius: '8px', color: '#b91c1c', border: '1px solid #fee2e2', overflowX: 'auto', fontSize: '0.85rem' }}>
            {this.state.error?.message || 'Unknown render error'}
          </pre>
          <button 
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }} 
            style={{ 
              marginTop: '1.25rem', 
              padding: '0.65rem 1.25rem', 
              backgroundColor: '#2563eb', 
              color: '#ffffff', 
              border: 'none', 
              borderRadius: '8px', 
              cursor: 'pointer', 
              fontWeight: 700 
            }}
          >
            Refresh Admin Portal
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const AdminDashboardContent: React.FC = () => {
  const { showConfirm, showPrompt } = useDialog();
  const { user: currentAdminUser } = useAuth();
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [queue, setQueue] = useState<AssistanceRequestItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [pendingReels, setPendingReels] = useState<ReelFeedItem[]>([]);
  const [podcasts, setPodcasts] = useState<PodcastItem[]>([]);
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'REELS' | 'PODCASTS' | 'USERS'>('QUEUE');

  const [isLoading, setIsLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [reviewModalRequest, setReviewModalRequest] = useState<AssistanceRequestItem | null>(null);
  const [viewDocsRequest, setViewDocsRequest] = useState<AssistanceRequestItem | null>(null);
  const [previewReel, setPreviewReel] = useState<ReelFeedItem | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewHlsRef = useRef<Hls | null>(null);
  const [reviewAction, setReviewAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<string>('ALL');

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== 'ALL') {
      const hasRole = u.roles?.some((r) => r.toUpperCase() === userRoleFilter || r.toUpperCase().includes(userRoleFilter));
      if (!hasRole) return false;
    }

    if (userStatusFilter !== 'ALL' && u.status?.toUpperCase() !== userStatusFilter) {
      return false;
    }

    if (!userSearchTerm.trim()) return true;
    const q = userSearchTerm.toLowerCase().trim();
    const fullName = `${u.firstName || ''} ${u.lastName || ''}`.toLowerCase();
    const email = (u.email || '').toLowerCase();
    const id = String(u.id);
    const phone = (u.phone || '').toLowerCase();
    const rolesStr = (u.roles || []).join(' ').toLowerCase();

    return fullName.includes(q) || email.includes(q) || id === q || (`#${id}` === q) || phone.includes(q) || rolesStr.includes(q);
  });

  const getDocumentUrl = (doc: { id?: number; fileUrl?: string; fileName?: string }) => {
    if (doc.id) {
      return resolveApiUrl(`/api/v1/documents/download/${doc.id}`);
    }
    if (doc.fileUrl) {
      return doc.fileUrl.startsWith('/') || doc.fileUrl.startsWith('http')
        ? resolveApiUrl(doc.fileUrl)
        : resolveApiUrl(`/api/v1/documents/download/${doc.fileUrl}`);
    }
    return '';
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  useEffect(() => {
    loadAllAdminData();
  }, []);

  const loadAllAdminData = async () => {
    setIsLoading(true);
    setConnectionError(null);
    try {
      const [m, q, u, r, p] = await Promise.all([
        adminService.getMetrics().catch(() => null),
        adminService.getReviewQueue().catch(() => []),
        adminService.getAllUsers(0, 50).catch(() => []),
        reelService.getAdminQueue().catch(() => []),
        podcastService.getPodcasts().catch(() => []),
      ]);

      const queueList = Array.isArray(q) ? q : (q as any)?.content || [];
      const userList = Array.isArray(u) ? u : (u as any)?.content || [];
      const reelList = Array.isArray(r) ? r : (r as any)?.content || [];
      const podcastList = Array.isArray(p) ? p : (p as any)?.content || [];

      if (!m && queueList.length === 0 && userList.length === 0) {
        // Backend could be offline
        setConnectionError('Backend server is offline or unreachable. Please verify the backend is running on port 8080.');
      }

      setMetrics(m);
      setQueue(queueList);
      setUsers(userList);
      setPendingReels(reelList);
      setPodcasts(podcastList);
    } catch (err: any) {
      console.error('Failed to load admin dashboard data', err);
      setConnectionError('Cannot reach backend server. Please verify your backend process is running.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModalRequest) return;

    try {
      await adminService.reviewRequest(reviewModalRequest.id, {
        action: reviewAction,
        remarks: reviewRemarks || undefined,
      });
      setActionMessage({
        text: `Request #${reviewModalRequest.id} marked as ${reviewAction === 'APPROVE' ? 'APPROVED (Now live for public donations!)' : 'REJECTED'}.`,
        type: 'success',
      });
      setReviewModalRequest(null);
      setReviewRemarks('');
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to review request.',
        type: 'error',
      });
    }
  };

  const handleStatusChange = async (userId: number, currentStatus: string) => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await adminService.updateUserStatus(userId, nextStatus as any);
      setActionMessage({
        text: `User #${userId} status changed to ${nextStatus}.`,
        type: 'success',
      });
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to update user status.',
        type: 'error',
      });
    }
  };

  const handleApproveReel = async (id: number) => {
    try {
      await reelService.approveReel(id);
      setActionMessage({
        text: `Reel #${id} approved! It is now LIVE in the public feed.`,
        type: 'success',
      });
      setPreviewReel((prev) => (prev && prev.id === id ? null : prev));
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to approve reel.',
        type: 'error',
      });
    }
  };

  const handleRejectReel = async (id: number) => {
    const reason = await showPrompt({
      title: `Reject Video Reel #${id}`,
      message: 'Please enter a rejection reason (e.g., dignity violation or unverified content):',
      placeholder: 'Enter rejection reason...',
      confirmText: 'Reject Reel',
      cancelText: 'Cancel',
      required: true,
      variant: 'danger',
    });
    if (!reason || !reason.trim()) return;

    try {
      await reelService.rejectReel(id, reason.trim());
      setActionMessage({
        text: `Reel #${id} has been rejected.`,
        type: 'success',
      });
      setPreviewReel((prev) => (prev && prev.id === id ? null : prev));
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to reject reel.',
        type: 'error',
      });
    }
  };

  const handleSyncReel = async (id: number) => {
    try {
      const updated = await reelService.syncReel(id);
      setPreviewReel((prev) => (prev && prev.id === id ? updated : prev));
      setActionMessage({
        text: `Reel #${id} cloud status synced: ${updated.status || 'Updated'}`,
        type: 'success',
      });
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to sync reel with cloud.',
        type: 'error',
      });
    }
  };

  useEffect(() => {
    if (previewHlsRef.current) {
      previewHlsRef.current.destroy();
      previewHlsRef.current = null;
    }

    const vid = previewVideoRef.current;
    if (!previewReel || !vid) {
      setPreviewError(null);
      setIsPreviewLoading(false);
      return;
    }

    const url = previewReel.playbackUrl;
    if (!url) {
      setIsPreviewLoading(false);
      setPreviewError('Video playback URL is not ready yet. Click "Sync Status" to check cloud processing.');
      return;
    }

    let cancelled = false;
    setPreviewError(null);
    setIsPreviewLoading(true);

    const isHls = url.includes('.m3u8');
    if (isHls) {
      if (Hls.isSupported()) {
        let networkRetries = 0;
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
        });
        hls.loadSource(url);
        hls.attachMedia(vid);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          setIsPreviewLoading(false);
          setPreviewError(null);
          vid.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (cancelled || !data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 1) {
            networkRetries += 1;
            hls.startLoad();
            return;
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          setIsPreviewLoading(false);
          setPreviewError(
            previewReel.status === 'UPLOADING' || previewReel.status === 'PROCESSING'
              ? 'This reel is still encoding on the video server. Wait a few seconds and click "Sync Status".'
              : 'Unable to load the HLS video stream right now. Try clicking "Sync Status" or verify the video upload.'
          );
          hls.destroy();
        });
        previewHlsRef.current = hls;
      } else if (vid.canPlayType('application/vnd.apple.mpegurl')) {
        vid.src = url;
        vid.load();
      } else {
        setIsPreviewLoading(false);
        setPreviewError('HLS playback is not supported in this browser.');
      }
    } else {
      vid.src = url;
      vid.load();
      vid.play().catch(() => {});
    }

    return () => {
      cancelled = true;
      if (previewHlsRef.current) {
        previewHlsRef.current.destroy();
        previewHlsRef.current = null;
      }
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
    };
  }, [previewReel?.id, previewReel?.playbackUrl, previewReel?.status]);

  const handleDeletePodcast = async (id: number) => {
    const confirmed = await showConfirm({
      title: 'Delete Podcast Episode',
      message: `Are you sure you want to delete Podcast episode #${id}? This action cannot be undone.`,
      confirmText: 'Delete Episode',
      cancelText: 'Cancel',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      await podcastService.deletePodcast(id);
      setActionMessage({
        text: `Podcast #${id} deleted successfully.`,
        type: 'success',
      });
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to delete podcast episode.',
        type: 'error',
      });
    }
  };

  return (
    <div style={{ width: '100%', maxWidth: '100%', margin: '0', padding: '0 0.5rem' }}>
      {/* Dedicated Admin Header (Light Theme) */}
      <div style={{
        background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
        border: '1px solid #e2e8f0',
        borderRadius: '20px',
        padding: 'clamp(1.25rem, 3vw, 2rem)',
        marginBottom: '2rem',
        boxShadow: '0 4px 12px -2px rgba(15, 23, 42, 0.05)',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '1.5rem',
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
            <span style={{
              backgroundColor: '#ffffff',
              color: '#0f172a',
              border: '1px solid #cbd5e1',
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)',
              fontSize: '0.72rem',
              fontWeight: 800,
              padding: '0.2rem 0.6rem',
              borderRadius: '6px',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
            }}>
              Master Control
            </span>
            <span style={{
              backgroundColor: connectionError ? '#fef2f2' : '#f0fdf4',
              color: connectionError ? '#dc2626' : '#15803d',
              border: `1px solid ${connectionError ? '#fecaca' : '#bbf7d0'}`,
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.2rem 0.6rem',
              borderRadius: '6px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: connectionError ? '#dc2626' : '#16a34a' }} />
              {connectionError ? 'Backend Offline' : 'System Operational'}
            </span>
          </div>
          <h1 style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Shield size={32} color="#e11d48" />
            HOP Administrative Portal
          </h1>
          <p style={{ color: '#475569', fontSize: '0.9rem', marginTop: '0.5rem', maxWidth: '650px', lineHeight: 1.5 }}>
            Moderate community content, verify beneficiary assistance applications, review impact reels, and approve initiatives so donors can contribute funds.
          </p>
        </div>

        <button 
          onClick={loadAllAdminData} 
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            color: '#0f172a',
            padding: '0.65rem 1.25rem',
            borderRadius: '12px',
            fontSize: '0.85rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#ffffff')}
        >
          <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh All Queues</span>
        </button>
      </div>

      {connectionError && (
        <div style={{
          backgroundColor: '#fef2f2',
          border: '1px solid #fecaca',
          borderRadius: '14px',
          padding: '1rem 1.25rem',
          color: '#b91c1c',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
        }}>
          <AlertCircle size={22} style={{ flexShrink: 0 }} />
          <div>
            <strong style={{ display: 'block', fontSize: '0.9rem' }}>Backend Disconnected</strong>
            <span style={{ fontSize: '0.82rem', color: '#dc2626' }}>{connectionError}</span>
          </div>
        </div>
      )}

      {actionMessage && (
        <div style={{
          backgroundColor: actionMessage.type === 'success' ? '#f0fdf4' : '#fef2f2',
          border: `1px solid ${actionMessage.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
          borderRadius: '12px',
          padding: '0.85rem 1.25rem',
          color: actionMessage.type === 'success' ? '#15803d' : '#b91c1c',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
        }}>
          {actionMessage.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{actionMessage.text}</span>
        </div>
      )}

      {/* KPI Overview Cards (Light Theme) */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
        gap: '1rem',
        marginBottom: '2rem',
      }}>
        <div style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '1.25rem',
          boxShadow: '0 2px 4px rgba(15, 23, 42, 0.03)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Aid Requests to Review</span>
            <HeartHandshake size={20} color="#d97706" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#000000', margin: '0.4rem 0' }}>
            {queue.length}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Needs approval to receive donations
          </div>
        </div>

        <div style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '1.25rem',
          boxShadow: '0 2px 4px rgba(15, 23, 42, 0.03)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Pending Video Reels</span>
            <Film size={20} color="#e11d48" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#000000', margin: '0.4rem 0' }}>
            {pendingReels.length}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Uploaded video stories awaiting moderation
          </div>
        </div>

        <div style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '1.25rem',
          boxShadow: '0 2px 4px rgba(15, 23, 42, 0.03)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Published Podcasts</span>
            <Headphones size={20} color="#7c3aed" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#000000', margin: '0.4rem 0' }}>
            {podcasts.length}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Community audio stories available
          </div>
        </div>

        <div style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          padding: '1.25rem',
          boxShadow: '0 2px 4px rgba(15, 23, 42, 0.03)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#64748b', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Funds Mobilized</span>
            <DollarSign size={20} color="#059669" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#000000', margin: '0.4rem 0' }}>
            ${Number(metrics?.totalRaisedAmount || 0).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Target: ${Number(metrics?.totalTargetAmount || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Tab Navigation (Light Theme) */}
      <div style={{
        display: 'flex',
        gap: '0.5rem',
        borderBottom: '1px solid #e2e8f0',
        marginBottom: '1.75rem',
        overflowX: 'auto',
      }}>
        <button
          onClick={() => setActiveTab('QUEUE')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'QUEUE' ? '3px solid #d97706' : '3px solid transparent',
            backgroundColor: activeTab === 'QUEUE' ? 'rgba(217, 119, 6, 0.08)' : 'transparent',
            color: activeTab === 'QUEUE' ? '#b45309' : '#64748b',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
            transition: 'all 0.15s ease',
          }}
        >
          <HeartHandshake size={18} />
          <span>Donation Requests</span>
          <span style={{
            backgroundColor: activeTab === 'QUEUE' ? '#d97706' : '#e2e8f0',
            color: activeTab === 'QUEUE' ? '#ffffff' : '#475569',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
            fontWeight: 700,
          }}>
            {queue.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('REELS')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'REELS' ? '3px solid #e11d48' : '3px solid transparent',
            backgroundColor: activeTab === 'REELS' ? 'rgba(225, 29, 72, 0.08)' : 'transparent',
            color: activeTab === 'REELS' ? '#be123c' : '#64748b',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
            transition: 'all 0.15s ease',
          }}
        >
          <Film size={18} />
          <span>Reels Moderation</span>
          <span style={{
            backgroundColor: activeTab === 'REELS' ? '#e11d48' : '#e2e8f0',
            color: activeTab === 'REELS' ? '#ffffff' : '#475569',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
            fontWeight: 700,
          }}>
            {pendingReels.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('PODCASTS')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'PODCASTS' ? '3px solid #7c3aed' : '3px solid transparent',
            backgroundColor: activeTab === 'PODCASTS' ? 'rgba(124, 58, 237, 0.08)' : 'transparent',
            color: activeTab === 'PODCASTS' ? '#6d28d9' : '#64748b',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
            transition: 'all 0.15s ease',
          }}
        >
          <Headphones size={18} />
          <span>Podcasts Oversight</span>
          <span style={{
            backgroundColor: activeTab === 'PODCASTS' ? '#7c3aed' : '#e2e8f0',
            color: activeTab === 'PODCASTS' ? '#ffffff' : '#475569',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
            fontWeight: 700,
          }}>
            {podcasts.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('USERS')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'USERS' ? '3px solid #0284c7' : '3px solid transparent',
            backgroundColor: activeTab === 'USERS' ? 'rgba(2, 132, 199, 0.08)' : 'transparent',
            color: activeTab === 'USERS' ? '#0369a1' : '#64748b',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
            transition: 'all 0.15s ease',
          }}
        >
          <Users size={18} />
          <span>User Accounts</span>
          <span style={{
            backgroundColor: activeTab === 'USERS' ? '#0284c7' : '#e2e8f0',
            color: activeTab === 'USERS' ? '#ffffff' : '#475569',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
            fontWeight: 700,
          }}>
            {users.length}
          </span>
        </button>
      </div>

      {/* 1. Donation Requests Queue Tab (Light Theme) */}
      {activeTab === 'QUEUE' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#64748b' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', color: '#2563eb' }} />
              <div>Loading verification queue...</div>
            </div>
          ) : queue.length === 0 ? (
            <div style={{
              backgroundColor: '#ffffff',
              border: '1px dashed #cbd5e1',
              borderRadius: '16px',
              textAlign: 'center',
              padding: '4rem 2rem',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            }}>
              <CheckCircle size={44} color="#16a34a" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>All Caught Up!</h3>
              <p style={{ color: '#64748b', fontSize: '0.88rem', maxWidth: '480px', margin: '0.5rem auto 0' }}>
                There are no assistance requests pending approval. When beneficiaries submit aid requests, they will appear here for your review and authorization.
              </p>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(15, 23, 42, 0.04)' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#475569', fontSize: '0.8rem', textAlign: 'left' }}>
                    <th style={{ padding: '1rem' }}>ID</th>
                    <th style={{ padding: '1rem' }}>Application Title & Category</th>
                    <th style={{ padding: '1rem' }}>Beneficiary Applicant</th>
                    <th style={{ padding: '1rem' }}>Funding Target</th>
                    <th style={{ padding: '1rem' }}>Verification Proof</th>
                    <th style={{ padding: '1rem' }}>Priority</th>
                    <th style={{ padding: '1rem' }}>Status</th>
                    <th style={{ padding: '1rem' }}>Approval Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(queue || []).map((req) => (
                    <tr key={req.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '1rem', fontWeight: 700, color: '#e11d48' }}>#{req.id}</td>
                      <td style={{ padding: '1rem' }}>
                        <strong style={{ color: '#0f172a', display: 'block' }}>{req.title}</strong>
                        <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Category: {req.category}</span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ color: '#0f172a', fontWeight: 600 }}>{req.userFullName || 'Anonymous'}</div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{req.userEmail || 'N/A'}</div>
                      </td>
                      <td style={{ padding: '1rem', color: '#059669', fontWeight: 700, fontSize: '0.95rem' }}>
                        ${Number(req.targetAmount || 0).toLocaleString()}
                      </td>
                      <td style={{ padding: '1rem' }}>
                        {req.documents && req.documents.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setViewDocsRequest(req)}
                            title="Click to view and inspect all verification proof documents"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #93c5fd',
                              padding: '0.35rem 0.65rem',
                              borderRadius: '8px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              transition: 'all 0.15s ease',
                              boxShadow: '0 1px 2px rgba(37, 99, 235, 0.08)',
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.backgroundColor = '#dbeafe';
                              e.currentTarget.style.borderColor = '#60a5fa';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.backgroundColor = '#eff6ff';
                              e.currentTarget.style.borderColor = '#93c5fd';
                            }}
                          >
                            <Paperclip size={13} />
                            <span>{req.documents.length} {req.documents.length === 1 ? 'file' : 'files'}</span>
                            <Eye size={13} style={{ marginLeft: '0.15rem', color: '#2563eb' }} />
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.75rem', fontStyle: 'italic' }}>
                            None attached
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span className={`badge badge-${(req.priority || 'MEDIUM').toLowerCase()}`}>
                          {req.priority || 'MEDIUM'}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: '#fef3c7',
                          color: '#b45309',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}>
                          {req.status}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <button
                          onClick={() => {
                            setReviewModalRequest(req);
                            setReviewAction('APPROVE');
                          }}
                          style={{
                            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '0.45rem 0.9rem',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            boxShadow: '0 2px 4px rgba(16, 185, 129, 0.25)',
                          }}
                        >
                          Review & Authorize
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. Reels Moderation Tab (Light Theme) */}
      {activeTab === 'REELS' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#64748b' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', color: '#e11d48' }} />
              <div>Loading pending reels...</div>
            </div>
          ) : pendingReels.length === 0 ? (
            <div style={{
              backgroundColor: '#ffffff',
              border: '1px dashed #cbd5e1',
              borderRadius: '16px',
              textAlign: 'center',
              padding: '4rem 2rem',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            }}>
              <CheckCircle size={44} color="#e11d48" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>No Pending Reels</h3>
              <p style={{ color: '#64748b', fontSize: '0.88rem', maxWidth: '480px', margin: '0.5rem auto 0' }}>
                All uploaded video reels have been moderated. New videos uploaded by creators will appear here for verification before entering the public feed.
              </p>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(15, 23, 42, 0.04)' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#475569', fontSize: '0.8rem', textAlign: 'left' }}>
                    <th style={{ padding: '1rem' }}>ID</th>
                    <th style={{ padding: '1rem' }}>Video Preview</th>
                    <th style={{ padding: '1rem' }}>Caption & Location</th>
                    <th style={{ padding: '1rem' }}>Creator</th>
                    <th style={{ padding: '1rem' }}>Category</th>
                    <th style={{ padding: '1rem' }}>Review Status</th>
                    <th style={{ padding: '1rem' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingReels.map((reel) => (
                    <tr key={reel.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '1rem', fontWeight: 700, color: '#e11d48' }}>#{reel.id}</td>
                      <td style={{ padding: '1rem', width: '150px' }}>
                        <button
                          type="button"
                          onClick={() => setPreviewReel(reel)}
                          title="Watch reel video in preview player"
                          style={{
                            position: 'relative',
                            width: '120px',
                            height: '68px',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            backgroundColor: '#0f172a',
                            border: '1px solid #cbd5e1',
                            padding: 0,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {reel.thumbnailUrl ? (
                            <img
                              src={reel.thumbnailUrl}
                              alt={reel.caption}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                            />
                          ) : reel.playbackUrl && !reel.playbackUrl.includes('.m3u8') ? (
                            <video
                              src={reel.playbackUrl}
                              muted
                              preload="metadata"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            <Film size={22} color="#94a3b8" />
                          )}
                          <span
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: 'rgba(15, 23, 42, 0.42)',
                              color: '#ffffff',
                            }}
                          >
                            <span
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '9999px',
                                backgroundColor: 'rgba(225, 29, 72, 0.9)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
                              }}
                            >
                              <Play size={14} fill="#ffffff" style={{ marginLeft: '2px' }} />
                            </span>
                          </span>
                        </button>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.9rem' }}>{reel.caption}</div>
                        {reel.sourceLocation && (
                          <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                            Location: {reel.sourceLocation}
                          </div>
                        )}
                        {reel.supplierLink && (
                          <a
                            href={reel.supplierLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '0.8rem', color: '#e11d48', display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px', fontWeight: 600 }}
                          >
                            Supplier Link <ExternalLink size={12} />
                          </a>
                        )}
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ color: '#0f172a', fontWeight: 600 }}>{reel.user?.name || 'Creator'}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>ID #{reel.user?.id || 'N/A'}</div>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: '#ffe4e6',
                          color: '#be123c',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}>
                          {reel.category}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: reel.status === 'PROCESSING' || reel.status === 'UPLOADING' ? '#fef3c7' : '#fee2e2',
                          color: reel.status === 'PROCESSING' || reel.status === 'UPLOADING' ? '#b45309' : '#dc2626',
                          padding: '0.2rem 0.55rem',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                        }}>
                          {reel.status || 'PENDING_REVIEW'}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setPreviewReel(reel)}
                            title="Preview and watch reel before moderation"
                            style={{
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              borderRadius: '6px',
                              padding: '0.4rem 0.7rem',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Play size={12} fill="#1d4ed8" /> Watch
                          </button>
                          <button
                            onClick={() => handleSyncReel(reel.id)}
                            title="Refresh status from cloud provider"
                            style={{
                              backgroundColor: '#f1f5f9',
                              color: '#475569',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              padding: '0.4rem 0.65rem',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <RefreshCw size={12} /> Sync
                          </button>
                          <button
                            onClick={() => handleApproveReel(reel.id)}
                            style={{
                              backgroundColor: '#10b981',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '6px',
                              padding: '0.4rem 0.8rem',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              boxShadow: '0 2px 4px rgba(16, 185, 129, 0.25)',
                            }}
                          >
                            <ThumbsUp size={13} /> Approve (Live)
                          </button>
                          <button
                            onClick={() => handleRejectReel(reel.id)}
                            style={{
                              backgroundColor: '#ef4444',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '6px',
                              padding: '0.4rem 0.8rem',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              boxShadow: '0 2px 4px rgba(239, 68, 68, 0.25)',
                            }}
                          >
                            <ThumbsDown size={13} /> Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. Podcasts Oversight Tab (Light Theme) */}
      {activeTab === 'PODCASTS' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#64748b' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', color: '#7c3aed' }} />
              <div>Loading podcast episodes...</div>
            </div>
          ) : podcasts.length === 0 ? (
            <div style={{
              backgroundColor: '#ffffff',
              border: '1px dashed #cbd5e1',
              borderRadius: '16px',
              textAlign: 'center',
              padding: '4rem 2rem',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            }}>
              <Headphones size={44} color="#7c3aed" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>No Podcasts Published</h3>
              <p style={{ color: '#64748b', fontSize: '0.88rem', maxWidth: '480px', margin: '0.5rem auto 0' }}>
                No podcasts have been published yet. When creators share audio stories, you can listen, review details, and manage them here.
              </p>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(15, 23, 42, 0.04)' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#475569', fontSize: '0.8rem', textAlign: 'left' }}>
                    <th style={{ padding: '1rem' }}>ID</th>
                    <th style={{ padding: '1rem' }}>Episode Title & Host</th>
                    <th style={{ padding: '1rem' }}>Audio Stream Preview</th>
                    <th style={{ padding: '1rem' }}>Category</th>
                    <th style={{ padding: '1rem' }}>Engagement</th>
                    <th style={{ padding: '1rem' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {podcasts.map((pod) => (
                    <tr key={pod.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '1rem', fontWeight: 700, color: '#7c3aed' }}>#{pod.id}</td>
                      <td style={{ padding: '1rem' }}>
                        <strong style={{ color: '#0f172a', display: 'block' }}>{pod.title}</strong>
                        <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          Host: {pod.hostName} {pod.guestName ? `• Guest: ${pod.guestName}` : ''}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <audio src={pod.audioUrl} controls style={{ height: '36px', maxWidth: '240px' }} />
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: '#ede9fe',
                          color: '#6d28d9',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}>
                          {pod.category}
                        </span>
                      </td>
                      <td style={{ padding: '1rem', fontSize: '0.82rem', color: '#64748b' }}>
                        {pod.playsCount} plays • {pod.likesCount} likes
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <button
                          onClick={() => handleDeletePodcast(pod.id)}
                          style={{
                            backgroundColor: '#fef2f2',
                            color: '#dc2626',
                            border: '1px solid #fecaca',
                            borderRadius: '6px',
                            padding: '0.35rem 0.75rem',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            transition: 'all 0.15s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fee2e2')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#fef2f2')}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. User Moderation Tab (Light Theme) */}
      {activeTab === 'USERS' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#64748b' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem', color: '#0284c7' }} />
              <div>Loading users...</div>
            </div>
          ) : (
            <div>
              {/* User Search & Filter Bar */}
              <div style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '14px',
                padding: '1rem 1.25rem',
                marginBottom: '1.25rem',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '1rem',
              }}>
                {/* Search Input Box */}
                <div style={{
                  position: 'relative',
                  flex: '1 1 240px',
                  maxWidth: '520px',
                  minWidth: 0,
                }}>
                  <Search
                    size={18}
                    color="#64748b"
                    style={{
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="text"
                    value={userSearchTerm}
                    onChange={(e) => setUserSearchTerm(e.target.value)}
                    placeholder="Search user by name or email..."
                    style={{
                      width: '100%',
                      padding: '0.6rem 2.25rem 0.6rem 2.35rem',
                      backgroundColor: '#f8fafc',
                      border: '1px solid #cbd5e1',
                      borderRadius: '10px',
                      fontSize: '0.85rem',
                      color: '#0f172a',
                      outline: 'none',
                      transition: 'border-color 0.15s ease',
                    }}
                    onFocus={(e) => { e.currentTarget.style.borderColor = '#0284c7'; }}
                    onBlur={(e) => { e.currentTarget.style.borderColor = '#cbd5e1'; }}
                  />
                  {userSearchTerm && (
                    <button
                      type="button"
                      onClick={() => setUserSearchTerm('')}
                      title="Clear search"
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        padding: '2px',
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                {/* Role & Status Filter Dropdowns + Counter */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>Role:</span>
                    <select
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value)}
                      style={{
                        padding: '0.5rem 0.75rem',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        color: '#0f172a',
                        fontWeight: 600,
                        outline: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="ALL">All Roles</option>
                      <option value="ROLE_DONOR">Donor</option>
                      <option value="ROLE_BENEFICIARY">Beneficiary</option>
                      <option value="ROLE_ADMIN">Admin</option>
                    </select>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>Status:</span>
                    <select
                      value={userStatusFilter}
                      onChange={(e) => setUserStatusFilter(e.target.value)}
                      style={{
                        padding: '0.5rem 0.75rem',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        color: '#0f172a',
                        fontWeight: 600,
                        outline: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="ACTIVE">Active</option>
                      <option value="SUSPENDED">Suspended</option>
                    </select>
                  </div>

                  {(userSearchTerm || userRoleFilter !== 'ALL' || userStatusFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserSearchTerm('');
                        setUserRoleFilter('ALL');
                        setUserStatusFilter('ALL');
                      }}
                      style={{
                        backgroundColor: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        color: '#475569',
                        padding: '0.45rem 0.75rem',
                        borderRadius: '8px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Reset
                    </button>
                  )}

                  <span style={{
                    backgroundColor: '#f0f9ff',
                    color: '#000000',
                    border: '1px solid #bae6fd',
                    borderRadius: '8px',
                    padding: '0.4rem 0.7rem',
                    fontSize: '0.78rem',
                    fontWeight: 400,
                  }}>
                    Showing {filteredUsers.length} of {users.length} {users.length === 1 ? 'user' : 'users'}
                  </span>
                </div>
              </div>

              {/* Table */}
              <div className="table-container" style={{ backgroundColor: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 2px 4px rgba(15, 23, 42, 0.04)' }}>
                <table className="table" style={{ width: '100%' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', color: '#475569', fontSize: '0.8rem', textAlign: 'left' }}>
                      <th style={{ padding: '1rem' }}>ID</th>
                      <th style={{ padding: '1rem' }}>User Name</th>
                      <th style={{ padding: '1rem' }}>Email Address</th>
                      <th style={{ padding: '1rem' }}>Assigned Roles</th>
                      <th style={{ padding: '1rem' }}>Account Status</th>
                      <th style={{ padding: '1rem' }}>Moderation Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', padding: '3.5rem 1rem', color: '#64748b' }}>
                          <Search size={32} color="#94a3b8" style={{ margin: '0 auto 0.5rem' }} />
                          <div style={{ fontWeight: 700, fontSize: '1rem', color: '#0f172a' }}>No matching user accounts found</div>
                          <div style={{ fontSize: '0.82rem', marginTop: '0.25rem', color: '#64748b' }}>
                            {userSearchTerm
                              ? `No user matches "${userSearchTerm}". Try another name, email, or clear the search.`
                              : 'No users match the selected role or status filters.'}
                          </div>
                          {(userSearchTerm || userRoleFilter !== 'ALL' || userStatusFilter !== 'ALL') && (
                            <button
                              type="button"
                              onClick={() => {
                                setUserSearchTerm('');
                                setUserRoleFilter('ALL');
                                setUserStatusFilter('ALL');
                              }}
                              style={{
                                marginTop: '0.85rem',
                                backgroundColor: '#0284c7',
                                color: '#ffffff',
                                border: 'none',
                                padding: '0.45rem 0.9rem',
                                borderRadius: '8px',
                                fontSize: '0.8rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Clear Search & Filters
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '1rem', fontWeight: 700, color: '#0284c7' }}>#{u.id}</td>
                          <td style={{ padding: '1rem', color: '#0f172a', fontWeight: 600 }}>{u.firstName} {u.lastName}</td>
                          <td style={{ padding: '1rem', color: '#64748b', fontSize: '0.85rem' }}>{u.email}</td>
                          <td style={{ padding: '1rem' }}>
                            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                              {u.roles?.map((r) => (
                                <span 
                                  key={r} 
                                  style={{ 
                                    backgroundColor: r === 'ROLE_ADMIN' ? '#ffe4e6' : '#e0f2fe',
                                    color: '#000000',
                                    padding: '0.15rem 0.5rem',
                                    borderRadius: '4px',
                                    fontSize: '0.72rem',
                                    fontWeight: 400,
                                  }}
                                >
                                  {r.replace('ROLE_', '')}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td style={{ padding: '1rem' }}>
                            <span style={{
                              backgroundColor: u.status === 'ACTIVE' ? '#dcfce7' : '#fee2e2',
                              color: '#000000',
                              padding: '0.2rem 0.6rem',
                              borderRadius: '6px',
                              fontSize: '0.75rem',
                              fontWeight: 400,
                            }}>
                              {u.status}
                            </span>
                          </td>
                          <td style={{ padding: '1rem' }}>
                            {u.status === 'ACTIVE' && (u.id === currentAdminUser?.userId || u.roles?.some((r) => r.toUpperCase() === 'ROLE_ADMIN')) ? (
                              <span
                                title="Administrator accounts cannot be suspended"
                                style={{
                                  display: 'inline-block',
                                  backgroundColor: '#f8fafc',
                                  color: '#64748b',
                                  border: '1px solid #e2e8f0',
                                  borderRadius: '6px',
                                  padding: '0.35rem 0.8rem',
                                  fontSize: '0.78rem',
                                  fontWeight: 500,
                                }}
                              >
                                Protected (Admin)
                              </span>
                            ) : (
                              <button
                                onClick={() => handleStatusChange(u.id, u.status)}
                                style={{
                                  backgroundColor: u.status === 'ACTIVE' ? '#fef2f2' : '#f0fdf4',
                                  color: '#000000',
                                  border: `1px solid ${u.status === 'ACTIVE' ? '#fecaca' : '#bbf7d0'}`,
                                  borderRadius: '6px',
                                  padding: '0.35rem 0.8rem',
                                  fontSize: '0.78rem',
                                  fontWeight: 400,
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease',
                                }}
                              >
                                {u.status === 'ACTIVE' ? 'Suspend Account' : 'Activate Account'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Review Modal for Assistance Applications (Light Theme) */}
      {reviewModalRequest && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.45)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem',
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '20px',
            maxWidth: '700px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: 'clamp(1.15rem, 3vw, 2rem)',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
          }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', margin: '0 0 0.5rem 0' }}>
              Authorize Beneficiary Application #{reviewModalRequest.id}
            </h3>
            <p style={{ fontSize: '0.88rem', color: '#475569', margin: '0 0 1rem 0', lineHeight: 1.5 }}>
              Application: <strong style={{ color: '#0f172a' }}>{reviewModalRequest.title}</strong> by <strong style={{ color: '#0f172a' }}>{reviewModalRequest.userFullName}</strong>
              <br />
              Requested Funding: <strong style={{ color: '#059669' }}>${Number(reviewModalRequest.targetAmount || 0).toLocaleString()}</strong> ({reviewModalRequest.category})
            </p>

            {reviewModalRequest.description && (
              <div style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '0.85rem 1rem',
                marginBottom: '1.25rem',
                fontSize: '0.84rem',
                color: '#334155',
                lineHeight: 1.5,
              }}>
                <strong style={{ display: 'block', color: '#0f172a', marginBottom: '0.25rem', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Applicant's Need Description:
                </strong>
                {reviewModalRequest.description}
              </div>
            )}

            {/* Attached Verification Documents Section */}
            <div style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '14px',
              padding: '1.25rem',
              marginBottom: '1.5rem',
            }}>
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '0.75rem',
              }}>
                <h4 style={{
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  color: '#0f172a',
                  margin: 0,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                }}>
                  <Paperclip size={16} color="#2563eb" />
                  Attached Verification Documents & Media ({reviewModalRequest.documents?.length || 0})
                </h4>
                {reviewModalRequest.documents && reviewModalRequest.documents.length > 0 && (
                  <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>
                    Uploaded for Admin Verification
                  </span>
                )}
              </div>

              {(!reviewModalRequest.documents || reviewModalRequest.documents.length === 0) ? (
                <div style={{
                  backgroundColor: '#ffffff',
                  border: '1px dashed #cbd5e1',
                  borderRadius: '10px',
                  padding: '1rem',
                  textAlign: 'center',
                  color: '#64748b',
                  fontSize: '0.82rem',
                }}>
                  No additional bills, receipts, images, or videos attached to this request.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {reviewModalRequest.documents.map((doc) => {
                    const fileUrl = getDocumentUrl(doc);
                    const isImg = doc.fileType?.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(doc.fileName);
                    const isVid = doc.fileType?.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(doc.fileName);
                    const isPdf = doc.fileType?.includes('pdf') || /\.pdf$/i.test(doc.fileName);
                    const isAud = doc.fileType?.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac)$/i.test(doc.fileName);

                    return (
                      <div
                        key={doc.id}
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '12px',
                          padding: '0.9rem',
                          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                        }}
                      >
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: isImg || isVid || isPdf || isAud ? '0.75rem' : '0',
                          gap: '0.75rem',
                          flexWrap: 'wrap',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
                            {isImg && <ImageIcon size={18} color="#0284c7" style={{ flexShrink: 0 }} />}
                            {isVid && <Video size={18} color="#e11d48" style={{ flexShrink: 0 }} />}
                            {isPdf && <FileText size={18} color="#dc2626" style={{ flexShrink: 0 }} />}
                            {isAud && <Volume2 size={18} color="#7c3aed" style={{ flexShrink: 0 }} />}
                            {!isImg && !isVid && !isPdf && !isAud && <FileText size={18} color="#64748b" style={{ flexShrink: 0 }} />}
                            <div style={{ minWidth: 0 }}>
                              <span style={{
                                fontWeight: 700,
                                fontSize: '0.84rem',
                                color: '#0f172a',
                                display: 'block',
                                wordBreak: 'break-all',
                              }}>
                                {doc.fileName}
                              </span>
                              <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                {formatFileSize(doc.fileSizeBytes)} • {doc.fileType || 'Document'}
                              </span>
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0 }}>
                            <a
                              href={fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                backgroundColor: '#f1f5f9',
                                color: '#0f172a',
                                border: '1px solid #cbd5e1',
                                padding: '0.35rem 0.65rem',
                                borderRadius: '6px',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                textDecoration: 'none',
                              }}
                            >
                              <ExternalLink size={13} />
                              View / Enlarge
                            </a>
                            <a
                              href={fileUrl}
                              download={doc.fileName}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                backgroundColor: '#ffffff',
                                color: '#475569',
                                border: '1px solid #cbd5e1',
                                padding: '0.35rem 0.65rem',
                                borderRadius: '6px',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                textDecoration: 'none',
                              }}
                            >
                              <Download size={13} />
                              Download
                            </a>
                          </div>
                        </div>

                        {/* Image Preview (Bills / Photos / Receipts) */}
                        {isImg && (
                          <div style={{
                            backgroundColor: '#f8fafc',
                            borderRadius: '8px',
                            border: '1px solid #f1f5f9',
                            overflow: 'hidden',
                            textAlign: 'center',
                            padding: '0.5rem',
                          }}>
                            <a href={fileUrl} target="_blank" rel="noopener noreferrer" title="Click to view full size">
                              <img
                                src={fileUrl}
                                alt={doc.fileName}
                                style={{
                                  maxHeight: '220px',
                                  maxWidth: '100%',
                                  objectFit: 'contain',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                }}
                              />
                            </a>
                          </div>
                        )}

                        {/* Video Player */}
                        {isVid && (
                          <div style={{
                            backgroundColor: '#000000',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            marginTop: '0.5rem',
                          }}>
                            <video
                              controls
                              src={fileUrl}
                              style={{ width: '100%', maxHeight: '240px', display: 'block' }}
                            />
                          </div>
                        )}

                        {/* Audio Player */}
                        {isAud && (
                          <div style={{
                            backgroundColor: '#f8fafc',
                            borderRadius: '8px',
                            border: '1px solid #e2e8f0',
                            padding: '0.6rem',
                            marginTop: '0.5rem',
                          }}>
                            <audio controls src={fileUrl} style={{ width: '100%' }} />
                          </div>
                        )}

                        {/* PDF / Bill Inline Embed */}
                        {isPdf && (
                          <div style={{
                            border: '1px solid #e2e8f0',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            marginTop: '0.5rem',
                            backgroundColor: '#ffffff',
                          }}>
                            <iframe
                              src={fileUrl}
                              title={doc.fileName}
                              style={{ width: '100%', height: '260px', border: 'none' }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <form onSubmit={handleReviewSubmit}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                  Administrative Decision
                </label>
                <div className="admin-decision-row">
                  <label style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    backgroundColor: reviewAction === 'APPROVE' ? '#f0fdf4' : '#f8fafc',
                    border: `1px solid ${reviewAction === 'APPROVE' ? '#10b981' : '#e2e8f0'}`,
                    borderRadius: '10px',
                    cursor: 'pointer',
                  }}>
                    <input
                      type="radio"
                      name="decision"
                      checked={reviewAction === 'APPROVE'}
                      onChange={() => setReviewAction('APPROVE')}
                    />
                    <div>
                      <strong style={{ color: '#15803d', fontSize: '0.85rem', display: 'block' }}>Approve for Funding</strong>
                      <span style={{ fontSize: '0.72rem', color: '#64748b' }}>Publishes to donors on website</span>
                    </div>
                  </label>

                  <label style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    backgroundColor: reviewAction === 'REJECT' ? '#fef2f2' : '#f8fafc',
                    border: `1px solid ${reviewAction === 'REJECT' ? '#ef4444' : '#e2e8f0'}`,
                    borderRadius: '10px',
                    cursor: 'pointer',
                  }}>
                    <input
                      type="radio"
                      name="decision"
                      checked={reviewAction === 'REJECT'}
                      onChange={() => setReviewAction('REJECT')}
                    />
                    <div>
                      <strong style={{ color: '#dc2626', fontSize: '0.85rem', display: 'block' }}>Reject Application</strong>
                      <span style={{ fontSize: '0.72rem', color: '#64748b' }}>Marks rejected with reason</span>
                    </div>
                  </label>
                </div>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                  Administrative Feedback & Review Notes
                </label>
                <textarea
                  rows={3}
                  required={reviewAction === 'REJECT'}
                  placeholder={reviewAction === 'APPROVE' ? 'Optional verification approval notes...' : 'Required: Reason for rejecting application...'}
                  value={reviewRemarks}
                  onChange={(e) => setReviewRemarks(e.target.value)}
                  style={{
                    width: '100%',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px',
                    padding: '0.75rem',
                    color: '#0f172a',
                    fontSize: '0.85rem',
                    outline: 'none',
                    resize: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setReviewModalRequest(null)}
                  style={{
                    flex: 1,
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    color: '#475569',
                    padding: '0.65rem',
                    borderRadius: '10px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    flex: 2,
                    background: reviewAction === 'APPROVE' ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.65rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: reviewAction === 'APPROVE' ? '0 2px 4px rgba(16, 185, 129, 0.25)' : '0 2px 4px rgba(239, 68, 68, 0.25)',
                  }}
                >
                  Confirm {reviewAction === 'APPROVE' ? 'Approval & Publish to Donors' : 'Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* 5. Dedicated Verification Proof & Document Viewer Modal (Light Theme) */}
      {viewDocsRequest && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1.5rem',
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '20px',
            maxWidth: '900px',
            width: '100%',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            border: '1px solid #e2e8f0',
          }}>
            {/* Header */}
            <div style={{
              padding: 'clamp(0.95rem, 2.5vw, 1.25rem) clamp(1rem, 3vw, 1.75rem)',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              backgroundColor: '#f8fafc',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                <div style={{
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '10px',
                  padding: '0.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#2563eb',
                  flexShrink: 0,
                }}>
                  <Paperclip size={22} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                      Verification Proof Documents
                    </h2>
                    <span style={{
                      backgroundColor: '#e0f2fe',
                      color: '#0369a1',
                      borderRadius: '6px',
                      padding: '0.15rem 0.5rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                    }}>
                      Application #{viewDocsRequest.id}
                    </span>
                  </div>
                  <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                    {viewDocsRequest.title} • Submitted by <strong style={{ color: '#334155' }}>{viewDocsRequest.userFullName || 'Anonymous'}</strong> ({viewDocsRequest.userEmail || 'N/A'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewDocsRequest(null)}
                style={{
                  border: 'none',
                  backgroundColor: '#f1f5f9',
                  color: '#64748b',
                  borderRadius: '50%',
                  width: '36px',
                  height: '36px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'background-color 0.15s ease',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#e2e8f0'; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#f1f5f9'; }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Content Body */}
            <div style={{ padding: 'clamp(1rem, 3vw, 1.5rem) clamp(1rem, 3vw, 1.75rem)', overflowY: 'auto', flex: 1 }}>
              {/* Notice Banner */}
              <div style={{
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '12px',
                padding: '0.85rem 1rem',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                color: '#1e40af',
                fontSize: '0.82rem',
              }}>
                <FileText size={18} style={{ flexShrink: 0 }} />
                <span>
                  Attached verification proofs uploaded by the beneficiary. Admins can inspect bills, medical certificates, receipts, and media to verify the authenticity of the funding request.
                </span>
              </div>

              {(!viewDocsRequest.documents || viewDocsRequest.documents.length === 0) ? (
                <div style={{
                  backgroundColor: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  borderRadius: '12px',
                  padding: '3rem 1.5rem',
                  textAlign: 'center',
                  color: '#64748b',
                }}>
                  <AlertCircle size={32} color="#94a3b8" style={{ margin: '0 auto 0.75rem' }} />
                  <strong style={{ display: 'block', color: '#334155', marginBottom: '0.25rem' }}>No Proof Files Uploaded</strong>
                  <span style={{ fontSize: '0.82rem' }}>This beneficiary did not attach any document or media files with this application.</span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {viewDocsRequest.documents.map((doc, index) => {
                    const fileUrl = getDocumentUrl(doc);
                    const isImg = doc.fileType?.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(doc.fileName);
                    const isVid = doc.fileType?.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(doc.fileName);
                    const isPdf = doc.fileType?.includes('pdf') || /\.pdf$/i.test(doc.fileName);
                    const isAud = doc.fileType?.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac)$/i.test(doc.fileName);

                    return (
                      <div
                        key={doc.id || index}
                        style={{
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: '14px',
                          padding: '1.25rem',
                          boxShadow: '0 2px 4px rgba(15, 23, 42, 0.04)',
                        }}
                      >
                        {/* File details bar */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: '0.85rem',
                          gap: '0.75rem',
                          flexWrap: 'wrap',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0, flex: 1 }}>
                            <div style={{
                              backgroundColor: isImg ? '#eff6ff' : isPdf ? '#fef2f2' : isVid ? '#fff1f2' : isAud ? '#faf5ff' : '#f8fafc',
                              border: `1px solid ${isImg ? '#bfdbfe' : isPdf ? '#fecaca' : isVid ? '#fecdd3' : isAud ? '#e9d5ff' : '#e2e8f0'}`,
                              borderRadius: '8px',
                              padding: '0.45rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}>
                              {isImg && <ImageIcon size={20} color="#0284c7" />}
                              {isVid && <Video size={20} color="#e11d48" />}
                              {isPdf && <FileText size={20} color="#dc2626" />}
                              {isAud && <Volume2 size={20} color="#7c3aed" />}
                              {!isImg && !isVid && !isPdf && !isAud && <FileText size={20} color="#64748b" />}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <strong style={{
                                fontSize: '0.9rem',
                                color: '#0f172a',
                                display: 'block',
                                wordBreak: 'break-all',
                              }}>
                                {doc.fileName}
                              </strong>
                              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                Size: {formatFileSize(doc.fileSizeBytes)} • Format: {doc.fileType || 'Document'}
                              </span>
                            </div>
                          </div>

                          <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                            <a
                              href={fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                backgroundColor: '#2563eb',
                                color: '#ffffff',
                                border: 'none',
                                padding: '0.45rem 0.85rem',
                                borderRadius: '8px',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                textDecoration: 'none',
                                boxShadow: '0 1px 3px rgba(37, 99, 235, 0.2)',
                              }}
                            >
                              <ExternalLink size={14} />
                              Open in New Window
                            </a>
                            <a
                              href={fileUrl}
                              download={doc.fileName}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                backgroundColor: '#f1f5f9',
                                color: '#334155',
                                border: '1px solid #cbd5e1',
                                padding: '0.45rem 0.85rem',
                                borderRadius: '8px',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                textDecoration: 'none',
                              }}
                            >
                              <Download size={14} />
                              Download
                            </a>
                          </div>
                        </div>

                        {/* Image Preview */}
                        {isImg && (
                          <div style={{
                            backgroundColor: '#f8fafc',
                            borderRadius: '10px',
                            border: '1px solid #e2e8f0',
                            padding: '0.75rem',
                            textAlign: 'center',
                          }}>
                            <a href={fileUrl} target="_blank" rel="noopener noreferrer" title="Click to inspect high-resolution image in new tab">
                              <img
                                src={fileUrl}
                                alt={doc.fileName}
                                style={{
                                  maxHeight: '400px',
                                  maxWidth: '100%',
                                  objectFit: 'contain',
                                  borderRadius: '6px',
                                  cursor: 'zoom-in',
                                }}
                              />
                            </a>
                            <div style={{ marginTop: '0.4rem', fontSize: '0.75rem', color: '#64748b' }}>
                              Click image above to view full-resolution in new tab ↗
                            </div>
                          </div>
                        )}

                        {/* Video Player */}
                        {isVid && (
                          <div style={{
                            backgroundColor: '#000000',
                            borderRadius: '10px',
                            overflow: 'hidden',
                          }}>
                            <video
                              controls
                              src={fileUrl}
                              style={{ width: '100%', maxHeight: '360px', display: 'block' }}
                            />
                          </div>
                        )}

                        {/* Audio Player */}
                        {isAud && (
                          <div style={{
                            backgroundColor: '#f8fafc',
                            borderRadius: '10px',
                            border: '1px solid #e2e8f0',
                            padding: '0.75rem',
                          }}>
                            <audio controls src={fileUrl} style={{ width: '100%' }} />
                          </div>
                        )}

                        {/* PDF / Bill Inline Embed */}
                        {isPdf && (
                          <div style={{
                            border: '1px solid #cbd5e1',
                            borderRadius: '10px',
                            overflow: 'hidden',
                            backgroundColor: '#ffffff',
                          }}>
                            <iframe
                              src={fileUrl}
                              title={doc.fileName}
                              style={{ width: '100%', height: '420px', border: 'none' }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div style={{
              padding: 'clamp(0.95rem, 2.5vw, 1.25rem) clamp(1rem, 3vw, 1.75rem)',
              borderTop: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}>
              <button
                type="button"
                onClick={() => setViewDocsRequest(null)}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  padding: '0.65rem 1.25rem',
                  borderRadius: '10px',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Close Viewer
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = viewDocsRequest;
                  setViewDocsRequest(null);
                  setReviewModalRequest(target);
                  setReviewAction('APPROVE');
                }}
                style={{
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.65rem 1.4rem',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 2px 4px rgba(16, 185, 129, 0.25)',
                }}
              >
                <span>Proceed to Review & Authorize</span>
                <span>➔</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. In-App Reel Video Preview Modal (Light Theme) */}
      {previewReel && (
        <div
          onClick={() => setPreviewReel(null)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1050,
            padding: 'clamp(0.75rem, 3vw, 1.5rem)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '20px',
              maxWidth: '860px',
              width: '100%',
              maxHeight: '92vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              border: '1px solid #e2e8f0',
            }}
          >
            {/* Header */}
            <div style={{
              padding: 'clamp(0.95rem, 2.5vw, 1.25rem) clamp(1rem, 3vw, 1.5rem)',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              backgroundColor: '#f8fafc',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                <div style={{
                  backgroundColor: '#fff1f2',
                  border: '1px solid #fecdd3',
                  borderRadius: '10px',
                  padding: '0.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#e11d48',
                  flexShrink: 0,
                }}>
                  <Film size={20} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                      Reel Moderation Preview
                    </h2>
                    <span style={{
                      backgroundColor: '#ffe4e6',
                      color: '#be123c',
                      borderRadius: '6px',
                      padding: '0.15rem 0.5rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                    }}>
                      Reel #{previewReel.id}
                    </span>
                    <span style={{
                      backgroundColor: previewReel.status === 'PROCESSING' || previewReel.status === 'UPLOADING' ? '#fef3c7' : '#fee2e2',
                      color: previewReel.status === 'PROCESSING' || previewReel.status === 'UPLOADING' ? '#b45309' : '#dc2626',
                      borderRadius: '6px',
                      padding: '0.15rem 0.5rem',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                    }}>
                      {previewReel.status || 'PENDING_REVIEW'}
                    </span>
                  </div>
                  <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                    Uploaded by <strong style={{ color: '#334155' }}>{previewReel.user?.name || 'Creator'}</strong> (ID #{previewReel.user?.id || 'N/A'})
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close reel preview"
                onClick={() => setPreviewReel(null)}
                style={{
                  border: 'none',
                  backgroundColor: '#f1f5f9',
                  color: '#64748b',
                  borderRadius: '50%',
                  width: '36px',
                  height: '36px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div style={{
              padding: 'clamp(1rem, 3vw, 1.5rem)',
              overflowY: 'auto',
              flex: 1,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1.25rem',
              alignItems: 'start',
            }}>
              {/* Video Player Container */}
              <div style={{
                display: 'flex',
                justifyContent: 'center',
              }}>
                <div style={{
                  position: 'relative',
                  width: '100%',
                  maxWidth: '320px',
                  aspectRatio: '9 / 16',
                  maxHeight: '58vh',
                  backgroundColor: '#0f172a',
                  borderRadius: '14px',
                  overflow: 'hidden',
                  border: '1px solid #cbd5e1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  <video
                    ref={previewVideoRef}
                    controls
                    playsInline
                    poster={previewReel.thumbnailUrl || undefined}
                    onLoadedData={() => setIsPreviewLoading(false)}
                    onCanPlay={() => setIsPreviewLoading(false)}
                    onError={() => {
                      setIsPreviewLoading(false);
                      setPreviewError(
                        previewReel.status === 'UPLOADING' || previewReel.status === 'PROCESSING'
                          ? 'This reel is still encoding on the video server. Click "Sync Status" in a moment.'
                          : 'Could not play the video stream. Try clicking "Sync Status" or check the video source.'
                      );
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      backgroundColor: '#000000',
                    }}
                  />

                  {isPreviewLoading && !previewError && (
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.6rem',
                      backgroundColor: 'rgba(15, 23, 42, 0.65)',
                      color: '#ffffff',
                      padding: '1rem',
                      textAlign: 'center',
                      pointerEvents: 'none',
                    }}>
                      <RefreshCw size={24} />
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Loading reel video...</span>
                    </div>
                  )}

                  {previewError && (
                    <div style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.75rem',
                      backgroundColor: 'rgba(15, 23, 42, 0.88)',
                      color: '#f8fafc',
                      padding: '1.25rem',
                      textAlign: 'center',
                    }}>
                      <AlertCircle size={28} color="#f59e0b" />
                      <p style={{ margin: 0, fontSize: '0.85rem', lineHeight: 1.5, color: '#e2e8f0' }}>
                        {previewError}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleSyncReel(previewReel.id)}
                        style={{
                          backgroundColor: '#ffffff',
                          color: '#0f172a',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0.45rem 0.9rem',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <RefreshCw size={13} /> Sync Status Now
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Reel Details Panel */}
              <div style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '14px',
                padding: '1.15rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.9rem',
              }}>
                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Category
                  </span>
                  <div style={{ marginTop: '0.3rem' }}>
                    <span style={{
                      backgroundColor: '#ffe4e6',
                      color: '#be123c',
                      padding: '0.25rem 0.65rem',
                      borderRadius: '6px',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                    }}>
                      {previewReel.category}
                    </span>
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Caption
                  </span>
                  <p style={{ margin: '0.3rem 0 0', fontSize: '0.92rem', color: '#0f172a', lineHeight: 1.5, fontWeight: 500 }}>
                    {previewReel.caption}
                  </p>
                </div>

                {previewReel.sourceLocation && (
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Location
                    </span>
                    <div style={{ marginTop: '0.25rem', fontSize: '0.86rem', color: '#334155', fontWeight: 600 }}>
                      {previewReel.sourceLocation}
                    </div>
                  </div>
                )}

                {typeof previewReel.durationSec === 'number' && previewReel.durationSec > 0 && (
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Duration
                    </span>
                    <div style={{ marginTop: '0.25rem', fontSize: '0.86rem', color: '#334155', fontWeight: 600 }}>
                      {previewReel.durationSec} seconds
                    </div>
                  </div>
                )}

                {previewReel.supplierLink && (
                  <div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Supporting / Supplier Link
                    </span>
                    <div style={{ marginTop: '0.25rem' }}>
                      <a
                        href={previewReel.supplierLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: '0.85rem',
                          color: '#2563eb',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                          wordBreak: 'break-all',
                        }}
                      >
                        Open Link <ExternalLink size={13} />
                      </a>
                    </div>
                  </div>
                )}

                <div style={{
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '10px',
                  padding: '0.75rem 0.9rem',
                  fontSize: '0.8rem',
                  color: '#1e3a8a',
                  lineHeight: 1.45,
                }}>
                  Watch the uploaded reel completely to check audio, video quality, and community guidelines before publishing it live.
                </div>
              </div>
            </div>

            {/* Footer */}
            <div style={{
              padding: 'clamp(0.85rem, 2.5vw, 1.1rem) clamp(1rem, 3vw, 1.5rem)',
              borderTop: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}>
              <button
                type="button"
                onClick={() => handleSyncReel(previewReel.id)}
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  padding: '0.55rem 1rem',
                  borderRadius: '10px',
                  fontWeight: 600,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <RefreshCw size={14} /> Sync Status
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setPreviewReel(null)}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    color: '#475569',
                    padding: '0.55rem 1rem',
                    borderRadius: '10px',
                    fontWeight: 600,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                  }}
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => handleRejectReel(previewReel.id)}
                  style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.55rem 1.05rem',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <ThumbsDown size={14} /> Reject
                </button>
                <button
                  type="button"
                  onClick={() => handleApproveReel(previewReel.id)}
                  style={{
                    backgroundColor: '#10b981',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.55rem 1.15rem',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    boxShadow: '0 2px 4px rgba(16, 185, 129, 0.25)',
                  }}
                >
                  <ThumbsUp size={14} /> Approve (Live)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminDashboardPage: React.FC = () => {
  return (
    <AdminErrorBoundary>
      <AdminDashboardContent />
    </AdminErrorBoundary>
  );
};

export default AdminDashboardPage;
