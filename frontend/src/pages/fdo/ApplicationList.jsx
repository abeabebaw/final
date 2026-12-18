import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { createWorkflowTranslator } from '../../i18n/translations.workflow';
import API from '../../api/client';
import StatusBadge from '../../components/StatusBadge';
import toast from 'react-hot-toast';
import { 
  Plus, Search, FileText, Filter, Eye, RefreshCw, ChevronDown, 
  Printer, Edit3, XCircle, Trash2, ArrowRight, Info, Check, ShieldAlert, X
} from 'lucide-react';

const APP_TYPES = [
  { value: '', label: 'ALL Application Type' },
  { value: 'FIRST_REGISTRATION', label: 'First Registration' },
  { value: 'SUBSEQUENT_REGISTRATION', label: 'Subsequent Registration' },
  { value: 'PARCEL_RESIZE', label: 'Parcel resize' },
  { value: 'INFORMATION_PROVISION', label: 'Information Provision' },
  { value: 'TRANSFER_OF_RIGHT', label: 'Transfer of Right' },
  { value: 'MODIFY_PARTY', label: 'Modify Party' },
  { value: 'MODIFY_RRR', label: 'Modify RRR' },
  { value: 'EASEMENT_REGISTRATION', label: 'Easement Registration' },
  { value: 'BUILD_NEW_FEATURE', label: 'Build New Feature' },
  { value: 'CHANGE_LAND_USE', label: 'Change Land Use' },
  { value: 'CORRECTION_RRR', label: 'Correction RRR' },
  { value: 'CORRECTION_PARTY', label: 'Correction Party' },
  { value: 'PARCEL_INFO_UPDATING', label: 'Parcel Info Updating' }
];

const TXN_TYPES_BY_APPLICATION = {
  FIRST_REGISTRATION: ['REGISTRATION_OF_LEASEHOLD', 'REGISTRATION_OF_OLD_POSSESSION', 'REGISTRATION_OF_URBAN_FARM', 'REGISTRATION_OF_LANDHOLDING_NO_USERIGHT'],
  SUBSEQUENT_REGISTRATION: ['MORTGAGE_REGISTRATION', 'MORTGAGE_CANCELLATION', 'COURT_INJUNCTION_REGISTRATION', 'COURT_INJUNCTION_CANCELLATION', 'GENERAL_RESTRICTION_REGISTRATION', 'GENERAL_RESTRICTION_CANCELLATION'],
  PARCEL_RESIZE: ['PARCEL_SPLIT', 'PARCEL_MERGE', 'PARCEL_BOUNDARY_CHANGE'],
  INFORMATION_PROVISION: ['PRINT_REGISTRATION_EXTRACT', 'PRINT_CADASTRAL_EXTRACT', 'PRINT_NEW_TITLE', 'REPLACE_DAMAGED_TITLE', 'REPLACE_LOST_TITLE'],
  TRANSFER_OF_RIGHT: ['TRANSFER_PUBLIC_TO_PRIVATE', 'TRANSFER_PRIVATE_TO_PUBLIC', 'TRANSFER_PRIVATE_TO_PRIVATE'],
  MODIFY_PARTY: ['MODIFY_REGISTERED_PARTY'],
  MODIFY_RRR: ['MODIFY_REGISTERED_RIGHT', 'MODIFY_REGISTERED_MORTGAGE', 'MODIFY_REGISTERED_INJUNCTION'],
  EASEMENT_REGISTRATION: ['REGISTER_SERVITUDE'],
  BUILD_NEW_FEATURE: ['CREATE_BUILDING', 'CREATE_CORNER_POINT', 'CREATE_BOUNDARY_LINE'],
  CHANGE_LAND_USE: ['CHANGE_LAND_USE'],
  CORRECTION_RRR: ['CORRECTION_REGISTERED_RIGHT', 'CORRECTION_REGISTERED_INJUNCTION', 'CORRECTION_REGISTERED_MORTGAGE'],
  CORRECTION_PARTY: ['CORRECTION_REGISTERED_PARTY'],
  PARCEL_INFO_UPDATING: ['PARCEL_INFO_UPDATE']
};

