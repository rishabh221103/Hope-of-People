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
  const isMessagesRoute = location.pathname.startsWith('/messages');

  return (
    <div
      className="app-container"
      style={isMessagesRoute ? { height: '100vh', maxHeight: '100vh', overflow: 'hidden' } : undefined}
    >
      <Navbar />
      <main
        className={`main-content ${!isAuthRoute ? 'main-content-fluid' : ''} ${isMessagesRoute ? 'main-content-messages' : ''}`}
      >
        <Outlet />
      </main>
      <GlobalAudioPlayerBar />
      {!isMessagesRoute && <Footer />}
    </div>
  );
};
