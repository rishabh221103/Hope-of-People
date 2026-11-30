import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { GlobalAudioPlayerBar } from '../components/GlobalAudioPlayerBar';

export const MainLayout: React.FC = () => {
  const location = useLocation();

  // Expand to full-width fluid layout for Admin, Donor, and Beneficiary panels
  const isFluidRoute = 
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/donor-dashboard') ||
    location.pathname.startsWith('/my-donations') ||
    location.pathname.startsWith('/my-requests') ||
    location.pathname.startsWith('/request-aid') ||
    location.pathname.startsWith('/initiatives');

  return (
    <div className="app-container">
      <Navbar />
      <main
        className={`main-content ${isFluidRoute ? 'main-content-fluid' : ''}`}
        style={isFluidRoute ? { maxWidth: '100%', width: '100%', padding: '1.5rem 2rem' } : undefined}
      >
        <Outlet />
      </main>
      <GlobalAudioPlayerBar />
      <Footer />
    </div>
  );
};
