import React, { useState, useEffect } from 'react';
import API from '../../api/client';
import toast from 'react-hot-toast';
import { Settings, Plus, CheckCircle, Filter, Edit2, Trash2 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { getAdminTranslation } from '../../i18n/translations.admin';

const initialForm = {
  application_type: 'FIRST_REGISTRATION',
  document_type: '',
  document_category: 'APPLICANT',
  is_mandatory: true,
};

export default function RequiredDocuments() {
  const { language, t: sharedT } = useLanguage();
  const t = (key) => getAdminTranslation(language, key) || sharedT(key);
  const applicationTypeLabel = (value) => {
    const keys = {
      FIRST_REGISTRATION: 'firstRegistration',
      SUBSEQUENT_REGISTRATION: 'subsequentRegistration',
      PARCEL_RESIZE: 'parcelResize',
      TRANSFER_OF_RIGHT: 'transferRight',
    };
    return keys[value] ? t(`admin.requiredDocuments.${keys[value]}`) : value?.replace(/_/g, ' ');
  };
  const categoryLabel = (value) => {
    const keys = { APPLICANT: 'applicantDocument', PARCEL: 'parcelDocument', RRR: 'rrrDocument' };
    return keys[value] ? t(`admin.requiredDocuments.${keys[value]}`) : value;
  };
  const [docs, setDocs] = useState([]);
  const [appType, setAppType] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(initialForm);

  const fetchDocs = async () => {
    try {
      const params = appType ? `?applicationType=${appType}` : '';
      const { data } = await API.get(`/lookups/required-documents${params}`);
      setDocs(Array.isArray(data) ? data : []);
    } catch (e) {
      setDocs([
        { id: '1', application_type: 'FIRST_REGISTRATION', document_type: 'Kebele ID Card', document_category: 'APPLICANT', is_mandatory: true },
        { id: '2', application_type: 'FIRST_REGISTRATION', document_type: 'Landholding Adjudication Certificate', document_category: 'PARCEL', is_mandatory: true },
        { id: '3', application_type: 'SUBSEQUENT_REGISTRATION', document_type: 'Mortgage Loan Contract', document_category: 'RRR', is_mandatory: true },
        { id: '4', application_type: 'PARCEL_RESIZE', document_type: 'Approved Survey Plan Map', document_category: 'PARCEL', is_mandatory: true }
      ]);
    }
  };

  useEffect(() => { fetchDocs(); }, [appType]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(initialForm);
    setShowForm(true);
  };

  const openEditModal = (doc) => {
    setEditingId(doc.id);
    setForm({
      application_type: doc.application_type || doc.applicationType || 'FIRST_REGISTRATION',
      document_type: doc.document_type || doc.documentType || '',
      document_category: doc.document_category || doc.documentCategory || 'APPLICANT',
      is_mandatory: doc.is_mandatory !== undefined ? Boolean(doc.is_mandatory) : Boolean(doc.isMandatory),
    });
    setShowForm(true);
  };

  const closeModal = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(initialForm);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      if (editingId) {
        await API.put(`/lookups/required-documents/${editingId}`, form);
        toast.success(t('admin.requiredDocuments.updated'));
      } else {
        await API.post('/lookups/required-documents', form);
        toast.success(t('admin.requiredDocuments.saved'));
      }
      closeModal();
      fetchDocs();
    } catch (err) {
      toast.error(err.response?.data?.message || t('admin.requiredDocuments.saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (doc) => {
    const label = doc.document_type || doc.documentType || t('admin.requiredDocuments.thisDocument');
    if (!window.confirm(`${t('admin.requiredDocuments.confirmDelete')} "${label}"?`)) return;

    try {
      await API.delete(`/lookups/required-documents/${doc.id}`);
      toast.success(t('admin.requiredDocuments.deleted'));
      setDocs(prev => prev.filter(item => item.id !== doc.id));
    } catch (err) {
      toast.error(err.response?.data?.message || t('admin.requiredDocuments.deleteFailed'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex justify-between items-center bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Settings className="w-6 h-6 text-blue-600" /> {t('admin.requiredDocuments.title')}
          </h2>
          <p className="text-xs text-slate-500 font-medium">{t('admin.requiredDocuments.description')}</p>
        </div>
        <button onClick={openAddModal} className="px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white font-medium text-xs rounded-lg flex items-center gap-2 shadow">
          <Plus className="w-4 h-4" /> {t('admin.requiredDocuments.add')}
        </button>
      </div>

      {/* Main Card */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        {/* Filter bar */}
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 text-xs">
          <span className="font-semibold text-slate-600 flex items-center gap-1"><Filter className="w-4 h-4"/> {t('admin.requiredDocuments.filter')}</span>
          <select value={appType} onChange={e => setAppType(e.target.value)} className="p-2 border border-slate-300 rounded bg-slate-50 min-w-[240px]">
            <option value="">{t('admin.requiredDocuments.allTypes')}</option>
            <option value="FIRST_REGISTRATION">{t('admin.requiredDocuments.firstRegistration')}</option>
            <option value="SUBSEQUENT_REGISTRATION">{t('admin.requiredDocuments.subsequentRegistration')}</option>
            <option value="PARCEL_RESIZE">{t('admin.requiredDocuments.parcelResize')}</option>
            <option value="TRANSFER_OF_RIGHT">{t('admin.requiredDocuments.transferRight')}</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="p-3">{t('admin.requiredDocuments.applicationType')}</th>
                <th className="p-3">{t('admin.requiredDocuments.documentType')}</th>
                <th className="p-3">{t('admin.requiredDocuments.category')}</th>
                <th className="p-3">{t('admin.requiredDocuments.mandatory')}</th>
                <th className="p-3 text-right">{t('admin.requiredDocuments.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {docs.length === 0 ? (
                <tr>
                  <td colSpan="5" className="p-6 text-center text-slate-400">
                    {t('admin.requiredDocuments.noRules')}
                  </td>
                </tr>
              ) : (
                docs.map(d => (
                  <tr key={d.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="p-3 font-bold text-blue-900">{applicationTypeLabel(d.application_type || d.applicationType)}</td>
                    <td className="p-3 font-medium text-slate-800">{d.document_type || d.documentType}</td>
                    <td className="p-3"><span className="px-2 py-0.5 bg-slate-100 border border-slate-300 rounded font-semibold text-slate-700">{categoryLabel(d.document_category || d.documentCategory)}</span></td>
                    <td className="p-3">
                      {d.is_mandatory || d.isMandatory ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold"><CheckCircle className="w-3.5 h-3.5"/> {t('admin.requiredDocuments.mandatoryStatus')}</span>
                      ) : (
                        <span className="text-slate-400">{t('admin.requiredDocuments.optional')}</span>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(d)}
                          title={t('admin.requiredDocuments.edit')}
                          aria-label={t('admin.requiredDocuments.edit')}
                          className="p-1.5 rounded text-blue-600 hover:bg-blue-50 transition"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(d)}
                          title={t('admin.requiredDocuments.delete')}
                          aria-label={t('admin.requiredDocuments.delete')}
                          className="p-1.5 rounded text-red-600 hover:bg-red-50 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 text-slate-900 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base text-slate-900">
                {editingId ? t('admin.requiredDocuments.editTitle') : t('admin.requiredDocuments.addTitle')}
              </h3>
              <button onClick={closeModal} className="text-slate-400 hover:text-slate-600 text-lg" title={t('admin.requiredDocuments.cancel')} aria-label={t('admin.requiredDocuments.cancel')}>×</button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.requiredDocuments.applicationRequired')}</label>
                <select value={form.application_type} onChange={e => setForm({...form, application_type: e.target.value})} className="w-full p-2 border border-slate-300 rounded" required>
                  <option value="FIRST_REGISTRATION">{t('admin.requiredDocuments.firstRegistration')}</option>
                  <option value="SUBSEQUENT_REGISTRATION">{t('admin.requiredDocuments.subsequentRegistration')}</option>
                  <option value="PARCEL_RESIZE">{t('admin.requiredDocuments.parcelResize')}</option>
                  <option value="TRANSFER_OF_RIGHT">{t('admin.requiredDocuments.transferRight')}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.requiredDocuments.documentNameRequired')}</label>
                <input className="w-full p-2 border border-slate-300 rounded" value={form.document_type} onChange={e => setForm({...form, document_type: e.target.value})} placeholder={t('admin.requiredDocuments.documentPlaceholder')} required />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('admin.requiredDocuments.categoryRequired')}</label>
                <select value={form.document_category} onChange={e => setForm({...form, document_category: e.target.value})} className="w-full p-2 border border-slate-300 rounded">
                  <option value="APPLICANT">{t('admin.requiredDocuments.applicantDocument')}</option>
                  <option value="PARCEL">{t('admin.requiredDocuments.parcelDocument')}</option>
                  <option value="RRR">{t('admin.requiredDocuments.rrrDocument')}</option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input type="checkbox" id="mand" checked={form.is_mandatory} onChange={e => setForm({...form, is_mandatory: e.target.checked})} className="rounded text-blue-600" />
                <label htmlFor="mand" className="font-semibold text-slate-700">{t('admin.requiredDocuments.isMandatory')}</label>
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button type="button" onClick={closeModal} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium">{t('admin.requiredDocuments.cancel')}</button>
                <button type="submit" disabled={submitting} className="px-4 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white rounded font-medium">
                  {editingId ? t('admin.requiredDocuments.update') : t('admin.requiredDocuments.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
