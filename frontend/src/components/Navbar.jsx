import { useAuth } from '../context/AuthContext';
import { NavLink } from 'react-router-dom';
import { LogOut, User, Shield } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import LanguageSwitcher from './LanguageSwitcher';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();

  if (user?.role !== 'ADMIN') {
    const roleNavigation = {
      FDO: [
        { path: '/applications', label: t('applications') },
        { path: '/transactions', label: t('transactions') },
        { path: '/portal/application-status', label: t('search') }
      ],
      DO: [
        { path: '/do', label: t('documentQueue') }
      ],
      RO: [
        { path: '/transactions', label: t('transactions') },
        { path: '/ro', label: t('registrationWorkbench') }
      ],
      SRO: [
        { path: '/transactions', label: t('transactions') },
        { path: '/sro', label: t('approvalsAndTitles') }
      ],
      GO: [
        { path: '/recs', label: t('recsCadastre') },
        { path: '/transactions', label: t('transactions') }
      ],
      SGO: [
        { path: '/transactions', label: t('transactions') }
      ]
    };
    const links = roleNavigation[user?.role] || [];

    return (
      <nav className="navbar navbar--operational" aria-label="Main navigation">
        <div className="operational-brand">
          <span className="operational-brand__mark" aria-hidden="true">CR</span>
          <span>
            <strong>CRPRS</strong>
            <small>{t('systemTitle')}</small>
          </span>
        </div>
        <div className="operational-navigation">
          {links.map(link => (
            <NavLink
              key={link.path}
              to={link.path}
              className={({ isActive }) => isActive ? 'operational-navigation__link active' : 'operational-navigation__link'}
            >
              {link.label}
            </NavLink>
          ))}
        </div>
        <div className="operational-user">
          <LanguageSwitcher className="px-2 py-1" />
          <span className="operational-user__identity">
            <User aria-hidden="true" />
            <span>{user?.full_name || user?.username}</span>
            <span className="operational-user__role">{t(`role${user?.role}`)}</span>
          </span>
          <button className="operational-logout" onClick={logout}>
            <LogOut aria-hidden="true" /> <span>{t('logout')}</span>
          </button>
        </div>
      </nav>
    );
  }

  return (
    <nav className="navbar">
      <div className="flex items-center gap-3">
        <span className="font-semibold text-slate-800 text-sm">{t('welcome')}, {user?.full_name || user?.username}</span>
        <span className="user-role-badge flex items-center gap-1">
          <Shield className="w-3 h-3 text-blue-700" /> {t(`role${user?.role}`)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <LanguageSwitcher className="px-2 py-1" />
        <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200">
          <User className="w-3.5 h-3.5 text-slate-500" />
          <span>{user?.email || 'user@crprs.gov.et'}</span>
        </div>
        <button className="btn btn-success btn-sm flex items-center gap-1" onClick={logout}>
          <LogOut className="w-3.5 h-3.5" /> {t('logout')}
        </button>
      </div>
    </nav>
  );
}