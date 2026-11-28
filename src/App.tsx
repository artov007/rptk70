import { lazy, Suspense, useState } from 'react';
import StudentPage from './components/student/StudentPage';
import { BrandLogo } from './components/common/BrandLogo';

const PinLogin = lazy(() => import('./components/admin/PinLogin'));
const AdminLayout = lazy(() => import('./components/admin/AdminLayout'));

export default function App() {
  const sessionId = new URLSearchParams(window.location.search).get('session');
  const [pin, setPin] = useState(() => sessionStorage.getItem('Reflect_Codex_admin_pin') || '');
  if (sessionId) return <StudentPage sessionId={sessionId} />;
  return (
    <Suspense fallback={<div className="app-loading"><BrandLogo variant="sm" /><span>Загрузка…</span></div>}>
      {pin ? <AdminLayout pin={pin} onLogout={() => { sessionStorage.removeItem('Reflect_Codex_admin_pin'); setPin(''); }} /> :
        <PinLogin onLogin={next => { sessionStorage.setItem('Reflect_Codex_admin_pin', next); setPin(next); }} />}
    </Suspense>
  );
}