export default function ApplicationList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { language, t: sharedT } = useLanguage();
  const t = createWorkflowTranslator(language, sharedT);
  const [apps, setApps] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 100, pages: 1 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [appTypeFilter, setAppTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Active Action Menu Popover State
  const [openActionId, setOpenActionId] = useState(null);
  const [actionMenuPosition, setActionMenuPosition] = useState(null);
  const actionTriggerRef = useRef(null);
  const actionMenuRef = useRef(null);

  // Modal States
  const [selectedApp, setSelectedApp] = useState(null);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showReasonModal, setShowReasonModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false);
  const [receiptType, setReceiptType] = useState('ACKNOWLEDGMENT'); // ACKNOWLEDGMENT or REJECTION
  const [showNewTxnModal, setShowNewTxnModal] = useState(false);
  const [selectedTxnType, setSelectedTxnType] = useState('');

  const updateActionMenuPosition = (trigger) => {
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportPadding = 8;
    const menuWidth = Math.min(240, window.innerWidth - viewportPadding * 2);
    const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
    const spaceAbove = rect.top - viewportPadding;
    const openAbove = spaceBelow < 240 && spaceAbove > spaceBelow;
    const availableHeight = openAbove ? spaceAbove : spaceBelow;

    setActionMenuPosition({
      top: openAbove ? undefined : rect.bottom + 4,
      bottom: openAbove ? window.innerHeight - rect.top + 4 : undefined,
      left: Math.max(
        viewportPadding,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - viewportPadding)
      ),
      maxHeight: Math.max(0, Math.min(400, availableHeight))
    });
  };

  const fetchApps = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.append('search', search);
      if (statusFilter) params.append('status', statusFilter);
      if (appTypeFilter) params.append('type', appTypeFilter);
      params.append('page', pagination.page);
      params.append('limit', pagination.limit);

      const { data } = await API.get(`/applications?${params}`);

      if (Array.isArray(data)) {
        setApps(data);
      } else if (data.data && Array.isArray(data.data)) {
        setApps(data.data);
        if (data.pagination) setPagination(data.pagination);
      } else {
        setApps([]);
      }
    } catch (e) {
      console.error('Error fetching applications:', e);
      setApps([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchApps();
  }, [statusFilter, appTypeFilter]);

  // Close Action Menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        !actionTriggerRef.current?.contains(e.target) &&
        !actionMenuRef.current?.contains(e.target)
      ) {
        setOpenActionId(null);
        setActionMenuPosition(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (openActionId === null) return undefined;

    const repositionMenu = () => updateActionMenuPosition(actionTriggerRef.current);
    window.addEventListener('resize', repositionMenu);
    window.addEventListener('scroll', repositionMenu, true);
    return () => {
      window.removeEventListener('resize', repositionMenu);
      window.removeEventListener('scroll', repositionMenu, true);
    };
  }, [openActionId]);

  const statusTabButtons = [
    { label: t('allStatus'), value: '' },
    { label: t('status_submitted').toUpperCase(), value: 'SUBMITTED' },
    { label: t('status_ready_for_file_attachment').toUpperCase(), value: 'READY_FOR_FILE_ATTACHMENT' },
    { label: t('status_file_attachment_starting').toUpperCase(), value: 'FILE_ATTACHMENT_STARTING' },
    { label: t('status_file_attachment_finished').toUpperCase(), value: 'FILE_ATTACHMENT_FINISHED' },
    { label: t('status_in_progress').toUpperCase(), value: 'IN_PROGRESS' },
    { label: t('status_finished').toUpperCase(), value: 'FINISHED' },
    { label: t('status_completed').toUpperCase(), value: 'COMPLETED' },
    { label: t('status_withdrawn').toUpperCase(), value: 'WITHDRAWN' }
  ];

  // Action Handlers
  const handleRejectApp = async () => {
    if (!rejectReason.trim()) {
      toast.error(t('workflow.rejectReasonRequiredToast'));
      return;
    }
    try {
      await API.post(`/applications/${selectedApp.id}/reject`, { reason: rejectReason });
      toast.success(t('workflow.applicationRejectedSuccess'));
      setShowRejectModal(false);
      setRejectReason('');
      fetchApps();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedRejectApplication'));
    }
  };

  const handleDeleteApp = async (appId) => {
    if (!window.confirm(t('workflow.rejectConfirmPrompt'))) return;
    try {
      await API.delete(`/applications/${appId}`);
      toast.success(t('workflow.applicationDeleted'));
      fetchApps();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteApplication'));
    }
  };

  const handleCreateTransaction = async () => {
    if (!selectedTxnType) {
      toast.error(t('workflow.pleaseSelectTransactionType'));
      return;
    }

    try {
      await API.post('/transactions', {
        application_id: selectedApp.id,
        transaction_type: selectedTxnType,
        parcel_id: selectedApp.parcel_id || selectedApp.parcelId || (selectedApp.parcel?.id)
      });
      toast.success(t('workflow.transactionCreatedSuccess'));
      setShowNewTxnModal(false);
      fetchApps();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedCreateTransaction'));
    }
  };

  const openNewTransactionModal = (application) => {
    setSelectedApp(application);
    setSelectedTxnType('');
    setShowNewTxnModal(true);
    setOpenActionId(null);
  };

  const handleAcceptApp = async (appId) => {
    try {
      await API.patch(`/applications/${appId}/status`, { status: 'SUBMITTED', reason: 'Reopened by FDO' });
      toast.success(t('workflow.applicationAcceptedReopened'));
      fetchApps();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedAcceptApplication'));
    }
  };

  const openReceipt = (app, type) => {
    const routeType = type === 'REJECTION' ? 'rejection' : 'acknowledgment';
    navigate(`/applications/${app.id}/receipt/${routeType}`);
  };

  const printReceipt = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      
      {/* Keep the legacy page navigation within the administrator workspace. */}
      {user?.role === 'ADMIN' && (
      <div className="bg-slate-900 text-white p-3 rounded-xl flex flex-wrap justify-between items-center shadow">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <span className="text-xl">🇪🇹</span>
            <span className="font-bold text-sm tracking-wide">RPRS <span className="font-normal text-slate-300 text-xs">{t('workflow.registrationSystem')}</span></span>
          </div>

          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link to="/applications" className="px-3 py-1 bg-blue-700 rounded text-white font-bold">1. {t('workflow.application')}</Link>
            <Link to="/transactions" className="px-3 py-1 hover:bg-slate-800 rounded text-slate-300">2. {t('workflow.transaction')}</Link>
            <Link to="/portal/application-status" className="px-3 py-1 hover:bg-slate-800 rounded text-slate-300">3. {t('workflow.search')}</Link>
          </div>
        </div>

      </div>
      )}

      {/* Title Header */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-lg font-bold text-green-700">{t('applicationList')}</h2>
          <p className="text-xs text-slate-500">{t('fdoApplicationPortal')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/applications/new"
            className="px-3.5 py-2 bg-amber-400 hover:bg-amber-500 text-slate-900 font-bold text-xs rounded-lg flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> {t('newApplication')}
          </Link>
          <button onClick={fetchApps} className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> {t('refresh')}
          </button>
        </div>
      </div>

      {/* Filters Row (Matching Screenshot 1) */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
          
          {/* Status filter */}
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="application-status-filter" className="font-semibold text-slate-600">{t('status')}:</label>
            <select
              id="application-status-filter"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              aria-label={t('filter')}
              className={`p-2 border rounded-lg text-xs font-bold focus:outline-none focus:ring-2 focus:ring-green-200 ${
                statusFilter
                  ? 'bg-green-100 text-green-800 border-green-400'
                  : 'bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              {statusTabButtons.map(tab => (
                <option key={tab.value} value={tab.value}>{tab.label}</option>
              ))}
            </select>
          </div>

          {/* Application Type Dropdown Filter */}
          <div className="flex items-center gap-2">
            <select
              value={appTypeFilter}
              onChange={e => setAppTypeFilter(e.target.value)}
              aria-label={t('applicationType')}
              className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:border-blue-600 focus:bg-white"
            >
              {APP_TYPES.map(type => (
                <option key={type.value} value={type.value}>
              {type.value ? t(`workflow.applicationTypes.${type.value}`) : t('workflow.allApplicationTypes')}
                </option>
              ))}
            </select>

            {/* Search Input */}
            <form
              className="application-search relative flex w-full md:w-auto"
              onSubmit={e => { e.preventDefault(); fetchApps(); }}
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                aria-label={t('search')}
                type="text"
                placeholder={t('searchApplicationsPlaceholder')}
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full min-w-0 pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-blue-600 focus:bg-white md:w-64"
              />
              <button type="submit" className="ml-2 px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-semibold whitespace-nowrap min-w-[70px]">
                {t('search')}
              </button>
            </form>
          </div>

        </div>
      </div>

      {/* Main Data Table (Matching Screenshot 1 & Screenshot 2) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm" style={{ position: 'relative' }}>
        <div className="application-table-scroll" style={{ overflowX: 'auto' }}>
          <table className="w-full text-left text-sm border-collapse application-table" style={{ position: 'relative' }}>
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-b border-slate-300 font-bold">
                <th scope="col" className="p-3 w-12 text-center">{t('workflow.numberHeading')}</th>
                <th scope="col" className="p-3">{t('applicationId')}</th>
                <th scope="col" className="p-3">{t('applicantName')}</th>
                <th scope="col" className="p-3">{t('applicationType')}</th>
                <th scope="col" className="p-3">{t('status')}</th>
                <th scope="col" className="p-3">{t('creationDate')}</th>
                <th scope="col" className="p-3">{t('modificationDate')}</th>
                <th scope="col" className="p-3 text-center w-24">{t('action')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="p-8 text-center text-slate-400">{t('loadingApplications')}</td>
                </tr>
              ) : apps.length === 0 ? (
                <tr>
                  <td colSpan="8" className="p-8 text-center text-slate-400">{t('noApplicationsFound')}</td>
                </tr>
              ) : (
                apps.map((a, idx) => {
                  const appId = a.id;
                  const appNum = a.application_number || a.applicationNumber || `appReg${a.id.slice(0, 5)}`;
                  const applicantName = a.applicant_name || a.applicantName || 'N/A';
                  const appTypeValue = a.application_type || a.applicationType || 'FIRST_REGISTRATION';
                  const translatedAppType = t(`workflow.applicationTypes.${appTypeValue}`);
                  const appType = translatedAppType === `workflow.applicationTypes.${appTypeValue}`
                    ? appTypeValue.replace(/_/g, ' ')
                    : translatedAppType;
                  const status = a.status || 'SUBMITTED';
                  const transactionCount = a._count?.transactions || 0;
                  const hasTransactions = transactionCount > 0;
                  const createdAt = a.created_at || a.createdAt || a.submitted_at;
                  const updatedAt = a.updated_at || a.updatedAt || createdAt;
                  const creationDate = createdAt && !Number.isNaN(Date.parse(createdAt)) ? new Date(createdAt).toLocaleDateString() : '-';
                  const modDate = updatedAt && !Number.isNaN(Date.parse(updatedAt)) ? new Date(updatedAt).toLocaleDateString() : '-';
                  const isOpen = openActionId === appId;

                  return (
                    <tr key={appId} className="border-b border-slate-100 hover:bg-slate-50/90" style={{ position: 'relative' }}>
                      <td className="p-3 text-center text-slate-500">{idx + 1}</td>
                      <td className="p-3 font-bold text-blue-900">{appNum}</td>
                      <td className="p-3 font-medium text-slate-800">{applicantName}</td>
                      <td className="p-3 text-slate-700 capitalize">{appType}</td>
                      <td className="p-3"><StatusBadge status={status} /></td>
                      <td className="p-3 text-slate-500">{creationDate}</td>
                      <td className="p-3 text-slate-500">{modDate}</td>
                      <td className="p-3 text-center" style={{ position: 'relative' }}>
                        <div style={{ position: 'relative', display: 'inline-block' }}>
                          {/* Blue Action Dropdown Button matching Screenshot 1 (`+ ▾`) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isOpen) {
                                setOpenActionId(null);
                                setActionMenuPosition(null);
                                return;
                              }

                              actionTriggerRef.current = e.currentTarget;
                              updateActionMenuPosition(e.currentTarget);
                              setOpenActionId(appId);
                            }}
                            aria-label={t('workflow.actionsForApplication', { applicationNumber: appNum })}
                            aria-expanded={isOpen}
                            className="px-3 py-1 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded flex items-center gap-1 mx-auto text-xs shadow-sm transition-colors"
                            style={{ transform: 'none' }}
                          >
                            <Plus className="w-3.5 h-3.5" /> <ChevronDown className="w-3 h-3" />
                          </button>

                          {/* Action Menu Popover (Matching Screenshot 2 Table Commands) */}
                          {isOpen && actionMenuPosition && createPortal(
                            <div
                              ref={actionMenuRef}
                              className="application-action-menu bg-white border border-slate-300 rounded-lg shadow-xl py-1 text-left text-sm divide-y divide-slate-100"
                              style={{ 
                                position: 'fixed',
                                zIndex: 9999,
                                width: '240px',
                                top: actionMenuPosition.top,
                                bottom: actionMenuPosition.bottom,
                                left: actionMenuPosition.left,
                                maxHeight: actionMenuPosition.maxHeight,
                                overflowY: 'auto'
                              }}
                            >
                            
                            {/* SUBMITTED STATUS ACTIONS */}
                            {status === 'SUBMITTED' && (
                              <>
                                <button
                                  onClick={() => openNewTransactionModal(a)}
                                  className="w-full px-3 py-2 text-blue-700 hover:bg-blue-50 font-semibold flex items-center gap-2"
                                >
                                  <Plus className="w-3.5 h-3.5 text-blue-600" /> + {t('workflow.newTransaction')}
                                </button>

                                {hasTransactions && (
                                  <button
                                    onClick={() => { openReceipt(a, 'ACKNOWLEDGMENT'); setOpenActionId(null); }}
                                    className="w-full px-3 py-2 text-blue-700 hover:bg-blue-50 font-semibold flex items-center gap-2"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-blue-600" /> {t('workflow.printReceipt')}
                                  </button>
                              )}
                                
                                <button
                                  onClick={() => { navigate(`/applications/${appId}/edit`); setOpenActionId(null); }}
                                  className="w-full px-3 py-2 text-slate-700 hover:bg-amber-50 font-semibold flex items-center gap-2"
                                >
                                  <Edit3 className="w-3.5 h-3.5 text-amber-600" /> {t('workflow.update')}
                                </button>

                                <button
                                  onClick={() => { navigate(`/applications/${appId}/reject`); setOpenActionId(null); }}
                                  className="w-full px-3 py-2 text-rose-700 hover:bg-rose-50 font-semibold flex items-center gap-2"
                                >
                                  <XCircle className="w-3.5 h-3.5 text-rose-600" /> {t('workflow.reject')}
                                </button>

                                <button
                                  onClick={() => { handleDeleteApp(appId); setOpenActionId(null); }}
                                  className="w-full px-3 py-2 text-rose-700 hover:bg-rose-50 font-semibold flex items-center gap-2"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-600" /> {t('workflow.delete')}
                                </button>
                              </>
                            )}

                            {/* IN PROGRESS STATUS ACTIONS */}
                            {status === 'IN_PROGRESS' && (
                              <>
                                <button
                                  onClick={() => openNewTransactionModal(a)}
                                  className="w-full px-3 py-2 text-blue-700 hover:bg-blue-50 font-semibold flex items-center gap-2"
                                >
                                  <Plus className="w-3.5 h-3.5 text-blue-600" /> + {t('workflow.newTransaction')}
                                </button>

                                {hasTransactions && (
                                  <button
                                    onClick={() => { openReceipt(a, 'ACKNOWLEDGMENT'); setOpenActionId(null); }}
                                    className="w-full px-3 py-2 text-blue-700 hover:bg-blue-50 font-semibold flex items-center gap-2"
                                  >
                                    <Printer className="w-3.5 h-3.5 text-blue-600" /> {t('workflow.printReceipt')}
                                  </button>
                                )}
                              </>
                            )}

                            {/* FINISHED STATUS ACTIONS */}
                            {status === 'FINISHED' && (
                              <button
                                onClick={() => { openReceipt(a, 'RETURN'); setOpenActionId(null); }}
                                className="w-full px-3 py-2 text-blue-700 hover:bg-blue-50 font-semibold flex items-center gap-2"
                              >
                                <Printer className="w-3.5 h-3.5 text-blue-600" /> {t('workflow.printReturnReceipt')}
                              </button>
                            )}

                            {/* WITHDRAWN STATUS ACTIONS */}
                            {status === 'WITHDRAWN' && (
                              <>
                                <button
                                  onClick={() => { handleAcceptApp(appId); setOpenActionId(null); }}
                                  className="w-full px-3 py-2 text-emerald-700 hover:bg-emerald-50 font-semibold flex items-center gap-2"
                                >
                                  <Check className="w-3.5 h-3.5 text-emerald-600" /> {t('workflow.accept')}
                                </button>

                                <button
                                  onClick={() => { setSelectedApp(a); setShowReasonModal(true); setOpenActionId(null); }}
                                  className="w-full px-3 py-2 text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2"
                                >
                                  <Info className="w-3.5 h-3.5 text-slate-600" /> {t('workflow.withdrawReason')}
                                </button>

                                <button
                                  onClick={() => { openReceipt(a, 'REJECTION'); setOpenActionId(null); }}
                                  className="w-full px-3 py-2 text-blue-700 hover:bg-blue-50 font-semibold flex items-center gap-2"
                                >
                                  <Printer className="w-3.5 h-3.5 text-blue-600" /> {t('workflow.printRejectionReceipt')}
                                </button>
                              </>
                            )}

                            {/* COMMON READ-ONLY ACTIONS */}
                            <div className="pt-1">
                              <button
                                onClick={() => { navigate(`/transactions?app=${appId}`); setOpenActionId(null); }}
                                className="w-full px-3 py-1.5 text-slate-600 hover:bg-slate-50 flex items-center gap-2"
                              >
                                ≡ {t('workflow.viewTransactions')}
                              </button>

                              <button
                                onClick={() => { navigate(`/applications/${appId}`); setOpenActionId(null); }}
                                className="w-full px-3 py-1.5 text-slate-600 hover:bg-slate-50 flex items-center gap-2"
                              >
                                ▤ {t('workflow.viewParcel')}
                              </button>

                              <button
                                onClick={() => { navigate(`/applications/${appId}`); setOpenActionId(null); }}
                                className="w-full px-3 py-1.5 text-slate-600 hover:bg-slate-50 flex items-center gap-2 font-medium"
                              >
                                █ {t('workflow.viewDetails')}
                              </button>
                            </div>

                          </div>, document.body)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer info matching Screenshot 1 */}
      <div className="flex justify-between items-center text-xs text-slate-500 pt-2 border-t border-slate-200">
        <div>{t('workflow.copyright')}</div>
        <div></div>
      </div>

      {/* MODAL: Reject Application */}
      {showRejectModal && selectedApp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-fadeIn">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-base flex items-center gap-2 text-rose-700">
                <ShieldAlert className="w-5 h-5" /> {t('workflow.rejectApplication')}
              </h3>
              <button onClick={() => setShowRejectModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <p className="text-xs text-slate-600">
              {t('workflow.applicationId')}: <strong className="text-blue-900">{selectedApp.application_number || selectedApp.applicationNumber}</strong><br />
              {t('workflow.applicant')}: <strong>{selectedApp.applicant_name || selectedApp.applicantName}</strong>
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{t('workflow.reasonForRejection')}</label>
              <textarea
                value={rejectReason}
                onChange={e => setRejectReason(e.target.value)}
                placeholder={t('workflow.rejectionDetailsPlaceholder')}
                className="w-full p-2.5 border border-slate-300 rounded-lg text-xs h-24 focus:outline-none focus:border-rose-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowRejectModal(false)} className="px-4 py-2 bg-slate-100 text-slate-700 font-semibold text-xs rounded-lg">{t('workflow.cancel')}</button>
              <button onClick={handleRejectApp} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg shadow">{t('workflow.confirmReject')}</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: View Withdrawal/Rejection Reason */}
      {showReasonModal && selectedApp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-base flex items-center gap-2 text-amber-700">
                <Info className="w-5 h-5" /> {t('workflow.withdrawReason')}
              </h3>
              <button onClick={() => setShowReasonModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs leading-relaxed">
              {selectedApp.withdrawn_reason || selectedApp.withdrawnReason || t('workflow.noDetailedWithdrawReason')}
            </div>
            <div className="flex justify-end">
              <button onClick={() => setShowReasonModal(false)} className="px-4 py-2 bg-slate-800 text-white font-semibold text-xs rounded-lg">{t('workflow.close')}</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Create New Transaction */}
      {showNewTxnModal && selectedApp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Plus className="w-5 h-5 text-blue-700" /> {t('workflow.newTransaction')}
              </h3>
              <button onClick={() => setShowNewTxnModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="text-xs space-y-2">
              <p>{t('workflow.application')}: <strong className="text-blue-900">{selectedApp.application_number || selectedApp.applicationNumber}</strong></p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('workflow.transactionTypeRequired')}</label>
                <select
                  value={selectedTxnType}
                  onChange={e => setSelectedTxnType(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="">{t('workflow.commonSelectType')}</option>
                  {(TXN_TYPES_BY_APPLICATION[selectedApp.application_type || selectedApp.applicationType] || []).map((type) => (
                    <option key={type} value={type}>{t(`workflow.transactionTypes.${type}`)}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowNewTxnModal(false)} className="px-4 py-2 bg-slate-100 text-slate-700 font-semibold text-xs rounded-lg">{t('workflow.cancel')}</button>
              <button onClick={handleCreateTransaction} disabled={!selectedTxnType} className="px-4 py-2 bg-blue-700 text-white font-bold text-xs rounded-lg shadow disabled:opacity-50 disabled:cursor-not-allowed">{t('workflow.createTransaction')}</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Printable Receipt (Acknowledgment / Rejection) */}
      {showReceiptModal && selectedApp && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full p-8 space-y-6 shadow-2xl print:p-0 print:shadow-none print:w-full">
            <div className="flex justify-between items-start border-b border-slate-300 pb-4 print:hidden">
              <div>
                <h2 className="text-xl font-bold text-slate-900">{t('workflow.receiptPreview')}</h2>
                <p className="text-xs text-slate-600 font-semibold mt-1">
                  {receiptType === 'ACKNOWLEDGMENT' ? t('workflow.acknowledgmentConfirmation') : t('workflow.rejectionConfirmation')}
                </p>
              </div>
              <button onClick={() => setShowReceiptModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>

            {isLoadingReceipt ? (
              <div className="text-xs text-slate-500">{t('workflow.loadingReceiptDetails')}</div>
            ) : (
              <>
                {[t('workflow.customerCopy'), t('workflow.officeCopy')].map((copyLabel, idx) => (
                  <div key={copyLabel} className={`${idx === 0 ? 'print:break-after-page' : ''} border border-slate-300 rounded-lg p-5 text-xs text-slate-800`}>
                    <div className="text-center space-y-1 mb-4">
                      <h3 className="font-bold text-base">RPRS - {t('workflow.registrationSystem')}</h3>
                      <p className="font-semibold text-blue-900">
                        {receiptType === 'ACKNOWLEDGMENT' ? t('workflow.acknowledgmentConfirmation') : t('workflow.rejectionConfirmation')}
                      </p>
                      <p className="text-slate-500">{copyLabel}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-x-6 gap-y-2 mb-4">
                      <div><strong>{t('workflow.applicationNoColon')}</strong> {selectedApp.application_number || selectedApp.applicationNumber}</div>
                      <div><strong>{t('workflow.certificateNoColon')}</strong> {selectedApp.certificate_number || t('workflow.commonNA')}</div>
                      <div><strong>{t('workflow.statusHeading')}:</strong> {receiptType === 'ACKNOWLEDGMENT' ? t('workflow.submitted') : t('workflow.withdrawn')}</div>
                      <div><strong>{t('workflow.lodgmentDateLabel')}:</strong> {new Date(selectedApp.submitted_at || selectedApp.created_at || Date.now()).toLocaleString()}</div>
                    </div>

                    <div className="mb-4">
                      <p><strong>{t('workflow.applicantNameLabel')}</strong> {selectedApp.applicant_name || selectedApp.applicantName}</p>
                      <p><strong>{t('workflow.applicationTypeLabel')}</strong> {t(`workflow.applicationTypes.${selectedApp.application_type || selectedApp.applicationType || ''}`)}</p>
                      <p><strong>{t('workflow.parcelCodeLabel')}</strong> {selectedApp.parcel?.parcel_code || selectedApp.parcel?.parcelCode || selectedApp.parcel_code || '-'}</p>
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
                          {(selectedApp.transactions || []).length > 0 ? (
                            (selectedApp.transactions || []).map((txn, index) => (
                              <tr key={txn.id || index}>
                                <td className="p-1.5 border border-slate-300">{index + 1}</td>
                                <td className="p-1.5 border border-slate-300">{t(`workflow.transactionTypes.${txn.transaction_type || txn.transactionType || ''}`)}</td>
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

                    {receiptType === 'REJECTION' && (
                      <div className="mb-4 p-2.5 bg-rose-50 border border-rose-200 text-rose-900 rounded">
                        <strong>{t('workflow.reason')} </strong> {selectedApp.withdrawn_reason || selectedApp.withdrawnReason || t('workflow.noRejectionReasonRecorded')}
                      </div>
                    )}

                    <div className="pt-6 grid grid-cols-2 gap-8 text-center">
                      <div className="border-t border-slate-300 pt-2">{t('workflow.lodgedBy')} ____________________</div>
                      <div className="border-t border-slate-300 pt-2">{t('workflow.signature')} ____________________</div>
                    </div>
                  </div>
                ))}
              </>
            )}

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 print:hidden">
              <button onClick={() => setShowReceiptModal(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg">{t('workflow.close')}</button>
              <button onClick={printReceipt} disabled={isLoadingReceipt} className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow disabled:opacity-60">
                <Printer className="w-4 h-4" /> {t('workflow.printReceipt')}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}