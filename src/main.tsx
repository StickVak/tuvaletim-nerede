import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import App from './App';
import { AuthProvider } from './hooks/useAuth';
import UpdateGate from './components/UpdateGate';

// Yönetim paneli bu uygulamada değil: ayrı servis (admin/), bkz. README.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Android uygulaması eski sürümdeyse güncellenmeden açılmaz (giriş dahil) */}
    <UpdateGate>
      <AuthProvider>
        <App />
      </AuthProvider>
    </UpdateGate>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
