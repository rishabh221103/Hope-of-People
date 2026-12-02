import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AudioPlayerProvider } from './context/AudioPlayerContext';
import { DialogProvider } from './context/DialogContext';
import { AppRoutes } from './routes/AppRoutes';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DialogProvider>
          <AudioPlayerProvider>
            <AppRoutes />
          </AudioPlayerProvider>
        </DialogProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
