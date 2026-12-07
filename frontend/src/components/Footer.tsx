import React from 'react';
import hopLogo from '../assets/hop-logo.jpg';

export const Footer: React.FC = () => {
  return (
    <footer className="footer">
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.75rem' }}>
          <img
            src={hopLogo}
            alt="HOP Logo"
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fallback) {
                img.dataset.fallback = '1';
                img.src = '/hop-logo.jpg';
              }
            }}
            style={{ width: '32px', height: '32px', borderRadius: '6px', objectFit: 'contain', backgroundColor: '#f3f7fc' }}
          />
          <span style={{ fontWeight: 800, fontSize: '1.15rem', color: '#1e3a8a' }}>
            HOP <span style={{ color: 'var(--text-muted)', fontWeight: 500, fontSize: '0.9rem' }}>— Hope Of People</span>
          </span>
        </div>
        <p style={{ fontWeight: 600, color: 'var(--text-main)', marginBottom: '0.25rem' }}>
          Hope of People (HOP) &copy; 2026
        </p>
        <p style={{ maxWidth: '580px', margin: '0 auto' }}>
          A transparent, auditable digital aid coordination system. Empowering communities with direct, verified support.
        </p>
      </div>
    </footer>
  );
};
