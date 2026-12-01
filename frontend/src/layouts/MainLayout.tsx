import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { GlobalAudioPlayerBar } from '../components/GlobalAudioPlayerBar';

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const isAuthRoute =
    location.pathname.startsWith('/login') ||
    location.pathname.startsWith('/register');

  return (
    <div className="app-container">
      <Navbar />
      <main
        className={`main-content ${!isAuthRoute ? 'main-content-fluid' : ''}`}
      >
        <Outlet />
      </main>
      <GlobalAudioPlayerBar />
      <Footer />
    </div>
  );
};
