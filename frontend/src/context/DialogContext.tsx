import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';

export type DialogVariant = 'info' | 'success' | 'warning' | 'danger' | 'primary';

export interface AlertOptions {
  title?: string;
  message: string;
  confirmText?: string;
  variant?: DialogVariant;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: DialogVariant;
}

export interface PromptOptions {
  title?: string;
  message: string;
  placeholder?: string;
  defaultValue?: string;
  confirmText?: string;
  cancelText?: string;
  required?: boolean;
  variant?: DialogVariant;
}

type ActiveDialog =
  | {
      kind: 'alert';
      options: AlertOptions;
      resolve: () => void;
    }
  | {
      kind: 'confirm';
      options: ConfirmOptions;
      resolve: (value: boolean) => void;
    }
  | {
      kind: 'prompt';
      options: PromptOptions;
      resolve: (value: string | null) => void;
    };

interface DialogContextValue {
  showAlert: (options: AlertOptions | string) => Promise<void>;
  showConfirm: (options: ConfirmOptions | string) => Promise<boolean>;
  showPrompt: (options: PromptOptions) => Promise<string | null>;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export const useDialog = (): DialogContextValue => {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error('useDialog must be used within a DialogProvider');
  }
  return ctx;
};

const VARIANT_STYLES: Record<
  DialogVariant,
  {
    iconBg: string;
    iconBorder: string;
    iconColor: string;
    btnBg: string;
    btnHoverBg: string;
  }
