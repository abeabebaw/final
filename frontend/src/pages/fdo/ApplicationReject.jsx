import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import API from '../../api/client';
import toast from 'react-hot-toast';
import { ArrowLeft, Printer, Save } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { createWorkflowTranslator } from '../../i18n/translations.workflow';

export default function ApplicationReject() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { language, t: sharedT } = useLanguage();
  const t = createWorkflowTranslator(language, sharedT);
  const [app, setApp] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const fetchApp = async () => {
      try {
        const { data } = await API.get(`/applications/${id}`);
        setApp(data);
        setReason(data.withdrawn_reason || data.withdrawnReason || '');
      } catch (err) {
        toast.error(err.response?.data?.message || t('workflow.failedLoadApplication'));
      }
    };

    fetchApp();
  }, [id]);

  const handleSave = async () => {
    if (!reason.trim()) {
      toast.error(t('workflow.rejectReasonRequiredToast'));
      return;
    }

    setSaving(true);
    try {
      await API.post(`/applications/${id}/reject`, { reason: reason.trim() });
      setSaved(true);
      toast.success(t('workflow.applicationRejectedSuccess'));
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedRejectApplication'));
    } finally {
      setSaving(false);
    }
  };

  if (!app) {
    return <div className="text-sm text-slate-500">{t('workflow.commonLoadingApp')}</div>;
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-lg font-bold text-slate-900">{t('workflow.applicationRejectReasonTitle')}</h2>
        <p className="text-xs text-slate-600 mt-1">
          {t('workflow.applicationRejectInstructions')}
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="text-xs text-slate-700 space-y-1">
          <p><strong>{t('workflow.applicationNoColon')}</strong> {app.application_number || app.applicationNumber}</p>
          <p><strong>{t('workflow.applicantNameLabel')}</strong> {app.applicant_name || app.applicantName}</p>
          <p><strong>{t('workflow.applicationTypeLabel')}</strong> {(() => {
            const value = app.application_type || app.applicationType || '';
            const translated = t(`workflow.applicationTypes.${value}`);
            return translated === `workflow.applicationTypes.${value}` ? value.replace(/_/g, ' ') : translated;
          })()}</p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">{t('workflow.withdrawReasonRequired')}</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={6}
            className="w-full p-2.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-rose-600"
            placeholder={t('workflow.withdrawReasonPlaceholder')}
            disabled={saved}
          />
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => navigate('/applications')}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> {t('workflow.back')}
          </button>

          {!saved && (
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <Save className="w-4 h-4" /> {saving ? t('workflow.saving') : t('workflow.save')}
            </button>
          )}

          {saved && (
            <button
              onClick={() => navigate(`/applications/${id}/receipt/rejection`)}
              className="px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" /> {t('workflow.printRejectionReceipt')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
