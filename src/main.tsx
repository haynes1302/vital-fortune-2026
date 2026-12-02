import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { GlassAtmosphere } from './components/GlassAtmosphere.tsx';
import { MotionConfig } from 'motion/react';

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user">
    <AuthProvider>
      <GlassAtmosphere />
      <App />
    </AuthProvider>
  </MotionConfig>
);
