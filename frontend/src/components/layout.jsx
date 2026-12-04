import { Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Sidebar from './Sidebar';
import Navbar from './Navbar';

export default function Layout() {
  const { user } = useAuth();
  const location = useLocation();
  const isAdmin = user?.role === 'ADMIN';
  const isFullPage = !isAdmin && (location.pathname === '/recs' || location.pathname.startsWith('/recs/'));

  return (
    <div className={`app-container${isAdmin ? '' : ' operational-layout'}`}>
      {isAdmin && <Sidebar />}
      <div className={`main-content${isAdmin ? '' : ' main-content--operational'}${isFullPage ? ' main-content--full-page' : ''}`}>
        <Navbar />
        <main className={`content${isAdmin ? '' : ' content--operational'}${isFullPage ? ' content--full-page' : ''}`}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}