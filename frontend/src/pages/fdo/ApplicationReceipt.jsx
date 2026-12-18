import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import API from '../../api/client';
import { ArrowLeft, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLanguage } from '../../i18n/LanguageContext';
import { createWorkflowTranslator } from '../../i18n/translations.workflow';

function buildReturnCertificateNumber(applicationNumber, applicationId) {
  const digits = String(applicationNumber || applicationId || '').replace(/\D/g, '');
  const tail = digits.slice(-4).padStart(4, '0');
  return `LDTREC${tail}`;
}

function getTitleCertificateNumber(application) {
  const savedNumber = application.certificate_number || application.certificateNumber;
  if (savedNumber) return savedNumber;

  const transactions = application.transactions || [];
  const reversedTransactions = [...transactions].reverse();
  const transactionCertificate = reversedTransactions.find(item => item.certificate_number || item.certificateNumber);
  if (transactionCertificate) {
    return transactionCertificate.certificate_number || transactionCertificate.certificateNumber;
  }

  const transaction = reversedTransactions.find(item => item.transaction_number || item.transactionNumber);
  const transactionNumber = transaction?.transaction_number || transaction?.transactionNumber;

  return transactionNumber ? `ET-${transactionNumber}` : 'N/A';
}

export default function ApplicationReceipt() {
  const { id, type } = useParams();
  const navigate = useNavigate();
  const { language, t: sharedT } = useLanguage();
  const t = createWorkflowTranslator(language, sharedT);
  const [app, setApp] = useState(null);
  const [loading, setLoading] = useState(true);

  const receiptType = useMemo(() => {
    if (type === 'rejection') return 'rejection';
    if (type === 'return') return 'return';
    return 'acknowledgment';
  }, [type]);

  useEffect(() => {
    const fetchApp = async () => {
      setLoading(true);
      try {
        const { data } = await API.get(`/applications/${id}`);
        setApp(data);
      } catch (err) {
        toast.error(err.response?.data?.message || t('workflow.failedLoadReceipt'));
      } finally {
        setLoading(false);
      }
    };

    fetchApp();
  }, [id]);

  const applicationNumber = app?.application_number || app?.applicationNumber;
  const submittedAt = app?.submitted_at || app?.created_at || app?.createdAt || Date.now();
  const parcelCode = app?.parcel?.parcel_code || app?.parcel?.parcelCode || app?.parcel_code || '-';
  const appTypeValue = app?.application_type || app?.applicationType || '';
  const translatedAppType = t(`workflow.applicationTypes.${appTypeValue}`);
  const appType = translatedAppType.startsWith('workflow.')
    ? appTypeValue.replace(/_/g, ' ')
    : translatedAppType;
  const txns = app?.transactions || [];
  const titleCertificateNumber = app ? getTitleCertificateNumber(app) : 'N/A';
  const returnCertificateNumber = useMemo(() => {
    if (!app || receiptType !== 'return') return '';
    return buildReturnCertificateNumber(applicationNumber, app.id);
  }, [app, applicationNumber, receiptType]);

  useEffect(() => {
    if (app && receiptType === 'return' && returnCertificateNumber) {
      sessionStorage.setItem(`crprs_return_certificate_${app.id}`, returnCertificateNumber);
    }
  }, [app, receiptType, returnCertificateNumber]);

  if (loading) {
    return <div className="text-sm text-slate-500">{t('workflow.loadingReceipt')}</div>;
  }

  if (!app) {
    return <div className="text-sm text-rose-600">{t('workflow.unableReceipt')}</div>;
  }

  if (receiptType === 'return') {
    const documentsGiven = txns.length > 0 ? t('workflow.titleNumber') : t('workflow.commonNA');
    const lodgerName = app.submitter?.fullName || app.submitter?.full_name || 'Front Desk Officer';

    return (
      <div className="space-y-4">
        <div className="print:hidden flex items-center justify-between bg-white border border-slate-200 rounded-xl p-4">
          <button
            onClick={() => navigate('/applications')}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> {t('workflow.back')}
          </button>
          <button
            onClick={() => window.print()}
            className="px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" /> {t('workflow.print')}
          </button>
        </div>

        <div className="bg-white border border-slate-300 rounded-lg p-8 text-sm text-slate-800 max-w-3xl mx-auto">
          <div className="text-center mb-6">
            <h2 className="text-lg font-bold">RPRS</h2>
            <p className="text-base font-semibold">{t('workflow.registrationSystem')}</p>
            <p className="mt-4 inline-block border-2 border-sky-400 px-4 py-1 font-bold text-slate-900 shadow-sm">
              {t('workflow.returnConfirmation')}
            </p>
          </div>

          <div className="space-y-2">
            <div><strong>{t('workflow.registrationNo')}</strong> {applicationNumber}</div>
            <div><strong>{t('workflow.certificateNumberLabel')}</strong> {returnCertificateNumber}</div>
            <div><strong>{t('workflow.lodgmentDateLabel')}</strong> {new Date(submittedAt).toLocaleString()}</div>
          </div>

          <p className="mt-5 font-medium">
            {t('workflow.returnReceiptText')}
          </p>

          <div className="mt-4 space-y-2">
            <div><strong>{t('workflow.applicantHeading')}</strong></div>
            <div className="pl-6"><strong>{t('workflow.applicantNameLabel')}</strong> {app.applicant_name || app.applicantName}</div>
            <div className="pl-6"><strong>{t('workflow.applicationTypeLabel')}</strong> {appType}</div>
            <div className="pl-6"><strong>{t('workflow.documentsGiven')}</strong> {documentsGiven}</div>
          </div>

          <div className="mt-8 flex justify-between gap-8 text-center text-sm">
            <div className="flex-1 border-t border-slate-400 pt-2">
              {t('workflow.lodgedBy')} {lodgerName}
              <div className="mt-2">{t('workflow.signature')} ____________</div>
            </div>
            <div className="flex-1 border-t border-slate-400 pt-2">
              {t('workflow.applicantHeading')}: {app.applicant_name || app.applicantName}
              <div className="mt-2">{t('workflow.signature')} ____________</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="print:hidden flex items-center justify-between bg-white border border-slate-200 rounded-xl p-4">
        <button
          onClick={() => navigate('/applications')}
          className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> {t('workflow.back')}
        </button>
        <button
          onClick={() => window.print()}
          className="px-3 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-lg flex items-center gap-1.5"
        >
          <Printer className="w-4 h-4" /> {t('workflow.printTwoCopies')}
        </button>
      </div>

      {[t('workflow.customerCopy'), t('workflow.officeCopy')].map((label, idx) => (
        <div key={label} className={`bg-white border border-slate-300 rounded-lg p-5 text-xs text-slate-800 ${idx === 0 ? 'print:break-after-page' : ''}`}>
          <div className="text-center mb-4">
            <h2 className="text-base font-bold">RPRS - {t('workflow.registrationSystem')}</h2>
            <p className="font-semibold text-blue-900">
              {receiptType === 'rejection'
                ? t('workflow.rejectionConfirmation')
                : t('workflow.acknowledgmentConfirmation')}
            </p>
            <p className="text-slate-500">{label}</p>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-2 mb-4">
            <div><strong>{t('workflow.applicationNoColon')}</strong> {applicationNumber}</div>
            <div><strong>{t('workflow.certificateNoColon')}</strong> {titleCertificateNumber}</div>
            <div><strong>{t('workflow.statusHeading')}:</strong> {receiptType === 'rejection' ? t('workflow.withdrawn') : t('workflow.submitted')}</div>
            <div><strong>{t('workflow.lodgmentDateLabel')}:</strong> {new Date(submittedAt).toLocaleString()}</div>
          </div>

          <div className="mb-4">
            <p><strong>{t('workflow.applicantNameLabel')}</strong> {app.applicant_name || app.applicantName}</p>
            <p><strong>{t('workflow.applicationTypeLabel')}</strong> {appType}</p>
            <p><strong>{t('workflow.parcelCodeLabel')}</strong> {parcelCode}</p>
          </div>

          <div className="mb-4">
            <h4 className="font-bold mb-1">{t('workflow.transactions')}</h4>
            <table className="w-full border border-slate-300 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="p-1.5 border border-slate-300 text-left">{t('workflow.no')}</th>
                  <th className="p-1.5 border border-slate-300 text-left">{t('workflow.transactionTypeHeading')}</th>
                </tr>
              </thead>
              <tbody>
                {txns.length > 0 ? (
                  txns.map((txn, index) => (
                    <tr key={txn.id || index}>
                      <td className="p-1.5 border border-slate-300">{index + 1}</td>
                      <td className="p-1.5 border border-slate-300">{(() => {
                        const value = txn.transaction_type || txn.transactionType || '';
                        const translated = t(`workflow.transactionTypes.${value}`);
                        return translated === `workflow.transactionTypes.${value}` ? value.replace(/_/g, ' ') : translated;
                      })()}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="p-1.5 border border-slate-300" colSpan="2">{t('workflow.noTransactionListed')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {receiptType === 'rejection' && (
            <div className="mb-4 p-2.5 bg-rose-50 border border-rose-200 text-rose-900 rounded">
              <strong>{t('workflow.reason')} </strong> {app.withdrawn_reason || app.withdrawnReason || t('workflow.noRejectionReasonRecorded')}
            </div>
          )}

          <div className="pt-6 grid grid-cols-2 gap-8 text-center">
            <div className="border-t border-slate-300 pt-2">{t('workflow.lodgedBy')} ____________________</div>
            <div className="border-t border-slate-300 pt-2">{t('workflow.signature')} ____________________</div>
          </div>
        </div>
      ))}
    </div>
  );
}