> = {
  primary: {
    iconBg: '#eff6ff',
    iconBorder: '#bfdbfe',
    iconColor: '#1d4ed8',
    btnBg: '#1d4ed8',
    btnHoverBg: '#1e40af',
  },
  info: {
    iconBg: '#eff6ff',
    iconBorder: '#bfdbfe',
    iconColor: '#1d4ed8',
    btnBg: '#1d4ed8',
    btnHoverBg: '#1e40af',
  },
  success: {
    iconBg: '#ecfdf5',
    iconBorder: '#a7f3d0',
    iconColor: '#059669',
    btnBg: '#059669',
    btnHoverBg: '#047857',
  },
  warning: {
    iconBg: '#fffbeb',
    iconBorder: '#fde68a',
    iconColor: '#d97706',
    btnBg: '#d97706',
    btnHoverBg: '#b45309',
  },
  danger: {
    iconBg: '#fef2f2',
    iconBorder: '#fecaca',
    iconColor: '#dc2626',
    btnBg: '#dc2626',
    btnHoverBg: '#b91c1c',
  },
};

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queue, setQueue] = useState<ActiveDialog[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const current = queue[0] ?? null;

  useEffect(() => {
    if (current?.kind === 'prompt') {
      setPromptInput(current.options.defaultValue || '');
      setPromptError(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [current]);

  const closeCurrent = useCallback(() => {
    setQueue((prev) => prev.slice(1));
  }, []);

  const handleDismiss = useCallback(() => {
    if (!current) return;
    if (current.kind === 'alert') {
      current.resolve();
    } else if (current.kind === 'confirm') {
      current.resolve(false);
    } else {
      current.resolve(null);
    }
    closeCurrent();
  }, [current, closeCurrent]);

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, handleDismiss]);

  const showAlert = useCallback((input: AlertOptions | string): Promise<void> => {
    const options: AlertOptions = typeof input === 'string' ? { message: input } : input;
    return new Promise<void>((resolve) => {
      setQueue((prev) => [...prev, { kind: 'alert', options, resolve }]);
    });
  }, []);

  const showConfirm = useCallback((input: ConfirmOptions | string): Promise<boolean> => {
    const options: ConfirmOptions = typeof input === 'string' ? { message: input } : input;
    return new Promise<boolean>((resolve) => {
      setQueue((prev) => [...prev, { kind: 'confirm', options, resolve }]);
    });
  }, []);

  const showPrompt = useCallback((options: PromptOptions): Promise<string | null> => {
    return new Promise<string | null>((resolve) => {
      setQueue((prev) => [...prev, { kind: 'prompt', options, resolve }]);
    });
  }, []);

  const handleConfirmAction = () => {
    if (!current) return;
    if (current.kind === 'alert') {
      current.resolve();
      closeCurrent();
    } else if (current.kind === 'confirm') {
      current.resolve(true);
      closeCurrent();
    } else {
      const trimmed = promptInput.trim();
      if (current.options.required !== false && !trimmed) {
        setPromptError('Please enter a response before continuing.');
        return;
      }
      current.resolve(trimmed || null);
      closeCurrent();
    }
  };

  const renderIcon = (variant: DialogVariant, kind: ActiveDialog['kind']) => {
    const color = VARIANT_STYLES[variant].iconColor;
    if (variant === 'success') return <CheckCircle2 size={22} color={color} />;
    if (variant === 'danger') return <AlertCircle size={22} color={color} />;
    if (variant === 'warning') return <AlertTriangle size={22} color={color} />;
    if (kind === 'confirm') return <HelpCircle size={22} color={color} />;
    return <Info size={22} color={color} />;
  };

  const getDefaultTitle = (dialog: ActiveDialog) => {
    if (dialog.options.title) return dialog.options.title;
    if (dialog.kind === 'prompt') return 'Input Required';
    if (dialog.kind === 'confirm') return 'Please Confirm';
    if (dialog.options.variant === 'danger') return 'Notice';
    if (dialog.options.variant === 'success') return 'Success';
    return 'HOP Notification';
  };

  const variant: DialogVariant =
    current?.options.variant ??
    (current?.kind === 'confirm' ? 'primary' : current?.kind === 'prompt' ? 'danger' : 'info');
  const styleCfg = VARIANT_STYLES[variant];

  return (
    <DialogContext.Provider value={{ showAlert, showConfirm, showPrompt }}>
      {children}

      {current && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={handleDismiss}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            backgroundColor: 'rgba(15, 23, 42, 0.52)',
            backdropFilter: 'blur(5px)',
            WebkitBackdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '18px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.28)',
              maxWidth: '450px',
              width: '100%',
              overflow: 'hidden',
              animation: 'modalEnter 0.18s ease-out',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '1.15rem 1.25rem 0.9rem',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '0.85rem',
                borderBottom: '1px solid #f1f5f9',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    backgroundColor: styleCfg.iconBg,
                    border: `1px solid ${styleCfg.iconBorder}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {renderIcon(variant, current.kind)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: '#64748b',
                      marginBottom: '2px',
                    }}
                  >
                    HOP • Hope of People
                  </div>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: '1.05rem',
                      fontWeight: 800,
                      color: '#0f172a',
                      lineHeight: 1.3,
                    }}
                  >
                    {getDefaultTitle(current)}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Close popup"
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#64748b',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '1.15rem 1.25rem' }}>
              <p
                style={{
                  margin: 0,
                  fontSize: '0.92rem',
                  color: '#334155',
                  lineHeight: 1.55,
                  wordBreak: 'break-word',
                }}
              >
                {current.options.message}
              </p>

              {current.kind === 'prompt' && (
                <div style={{ marginTop: '0.9rem' }}>
                  <textarea
                    ref={inputRef}
                    rows={3}
                    value={promptInput}
                    onChange={(e) => {
                      setPromptInput(e.target.value);
                      if (promptError) setPromptError(null);
                    }}
                    placeholder={current.options.placeholder || 'Enter details...'}
                    className="form-control"
                    style={{
                      width: '100%',
                      borderColor: promptError ? '#dc2626' : '#cbd5e1',
                      fontSize: '0.9rem',
                      resize: 'vertical',
                    }}
                  />
                  {promptError && (
                    <div style={{ color: '#dc2626', fontSize: '0.78rem', fontWeight: 600, marginTop: '0.35rem' }}>
                      {promptError}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '0.9rem 1.25rem 1.15rem',
                backgroundColor: '#f8fafc',
                borderTop: '1px solid #f1f5f9',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.65rem',
                flexWrap: 'wrap',
              }}
            >
              {current.kind !== 'alert' && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px',
                    padding: '0.55rem 1.1rem',
                    fontSize: '0.86rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {current.options.cancelText || 'Cancel'}
                </button>
              )}

              <button
                type="button"
                onClick={handleConfirmAction}
                autoFocus={current.kind !== 'prompt'}
                style={{
                  backgroundColor: styleCfg.btnBg,
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.55rem 1.25rem',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.12)',
                }}
              >
                {current.options.confirmText || (current.kind === 'alert' ? 'OK' : 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
};
