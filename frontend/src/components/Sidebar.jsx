import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Home, FileText, List, UserCheck, CheckSquare, Users, Settings, Database, MapPin, ShieldCheck, Globe } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function Sidebar() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const role = user?.role;

  const menuItems = [
    { path: '/dashboard', label: t('dashboardReports'), icon: Home, roles: ['ADMIN'] },
    { path: '/applications', label: t('applicationsFdo'), icon: FileText, roles: ['FDO'] },
    { path: '/transactions', label: t('transactionQueue'), icon: List, roles: ['FDO','RO','SRO','GO','SGO'] },
    { path: '/recs', label: t('recsGisCadastre'), icon: MapPin, roles: ['GO'] },
    { path: '/do', label: t('documentScanningStudio'), icon: FileText, roles: ['DO'] },
    { path: '/ro', label: t('registrationWorkbench'), icon: UserCheck, roles: ['RO'] },
    { path: '/sro', label: t('sroApprovalsTitles'), icon: CheckSquare, roles: ['SRO'] },
    { path: '/admin/users', label: t('userManagement'), icon: Users, roles: ['ADMIN'] },
    { path: '/admin/lookups', label: t('lookupManagement'), icon: Database, roles: ['ADMIN'] },
    { path: '/admin/required-documents', label: t('requiredDocuments'), icon: Settings, roles: ['ADMIN'] },
    { path: '/admin/public-content', label: t('publicContent'), icon: Globe, roles: ['ADMIN'] },
    { path: '/admin/audit-logs', label: t('auditTrailMonitoring'), icon: ShieldCheck, roles: ['ADMIN'] },
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h2>CRPRS</h2>
        <p>{t('systemTitle')}</p>
      </div>
      <ul className="sidebar-menu">
        {menuItems.filter(m => m.roles.includes(role)).map(m => (
          <li key={m.path}>
            <NavLink to={m.path} className={({isActive}) => isActive ? 'active' : ''}>
              <m.icon size={20} /> {m.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </aside>
  );
}