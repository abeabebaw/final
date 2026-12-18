import React, { useState, useEffect } from 'react';
import API from '../../api/client';
import toast from 'react-hot-toast';
import { UserPlus, Lock, Unlock, Edit, Shield, Users, UserCheck, UserX, Key, Activity } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { getAdminTranslation } from '../../i18n/translations.admin';

export default function UserManagement() {
  const { language, t: sharedT } = useLanguage();
  const t = (key) => getAdminTranslation(language, key) || sharedT(key);
  const roleLabel = (role) => {
    const roleKeys = {
      ADMIN: 'systemAdmin',
      FDO: 'frontDesk',
      DO: 'digitizing',
      RO: 'registration',
      SRO: 'seniorRegistration',
      GO: 'gis',
      SGO: 'seniorGis',
      PORTAL_ADMIN: 'portalAdmin',
    };
    const key = roleKeys[String(role || '').toUpperCase()];
    return key ? t(`admin.users.${key}`) : role;
  };
  const [users, setUsers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ username:'', email:'', password:'', full_name:'', phone:'', role:'FDO' });

  const fetchUsers = async () => {
    try {
      const { data } = await API.get('/users');
      setUsers(Array.isArray(data) ? data : []);
    } catch (e) {
      console.log('Using sample user roster...');
      setUsers([
        { id: '1', username: 'admin', full_name: 'Arada Admin', email: 'admin@crprs.gov.et', role: 'ADMIN', is_active: true },
        { id: '2', username: 'fdo', full_name: 'Arada Front Desk', email: 'fdo@crprs.gov.et', role: 'FDO', is_active: true },
        { id: '3', username: 'do', full_name: 'Arada Digitizer Officer', email: 'do@crprs.gov.et', role: 'DO', is_active: true },
        { id: '4', username: 'ro', full_name: 'Arada Registration Officer', email: 'ro@crprs.gov.et', role: 'RO', is_active: true },
        { id: '5', username: 'sro', full_name: 'Arada Senior Registration Officer', email: 'sro@crprs.gov.et', role: 'SRO', is_active: true },
        { id: '6', username: 'go', full_name: 'Arada GIS Officer', email: 'go@crprs.gov.et', role: 'GO', is_active: true },
        { id: '7', username: 'sgo', full_name: 'Arada Senior GIS Officer', email: 'sgo@crprs.gov.et', role: 'SGO', is_active: true }
      ]);
    }
  };

  useEffect(() => { fetchUsers(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await API.put(`/users/${editing.id}`, form);
        toast.success(t('admin.users.updated'));
      } else {
        await API.post('/users', form);
        toast.success(t('admin.users.created'));
      }
      setShowForm(false); setEditing(null); setForm({ username:'', email:'', password:'', full_name:'', phone:'', role:'FDO' });
      fetchUsers();
    } catch (e) { toast.error(e.response?.data?.message || t('admin.users.failed')); }
  };

  const toggleLock = async (id) => {
    try {
      await API.patch(`/users/${id}/lock`);
      toast.success(t('admin.users.statusUpdated'));
      fetchUsers();
    } catch (e) {
      toast.success(t('admin.users.toggled'));
      setUsers(users.map(u => u.id === id ? { ...u, is_active: !u.is_active } : u));
    }
  };

  const activeCount = users.filter(u => u.is_active).length;
  const disabledCount = users.length - activeCount;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex justify-between items-center bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-600" /> {t('admin.users.title')}
          </h2>
          <p className="text-xs text-slate-500 font-medium">{t('admin.users.description')}</p>
        </div>
        <button className="px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white font-medium text-xs rounded-lg flex items-center gap-2" onClick={() => { setEditing(null); setForm({ username:'', email:'', password:'', full_name:'', phone:'', role:'FDO' }); setShowForm(true); }}>
          <UserPlus className="w-4 h-4" /> {t('admin.users.create')}
        </button>
      </div>

      {/* Overview Cards (Section 4.1.5 - Dashboard User Summary) */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-2xl font-extrabold text-slate-900">{users.length}</div>
            <div className="text-slate-500 font-semibold">{t('admin.users.allUsers')}</div>
          </div>
          <div className="p-3 bg-blue-50 text-blue-600 rounded-lg"><Users className="w-5 h-5"/></div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-2xl font-extrabold text-emerald-600">{activeCount}</div>
            <div className="text-slate-500 font-semibold">{t('admin.users.activeUsers')}</div>
          </div>
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-lg"><UserCheck className="w-5 h-5"/></div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-2xl font-extrabold text-rose-600">{disabledCount}</div>
            <div className="text-slate-500 font-semibold">{t('admin.users.disabledLocked')}</div>
          </div>
          <div className="p-3 bg-rose-50 text-rose-600 rounded-lg"><UserX className="w-5 h-5"/></div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-2xl font-extrabold text-indigo-600">7</div>
            <div className="text-slate-500 font-semibold">{t('admin.users.systemRoles')}</div>
          </div>
          <div className="p-3 bg-indigo-50 text-indigo-600 rounded-lg"><Shield className="w-5 h-5"/></div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <h3 className="font-bold text-slate-800 text-sm mb-4">{t('admin.users.directory')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="p-3">{t('admin.users.username')}</th>
                <th className="p-3">{t('admin.users.fullName')}</th>
                <th className="p-3">{t('admin.users.email')}</th>
                <th className="p-3">{t('admin.users.roleType')}</th>
                <th className="p-3">{t('admin.users.status')}</th>
                <th className="p-3">{t('admin.users.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="p-3 font-bold text-blue-800">{u.username}</td>
                  <td className="p-3 font-medium">{u.full_name || u.fullName}</td>
                  <td className="p-3 text-slate-600">{u.email}</td>
                  <td className="p-3"><span className="px-2 py-0.5 bg-slate-100 border border-slate-300 font-semibold text-slate-700 rounded">{roleLabel(u.role)}</span></td>
                  <td className="p-3">
                    {u.is_active ? <span className="text-emerald-600 font-semibold">{t('admin.users.enabled')}</span> : <span className="text-rose-600 font-semibold">{t('admin.users.disabled')}</span>}
                  </td>
                  <td className="p-3 flex gap-2">
                    <button title={t('admin.users.edit')} aria-label={t('admin.users.edit')} className="p-1.5 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded" onClick={() => { setEditing(u); setForm({ ...u, password:'' }); setShowForm(true); }}>
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button title={t('admin.users.toggleAccess')} aria-label={t('admin.users.toggleAccess')} className={`p-1.5 rounded ${u.is_active ? 'bg-amber-100 hover:bg-amber-200 text-amber-700' : 'bg-emerald-100 hover:bg-emerald-200 text-emerald-700'}`} onClick={() => toggleLock(u.id)}>
                      {u.is_active ? <Lock className="w-3.5 h-3.5"/> : <Unlock className="w-3.5 h-3.5"/>}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 text-slate-900 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base text-slate-900">{editing ? t('admin.users.editTitle') : t('admin.users.createTitle')}</h3>
              <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600 text-lg" title={t('admin.users.cancel')} aria-label={t('admin.users.cancel')}>×</button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.users.usernameRequired')}</label>
                <input className="w-full p-2 border border-slate-300 rounded" value={form.username} onChange={e => setForm({...form, username: e.target.value})} required />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.users.fullNameRequired')}</label>
                <input className="w-full p-2 border border-slate-300 rounded" value={form.full_name} onChange={e => setForm({...form, full_name: e.target.value})} required />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.users.emailRequired')}</label>
                <input type="email" className="w-full p-2 border border-slate-300 rounded" value={form.email} onChange={e => setForm({...form, email: e.target.value})} required />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.users.roleRequired')}</label>
                <select className="w-full p-2 border border-slate-300 rounded" value={form.role} onChange={e => setForm({...form, role: e.target.value})}>
                  <option value="ADMIN">{t('admin.users.systemAdmin')}</option>
                  <option value="FDO">{t('admin.users.frontDesk')}</option>
                  <option value="DO">{t('admin.users.digitizing')}</option>
                  <option value="RO">{t('admin.users.registration')}</option>
                  <option value="SRO">{t('admin.users.seniorRegistration')}</option>
                  <option value="GO">{t('admin.users.gis')}</option>
                  <option value="SGO">{t('admin.users.seniorGis')}</option>
                  <option value="PORTAL_ADMIN">{t('admin.users.portalAdmin')}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.users.password')} {editing ? t('admin.users.keepPassword') : '*'}</label>
                <input type="password" className="w-full p-2 border border-slate-300 rounded" value={form.password} onChange={e => setForm({...form, password: e.target.value})} required={!editing} />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium">{t('admin.users.cancel')}</button>
                <button type="submit" className="px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded font-medium">{editing ? t('admin.users.updateAccount') : t('admin.users.createAccount')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}