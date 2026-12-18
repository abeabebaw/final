import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import API from '../../api/client';
import StatusBadge from '../../components/StatusBadge';
import toast from 'react-hot-toast';
import { List, Search, RefreshCw, Edit3, Trash2, Truck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { createWorkflowTranslator } from '../../i18n/translations.workflow';

const TRANSACTION_TYPES = [
  'REGISTRATION_OF_LEASEHOLD',
  'REGISTRATION_OF_OLD_POSSESSION',
  'REGISTRATION_OF_URBAN_FARM',
  'REGISTRATION_OF_LANDHOLDING_NO_USERIGHT',
  'MORTGAGE_REGISTRATION',
  'MORTGAGE_CANCELLATION',
  'COURT_INJUNCTION_REGISTRATION',
  'COURT_INJUNCTION_CANCELLATION',
  'GENERAL_RESTRICTION_REGISTRATION',
  'GENERAL_RESTRICTION_CANCELLATION',
  'GENERAL_RESPONSIBILITY_REGISTRATION',
  'GENERAL_RESPONSIBILITY_CANCELLATION',
  'PARCEL_SPLIT',
  'PARCEL_MERGE',
  'PARCEL_BOUNDARY_CHANGE',
  'MODIFY_REGISTERED_PARTY',
  'TRANSFER_PUBLIC_TO_PRIVATE',
  'TRANSFER_PRIVATE_TO_PUBLIC',
  'TRANSFER_PRIVATE_TO_PRIVATE',
  'PRINT_REGISTRATION_EXTRACT',
  'PRINT_CADASTRAL_EXTRACT',
  'PRINT_NEW_TITLE',
  'REPLACE_DAMAGED_TITLE',
  'REPLACE_LOST_TITLE',
  'MODIFY_REGISTERED_INJUNCTION',
  'MODIFY_REGISTERED_RIGHT',
  'MODIFY_REGISTERED_MORTGAGE',
  'REGISTER_SERVITUDE',
  'CREATE_BUILDING',
  'CREATE_CORNER_POINT',
  'CREATE_BOUNDARY_LINE',
  'CHANGE_LAND_USE',
  'CORRECTION_REGISTERED_RIGHT',
  'CORRECTION_REGISTERED_INJUNCTION',
  'CORRECTION_REGISTERED_MORTGAGE',
  'CORRECTION_REGISTERED_PARTY',
  'PARCEL_INFO_UPDATE'
];

export default function TransactionList() {
  const { user } = useAuth();
  const { language, t: sharedT } = useLanguage();
  const t = createWorkflowTranslator(language, sharedT);
  const isFDO = user?.role === 'FDO' || user?.role === 'ADMIN';
  const [searchParams] = useSearchParams();

  const [txns, setTxns] = useState([]);
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [appIdFilter, setAppIdFilter] = useState(searchParams.get('app') || '');
  const [parcelIdFilter, setParcelIdFilter] = useState(searchParams.get('parcel') || '');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeliverModal, setShowDeliverModal] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState(null);
  const [editTxnType, setEditTxnType] = useState('');
  const [editParcelId, setEditParcelId] = useState('');
  const [deliveryCertificateNumber, setDeliveryCertificateNumber] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isDelivering, setIsDelivering] = useState(false);

  const fetchTxns = async () => {
    setLoading(true);
    try {
      const params = {
        status: statusFilter || undefined,
        applicationId: appIdFilter || undefined,
        parcelId: parcelIdFilter || undefined,
        search: search || undefined
      };
      const { data } = await API.get('/transactions', { params });
      const list = Array.isArray(data) ? data : (data.data || []);
      setTxns(list);
    } catch (err) {
      console.error('Error fetching transactions:', err);
      toast.error(err.response?.data?.message || t('workflow.failedFetchTransactions'));
      setTxns([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchTxns();
  }, [statusFilter, appIdFilter, parcelIdFilter]);

  const statusTabs = [
    { key: 'allStatus', value: '' },
    { value: 'CREATED' },
    { value: 'INITIATED' },
    { value: 'IN_PROCESS' },
    { value: 'READY_FOR_APPROVAL' },
    { value: 'APPROVED' },
    { value: 'NOT_IN_TASK' },
    { value: 'DELIVERED' }
  ];

  const openEditTxn = (txn) => {
    setSelectedTxn(txn);
    setEditTxnType(txn.transaction_type || txn.transactionType || '');
    setEditParcelId(txn.parcel_id || txn.parcelId || '');
    setShowEditModal(true);
  };

  const handleUpdateTxn = async () => {
    if (!selectedTxn || !editTxnType) {
      toast.error(t('workflow.transactionTypeRequiredToast'));
      return;
    }

    setIsSavingEdit(true);
    try {
      await API.put(`/transactions/${selectedTxn.id}`, {
        transaction_type: editTxnType,
        parcel_id: editParcelId || null
      });
      toast.success(t('workflow.transactionUpdatedSuccess'));
      setShowEditModal(false);
      setSelectedTxn(null);
      fetchTxns();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedUpdateTransaction'));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteTxn = async (id) => {
    if (!window.confirm(t('workflow.deleteCreatedTransactionPrompt'))) {
      return;
    }

    try {
      await API.delete(`/transactions/${id}`);
      toast.success(t('workflow.transactionDeleted'));
      fetchTxns();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteTransaction'));
    }
  };

  const handleDeliverTxn = async (id) => {
    try {
      setIsDelivering(true);
      await API.post(`/transactions/${id}/deliver`, { certificateNumber: deliveryCertificateNumber });
      toast.success(t('workflow.transactionDelivered'));
      setShowDeliverModal(false);
      setSelectedTxn(null);
      setDeliveryCertificateNumber('');
      fetchTxns();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeliverTransaction'));
    } finally {
      setIsDelivering(false);
    }
  };

  const openDeliverTxn = (txn) => {
    setSelectedTxn(txn);
    const storedCertificate = sessionStorage.getItem(`crprs_return_certificate_${txn.application_id}`) || '';
    setDeliveryCertificateNumber(storedCertificate);
    setShowDeliverModal(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <List className="w-6 h-6 text-blue-600" /> {t('workflow.transactionQueueTitle')}
          </h2>
          <p className="text-xs text-slate-500 font-medium">{t('workflow.transactionQueueDescription')}</p>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col gap-4 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {statusTabs.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setStatusFilter(tab.value)}
                className={`px-3 py-1.5 font-bold rounded-lg transition border ${statusFilter === tab.value ? 'bg-blue-900 text-white border-blue-900 shadow-sm' : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'}`}
              >
                {tab.key ? t(`workflow.${tab.key}`) : t(`workflow.statuses.${tab.value}`)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <input
              type="text"
              placeholder={t('workflow.applicationIdPlaceholder')}
              value={appIdFilter}
              onChange={(e) => setAppIdFilter(e.target.value.trim())}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-blue-600"
            />
            <input
              type="text"
              placeholder={t('workflow.parcelIdPlaceholder')}
              value={parcelIdFilter}
              onChange={(e) => setParcelIdFilter(e.target.value.trim())}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-blue-600"
            />
            <div className="relative md:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder={t('workflow.searchByTxnAppParcel')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchTxns()}
                className="w-full pl-9 pr-10 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-blue-600"
              />
              <button onClick={fetchTxns} className="absolute right-1.5 top-1.5 p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded" title={t('workflow.refresh')}>
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <th className="p-3">{t('workflow.transactionNumHeading')}</th>
                <th className="p-3">{t('workflow.applicationNumHeading')}</th>
                <th className="p-3">{t('workflow.parcelCodeHeading')}</th>
                <th className="p-3">{t('workflow.transactionTypeHeading')}</th>
                <th className="p-3">{t('workflow.statusHeading')}</th>
                <th className="p-3">{t('workflow.assignedUser')}</th>
                <th className="p-3">{t('workflow.createdDate')}</th>
                <th className="p-3">{t('workflow.actionHeading')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="8" className="p-6 text-center text-slate-400">{t('workflow.loadingTransactions')}</td></tr>
              ) : txns.length === 0 ? (
                <tr><td colSpan="8" className="p-6 text-center text-slate-400">{t('workflow.noTransactionsFilter')}</td></tr>
              ) : (
                txns.map((txn) => (
                  <tr key={txn.id} className="border-b border-slate-100 hover:bg-slate-50/80 transition">
                    <td className="p-3 font-bold text-blue-900">{txn.transaction_number || txn.transactionNumber}</td>
                    <td className="p-3 font-semibold text-slate-700">{txn.application_number || txn.applicationNumber}</td>
                    <td className="p-3 font-mono">{txn.parcel_code || txn.parcelCode || '-'}</td>
                    <td className="p-3">{(() => {
                      const value = txn.transaction_type || txn.transactionType || '';
                      const translated = t(`workflow.transactionTypes.${value}`);
                      return translated === `workflow.transactionTypes.${value}` ? value.replace(/_/g, ' ') : translated;
                    })()}</td>
                    <td className="p-3"><StatusBadge status={txn.status} /></td>
                    <td className="p-3 text-slate-600">{txn.assignee_name || txn.assignedUser?.fullName || t('workflow.unassigned')}</td>
                    <td className="p-3 text-slate-500">{new Date(txn.created_at || txn.createdAt || Date.now()).toLocaleDateString()}</td>
                    <td className="p-3">
                      <div className="flex items-center gap-1.5">
                        {isFDO && txn.status === 'CREATED' && (
                          <>
                            <button onClick={() => openEditTxn(txn)} className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-800 rounded flex items-center gap-1 font-semibold" title={t('workflow.update')}>
                              <Edit3 className="w-3.5 h-3.5" /> {t('workflow.update')}
                            </button>
                            <button onClick={() => handleDeleteTxn(txn.id)} className="px-2 py-1 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded flex items-center gap-1 font-semibold" title={t('workflow.delete')}>
                              <Trash2 className="w-3.5 h-3.5" /> {t('workflow.delete')}
                            </button>
                          </>
                        )}
                        {isFDO && txn.status === 'APPROVED' && (
                          <button onClick={() => openDeliverTxn(txn)} className="px-2 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded flex items-center gap-1 font-semibold" title={t('workflow.deliverApprovedTransaction')}>
                            <Truck className="w-3.5 h-3.5" /> {t('workflow.accept')}
                          </button>
                        )}
                        {(!isFDO || (txn.status !== 'CREATED' && txn.status !== 'APPROVED')) && (
                          <span className="text-slate-400">-</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showEditModal && selectedTxn && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-base">{t('workflow.updateTransaction')}</h3>
              <button onClick={() => setShowEditModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">{t('workflow.transactionTypeRequired')}</label>
                <select
                  value={editTxnType}
                  onChange={(e) => setEditTxnType(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                >
                  {TRANSACTION_TYPES.map((type) => (
                    <option key={type} value={type}>{(() => {
                      const translated = t(`workflow.transactionTypes.${type}`);
                      return translated === `workflow.transactionTypes.${type}` ? type.replace(/_/g, ' ') : translated;
                    })()}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">{t('workflow.parcelId')}</label>
                <input
                  type="text"
                  value={editParcelId}
                  onChange={(e) => setEditParcelId(e.target.value.trim())}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  placeholder={t('workflow.optionalUuid')}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowEditModal(false)} className="px-4 py-2 bg-slate-100 text-slate-700 font-semibold text-xs rounded-lg">{t('workflow.cancel')}</button>
              <button onClick={handleUpdateTxn} disabled={isSavingEdit} className="px-4 py-2 bg-blue-700 text-white font-bold text-xs rounded-lg shadow">
                {isSavingEdit ? t('workflow.saving') : t('workflow.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeliverModal && selectedTxn && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-base">{t('workflow.deliverApprovedTransaction')}</h3>
              <button onClick={() => setShowDeliverModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            <div className="text-xs text-slate-700 space-y-1">
              <p><strong>{t('workflow.transactionNumHeading')}:</strong> {selectedTxn.transaction_number || selectedTxn.transactionNumber}</p>
              <p><strong>{t('workflow.applicationNumHeading')}:</strong> {selectedTxn.application_number || selectedTxn.applicationNumber}</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('workflow.certificateNumber')} *</label>
              <input
                type="text"
                value={deliveryCertificateNumber}
                onChange={(e) => setDeliveryCertificateNumber(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                placeholder={t('workflow.enterPrintedCertificate')}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowDeliverModal(false)} className="px-4 py-2 bg-slate-100 text-slate-700 font-semibold text-xs rounded-lg">{t('workflow.cancel')}</button>
              <button
                onClick={() => handleDeliverTxn(selectedTxn.id)}
                disabled={isDelivering || !deliveryCertificateNumber.trim()}
                className="px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-lg shadow disabled:opacity-60"
              >
                {isDelivering ? t('workflow.delivering') : t('workflow.accept')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
