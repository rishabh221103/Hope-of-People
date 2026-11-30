import React, { useEffect, useState } from 'react';
import { adminService, AdminMetrics } from '../services/adminService';
import { AssistanceRequestItem } from '../services/assistanceService';
import { UserProfile } from '../services/userService';
import { reelService, ReelFeedItem } from '../services/reelService';
import { podcastService, PodcastItem } from '../services/podcastService';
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
  Sparkles,
  HeartHandshake,
  Trash2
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
        <div style={{ maxWidth: '900px', margin: '4rem auto', padding: '2rem', backgroundColor: '#0f172a', border: '1px solid #ef4444', borderRadius: '16px', color: '#f8fafc' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <AlertCircle size={28} color="#ef4444" />
            <h2 style={{ color: '#ef4444', margin: 0, fontSize: '1.5rem', fontWeight: 800 }}>Admin Panel Display Alert</h2>
          </div>
          <p style={{ color: '#94a3b8', lineHeight: 1.5 }}>
            A client-side display error occurred while rendering the administrative dashboard:
          </p>
          <pre style={{ backgroundColor: '#1e293b', padding: '1rem', borderRadius: '8px', color: '#f87171', overflowX: 'auto', fontSize: '0.85rem' }}>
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
              backgroundColor: '#3b82f6', 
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
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [queue, setQueue] = useState<AssistanceRequestItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [pendingReels, setPendingReels] = useState<ReelFeedItem[]>([]);
  const [podcasts, setPodcasts] = useState<PodcastItem[]>([]);
  const [activeTab, setActiveTab] = useState<'QUEUE' | 'REELS' | 'PODCASTS' | 'USERS'>('QUEUE');

  const [isLoading, setIsLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [reviewModalRequest, setReviewModalRequest] = useState<AssistanceRequestItem | null>(null);
  const [reviewAction, setReviewAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [actionMessage, setActionMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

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
        reelService.getAdminQueue('PENDING_REVIEW').catch(() => []),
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
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to approve reel.',
        type: 'error',
      });
    }
  };

  const handleRejectReel = async (id: number) => {
    const reason = prompt('Please enter a rejection reason (e.g. Dignity violation, Unverified content):');
    if (!reason || !reason.trim()) return;

    try {
      await reelService.rejectReel(id, reason.trim());
      setActionMessage({
        text: `Reel #${id} has been rejected.`,
        type: 'success',
      });
      loadAllAdminData();
    } catch (err: any) {
      setActionMessage({
        text: err?.message || 'Failed to reject reel.',
        type: 'error',
      });
    }
  };

  const handleDeletePodcast = async (id: number) => {
    if (!confirm(`Are you sure you want to delete Podcast episode #${id}?`)) return;
    try {
      const token = localStorage.getItem('hop_token');
      const res = await fetch(`/api/v1/podcasts/${id}`, {
        method: 'DELETE',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) throw new Error('Failed to delete podcast.');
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
    <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '1.5rem 1rem' }}>
      {/* Dedicated Admin Header */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)',
        border: '1px solid #334155',
        borderRadius: '20px',
        padding: '2rem',
        marginBottom: '2rem',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.4)',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '1.5rem',
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
            <span style={{
              background: 'linear-gradient(135deg, #ec4899 0%, #f43f5e 100%)',
              color: '#ffffff',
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
              backgroundColor: connectionError ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
              color: connectionError ? '#f87171' : '#34d399',
              border: `1px solid ${connectionError ? '#ef4444' : '#10b981'}`,
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '0.2rem 0.6rem',
              borderRadius: '6px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: connectionError ? '#ef4444' : '#10b981' }} />
              {connectionError ? 'Backend Offline' : 'System Operational'}
            </span>
          </div>
          <h1 style={{ fontSize: '2rem', fontWeight: 800, color: '#ffffff', margin: 0, display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Shield size={32} color="#f43f5e" />
            HOP Administrative Portal
          </h1>
          <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginTop: '0.5rem', maxWidth: '650px', lineHeight: 1.5 }}>
            Moderate community content, verify beneficiary assistance applications, review impact reels, and approve initiatives so donors can contribute funds.
          </p>
        </div>

        <button 
          onClick={loadAllAdminData} 
          style={{
            backgroundColor: '#1e293b',
            border: '1px solid #475569',
            color: '#f8fafc',
            padding: '0.65rem 1.25rem',
            borderRadius: '12px',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.2)',
          }}
        >
          <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh All Queues</span>
        </button>
      </div>

      {connectionError && (
        <div style={{
          backgroundColor: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid rgba(239, 68, 68, 0.4)',
          borderRadius: '14px',
          padding: '1rem 1.25rem',
          color: '#f87171',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
        }}>
          <AlertCircle size={22} style={{ flexShrink: 0 }} />
          <div>
            <strong style={{ display: 'block', fontSize: '0.9rem' }}>Backend Disconnected</strong>
            <span style={{ fontSize: '0.82rem', color: '#fca5a5' }}>{connectionError}</span>
          </div>
        </div>
      )}

      {actionMessage && (
        <div style={{
          backgroundColor: actionMessage.type === 'success' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
          border: `1px solid ${actionMessage.type === 'success' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
          borderRadius: '12px',
          padding: '0.85rem 1.25rem',
          color: actionMessage.type === 'success' ? '#34d399' : '#f87171',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
        }}>
          {actionMessage.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{actionMessage.text}</span>
        </div>
      )}

      {/* KPI Overview Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
        gap: '1rem',
        marginBottom: '2rem',
      }}>
        <div style={{
          backgroundColor: '#0f172a',
          border: '1px solid #1e293b',
          borderRadius: '16px',
          padding: '1.25rem',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#94a3b8', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Aid Requests to Review</span>
            <HeartHandshake size={20} color="#f59e0b" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#f59e0b', margin: '0.4rem 0' }}>
            {queue.length}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Needs approval to receive donations
          </div>
        </div>

        <div style={{
          backgroundColor: '#0f172a',
          border: '1px solid #1e293b',
          borderRadius: '16px',
          padding: '1.25rem',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#94a3b8', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Pending Video Reels</span>
            <Film size={20} color="#f43f5e" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#f43f5e', margin: '0.4rem 0' }}>
            {pendingReels.length}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Cloud video queue awaiting moderation
          </div>
        </div>

        <div style={{
          backgroundColor: '#0f172a',
          border: '1px solid #1e293b',
          borderRadius: '16px',
          padding: '1.25rem',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#94a3b8', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Published Podcasts</span>
            <Headphones size={20} color="#8b5cf6" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#8b5cf6', margin: '0.4rem 0' }}>
            {podcasts.length}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Community audio stories available
          </div>
        </div>

        <div style={{
          backgroundColor: '#0f172a',
          border: '1px solid #1e293b',
          borderRadius: '16px',
          padding: '1.25rem',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#94a3b8', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase' }}>
            <span>Funds Mobilized</span>
            <DollarSign size={20} color="#10b981" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 800, color: '#10b981', margin: '0.4rem 0' }}>
            ${Number(metrics?.totalRaisedAmount || 0).toLocaleString()}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Target: ${Number(metrics?.totalTargetAmount || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div style={{
        display: 'flex',
        gap: '0.5rem',
        borderBottom: '1px solid #334155',
        marginBottom: '1.75rem',
        overflowX: 'auto',
      }}>
        <button
          onClick={() => setActiveTab('QUEUE')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'QUEUE' ? '3px solid #f59e0b' : '3px solid transparent',
            backgroundColor: activeTab === 'QUEUE' ? 'rgba(245, 158, 11, 0.1)' : 'transparent',
            color: activeTab === 'QUEUE' ? '#f59e0b' : '#94a3b8',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
          }}
        >
          <HeartHandshake size={18} />
          <span>Donation Requests</span>
          <span style={{
            backgroundColor: activeTab === 'QUEUE' ? '#f59e0b' : '#334155',
            color: activeTab === 'QUEUE' ? '#0f172a' : '#cbd5e1',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
          }}>
            {queue.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('REELS')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'REELS' ? '3px solid #f43f5e' : '3px solid transparent',
            backgroundColor: activeTab === 'REELS' ? 'rgba(244, 63, 94, 0.1)' : 'transparent',
            color: activeTab === 'REELS' ? '#f43f5e' : '#94a3b8',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
          }}
        >
          <Film size={18} />
          <span>Reels Moderation</span>
          <span style={{
            backgroundColor: activeTab === 'REELS' ? '#f43f5e' : '#334155',
            color: activeTab === 'REELS' ? '#ffffff' : '#cbd5e1',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
          }}>
            {pendingReels.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('PODCASTS')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'PODCASTS' ? '3px solid #8b5cf6' : '3px solid transparent',
            backgroundColor: activeTab === 'PODCASTS' ? 'rgba(139, 92, 246, 0.1)' : 'transparent',
            color: activeTab === 'PODCASTS' ? '#8b5cf6' : '#94a3b8',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
          }}
        >
          <Headphones size={18} />
          <span>Podcasts Oversight</span>
          <span style={{
            backgroundColor: activeTab === 'PODCASTS' ? '#8b5cf6' : '#334155',
            color: activeTab === 'PODCASTS' ? '#ffffff' : '#cbd5e1',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
          }}>
            {podcasts.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('USERS')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            borderBottom: activeTab === 'USERS' ? '3px solid #38bdf8' : '3px solid transparent',
            backgroundColor: activeTab === 'USERS' ? 'rgba(56, 189, 248, 0.1)' : 'transparent',
            color: activeTab === 'USERS' ? '#38bdf8' : '#94a3b8',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            borderRadius: '8px 8px 0 0',
          }}
        >
          <Users size={18} />
          <span>User Accounts</span>
          <span style={{
            backgroundColor: activeTab === 'USERS' ? '#38bdf8' : '#334155',
            color: activeTab === 'USERS' ? '#0f172a' : '#cbd5e1',
            borderRadius: '10px',
            padding: '0.1rem 0.5rem',
            fontSize: '0.75rem',
          }}>
            {users.length}
          </span>
        </button>
      </div>

      {/* Workflow Explanation Pill */}
      <div style={{
        backgroundColor: '#0f172a',
        border: '1px solid #1e293b',
        borderRadius: '12px',
        padding: '0.85rem 1.25rem',
        marginBottom: '1.75rem',
        fontSize: '0.82rem',
        color: '#cbd5e1',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
      }}>
        <Sparkles size={16} color="#f59e0b" style={{ flexShrink: 0 }} />
        <span>
          <strong>Admin Approval Workflow:</strong> When you approve a pending assistance request, its status changes to <code>APPROVED</code> and it automatically goes live on the public <strong>Initiatives</strong> catalog so donors can fund the beneficiary.
        </span>
      </div>

      {/* 1. Donation Requests Queue Tab */}
      {activeTab === 'QUEUE' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#94a3b8' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem' }} />
              <div>Loading verification queue...</div>
            </div>
          ) : queue.length === 0 ? (
            <div style={{
              backgroundColor: '#0f172a',
              border: '1px dashed #334155',
              borderRadius: '16px',
              textAlign: 'center',
              padding: '4rem 2rem',
            }}>
              <CheckCircle size={44} color="#10b981" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>All Caught Up!</h3>
              <p style={{ color: '#94a3b8', fontSize: '0.88rem', maxWidth: '480px', margin: '0.5rem auto 0' }}>
                There are no assistance requests pending approval. When beneficiaries submit aid requests, they will appear here for your review and authorization.
              </p>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#0f172a', borderRadius: '16px', border: '1px solid #1e293b' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #1e293b', color: '#94a3b8', fontSize: '0.8rem', textAlign: 'left' }}>
                    <th style={{ padding: '1rem' }}>ID</th>
                    <th style={{ padding: '1rem' }}>Application Title & Category</th>
                    <th style={{ padding: '1rem' }}>Beneficiary Applicant</th>
                    <th style={{ padding: '1rem' }}>Funding Target</th>
                    <th style={{ padding: '1rem' }}>Priority</th>
                    <th style={{ padding: '1rem' }}>Status</th>
                    <th style={{ padding: '1rem' }}>Approval Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(queue || []).map((req) => (
                    <tr key={req.id} style={{ borderBottom: '1px solid #1e293b' }}>
                      <td style={{ padding: '1rem', fontWeight: 700, color: '#f43f5e' }}>#{req.id}</td>
                      <td style={{ padding: '1rem' }}>
                        <strong style={{ color: '#ffffff', display: 'block' }}>{req.title}</strong>
                        <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Category: {req.category}</span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ color: '#ffffff', fontWeight: 600 }}>{req.userFullName || 'Anonymous'}</div>
                        <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>{req.userEmail || 'N/A'}</div>
                      </td>
                      <td style={{ padding: '1rem', color: '#10b981', fontWeight: 700, fontSize: '0.95rem' }}>
                        ${Number(req.targetAmount || 0).toLocaleString()}
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span className={`badge badge-${(req.priority || 'MEDIUM').toLowerCase()}`}>
                          {req.priority || 'MEDIUM'}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: 'rgba(245, 158, 11, 0.15)',
                          color: '#f59e0b',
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

      {/* 2. Reels Moderation Tab */}
      {activeTab === 'REELS' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#94a3b8' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem' }} />
              <div>Loading pending reels...</div>
            </div>
          ) : pendingReels.length === 0 ? (
            <div style={{
              backgroundColor: '#0f172a',
              border: '1px dashed #334155',
              borderRadius: '16px',
              textAlign: 'center',
              padding: '4rem 2rem',
            }}>
              <CheckCircle size={44} color="#f43f5e" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>No Pending Reels</h3>
              <p style={{ color: '#94a3b8', fontSize: '0.88rem', maxWidth: '480px', margin: '0.5rem auto 0' }}>
                All uploaded video reels have been moderated. New videos uploaded by creators will appear here for verification before entering the public feed.
              </p>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#0f172a', borderRadius: '16px', border: '1px solid #1e293b' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #1e293b', color: '#94a3b8', fontSize: '0.8rem', textAlign: 'left' }}>
                    <th style={{ padding: '1rem' }}>ID</th>
                    <th style={{ padding: '1rem' }}>Video Preview</th>
                    <th style={{ padding: '1rem' }}>Caption & Location</th>
                    <th style={{ padding: '1rem' }}>Creator</th>
                    <th style={{ padding: '1rem' }}>Category</th>
                    <th style={{ padding: '1rem' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingReels.map((reel) => (
                    <tr key={reel.id} style={{ borderBottom: '1px solid #1e293b' }}>
                      <td style={{ padding: '1rem', fontWeight: 700, color: '#f43f5e' }}>#{reel.id}</td>
                      <td style={{ padding: '1rem', width: '140px' }}>
                        <video
                          src={reel.playbackUrl}
                          style={{ width: '110px', height: '65px', objectFit: 'cover', borderRadius: '8px', backgroundColor: '#000000' }}
                          controls
                        />
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ fontWeight: 600, color: '#ffffff', fontSize: '0.9rem' }}>{reel.caption}</div>
                        {reel.sourceLocation && (
                          <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '2px' }}>
                            Location: {reel.sourceLocation}
                          </div>
                        )}
                        {reel.supplierLink && (
                          <a
                            href={reel.supplierLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '0.8rem', color: '#f43f5e', display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '3px' }}
                          >
                            Supplier Link <ExternalLink size={12} />
                          </a>
                        )}
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ color: '#ffffff', fontWeight: 600 }}>{reel.user?.name || 'Creator'}</div>
                        <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>ID #{reel.user?.id || 'N/A'}</div>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: 'rgba(244, 63, 94, 0.15)',
                          color: '#f43f5e',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}>
                          {reel.category}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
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

      {/* 3. Podcasts Oversight Tab */}
      {activeTab === 'PODCASTS' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#94a3b8' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem' }} />
              <div>Loading podcast episodes...</div>
            </div>
          ) : podcasts.length === 0 ? (
            <div style={{
              backgroundColor: '#0f172a',
              border: '1px dashed #334155',
              borderRadius: '16px',
              textAlign: 'center',
              padding: '4rem 2rem',
            }}>
              <Headphones size={44} color="#8b5cf6" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>No Podcasts Published</h3>
              <p style={{ color: '#94a3b8', fontSize: '0.88rem', maxWidth: '480px', margin: '0.5rem auto 0' }}>
                There are no podcasts currently in the database. When creators publish audio stories, you can listen, oversee metadata, and manage them here.
              </p>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#0f172a', borderRadius: '16px', border: '1px solid #1e293b' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #1e293b', color: '#94a3b8', fontSize: '0.8rem', textAlign: 'left' }}>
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
                    <tr key={pod.id} style={{ borderBottom: '1px solid #1e293b' }}>
                      <td style={{ padding: '1rem', fontWeight: 700, color: '#8b5cf6' }}>#{pod.id}</td>
                      <td style={{ padding: '1rem' }}>
                        <strong style={{ color: '#ffffff', display: 'block' }}>{pod.title}</strong>
                        <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                          Host: {pod.hostName} {pod.guestName ? `• Guest: ${pod.guestName}` : ''}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <audio src={pod.audioUrl} controls style={{ height: '36px', maxWidth: '240px' }} />
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: 'rgba(139, 92, 246, 0.15)',
                          color: '#a78bfa',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}>
                          {pod.category}
                        </span>
                      </td>
                      <td style={{ padding: '1rem', fontSize: '0.82rem', color: '#94a3b8' }}>
                        {pod.playsCount} plays • {pod.likesCount} likes
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <button
                          onClick={() => handleDeletePodcast(pod.id)}
                          style={{
                            backgroundColor: 'rgba(239, 68, 68, 0.15)',
                            color: '#f87171',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '6px',
                            padding: '0.35rem 0.75rem',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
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

      {/* 4. User Moderation Tab */}
      {activeTab === 'USERS' && (
        <div>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem', color: '#94a3b8' }}>
              <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem' }} />
              <div>Loading users...</div>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#0f172a', borderRadius: '16px', border: '1px solid #1e293b' }}>
              <table className="table" style={{ width: '100%' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #1e293b', color: '#94a3b8', fontSize: '0.8rem', textAlign: 'left' }}>
                    <th style={{ padding: '1rem' }}>ID</th>
                    <th style={{ padding: '1rem' }}>User Name</th>
                    <th style={{ padding: '1rem' }}>Email Address</th>
                    <th style={{ padding: '1rem' }}>Assigned Roles</th>
                    <th style={{ padding: '1rem' }}>Account Status</th>
                    <th style={{ padding: '1rem' }}>Moderation Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} style={{ borderBottom: '1px solid #1e293b' }}>
                      <td style={{ padding: '1rem', fontWeight: 700, color: '#38bdf8' }}>#{u.id}</td>
                      <td style={{ padding: '1rem', color: '#ffffff', fontWeight: 600 }}>{u.firstName} {u.lastName}</td>
                      <td style={{ padding: '1rem', color: '#94a3b8', fontSize: '0.85rem' }}>{u.email}</td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                          {u.roles?.map((r) => (
                            <span 
                              key={r} 
                              style={{ 
                                backgroundColor: r === 'ROLE_ADMIN' ? 'rgba(244, 63, 94, 0.2)' : 'rgba(56, 189, 248, 0.15)',
                                color: r === 'ROLE_ADMIN' ? '#f43f5e' : '#38bdf8',
                                padding: '0.15rem 0.5rem',
                                borderRadius: '4px',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                              }}
                            >
                              {r.replace('ROLE_', '')}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span style={{
                          backgroundColor: u.status === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                          color: u.status === 'ACTIVE' ? '#34d399' : '#f87171',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                        }}>
                          {u.status}
                        </span>
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <button
                          onClick={() => handleStatusChange(u.id, u.status)}
                          style={{
                            backgroundColor: u.status === 'ACTIVE' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                            color: u.status === 'ACTIVE' ? '#f87171' : '#34d399',
                            border: `1px solid ${u.status === 'ACTIVE' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`,
                            borderRadius: '6px',
                            padding: '0.35rem 0.8rem',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {u.status === 'ACTIVE' ? 'Suspend Account' : 'Activate Account'}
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

      {/* Review Modal for Assistance Applications */}
      {reviewModalRequest && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem',
        }}>
          <div style={{
            backgroundColor: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '20px',
            maxWidth: '560px',
            width: '100%',
            padding: '2rem',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff', margin: '0 0 0.5rem 0' }}>
              Authorize Beneficiary Application #{reviewModalRequest.id}
            </h3>
            <p style={{ fontSize: '0.88rem', color: '#94a3b8', margin: '0 0 1.5rem 0', lineHeight: 1.5 }}>
              Application: <strong style={{ color: '#ffffff' }}>{reviewModalRequest.title}</strong> by <strong style={{ color: '#ffffff' }}>{reviewModalRequest.userFullName}</strong>
              <br />
              Requested Funding: <strong style={{ color: '#10b981' }}>${Number(reviewModalRequest.targetAmount || 0).toLocaleString()}</strong> ({reviewModalRequest.category})
            </p>

            <form onSubmit={handleReviewSubmit}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
                  Administrative Decision
                </label>
                <div style={{ display: 'flex', gap: '1rem' }}>
                  <label style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    backgroundColor: reviewAction === 'APPROVE' ? 'rgba(16, 185, 129, 0.15)' : '#1e293b',
                    border: `1px solid ${reviewAction === 'APPROVE' ? '#10b981' : '#334155'}`,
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
                      <strong style={{ color: '#34d399', fontSize: '0.85rem', display: 'block' }}>Approve for Funding</strong>
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Publishes to donors on website</span>
                    </div>
                  </label>

                  <label style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    backgroundColor: reviewAction === 'REJECT' ? 'rgba(239, 68, 68, 0.15)' : '#1e293b',
                    border: `1px solid ${reviewAction === 'REJECT' ? '#ef4444' : '#334155'}`,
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
                      <strong style={{ color: '#f87171', fontSize: '0.85rem', display: 'block' }}>Reject Application</strong>
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Marks rejected with reason</span>
                    </div>
                  </label>
                </div>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1', marginBottom: '0.5rem', textTransform: 'uppercase' }}>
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
                    backgroundColor: '#1e293b',
                    border: '1px solid #334155',
                    borderRadius: '10px',
                    padding: '0.75rem',
                    color: '#ffffff',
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
                    backgroundColor: 'transparent',
                    border: '1px solid #334155',
                    color: '#94a3b8',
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
                  }}
                >
                  Confirm {reviewAction === 'APPROVE' ? 'Approval & Publish to Donors' : 'Rejection'}
                </button>
              </div>
            </form>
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
