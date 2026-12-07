import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  messageService,
  ChatMessage,
  ConversationSummary,
} from '../services/messageService';
import {
  MessageSquare,
  Send,
  Search,
  Check,
  CheckCheck,
  Users,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { useDialog } from '../context/DialogContext';

export const MessagesPage: React.FC = () => {
  const { showAlert } = useDialog();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialUserIdParam = searchParams.get('userId');

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(
    initialUserIdParam ? Number(initialUserIdParam) : null
  );
  const [activePartner, setActivePartner] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessageText, setNewMessageText] = useState('');
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const lastKnownMessageCountRef = useRef<number>(0);

  const scrollToBottom = (smooth = true) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  };

  const loadConversations = async (maintainSelected = true) => {
    try {
      const data = await messageService.getConversations();
      setConversations(data || []);

      if (data && data.length > 0) {
        if (!maintainSelected || !selectedUserId) {
          const target = initialUserIdParam ? Number(initialUserIdParam) : data[0].otherUserId;
          setSelectedUserId(target);
          const found = data.find((c) => c.otherUserId === target) || data[0];
          setActivePartner(found);
        } else {
          const current = data.find((c) => c.otherUserId === selectedUserId);
          if (current) setActivePartner(current);
        }
      }
    } catch (err) {
      console.error('Failed to load conversations', err);
    } finally {
      setLoadingConversations(false);
    }
  };

  useEffect(() => {
    loadConversations(false);

    const convInterval = setInterval(() => {
      if (!document.hidden) {
        loadConversations(true);
      }
    }, 5000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        loadConversations(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(convInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Update selected conversation when initialUserIdParam changes
  useEffect(() => {
    if (initialUserIdParam) {
      const id = Number(initialUserIdParam);
      setSelectedUserId(id);
      const partner = conversations.find((c) => c.otherUserId === id);
      if (partner) setActivePartner(partner);
    }
  }, [initialUserIdParam, conversations]);

  // Load active messages when selected user changes
  useEffect(() => {
    if (!selectedUserId) return;

    let isMounted = true;
    setLoadingMessages(true);
    lastKnownMessageCountRef.current = 0;

    const syncActiveMessages = async (isInitialLoad = false) => {
      try {
        const msgs = await messageService.getConversation(selectedUserId);
        if (!isMounted || !msgs) return;

        if (isInitialLoad) {
          lastKnownMessageCountRef.current = msgs.length;
          setMessages(msgs);
          setTimeout(() => scrollToBottom(false), 60);
          loadConversations(true);
          return;
        }

        const hasNewMessage = msgs.length > lastKnownMessageCountRef.current;
        lastKnownMessageCountRef.current = msgs.length;

        setMessages((prev) => {
          const changed =
            msgs.length !== prev.length ||
            msgs.some((m, idx) => prev[idx]?.id !== m.id || prev[idx]?.isRead !== m.isRead);
          return changed ? msgs : prev;
        });

        if (hasNewMessage) {
          setTimeout(() => scrollToBottom(true), 60);
          loadConversations(true);
        }
      } catch (err) {
        if (isInitialLoad) {
          console.error('Failed to fetch conversation', err);
        }
      } finally {
        if (isInitialLoad && isMounted) {
          setLoadingMessages(false);
        }
      }
    };

    syncActiveMessages(true);

    // Auto-poll active conversation every 4 seconds when tab is visible
    const interval = setInterval(() => {
      if (!document.hidden) {
        syncActiveMessages(false);
      }
    }, 4000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        syncActiveMessages(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMounted = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [selectedUserId]);

  const handleSelectConversation = (conv: ConversationSummary) => {
    setSelectedUserId(conv.otherUserId);
    setActivePartner(conv);
    setSearchParams({ userId: String(conv.otherUserId) });
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newMessageText.trim() || !selectedUserId || sending) return;

    const textToSend = newMessageText.trim();
    setSending(true);

    try {
      const sent = await messageService.sendMessage(selectedUserId, textToSend);
      lastKnownMessageCountRef.current += 1;
      setMessages((prev) => [...prev, sent]);
      setNewMessageText('');
      setTimeout(() => scrollToBottom(true), 40);

      // Refresh conversations list to update snippet
      loadConversations(true);
    } catch (err: any) {
      await showAlert({
        title: 'Message Failed',
        message: err.message || 'Failed to send message.',
        variant: 'danger',
      });
    } finally {
      setSending(false);
    }
  };

  const filteredConversations = conversations.filter((c) =>
    c.otherUserName.toLowerCase().includes(searchFilter.toLowerCase())
  );

  return (
    <div style={{ width: '100%', height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Fixed WhatsApp-style Chat Frame */}
      <div className={`messages-shell ${selectedUserId && activePartner ? 'has-active-chat' : ''}`}>
        {/* Left Column: Conversations List */}
        <div className="messages-sidebar">
          {/* Compact Sidebar Header + Search */}
          <div style={{ padding: '0.9rem 1rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#ffffff', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <MessageSquare size={18} color="#2563eb" />
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>Chats</h2>
              </div>
              <Link
                to="/network"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  color: '#2563eb',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  padding: '0.3rem 0.65rem',
                  borderRadius: '8px',
                  textDecoration: 'none',
                }}
              >
                <Users size={13} />
                <span>My Network</span>
              </Link>
            </div>
            <div style={{ position: 'relative' }}>
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#94a3b8',
                }}
              />
              <input
                type="text"
                placeholder="Search connections..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem 0.5rem 2rem',
                  fontSize: '0.85rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#f8fafc',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          {/* Conversations Scrollable List */}
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {loadingConversations ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 0.5rem' }} />
                <span style={{ fontSize: '0.85rem' }}>Loading chats...</span>
              </div>
            ) : filteredConversations.length === 0 ? (
              <div style={{ padding: '2.5rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
                <Users size={32} style={{ color: '#cbd5e1', margin: '0 auto 0.75rem' }} />
                <h4 style={{ margin: '0 0 0.35rem 0', fontSize: '0.95rem', fontWeight: 600 }}>No conversations yet</h4>
                <p style={{ fontSize: '0.8rem', margin: '0 0 1rem 0' }}>
                  Connect with donors or beneficiaries to start direct messaging.
                </p>
                <Link to="/network" className="btn btn-primary btn-sm" style={{ borderRadius: '9999px' }}>
                  Find People
                </Link>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = selectedUserId === conv.otherUserId;
                return (
                  <div
                    key={conv.otherUserId}
                    onClick={() => handleSelectConversation(conv)}
                    style={{
                      padding: '0.85rem 1rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      cursor: 'pointer',
                      borderBottom: '1px solid #f1f5f9',
                      backgroundColor: isSelected ? '#eff6ff' : 'transparent',
                      borderLeft: isSelected ? '4px solid #2563eb' : '4px solid transparent',
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    <div
                      style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '50%',
                        backgroundColor: '#dbeafe',
                        color: '#1d4ed8',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '1rem',
                        flexShrink: 0,
                      }}
                    >
                      {conv.otherUserName.charAt(0).toUpperCase()}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.2rem' }}>
                        <span style={{ fontWeight: isSelected ? 700 : 600, fontSize: '0.9rem', color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {conv.otherUserName}
                        </span>
                        {conv.lastMessageAt && (
                          <span style={{ fontSize: '0.7rem', color: '#94a3b8', flexShrink: 0 }}>
                            {new Date(conv.lastMessageAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.78rem', color: isSelected ? '#1e40af' : '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {conv.lastMessage}
                        </span>
                        {conv.unreadCount > 0 && (
                          <span
                            style={{
                              backgroundColor: '#ef4444',
                              color: '#ffffff',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              borderRadius: '9999px',
                              padding: '0.1rem 0.45rem',
                              marginLeft: '0.5rem',
                              flexShrink: 0,
                            }}
                          >
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Chat Thread */}
        <div className="messages-thread">
          {selectedUserId && activePartner ? (
            <>
              {/* Chat Thread Header (Always Pinned at Top) */}
              <div
                style={{
                  padding: '0.85rem 1.25rem',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: '#ffffff',
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUserId(null);
                      setActivePartner(null);
                      setSearchParams({});
                    }}
                    className="messages-mobile-back"
                    aria-label="Back to chats"
                    style={{
                      background: '#f1f5f9',
                      border: '1px solid #e2e8f0',
                      borderRadius: '8px',
                      padding: '0.4rem',
                      color: '#334155',
                      cursor: 'pointer',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      backgroundColor: '#eff6ff',
                      color: '#1d4ed8',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '1rem',
                      border: '2px solid #bfdbfe',
                      flexShrink: 0,
                    }}
                  >
                    {activePartner.otherUserName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: '#1e293b' }}>
                      {activePartner.otherUserName}
                    </h3>
                    <span style={{ fontSize: '0.75rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 500 }}>
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981' }} />
                      Connected Community Member ({activePartner.otherUserRole})
                    </span>
                  </div>
                </div>

                <Link
                  to="/network"
                  className="btn btn-sm btn-outline"
                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
                >
                  View Profile
                </Link>
              </div>

              {/* Message List Scroll Area (ONLY This Region Scrolls) */}
              <div
                ref={messagesContainerRef}
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: 'auto',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                  backgroundColor: '#f8fafc',
                }}
              >
                {loadingMessages ? (
                  <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                    <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 0.5rem', color: '#2563eb' }} />
                    <span style={{ fontSize: '0.85rem' }}>Loading conversation...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '4rem 1rem', color: '#64748b' }}>
                    <MessageSquare size={36} style={{ color: '#cbd5e1', margin: '0 auto 0.75rem' }} />
                    <h4 style={{ margin: '0 0 0.35rem 0', fontSize: '1rem', fontWeight: 600 }}>Start your conversation</h4>
                    <p style={{ fontSize: '0.85rem', margin: 0 }}>
                      Say hello to {activePartner.otherUserName} to begin collaborating!
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMe = msg.isMe;
                    return (
                      <div
                        key={msg.id}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: isMe ? 'flex-end' : 'flex-start',
                        }}
                      >
                        <div
                          style={{
                            maxWidth: '70%',
                            padding: '0.65rem 0.95rem',
                            borderRadius: isMe ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                            backgroundColor: isMe ? '#2563eb' : '#ffffff',
                            color: isMe ? '#ffffff' : '#1e293b',
                            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                            border: isMe ? 'none' : '1px solid #e2e8f0',
                            fontSize: '0.9rem',
                            lineHeight: 1.45,
                            wordBreak: 'break-word',
                          }}
                        >
                          {msg.content}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            marginTop: '0.2rem',
                            fontSize: '0.7rem',
                            color: '#94a3b8',
                          }}
                        >
                          <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          {isMe && (
                            msg.isRead ? (
                              <span title="Read"><CheckCheck size={13} style={{ color: '#2563eb' }} /></span>
                            ) : (
                              <span title="Sent"><Check size={13} style={{ color: '#94a3b8' }} /></span>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Chat Input Bar (Always Pinned at Bottom) */}
              <form
                onSubmit={handleSendMessage}
                style={{
                  padding: '0.85rem 1rem',
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  backgroundColor: '#ffffff',
                  flexShrink: 0,
                }}
              >
                <input
                  type="text"
                  placeholder={`Message ${activePartner.otherUserName}...`}
                  value={newMessageText}
                  onChange={(e) => setNewMessageText(e.target.value)}
                  disabled={sending}
                  style={{
                    flex: 1,
                    padding: '0.65rem 1rem',
                    fontSize: '0.9rem',
                    borderRadius: '9999px',
                    border: '1px solid #cbd5e1',
                    outline: 'none',
                  }}
                />

                <button
                  type="submit"
                  disabled={!newMessageText.trim() || sending}
                  className="btn btn-primary"
                  style={{
                    borderRadius: '9999px',
                    padding: '0.65rem 1.25rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontWeight: 600,
                  }}
                >
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  <span>Send</span>
                </button>
              </form>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#64748b', padding: '2rem' }}>
              <MessageSquare size={48} style={{ color: '#cbd5e1', marginBottom: '1rem' }} />
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#1e293b' }}>
                Select a conversation
              </h3>
              <p style={{ fontSize: '0.875rem', maxWidth: '340px', textAlign: 'center', margin: 0 }}>
                Choose a connection on the left to view messages or coordinate aid requests.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
