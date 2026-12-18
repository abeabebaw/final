import { useState, useEffect, useCallback } from 'react';
import { MapContainer, TileLayer, Polygon, Polyline, CircleMarker, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import API from '../../api/client';
import StatusBadge from '../../components/StatusBadge';
import toast from 'react-hot-toast';
import { useLanguage } from '../../i18n/LanguageContext';
import { createWorkflowTranslator } from '../../i18n/translations.workflow';

const REGISTRY_REGION = 'Amhara';
const REGISTRY_CITY = 'Kombolcha';
import {
  Play, FolderOpen, CheckCircle, UserPlus, FileText, Scale, Shield,
  Search, Filter, RefreshCw, ChevronRight, Plus, Pencil, Trash2, X,
  MapPin, Eye, Download, Ban, Save, RotateCcw, AlertTriangle, Clock,
  ExternalLink, UserCheck, Building2, Users, Check, Upload, Scan,
  FileCheck, HardDrive
} from 'lucide-react';

// ─── Constants ──────────────────────────────────────────────────────────────
const RIGHT_TYPES = [
  { value: 'LEASEHOLD', label: 'Leasehold' },
  { value: 'OLD_POSSESSION', label: 'OldPossession' },
  { value: 'SUB_LEASE', label: 'Sub Lease' },
  { value: 'CONDOMINIUM', label: 'Condominium' },
  { value: 'URBAN_FARM', label: 'Urban Farm' },
  { value: 'GOVERNMENT_OWNED', label: 'Government Owned' },
  { value: 'WITHOUT_USE_RIGHT', label: 'Without Use Right' }
];

const ACQUISITION_TYPES = [
  'Inheritance', 'Sale', 'Gift', 'Government_Allocation',
  'Court_Decision', 'Exchange', 'Donation', 'Other'
];

const RESTRICTION_TYPES = [
  'Building Restriction', 'Land Use Restriction', 'Environmental',
  'Heritage / Conservation', 'Master Plan Restriction', 'Other'
];

const STATUS_OPTIONS = [
  'ALL STATUS', 'CREATED', 'INITIATED', 'IN_PROCESS',
  'READY_FOR_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED'
];

function parseWktCoordinates(wkt) {
  if (!wkt || typeof wkt !== 'string') return [];
  const coordinateText = wkt.match(/\(\(([\s\S]*?)\)\)/)?.[1]
    || wkt.match(/\(([^()]*)\)/)?.[1];
  if (!coordinateText) return [];

  return coordinateText.split(',').map((coordinate) => {
    const [longitude, latitude] = coordinate.trim().split(/\s+/).map(Number);
    return Number.isFinite(latitude) && Number.isFinite(longitude)
      ? [latitude, longitude]
      : null;
  }).filter(Boolean);
}

function FitParcelBounds({ positions }) {
  const map = useMap();

  useEffect(() => {
    if (positions.length >= 3) {
      map.fitBounds(positions, { padding: [24, 24], maxZoom: 19 });
    }
  }, [map, positions]);

  return null;
}

export default function ROPanel() {
  const { language, t: sharedT } = useLanguage();
  const t = useCallback(createWorkflowTranslator(language, sharedT), [language, sharedT]);
  // ─── Transaction List State ─────────────────────────────────────────────
  const [txns, setTxns] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL STATUS');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  // ─── Loaded Transaction Detail ──────────────────────────────────────────
  const [selected, setSelected] = useState(null);
  const [activeTab, setActiveTab] = useState('holder');

  // ─── Modals State ───────────────────────────────────────────────────────
  // Party
  const [showPartyModal, setShowPartyModal] = useState(false);
  const [editingParty, setEditingParty] = useState(null);
  const [registeringDetectedHolder, setRegisteringDetectedHolder] = useState(false);

  // Right (RRR)
  const [showRightModal, setShowRightModal] = useState(false);
  const [editingRight, setEditingRight] = useState(null);

  // Mortgage
  const [showMortgageModal, setShowMortgageModal] = useState(false);
  const [editingMortgage, setEditingMortgage] = useState(null);
  const [showMortgageReleaseModal, setShowMortgageReleaseModal] = useState(false);
  const [releasingMortgage, setReleasingMortgage] = useState(null);

  // Court Injunction
  const [showInjunctionModal, setShowInjunctionModal] = useState(false);
  const [editingInjunction, setEditingInjunction] = useState(null);
  const [showInjunctionReleaseModal, setShowInjunctionReleaseModal] = useState(false);
  const [releasingInjunction, setReleasingInjunction] = useState(null);

  // General Restriction
  const [showRestrictionModal, setShowRestrictionModal] = useState(false);
  const [editingRestriction, setEditingRestriction] = useState(null);
  const [showRestrictionReleaseModal, setShowRestrictionReleaseModal] = useState(false);
  const [releasingRestriction, setReleasingRestriction] = useState(null);

  // Documents (View FDO uploads & Digitizing)
  const [showDigitizeModal, setShowDigitizeModal] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [docFilter, setDocFilter] = useState('ALL');

  // READY_FOR_APPROVAL means GO finished digitizing; RO registration remains editable until approval.
  const isFinished = selected && ['APPROVED', 'FINISHED', 'COMPLETED', 'DELIVERED', 'CANCELLED', 'CANCELED'].includes(selected.status);
  const canFinish = selected?.status === 'IN_PROCESS';
  const parcelCoordinates = selected ? parseWktCoordinates(selected.geometry_wkt) : [];
  const mapAvailable = Boolean(
    selected
    && ['READY_FOR_APPROVAL', 'APPROVED', 'FINISHED', 'COMPLETED', 'DELIVERED'].includes(selected.status)
    && parcelCoordinates.length >= 3
  );
  const isSplitParentSelected = Boolean(
    selected?.split_parcels?.length && !selected._activeSplitParcelId
  );
  const canEditParcel = !isFinished && !isSplitParentSelected;

  // ─── Fetch Transactions ─────────────────────────────────────────────────
  const fetchTxns = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (searchQuery) params.search = searchQuery;
      const { data } = await API.get('/transactions', { params });
      let list = Array.isArray(data) ? data : data.data || [];
      if (statusFilter && statusFilter !== 'ALL STATUS') {
        list = list.filter(t => t.status === statusFilter);
      }
      setTxns(list);
    } catch (err) {
      console.error('Fetch transactions error:', err);
      toast.error(t('workflow.failedLoadTransactions'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, t]);

  useEffect(() => { fetchTxns(); }, [fetchTxns]);

  const withParentParcel = (data) => ({
    ...data,
    split_parcels: data.split_parcels || [],
    _parentParcel: {
      parcel_id: data.parcel_id,
      parcel_code: data.parcel_code,
      area_sqm: data.area_sqm,
      land_use: data.land_use,
      region: data.region,
      city: data.city,
      sub_city: data.sub_city,
      woreda: data.woreda,
      geometry_wkt: data.geometry_wkt,
      is_registered: data.is_registered
    },
    _activeSplitParcelId: null
  });

  // ─── Initiate ───────────────────────────────────────────────────────────
  const handleInitiate = async (id) => {
    if (!window.confirm(t('workflow.transactionInitConfirm'))) return;
    try {
      await API.post(`/transactions/${id}/initiate`);
      toast.success(`✅ ${t('workflow.transactionInitiated')}`);
      fetchTxns();
    } catch (e) {
      toast.error(e.response?.data?.message || t('workflow.failedInitiateTransaction'));
    }
  };

  // ─── Load (transition to IN_PROCESS + fetch full detail) ────────────────
  const handleLoad = async (id) => {
    try {
      const txnCheck = txns.find(t => t.id === id);
      if (txnCheck && txnCheck.status === 'INITIATED') {
        await API.post(`/transactions/${id}/load`);
      }
      const { data } = await API.get(`/transactions/${id}`);

      // Auto-detect holder from applicant if none registered
      if (data.applicant_name && (!data.parties || data.parties.length === 0)) {
        const nameParts = data.applicant_name.split(' ');
        data._autoHolder = {
          first_name: nameParts[0] || '',
          father_name: nameParts[1] || '',
          grandfather_name: nameParts[2] || '',
          phone: data.applicant_phone || '',
          email: data.applicant_email || '',
          address: data.applicant_address || '',
          national_id: data.applicant_id_number || ''
        };
      }

      setSelected(withParentParcel(data));
      setActiveTab('holder');
      toast.success(t('workflow.transactionReady'));
    } catch (e) {
      try {
        const { data } = await API.get(`/transactions/${id}`);
        setSelected(withParentParcel(data));
        setActiveTab('holder');
      } catch (e2) {
        toast.error(e.response?.data?.message || t('workflow.failedLoadTransaction'));
      }
    }
  };

  const handleSelectSplitParcel = async (parcel) => {
    if (!parcel) {
      try {
        const { data } = await API.get(`/transactions/${selected.id}`);
        setSelected(withParentParcel(data));
        setActiveTab('holder');
      } catch (err) {
        console.error('Load original parcel error:', err);
        toast.error(err.response?.data?.message || t('workflow.originalParcelLoadError'));
      }
      return;
    }

    try {
      const { data: parcelDetails } = await API.get(`/parcels/${parcel.parcel_id}`);
      setSelected(current => {
        if (!current) return current;
        return {
          ...current,
          parcel_id: parcelDetails.id,
          parcel_code: parcelDetails.parcel_code,
          area_sqm: parcelDetails.area_sqm,
          land_use: parcelDetails.land_use,
          region: parcelDetails.region,
          city: parcelDetails.city,
          sub_city: parcelDetails.sub_city,
          woreda: parcelDetails.woreda,
          geometry_wkt: parcelDetails.geometry_wkt,
          is_registered: parcelDetails.is_registered,
          parties: parcelDetails.parties || [],
          _autoHolder: parcelDetails.parties?.length ? null : current._autoHolder,
          rights: parcelDetails.rights || [],
          mortgages: parcelDetails.mortgages || [],
          injunctions: parcelDetails.court_injunctions || [],
          restrictions: parcelDetails.restrictions || [],
          _activeSplitParcelId: parcelDetails.id
        };
      });
      setActiveTab('holder');
      setEditingParty(null);
      setShowPartyModal(true);
    } catch (err) {
      console.error('Load split parcel error:', err);
      toast.error(err.response?.data?.message || t('workflow.splitParcelLoadError'));
    }
  };

  // ─── Finish (submit for approval) ──────────────────────────────────────
  const handleFinish = async () => {
    if (!selected) return;
    if (!window.confirm(t('workflow.finishAndSubmitConfirm'))) return;
    try {
      if (selected.split_parcels?.length) {
        const parcelDetails = await Promise.all(
          selected.split_parcels.map(parcel => API.get(`/parcels/${parcel.parcel_id}`).then(response => response.data))
        );
        const parcelWithoutRights = parcelDetails.find(parcel =>
          !parcel.rights?.some(right => right.status === 'ACTIVE')
        );
        if (parcelWithoutRights) {
          toast.error(t('workflow.noActiveRightParcel', { parcelCode: parcelWithoutRights.parcel_code }));
          return;
        }
      } else if (!selected.rights || selected.rights.length === 0) {
        toast.error(`⚠️ ${t('workflow.activeRightRequired')}`);
        return;
      }
      await API.post(`/transactions/${selected.id}/finish`);
      toast.success(`✅ ${t('workflow.transactionSubmitSuccess')}`);
      setSelected(null);
      fetchTxns();
    } catch (e) {
      console.error('Finish transaction error:', e);
      toast.error(e.response?.data?.message || t('workflow.failedFinishTransaction'));
    }
  };

  // ─── Refresh loaded transaction data ────────────────────────────────────
  const refreshSelected = async () => {
    if (!selected) return;
    try {
      const { data } = await API.get(`/transactions/${selected.id}`);
      const activeSplitParcelId = selected._activeSplitParcelId;
      if (data.applicant_name && (!data.parties || data.parties.length === 0)) {
        const nameParts = data.applicant_name.split(' ');
        data._autoHolder = {
          first_name: nameParts[0] || '',
          father_name: nameParts[1] || '',
          grandfather_name: nameParts[2] || '',
          phone: data.applicant_phone || '',
          email: data.applicant_email || '',
          address: data.applicant_address || '',
          national_id: data.applicant_id_number || ''
        };
      }
      const transactionData = withParentParcel(data);
      if (activeSplitParcelId) {
        const activeParcel = data.split_parcels?.find(parcel => parcel.parcel_id === activeSplitParcelId);
        if (!activeParcel) {
          throw new Error('The selected split parcel is no longer linked to this transaction');
        }
        const { data: parcelDetails } = await API.get(`/parcels/${activeSplitParcelId}`);
        setSelected({
          ...transactionData,
          parcel_id: parcelDetails.id,
          parcel_code: parcelDetails.parcel_code,
          area_sqm: parcelDetails.area_sqm,
          land_use: parcelDetails.land_use,
          region: parcelDetails.region,
          city: parcelDetails.city,
          sub_city: parcelDetails.sub_city,
          woreda: parcelDetails.woreda,
          geometry_wkt: parcelDetails.geometry_wkt,
          is_registered: parcelDetails.is_registered,
          parties: parcelDetails.parties || [],
          _autoHolder: parcelDetails.parties?.length ? null : transactionData._autoHolder,
          rights: parcelDetails.rights || [],
          mortgages: parcelDetails.mortgages || [],
          injunctions: parcelDetails.court_injunctions || [],
          restrictions: parcelDetails.restrictions || [],
          _activeSplitParcelId: activeSplitParcelId
        });
      } else {
        setSelected(transactionData);
      }
    } catch (e) {
      console.error('Refresh transaction error:', e);
      toast.error(e.response?.data?.message || e.message || t('workflow.transactionRefreshError'));
    }
  };

  // ─── Delete Party ───────────────────────────────────────────────────────
  const handleRegisterDetectedHolder = async () => {
    const holder = selected?._autoHolder;
    if (!selected?.parcel_id || !holder?.first_name || !holder?.father_name) {
      toast.error(t('workflow.applicantIncomplete'));
      return;
    }

    setRegisteringDetectedHolder(true);
    try {
      const { data: party } = await API.post('/parties', {
        parcel_id: selected.parcel_id,
        party_type: 'NATURAL',
        first_name: holder.first_name,
        father_name: holder.father_name,
        grandfather_name: holder.grandfather_name || null,
        national_id: holder.national_id || null,
        phone: holder.phone || null,
        email: holder.email || null,
        address: holder.address || null,
        is_under_tutorship: false
      });
      setSelected(current => current ? {
        ...current,
        parties: [...(current.parties || []), party],
        _autoHolder: null
      } : current);
      toast.success(t('workflow.holderRegistered'));
    } catch (err) {
      console.error('Register detected holder error:', err);
      toast.error(err.response?.data?.message || t('workflow.failedRegisterHolder'));
    } finally {
      setRegisteringDetectedHolder(false);
    }
  };

  const handleDeleteParty = async (partyId) => {
    if (isFinished) {
      toast.error(t('workflow.taskAlreadyFinished'));
      return;
    }
    if (!window.confirm(t('workflow.deleteHolderConfirm'))) return;
    try {
      await API.delete(`/parties/${partyId}`);
      toast.success(`✅ ${t('workflow.holderDeleted')}`);
      refreshSelected();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteHolder'));
    }
  };

  // ─── Delete Right ───────────────────────────────────────────────────────
  const handleDeleteRight = async (rightId) => {
    if (isFinished) {
      toast.error(t('workflow.taskAlreadyFinished'));
      return;
    }
    if (!window.confirm(t('workflow.deleteRightConfirm'))) return;
    try {
      await API.delete(`/rrr/rights/${rightId}`);
      toast.success(`✅ ${t('workflow.rightDeleted')}`);
      refreshSelected();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteRight'));
    }
  };

  // ─── Delete Mortgage ────────────────────────────────────────────────────
  const handleDeleteMortgage = async (mortgageId) => {
    if (isFinished) {
      toast.error(t('workflow.taskAlreadyFinished'));
      return;
    }
    if (!window.confirm(t('workflow.deleteMortgageConfirm'))) return;
    try {
      await API.delete(`/mortgages/${mortgageId}`);
      toast.success(`✅ ${t('workflow.mortgageDeleted')}`);
      refreshSelected();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteMortgage'));
    }
  };

  // ─── Delete Court Injunction ────────────────────────────────────────────
  const handleDeleteInjunction = async (injId) => {
    if (isFinished) {
      toast.error(t('workflow.taskAlreadyFinished'));
      return;
    }
    if (!window.confirm(t('workflow.deleteInjunctionConfirm'))) return;
    try {
      await API.delete(`/injunctions/${injId}`);
      toast.success(`✅ ${t('workflow.injunctionDeleted')}`);
      refreshSelected();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteInjunction'));
    }
  };

  // ─── Delete General Restriction ─────────────────────────────────────────
  const handleDeleteRestriction = async (resId) => {
    if (isFinished) {
      toast.error(t('workflow.taskAlreadyFinished'));
      return;
    }
    if (!window.confirm(t('workflow.deleteRestrictionConfirm'))) return;
    try {
      await API.delete(`/restrictions/${resId}`);
      toast.success(`✅ ${t('workflow.restrictionDeleted')}`);
      refreshSelected();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteRestriction'));
    }
  };

  // ─── Delete Document ────────────────────────────────────────────────────
  const handleDeleteDocument = async (docId) => {
    if (isFinished) {
      toast.error(t('workflow.taskAlreadyFinished'));
      return;
    }
    if (!window.confirm(t('workflow.deleteDocumentConfirm'))) return;
    try {
      await API.delete(`/documents/${docId}`);
      toast.success(`✅ ${t('workflow.documentDeleted')}`);
      refreshSelected();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedDeleteDocument'));
    }
  };

  // ─── Action Button for Transaction List ────────────────────────────────
  const getActionButton = (txn) => {
    switch (txn.status) {
      case 'CREATED':
        return (
          <button className="text-blue-600 hover:text-blue-800 font-semibold text-xs hover:underline"
            onClick={() => handleInitiate(txn.id)}>
            {t('workflow.initiate')}
          </button>
        );
      case 'INITIATED':
      case 'IN_PROCESS':
      case 'READY_FOR_APPROVAL':
      case 'APPROVED':
      case 'REJECTED':
        return (
          <button className="text-emerald-600 hover:text-emerald-800 font-semibold text-xs hover:underline"
            onClick={() => handleLoad(txn.id)}>
            {t('workflow.load')}
          </button>
        );
      default:
        return <span className="text-slate-400 text-xs">—</span>;
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-4">
      {/* ──────────────────────── TRANSACTION LIST ──────────────────────────── */}
      {!selected && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200">
          <div className="bg-slate-100 px-5 py-3 border-b border-slate-200 flex items-center justify-between rounded-t-xl">
            <h2 className="font-bold text-sm text-slate-800 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-700" /> {t('workflow.transactionList')}
            </h2>
            <button onClick={fetchTxns} className="text-slate-500 hover:text-slate-800" title={t('workflow.refresh')}>
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Filter & Search Bar */}
          <div className="p-4 flex flex-wrap items-center gap-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="p-2 border border-slate-300 rounded text-xs bg-white min-w-[160px]"
              >
                {STATUS_OPTIONS.map(s => (
                  <option key={s} value={s}>{s === 'ALL STATUS' ? t('workflow.allStatus') : t(`workflow.statuses.${s}`)}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <input
                type="text"
                placeholder={t('workflow.searchTransactionsPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchTxns()}
                className="flex-1 p-2 border border-slate-300 rounded text-xs"
              />
              <button onClick={fetchTxns} className="p-2 bg-blue-600 text-white rounded hover:bg-blue-700">
                <Search className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="p-3 text-left w-10">{t('workflow.no')}</th>
                  <th className="p-3 text-left">{t('workflow.parcelId')}</th>
                  <th className="p-3 text-left">{t('workflow.transactionId')}</th>
                  <th className="p-3 text-left">{t('workflow.date')}</th>
                  <th className="p-3 text-left">{t('workflow.transactionTypeHeading')}</th>
                  <th className="p-3 text-left">{t('workflow.createdBy')}</th>
                  <th className="p-3 text-left">{t('workflow.statusHeading')}</th>
                  <th className="p-3 text-right">{t('workflow.actionHeading')}</th>
                </tr>
              </thead>
              <tbody>
                {txns.length === 0 ? (
                  <tr><td colSpan="8" className="p-6 text-center text-slate-400">{t('workflow.noTransactionsFound')}</td></tr>
                ) : (
                  txns.map((transaction, idx) => (
                    <tr key={transaction.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                      <td className="p-3 text-slate-500">{idx + 1}</td>
                      <td className="p-3 font-mono text-slate-700">{transaction.parcel_code || '—'}</td>
                      <td className="p-3 font-mono font-medium text-slate-800">{transaction.transaction_number}</td>
                      <td className="p-3 text-slate-600">{transaction.created_at ? new Date(transaction.created_at).toLocaleDateString() : '—'}</td>
                      <td className="p-3 text-slate-700">{t(`workflow.transactionTypes.${transaction.transaction_type || ''}`)}</td>
                      <td className="p-3 text-slate-600">{transaction.creator_name || transaction.created_by || '—'}</td>
                      <td className="p-3"><StatusBadge status={transaction.status} /></td>
                      <td className="p-3 text-right">{getActionButton(transaction)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ──────────────────── REGISTRATION PAGE (after Load) ───────────────── */}
      {selected && (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200">
          {/* Top Bar */}
          <div className="bg-slate-100 px-5 py-3 border-b border-slate-200 flex items-center justify-between rounded-t-xl">
            <div className="flex items-center gap-3">
              <button onClick={() => setSelected(null)}
                className="text-slate-500 hover:text-slate-700 text-xs flex items-center gap-1 font-medium">
                ← {t('workflow.backToList')}
              </button>
              <span className="text-slate-300">|</span>
              <h2 className="font-bold text-sm text-slate-800">
                {t('workflow.registration')}: {selected.transaction_number}
              </h2>
              <StatusBadge status={selected.status} />
              {isFinished && (
                <span className="text-[11px] bg-slate-200 text-slate-700 font-semibold px-2 py-0.5 rounded">
                  {t('workflow.taskFinishedReadOnly')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={refreshSelected}
                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-semibold flex items-center gap-1">
                <RefreshCw className="w-3 h-3" /> {t('workflow.refresh')}
              </button>
              {canFinish && (
                <button onClick={handleFinish}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm">
                  <CheckCircle className="w-3.5 h-3.5" /> {t('workflow.finish')}
                </button>
              )}
            </div>
          </div>

          {selected.split_parcels?.length > 0 && (
            <div className="p-4 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-800 mb-2">{t('workflow.parcelListAfterSplit')}</h3>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                      <th className="p-2.5 text-left w-12">{t('workflow.no')}</th>
                      <th className="p-2.5 text-left">{t('workflow.parcelId')}</th>
                      <th className="p-2.5 text-left">{t('workflow.status')}</th>
                      <th className="p-2.5 text-left">{t('workflow.area')}</th>
                      <th className="p-2.5 text-left">{t('workflow.action')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-100">
                      <td className="p-2.5">1</td>
                      <td className="p-2.5 font-mono">
                        {selected._parentParcel?.parcel_code || selected.parcel_code} (Old)
                      </td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-semibold">{t('workflow.cancelled')}</span>
                      </td>
                      <td className="p-2.5">{Number(selected._parentParcel?.area_sqm || 0).toLocaleString()} m²</td>
                      <td className="p-2.5">
                        <button
                          onClick={() => handleSelectSplitParcel(null)}
                          className="text-blue-700 hover:text-blue-900 font-semibold">
                          {t('workflow.view')}
                        </button>
                      </td>
                    </tr>
                    {selected.split_parcels.map((parcel, index) => (
                      <tr key={parcel.parcel_id} className="border-b border-slate-100 last:border-0">
                        <td className="p-2.5">{index + 2}</td>
                        <td className="p-2.5 font-mono">{parcel.parcel_code}</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-semibold">{t('workflow.active')}</span>
                        </td>
                        <td className="p-2.5">{Number(parcel.area_sqm || 0).toLocaleString()} m²</td>
                        <td className="p-2.5">
                          <button
                            onClick={() => handleSelectSplitParcel(parcel)}
                            className={`font-semibold ${selected._activeSplitParcelId === parcel.parcel_id ? 'text-emerald-700' : 'text-blue-700 hover:text-blue-900'}`}>
                            {t('workflow.registerHolder')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex flex-col md:flex-row">
            {/* ─── Left Sidebar: Parcel Information (Matching Screenshot) ─── */}
            <div className="w-full md:w-60 border-r border-slate-200 p-4 bg-slate-50/60 shrink-0 space-y-3">
              <div className="border border-blue-400 bg-blue-50/70 rounded px-3 py-1.5">
                <h3 className="text-xs font-bold text-blue-900 tracking-wide">
                  {t('workflow.parcelInformation')}
                </h3>
              </div>
              <div className="space-y-2 text-xs">
                {[
                  [t('workflow.parcelId'), selected.parcel_code || '—'],
                  [t('workflow.transactionId'), selected.transaction_number],
                  [t('workflow.transactionStatus'), t(`workflow.statuses.${selected.status}`)],
                  [t('workflow.parcelType'), selected.land_use || t(`workflow.transactionTypes.${selected.transaction_type}`) || '—'],
                  [t('workflow.zone'), selected.region || '—'],
                  [t('workflow.city'), selected.city || '—'],
                  [t('workflow.subCity'), selected.sub_city || '—'],
                  [t('workflow.woreda'), selected.woreda || '—'],
                ].map(([label, val]) => (
                  <div key={label} className="border-b border-slate-200/60 pb-1.5">
                    <span className="font-semibold text-slate-600 block text-[11px]">{label}:</span>
                    <span className="text-slate-800 font-mono text-[11px] block truncate">{val}</span>
                  </div>
                ))}
                {selected.area_sqm && (
                  <div className="border-b border-slate-200/60 pb-1.5">
                    <span className="font-semibold text-slate-600 block text-[11px]">{t('workflow.area')}:</span>
                    <span className="text-slate-800 font-mono text-[11px]">{selected.area_sqm} m²</span>
                  </div>
                )}
              </div>
            </div>

            {/* ─── Right Content: Tabs ─────────────────────────────────────── */}
            <div className="flex-1 flex flex-col min-w-0">
              {/* Tab Navigation */}
              <div className="flex border-b border-slate-200 bg-slate-50/80 px-2 overflow-x-auto">
                {[
                  { key: 'holder', label: t('workflow.holderTab'), icon: <UserPlus className="w-3.5 h-3.5" /> },
                  { key: 'rrr', label: t('workflow.rrrTab'), icon: <FileText className="w-3.5 h-3.5" /> },
                  { key: 'mortgage', label: t('workflow.mortgageTab'), icon: <Scale className="w-3.5 h-3.5" /> },
                  { key: 'injunction', label: t('workflow.courtInjunctionTab'), icon: <Shield className="w-3.5 h-3.5" /> },
                  { key: 'document', label: t('workflow.documentTab'), icon: <FileText className="w-3.5 h-3.5" /> },
                  { key: 'map', label: t('workflow.mapTab'), icon: <MapPin className="w-3.5 h-3.5" /> },
                ].map(tab => (
                  <button
                    key={tab.key}
                    disabled={tab.key === 'map' && !mapAvailable}
                    title={tab.key === 'map' && !mapAvailable ? t('workflow.availableAfterGo') : undefined}
                    onClick={() => {
                      if (tab.key !== 'map' || mapAvailable) setActiveTab(tab.key);
                    }}
                    className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed
                      ${activeTab === tab.key
                        ? 'border-blue-600 text-blue-700 bg-white font-bold'
                        : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'}`}
                  >
                    {tab.icon} {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab Body */}
              <div className={`p-5 min-h-[420px] ${isSplitParentSelected ? 'pointer-events-none opacity-60' : ''}`}>
                {isSplitParentSelected && (
                  <div className="mb-4 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    {t('workflow.originalParcelSplitMessage')}
                  </div>
                )}
                {/* ━━━━━ TAB 1: HOLDER (Natural, Legal, Group) ━━━━━━━━━━━━━━ */}
                {activeTab === 'holder' && (
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">{t('workflow.holderPartyList')}</h4>
                        <p className="text-[11px] text-slate-500">{t('workflow.holderDescription')}</p>
                      </div>
                      {!isFinished && (
                        <button
                          onClick={() => { setEditingParty(null); setShowPartyModal(true); }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm">
                          <Plus className="w-3.5 h-3.5" /> {t('workflow.addHolder')}
                        </button>
                      )}
                    </div>

                    {/* Auto-detected holder prompt */}
                    {selected._autoHolder && (!selected.parties || selected.parties.length === 0) && (
                      <div className="mb-4 p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <strong className="text-amber-900 font-bold">{t('workflow.holderDetected')}</strong>{' '}
                            <span className="text-amber-800 font-medium">
                              {selected._autoHolder.first_name} {selected._autoHolder.father_name} {selected._autoHolder.grandfather_name}
                            </span>
                            <p className="text-amber-700 text-[11px] mt-0.5">{t('workflow.quickSaveApplicant')}</p>
                          </div>
                        </div>
                        {!isFinished && (
                          <button
                            onClick={handleRegisterDetectedHolder}
                            disabled={registeringDetectedHolder}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 disabled:cursor-wait text-white rounded font-bold text-xs shrink-0 flex items-center gap-1 shadow-sm">
                            <UserCheck className="w-3 h-3" /> {registeringDetectedHolder ? t('workflow.registering') : t('workflow.registerDetectedHolder')}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Table matching Holder List specification */}
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-100/80 text-slate-700 border-b border-slate-200 font-bold">
                            <th className="p-2.5 text-left w-10">{t('workflow.no')}</th>
                            <th className="p-2.5 text-left">{t('workflow.partyType')}</th>
                            <th className="p-2.5 text-left">{t('workflow.holderName')}</th>
                            <th className="p-2.5 text-left">{t('workflow.personalIdTin')}</th>
                            <th className="p-2.5 text-left">{t('workflow.tutorship')}</th>
                            <th className="p-2.5 text-center w-20">{t('workflow.update')}</th>
                            <th className="p-2.5 text-center w-20">{t('workflow.delete')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(!selected.parties || selected.parties.length === 0) ? (
                            <tr><td colSpan="7" className="p-6 text-center text-slate-400">{t('workflow.noHoldersRegistered')}</td></tr>
                          ) : (
                            selected.parties.map((p, i) => {
                              const holderName = p.party_type === 'LEGAL'
                                ? p.organization_name
                                : p.party_type === 'GROUP'
                                  ? (p.organization_name || `${p.first_name || t('workflow.groupParty')} (${t('workflow.members')}: ${p.members?.length || 0})`)
                                  : [p.first_name, p.father_name, p.grandfather_name].filter(Boolean).join(' ');

                              return (
                                <tr key={p.id} className="border-t border-slate-100 hover:bg-blue-50/20">
                                  <td className="p-2.5 text-slate-500">{i + 1}</td>
                                  <td className="p-2.5">
                                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                      p.party_type === 'LEGAL' ? 'bg-indigo-100 text-indigo-800' :
                                      p.party_type === 'GROUP' ? 'bg-purple-100 text-purple-800' :
                                      'bg-emerald-100 text-emerald-800'
                                    }`}>
                                      {p.party_type === 'LEGAL' ? t('workflow.legalPerson') : p.party_type === 'GROUP' ? t('workflow.groupParty') : t('workflow.naturalPerson')}
                                    </span>
                                  </td>
                                  <td className="p-2.5 font-bold text-slate-800">{holderName}</td>
                                  <td className="p-2.5 font-mono text-[11px] text-slate-600">{p.national_id || p.registration_number || '—'}</td>
                                  <td className="p-2.5 text-slate-600">
                                    {p.is_under_tutorship ? <span className="text-amber-700 font-semibold">{t('workflow.commonYes')} ({p.tutor_name || t('workflow.tutor')})</span> : t('workflow.commonNo')}
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <button
                                      disabled={isFinished}
                                      onClick={() => { setEditingParty(p); setShowPartyModal(true); }}
                                      title={isFinished ? t('workflow.modifyFinishedTask') : t('workflow.updateHolder')}
                                      className={`p-1.5 rounded border ${
                                        isFinished ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400' :
                                        'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                                      }`}>
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <button
                                      disabled={isFinished}
                                      onClick={() => handleDeleteParty(p.id)}
                                      title={isFinished ? t('workflow.deleteFinishedTask') : t('workflow.deleteHolder')}
                                      className={`p-1.5 rounded border ${
                                        isFinished ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400' :
                                        'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                      }`}>
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ━━━━━ TAB 2: RRR (Right List, Restriction, Responsibility) ━ */}
                {activeTab === 'rrr' && (
                  <div className="space-y-6">
                    {/* Section 1: Right List matching Screenshot 4 */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="border border-blue-300 bg-blue-50/70 rounded px-2.5 py-1">
                          <h4 className="text-xs font-bold text-blue-900">{t('workflow.rightList')}</h4>
                        </div>
                        {!isFinished && (
                          <button onClick={() => { setEditingRight(null); setShowRightModal(true); }}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm">
                            <Plus className="w-3.5 h-3.5" /> {t('workflow.add')}
                          </button>
                        )}
                      </div>
                      <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <table className="w-full text-xs">
                          <thead><tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                            <th className="p-2.5 text-left">{t('workflow.acquisitionType')}</th>
                            <th className="p-2.5 text-left">{t('workflow.rightType')}</th>
                            <th className="p-2.5 text-left">{t('workflow.annualPayment')}</th>
                            <th className="p-2.5 text-left">{t('workflow.beginLifeSpan')}</th>
                            <th className="p-2.5 text-center w-28">{t('workflow.action')}</th>
                          </tr></thead>
                          <tbody>
                            {(!selected.rights || selected.rights.length === 0) ? (
                              <tr><td colSpan="5" className="p-5 text-center text-slate-400">{t('workflow.noRightsRegisteredAdd')}</td></tr>
                            ) : (
                              selected.rights.map(r => (
                                <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                                  <td className="p-2.5 font-medium">{r.acquisition_type ? t(`workflow.acquisitionTypes.${r.acquisition_type}`) : '—'}</td>
                                  <td className="p-2.5 font-bold text-blue-800">
                                    {t(`workflow.rightTypes.${r.right_type}`)}
                                  </td>
                                  <td className="p-2.5 font-mono font-medium">{r.ground_rent ? `${Number(r.ground_rent).toLocaleString()} ETB` : '—'}</td>
                                  <td className="p-2.5 text-slate-600">{r.start_date ? new Date(r.start_date).toLocaleDateString() : '—'}</td>
                                  <td className="p-2.5 text-center">
                                    <div className="flex items-center justify-center gap-1.5">
                                      <button
                                        disabled={isFinished}
                                        onClick={() => { setEditingRight(r); setShowRightModal(true); }}
                                        title={isFinished ? t('workflow.modifyFinishedTask') : t('workflow.modifyRight')}
                                        className={`px-2 py-1 rounded border text-[11px] font-bold ${
                                          isFinished ? 'opacity-40 cursor-not-allowed bg-slate-100' : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                                        }`}>
                                        {t('workflow.modify')}
                                      </button>
                                      <button
                                        disabled={isFinished}
                                        onClick={() => handleDeleteRight(r.id)}
                                        title={isFinished ? t('workflow.deleteFinishedTask') : t('workflow.deleteRight')}
                                        className={`p-1 rounded border ${
                                          isFinished ? 'opacity-40 cursor-not-allowed bg-slate-100' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                        }`}>
                                        <Trash2 className="w-3 h-3" />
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

                    {/* Section 2: Restriction List matching Screenshot 3 */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="border border-slate-300 bg-slate-50 rounded px-2.5 py-1">
                          <h4 className="text-xs font-bold text-slate-800">{t('workflow.restrictionList')}</h4>
                        </div>
                        {!isFinished && (
                          <button onClick={() => { setEditingRestriction(null); setShowRestrictionModal(true); }}
                            className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm">
                            <Plus className="w-3 h-3" /> {t('workflow.add')}
                          </button>
                        )}
                      </div>
                      <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <table className="w-full text-xs">
                          <thead><tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                            <th className="p-2.5 text-left">{t('workflow.restrictionType')}</th>
                            <th className="p-2.5 text-left">{t('workflow.beginLifeSpan')}</th>
                            <th className="p-2.5 text-left">{t('workflow.endLifeSpan')}</th>
                            <th className="p-2.5 text-left">{t('workflow.description')}</th>
                            <th className="p-2.5 text-left">{t('workflow.status')}</th>
                            <th className="p-2.5 text-center w-28">{t('workflow.action')}</th>
                          </tr></thead>
                          <tbody>
                            {(!selected.restrictions || selected.restrictions.length === 0) ? (
                              <tr><td colSpan="6" className="p-4 text-center text-slate-400">{t('workflow.noRestrictions')}</td></tr>
                            ) : (
                              selected.restrictions.map(r => {
                                const isCancelled = r.status === 'CANCELLED';
                                return (
                                  <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                                    <td className="p-2.5 font-bold text-slate-800">{t(`workflow.restrictionTypes.${r.restriction_type}`)}</td>
                                    <td className="p-2.5 text-slate-600">{r.imposed_date ? new Date(r.imposed_date).toLocaleDateString() : '—'}</td>
                                    <td className="p-2.5 text-slate-600">—</td>
                                    <td className="p-2.5 text-slate-700 max-w-xs truncate">{r.description}</td>
                                    <td className="p-2.5">
                                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                        isCancelled ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'
                                      }`}>
                                        {isCancelled ? t('workflow.released') : t('workflow.restricted')}
                                      </span>
                                    </td>
                                    <td className="p-2.5 text-center">
                                      {!isCancelled ? (
                                        <div className="flex items-center justify-center gap-1.5">
                                          <button
                                            disabled={isFinished}
                                            onClick={() => { setReleasingRestriction(r); setShowRestrictionReleaseModal(true); }}
                                            className="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded font-bold text-[11px] shadow-sm">
                                            {t('workflow.release')}
                                          </button>
                                          <button
                                            disabled={isFinished}
                                            onClick={() => { setEditingRestriction(r); setShowRestrictionModal(true); }}
                                            title={t('workflow.modify')}
                                            className="p-1 text-blue-600 hover:text-blue-800">
                                            <Pencil className="w-3 h-3" />
                                          </button>
                                          <button
                                            disabled={isFinished}
                                            onClick={() => handleDeleteRestriction(r.id)}
                                            title={t('workflow.delete')}
                                            className="p-1 text-rose-600 hover:text-rose-800">
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 text-[11px]">{t('workflow.released')}</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Section 3: Responsibility List */}
                    <div>
                      <div className="border border-slate-300 bg-slate-50 rounded px-2.5 py-1 mb-2 inline-block">
                        <h4 className="text-xs font-bold text-slate-800">{t('workflow.responsibilityList')}</h4>
                      </div>
                      <div className="border border-slate-200 rounded-lg p-3 text-xs bg-slate-50/40 text-slate-500 space-y-1">
                        <p>• {t('workflow.responsibilityMaintain')}</p>
                        <p>• {t('workflow.responsibilityPayments')}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* ━━━━━ TAB 3: MORTGAGE (Matching Screenshots 4 & 5) ━━━━━━━ */}
                {activeTab === 'mortgage' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="border border-blue-300 bg-blue-50/70 rounded px-2.5 py-1">
                        <h4 className="text-xs font-bold text-blue-900">{t('workflow.mortgageList')}</h4>
                      </div>
                      {!isFinished && (
                        <button
                          onClick={() => { setEditingMortgage(null); setShowMortgageModal(true); }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm">
                          <Plus className="w-3.5 h-3.5" /> {t('workflow.add')}
                        </button>
                      )}
                    </div>

                    {/* Mortgage List Table matching Screenshot 4 & 5 */}
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                            <th className="p-2.5 text-left">{t('workflow.institutionName')}</th>
                            <th className="p-2.5 text-left">{t('workflow.amount')}</th>
                            <th className="p-2.5 text-left">{t('workflow.interestRate')}</th>
                            <th className="p-2.5 text-left">{t('workflow.rank')}</th>
                            <th className="p-2.5 text-left">{t('workflow.letterNumber')}</th>
                            <th className="p-2.5 text-left">{t('workflow.restrictedDate')}</th>
                            <th className="p-2.5 text-left">{t('workflow.endLoanPeriod')}</th>
                            <th className="p-2.5 text-left">{t('workflow.status')}</th>
                            <th className="p-2.5 text-center w-36">{t('workflow.action')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(!selected.mortgages || selected.mortgages.length === 0) ? (
                            <tr><td colSpan="9" className="p-6 text-center text-slate-400">{t('workflow.noMortgagesRegistered')}</td></tr>
                          ) : (
                            selected.mortgages.map(m => {
                              let meta = {};
                              try { if (m.description && m.description.startsWith('{')) meta = JSON.parse(m.description); } catch(e){}
                              const isCancelled = m.status === 'CANCELLED';

                              return (
                                <tr key={m.id} className="border-t border-slate-100 hover:bg-blue-50/20">
                                  <td className="p-2.5 font-bold text-slate-800">{m.mortgagee_name}</td>
                                  <td className="p-2.5 font-mono font-medium">{Number(m.mortgage_amount).toLocaleString()} {m.currency || 'ETB'}</td>
                                  <td className="p-2.5">{meta.interest_rate ? `${meta.interest_rate}%` : '—'}</td>
                                  <td className="p-2.5">{meta.rank || '1'}</td>
                                  <td className="p-2.5 font-mono text-[11px]">{m.loan_agreement_number || '—'}</td>
                                  <td className="p-2.5 text-slate-600">{m.mortgage_date ? new Date(m.mortgage_date).toLocaleDateString() : '—'}</td>
                                  <td className="p-2.5 text-slate-600">{meta.end_loan_period ? new Date(meta.end_loan_period).toLocaleDateString() : '—'}</td>
                                  <td className="p-2.5">
                                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                      isCancelled ? 'bg-slate-100 text-slate-600' : 'bg-rose-100 text-rose-800'
                                    }`}>
                                      {isCancelled ? t('workflow.released') : t('workflow.restricted')}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-center">
                                    {!isCancelled ? (
                                      <div className="flex items-center justify-center gap-1.5">
                                        <button
                                          disabled={isFinished}
                                          onClick={() => { setEditingMortgage(m); setShowMortgageModal(true); }}
                                          title={t('workflow.modifyMortgage')}
                                          className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded font-bold text-[11px]">
                                          {t('workflow.modify')}
                                        </button>
                                        <button
                                          disabled={isFinished}
                                          onClick={() => { setReleasingMortgage(m); setShowMortgageReleaseModal(true); }}
                                          className="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded font-bold text-[11px] shadow-sm">
                                          {t('workflow.release')}
                                        </button>
                                        <button
                                          disabled={isFinished}
                                          onClick={() => handleDeleteMortgage(m.id)}
                                          title={t('workflow.delete')}
                                          className="p-1 text-rose-600 hover:text-rose-800">
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-slate-400 text-[11px]">{t('workflow.released')}</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ━━━━━ TAB 4: COURT INJUNCTION (Screenshots 1 & 2) ━━━━━━━━━ */}
                {activeTab === 'injunction' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="border border-blue-300 bg-blue-50/70 rounded px-2.5 py-1">
                        <h4 className="text-xs font-bold text-blue-900">{t('workflow.courtInjunctionList')}</h4>
                      </div>
                      {!isFinished && (
                        <button
                          onClick={() => { setEditingInjunction(null); setShowInjunctionModal(true); }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm">
                          <Plus className="w-3.5 h-3.5" /> {t('workflow.add')}
                        </button>
                      )}
                    </div>
                    {/* Court Injunction Table matching Screenshots 1 & 2 */}
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-xs">
                        <thead><tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                          <th className="p-2.5 text-left">{t('workflow.courtName')}</th>
                          <th className="p-2.5 text-left">{t('workflow.letterNumber')}</th>
                          <th className="p-2.5 text-left">{t('workflow.restrictedDate')}</th>
                          <th className="p-2.5 text-left">{t('workflow.status')}</th>
                          <th className="p-2.5 text-center w-36">{t('workflow.action')}</th>
                        </tr></thead>
                        <tbody>
                          {(!selected.injunctions || selected.injunctions.length === 0) ? (
                            <tr><td colSpan="5" className="p-6 text-center text-slate-400">{t('workflow.noInjunctionsRegistered')}</td></tr>
                          ) : (
                            selected.injunctions.map(inj => {
                              const isCancelled = inj.status === 'CANCELLED';
                              return (
                                <tr key={inj.id} className="border-t border-slate-100 hover:bg-slate-50">
                                  <td className="p-2.5 font-bold text-slate-800">{inj.court_name}</td>
                                  <td className="p-2.5 font-mono">{inj.case_number}</td>
                                  <td className="p-2.5 text-slate-600">{inj.injunction_date ? new Date(inj.injunction_date).toLocaleDateString() : '—'}</td>
                                  <td className="p-2.5">
                                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                      isCancelled ? 'bg-slate-100 text-slate-600' : 'bg-rose-100 text-rose-800'
                                    }`}>
                                      {isCancelled ? t('workflow.released') : t('workflow.restricted')}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-center">
                                    {!isCancelled ? (
                                      <div className="flex items-center justify-center gap-1.5">
                                        <button
                                          disabled={isFinished}
                                          onClick={() => { setReleasingInjunction(inj); setShowInjunctionReleaseModal(true); }}
                                          className="px-2 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded font-bold text-[11px] shadow-sm">
                                          {t('workflow.release')}
                                        </button>
                                        <button
                                          disabled={isFinished}
                                          onClick={() => { setEditingInjunction(inj); setShowInjunctionModal(true); }}
                                          title={t('workflow.modify')}
                                          className="p-1 text-blue-600 hover:text-blue-800">
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          disabled={isFinished}
                                          onClick={() => handleDeleteInjunction(inj.id)}
                                          title={t('workflow.delete')}
                                          className="p-1 text-rose-600 hover:text-rose-800">
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-slate-400 text-[11px]">{t('workflow.released')}</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ━━━━━ TAB 5: DOCUMENT (View FDO uploads & Digitize Records) ━━━━━━━ */}
                {activeTab === 'document' && (() => {
                  const allDocs = selected.documents || [];
                  const fdoDocs = allDocs.filter(d => d.uploader_role === 'FDO' || !d.transaction_id);
                  const roDocs = allDocs.filter(d => d.uploader_role === 'RO' || (d.transaction_id && d.uploader_role !== 'FDO'));

                  const filteredDocs = allDocs.filter(d => {
                    if (docFilter === 'ALL') return true;
                    if (docFilter === 'FDO') return d.uploader_role === 'FDO' || !d.transaction_id;
                    if (docFilter === 'RO') return d.uploader_role === 'RO' || (d.transaction_id && d.uploader_role !== 'FDO');
                    if (docFilter === 'APPLICANT') return d.category === 'APPLICANT';
                    if (docFilter === 'PARCEL') return d.category === 'PARCEL';
                    if (docFilter === 'RRR') return d.category === 'RRR';
                    return true;
                  });

                  return (
                    <div className="space-y-4">
                      {/* Header with Title and Digitize Action Button */}
                      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                        <div>
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-blue-700" />
                            <h4 className="text-xs font-bold text-slate-800">{t('workflow.documentArchiveTitle')}</h4>
                            <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full font-mono text-[11px] font-bold">
                              {t('workflow.documentCount', { count: allDocs.length })}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {t('workflow.documentArchiveDescription')}
                          </p>
                        </div>

                        {!isFinished && (
                          <button
                            onClick={() => setShowDigitizeModal(true)}
                            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold flex items-center gap-1.5 shadow-sm"
                          >
                            <Scan className="w-3.5 h-3.5" />
                            <span>{t('workflow.digitizeUploadDocument')}</span>
                          </button>
                        )}
                      </div>

                      {/* Filter Tabs */}
                      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2 text-xs">
                        {[
                          { id: 'ALL', label: t('workflow.allDocumentsCount', { count: allDocs.length }) },
                          { id: 'FDO', label: t('workflow.frontDeskIntakeCount', { count: fdoDocs.length }) },
                          { id: 'RO', label: t('workflow.roDigitizedCount', { count: roDocs.length }) },
                          { id: 'APPLICANT', label: t('workflow.applicantDocs') },
                          { id: 'PARCEL', label: t('workflow.parcelDocs') },
                          { id: 'RRR', label: t('workflow.rrrDocs') },
                        ].map(f => (
                          <button
                            key={f.id}
                            onClick={() => setDocFilter(f.id)}
                            className={`px-3 py-1 rounded text-[11px] font-semibold transition-colors ${
                              docFilter === f.id
                                ? 'bg-blue-600 text-white shadow-sm'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      {/* Documents Table */}
                      <div className="border border-slate-200 rounded-lg overflow-hidden bg-white shadow-sm">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200">
                              <th className="p-2.5 text-left w-10">{t('workflow.no')}</th>
                              <th className="p-2.5 text-left">{t('workflow.documentType')}</th>
                              <th className="p-2.5 text-left">{t('workflow.categoryLabel')}</th>
                              <th className="p-2.5 text-left">{t('workflow.sourceUploader')}</th>
                              <th className="p-2.5 text-left">{t('workflow.fileDetails')}</th>
                              <th className="p-2.5 text-left">{t('workflow.uploadedDate')}</th>
                              <th className="p-2.5 text-right w-28">{t('workflow.actionsTitle')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredDocs.length === 0 ? (
                              <tr>
                                <td colSpan="7" className="p-8 text-center text-slate-400">
                                  <FolderOpen className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                                  <p className="font-semibold text-slate-600">{t('workflow.noDocumentsMatch')}</p>
                                  {!isFinished && (
                                    <button
                                      onClick={() => setShowDigitizeModal(true)}
                                      className="mt-2 text-blue-600 hover:text-blue-800 font-bold text-xs inline-flex items-center gap-1"
                                    >
                                      <Plus className="w-3.5 h-3.5" /> {t('workflow.digitizeNow')}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ) : (
                              filteredDocs.map((d, i) => {
                                const isFDO = d.uploader_role === 'FDO' || !d.transaction_id;
                                const isRO = d.uploader_role === 'RO' || (d.transaction_id && d.uploader_role !== 'FDO');
                                const fileSizeStr = d.file_size
                                  ? Number(d.file_size) > 1024 * 1024
                                    ? `${(Number(d.file_size) / (1024 * 1024)).toFixed(1)} MB`
                                    : `${Math.round(Number(d.file_size) / 1024)} KB`
                                  : d.fileSize
                                    ? `${Math.round(Number(d.fileSize) / 1024)} KB`
                                    : '—';

                                return (
                                  <tr key={d.id} className="border-t border-slate-100 hover:bg-slate-50 transition-colors">
                                    <td className="p-2.5 text-slate-500 font-mono">{i + 1}</td>
                                    <td className="p-2.5">
                                      <div className="font-bold text-slate-800">{d.document_type || d.documentType || '—'}</div>
                                      <div className="text-[10px] font-mono text-slate-500">{t('workflow.referenceShort')} {d.reference_number || d.referenceNumber || '—'}</div>
                                    </td>
                                    <td className="p-2.5">
                                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        d.category === 'APPLICANT'
                                          ? 'bg-blue-100 text-blue-800'
                                          : d.category === 'PARCEL'
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : 'bg-purple-100 text-purple-800'
                                      }`}>
                                        {d.category ? t(`workflow.documentCategories.${d.category}`) : t('workflow.general')}
                                      </span>
                                    </td>
                                    <td className="p-2.5">
                                      {isFDO ? (
                                        <div className="flex items-center gap-1 text-[11px]">
                                          <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold flex items-center gap-1">
                                            <UserCheck className="w-3 h-3 text-sky-600" /> {t('workflow.frontDeskIntake')}
                                          </span>
                                          {d.uploader_name && <span className="text-slate-500 text-[10px]">({d.uploader_name})</span>}
                                        </div>
                                      ) : isRO ? (
                                        <div className="flex items-center gap-1 text-[11px]">
                                          <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-bold flex items-center gap-1">
                                            <Scan className="w-3 h-3 text-purple-600" /> {t('workflow.roDigitized')}
                                          </span>
                                          {d.uploader_name && <span className="text-slate-500 text-[10px]">({d.uploader_name})</span>}
                                        </div>
                                      ) : (
                                        <span className="text-slate-600 text-[11px] font-medium">{d.uploader_name || t('workflow.systemDo')}</span>
                                      )}
                                    </td>
                                    <td className="p-2.5">
                                      <div className="font-mono text-[11px] text-slate-700 truncate max-w-[180px]" title={d.file_name || d.fileName}>
                                        {d.file_name || d.fileName || 'document.pdf'}
                                      </div>
                                      <div className="text-[10px] text-slate-400 font-mono">{fileSizeStr}</div>
                                    </td>
                                    <td className="p-2.5 text-slate-600 text-[11px]">
                                      {d.created_at || d.createdAt ? new Date(d.created_at || d.createdAt).toLocaleDateString() : '—'}
                                    </td>
                                    <td className="p-2.5 text-right">
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          onClick={() => setPreviewDoc(d)}
                                          className="p-1.5 bg-slate-100 hover:bg-blue-100 hover:text-blue-700 rounded text-slate-600 transition-colors"
                                          title={t('workflow.viewDocumentPreview')}
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          onClick={() => {
                                            const token = localStorage.getItem('crprs_token');
                                            window.open(`/api/documents/${d.id}/download?token=${token}`, '_blank');
                                          }}
                                          className="p-1.5 bg-slate-100 hover:bg-emerald-100 hover:text-emerald-700 rounded text-slate-600 transition-colors"
                                          title={t('workflow.downloadDocument')}
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                        </button>
                                        {!isFinished && (
                                          <button
                                            onClick={() => handleDeleteDocument(d.id)}
                                            className="p-1.5 bg-slate-100 hover:bg-rose-100 hover:text-rose-700 rounded text-slate-400 transition-colors"
                                            title={t('workflow.deleteDocument')}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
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
                  );
                })()}

                {/* ━━━━━ TAB 6: MAP ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
                {activeTab === 'map' && (
                  mapAvailable ? (
                    <div className="space-y-4">
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">{t('workflow.parcelMapSpatial')}</h4>
                        <p className="text-[11px] text-slate-500">
                          {t('workflow.digitizedBoundaryDescription')} {selected.transaction_number}.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] gap-4">
                        <div className="h-[420px] border border-slate-300 rounded-lg overflow-hidden">
                          <MapContainer
                            key={selected.id}
                            center={parcelCoordinates[0]}
                            zoom={18}
                            scrollWheelZoom
                            style={{ width: '100%', height: '100%' }}
                          >
                            <TileLayer
                              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                              attribution="&copy; OpenStreetMap contributors"
                            />
                            <FitParcelBounds positions={parcelCoordinates} />
                            <Polygon
                              positions={parcelCoordinates}
                              pathOptions={{ color: '#b91c1c', weight: 3, fillColor: '#f87171', fillOpacity: 0.3 }}
                            />
                            {(selected.boundary_lines || []).map(line => {
                              const positions = parseWktCoordinates(line.geometry_wkt);
                              return positions.length >= 2 ? (
                                <Polyline
                                  key={line.id}
                                  positions={positions}
                                  pathOptions={{ color: '#1d4ed8', weight: 2 }}
                                />
                              ) : null;
                            })}
                            {(selected.border_points || []).map(point => {
                              const position = parseWktCoordinates(point.geometry_wkt)[0];
                              return position ? (
                                <CircleMarker
                                  key={point.id}
                                  center={position}
                                  radius={5}
                                  pathOptions={{ color: '#1e3a8a', fillColor: '#3b82f6', fillOpacity: 1 }}
                                />
                              ) : null;
                            })}
                          </MapContainer>
                        </div>
                        <div className="space-y-3 text-xs">
                          <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                            <h5 className="font-bold text-slate-800 mb-2">{t('workflow.parcelDetails')}</h5>
                            <dl className="space-y-1.5">
                              <div className="flex justify-between gap-2"><dt className="text-slate-500">{t('workflow.parcelCodeHeading')}</dt><dd className="font-mono font-semibold text-right">{selected.parcel_code || '—'}</dd></div>
                              <div className="flex justify-between gap-2"><dt className="text-slate-500">{t('workflow.area')}</dt><dd className="font-semibold text-right">{selected.area_sqm ? `${selected.area_sqm} m²` : '—'}</dd></div>
                              <div className="flex justify-between gap-2"><dt className="text-slate-500">{t('workflow.landUse')}</dt><dd className="text-right">{selected.land_use ? t(`workflow.landUses.${selected.land_use}`) : '—'}</dd></div>
                              <div className="flex justify-between gap-2"><dt className="text-slate-500">{t('workflow.crs')}</dt><dd className="font-mono text-right">EPSG:4326</dd></div>
                            </dl>
                          </div>
                          <div className="border border-slate-200 rounded-lg p-3">
                            <h5 className="font-bold text-slate-800 mb-2">{t('workflow.boundaryPointsCount', { count: selected.border_points?.length || 0 })}</h5>
                            {selected.border_points?.length ? (
                              <div className="max-h-36 overflow-auto space-y-1">
                                {selected.border_points.map(point => {
                                  const [latitude, longitude] = parseWktCoordinates(point.geometry_wkt)[0] || [];
                                  return (
                                    <div key={point.id} className="flex justify-between gap-2 border-b border-slate-100 pb-1">
                                      <span className="font-mono">{point.point_number || t('workflow.point')}</span>
                                      <span className="text-slate-500 text-right">
                                        {Number.isFinite(latitude) && Number.isFinite(longitude)
                                          ? `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
                                          : t('workflow.coordinatesUnavailable')}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : <p className="text-slate-500">{t('workflow.noBorderPoints')}</p>}
                          </div>
                          <div className="border border-slate-200 rounded-lg p-3">
                            <h5 className="font-bold text-slate-800 mb-2">{t('workflow.boundaryLinesCount', { count: selected.boundary_lines?.length || 0 })}</h5>
                            {selected.boundary_lines?.length ? (
                              <div className="space-y-1">
                                {selected.boundary_lines.map(line => (
                                  <div key={line.id} className="flex justify-between gap-2">
                                    <span className="font-mono">{line.line_number || t('workflow.boundary')}</span>
                                    <span className="text-slate-500">{line.length_m ? `${line.length_m} m` : t('workflow.lengthNotRecorded')}</span>
                                  </div>
                                ))}
                              </div>
                            ) : <p className="text-slate-500">{t('workflow.noBoundaryLines')}</p>}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-12 text-slate-400">
                      <MapPin className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                      <p className="font-bold text-slate-600">{t('workflow.parcelMapUnavailable')}</p>
                      <p className="text-xs mt-1">{t('workflow.parcelMapInstructions')}</p>
                    </div>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════ MODALS ═══════════════════════════════════════ */}

      {/* 1. PARTY REGISTRATION MODAL */}
      {showPartyModal && selected && (
        <ComprehensivePartyModal
          t={t}
          txn={selected}
          initialParty={editingParty}
          onClose={() => { setShowPartyModal(false); setEditingParty(null); }}
          onSaved={() => { setShowPartyModal(false); setEditingParty(null); refreshSelected(); }}
        />
      )}

      {/* 2. RIGHT MODAL (Screenshot 4: Modify Right Information) */}
      {showRightModal && selected && (
        <RightModalMatching
          t={t}
          txn={selected}
          initialRight={editingRight}
          onClose={() => { setShowRightModal(false); setEditingRight(null); }}
          onSaved={() => { setShowRightModal(false); setEditingRight(null); refreshSelected(); }}
        />
      )}

      {/* 3. MORTGAGE MODAL (Screenshot 4: Add & Screenshot 5: Modify Mortgage Information) */}
      {showMortgageModal && selected && (
        <ComprehensiveMortgageModal
          t={t}
          txn={selected}
          initialMortgage={editingMortgage}
          onClose={() => { setShowMortgageModal(false); setEditingMortgage(null); }}
          onSaved={() => { setShowMortgageModal(false); setEditingMortgage(null); refreshSelected(); }}
        />
      )}

      {/* 4. MORTGAGE RELEASE MODAL */}
      {showMortgageReleaseModal && releasingMortgage && (
        <MortgageReleaseModal
          t={t}
          mortgage={releasingMortgage}
          onClose={() => { setShowMortgageReleaseModal(false); setReleasingMortgage(null); }}
          onSaved={() => { setShowMortgageReleaseModal(false); setReleasingMortgage(null); refreshSelected(); }}
        />
      )}

      {/* 5. COURT INJUNCTION MODAL (Screenshot 1: Add Court Injunction Information) */}
      {showInjunctionModal && selected && (
        <CourtInjunctionModalMatching
          t={t}
          txn={selected}
          initialInjunction={editingInjunction}
          onClose={() => { setShowInjunctionModal(false); setEditingInjunction(null); }}
          onSaved={() => { setShowInjunctionModal(false); setEditingInjunction(null); refreshSelected(); }}
        />
      )}

      {/* 6. COURT INJUNCTION RELEASE MODAL (Screenshot 2: Cancel/Release Court Injunction) */}
      {showInjunctionReleaseModal && releasingInjunction && (
        <CourtInjunctionReleaseModal
          t={t}
          injunction={releasingInjunction}
          onClose={() => { setShowInjunctionReleaseModal(false); setReleasingInjunction(null); }}
          onSaved={() => { setShowInjunctionReleaseModal(false); setReleasingInjunction(null); refreshSelected(); }}
        />
      )}

      {/* 7. GENERAL RESTRICTION MODAL (Screenshot 3: Add General Restriction) */}
      {showRestrictionModal && selected && (
        <GeneralRestrictionModalMatching
          t={t}
          txn={selected}
          initialRestriction={editingRestriction}
          onClose={() => { setShowRestrictionModal(false); setEditingRestriction(null); }}
          onSaved={() => { setShowRestrictionModal(false); setEditingRestriction(null); refreshSelected(); }}
        />
      )}

      {/* 8. GENERAL RESTRICTION RELEASE MODAL */}
      {showRestrictionReleaseModal && releasingRestriction && (
        <GeneralRestrictionReleaseModal
          t={t}
          restriction={releasingRestriction}
          onClose={() => { setShowRestrictionReleaseModal(false); setReleasingRestriction(null); }}
          onSaved={() => { setShowRestrictionReleaseModal(false); setReleasingRestriction(null); refreshSelected(); }}
        />
      )}

      {/* 9. DIGITIZE / UPLOAD DOCUMENT MODAL */}
      {showDigitizeModal && selected && (
        <DigitizeDocumentModal
          t={t}
          txn={selected}
          onClose={() => setShowDigitizeModal(false)}
          onSaved={() => {
            setShowDigitizeModal(false);
            refreshSelected();
          }}
        />
      )}

      {/* 10. PREVIEW DOCUMENT MODAL */}
      {previewDoc && (
        <PreviewDocumentModal
          t={t}
          doc={previewDoc}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 1. PARTY MODAL: Screenshots 1, 2, 3 (Legal, Natural, Group)
// ═════════════════════════════════════════════════════════════════════════════
function ComprehensivePartyModal({ txn, initialParty, onClose, onSaved, t }) {
  const isEditing = Boolean(initialParty && initialParty.id);
  const [partyType, setPartyType] = useState(initialParty?.party_type || 'NATURAL');
  const [isUnderTutorship, setIsUnderTutorship] = useState(initialParty?.is_under_tutorship || false);
  const [tutorName, setTutorName] = useState(initialParty?.tutor_name || '');

  const [naturalForm, setNaturalForm] = useState({
    first_name: initialParty?.first_name || '',
    father_name: initialParty?.father_name || '',
    grandfather_name: initialParty?.grandfather_name || '',
    mother_name: initialParty?.mother_name || '',
    birth_date: initialParty?.date_of_birth ? new Date(initialParty.date_of_birth).toISOString().split('T')[0] : '',
    birth_place: initialParty?.birth_place || '',
    sex: initialParty?.sex || 'M',
    marital_status: initialParty?.marital_status || 'Single',
    tin_number: initialParty?.tin_number || '',
    personal_id_type: initialParty?.personal_id_type || 'Kebele ID',
    personal_id: initialParty?.national_id || ''
  });

  const [legalForm, setLegalForm] = useState({
    institution_name: initialParty?.organization_name || '',
    legal_party_type: initialParty?.organization_type || 'Company',
    tin_number: initialParty?.registration_number || '',
    rep_first_name: initialParty?.first_name || '',
    rep_father_name: initialParty?.father_name || '',
    rep_grandfather_name: initialParty?.grandfather_name || '',
    rep_gender: initialParty?.sex || 'M',
    rep_personal_id_type: 'Kebele ID',
    rep_personal_id: initialParty?.national_id || ''
  });

  const [groupForm, setGroupForm] = useState({
    group_party_name: initialParty?.organization_name || '',
    group_party_type: initialParty?.organization_type || 'Family'
  });
  const [members, setMembers] = useState(initialParty?.members || []);
  const [showMemberForm, setShowMemberForm] = useState(false);
  const [memberInput, setMemberInput] = useState({
    first_name: '', father_name: '', grandfather_name: '', sex: 'M', national_id: '', share_percentage: '50.00', phone: ''
  });

  const [saving, setSaving] = useState(false);

  const handleAddMember = (e) => {
    e.preventDefault();
    if (!memberInput.first_name || !memberInput.father_name) {
      toast.error(t('workflow.memberNameRequired'));
      return;
    }
    setMembers([...members, { ...memberInput, id: Date.now() }]);
    setMemberInput({ first_name: '', father_name: '', grandfather_name: '', sex: 'M', national_id: '', share_percentage: '', phone: '' });
    setShowMemberForm(false);
  };

  const handleRemoveMember = (idx) => {
    setMembers(members.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!window.confirm(t('workflow.holderSaveConfirm'))) return;

    setSaving(true);
    try {
      let payload = {
        parcel_id: txn.parcel_id,
        party_type: partyType,
        is_under_tutorship: isUnderTutorship,
        tutor_name: isUnderTutorship ? tutorName : null
      };

      if (partyType === 'NATURAL') {
        if (!naturalForm.first_name || !naturalForm.father_name) {
          toast.error(t('workflow.naturalNamesRequired'));
          setSaving(false);
          return;
        }
        payload = {
          ...payload,
          first_name: naturalForm.first_name,
          father_name: naturalForm.father_name,
          grandfather_name: naturalForm.grandfather_name,
          sex: naturalForm.sex,
          date_of_birth: naturalForm.birth_date || null,
          national_id: naturalForm.personal_id,
          registration_number: naturalForm.tin_number,
          address: naturalForm.birth_place
        };
      } else if (partyType === 'LEGAL') {
        if (!legalForm.institution_name) {
          toast.error(t('workflow.institutionRequired'));
          setSaving(false);
          return;
        }
        payload = {
          ...payload,
          organization_name: legalForm.institution_name,
          organization_type: legalForm.legal_party_type,
          registration_number: legalForm.tin_number,
          first_name: legalForm.rep_first_name,
          father_name: legalForm.rep_father_name,
          grandfather_name: legalForm.rep_grandfather_name,
          sex: legalForm.rep_gender,
          national_id: legalForm.rep_personal_id
        };
      } else if (partyType === 'GROUP') {
        if (!groupForm.group_party_name) {
          toast.error(t('workflow.groupNameRequired'));
          setSaving(false);
          return;
        }
        payload = {
          ...payload,
          organization_name: groupForm.group_party_name,
          organization_type: groupForm.group_party_type,
          members: members
        };
      }

      if (isEditing) {
        await API.put(`/parties/${initialParty.id}`, payload);
        toast.success(`✅ ${t('workflow.holderUpdated')}`);
      } else {
        await API.post('/parties', payload);
        toast.success(`✅ ${t('workflow.holderRegisteredSuccess')}`);
      }
      onSaved();
    } catch (err) {
      console.error('Save party error:', err);
      toast.error(err.response?.data?.message || t('workflow.failedSaveParty'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <div className="border border-blue-400 bg-blue-50/80 px-3 py-1 rounded">
            <h3 className="font-bold text-xs text-blue-950">
              {t('workflow.basicInformation')}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={handleSubmit} disabled={saving}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold flex items-center gap-1 shadow-sm">
              <Save className="w-3.5 h-3.5" /> {t('workflow.save')}
            </button>
            <button type="button" onClick={onClose}
              className="px-3 py-1 bg-rose-500 hover:bg-rose-600 text-white rounded text-xs font-bold flex items-center gap-1">
              <RotateCcw className="w-3.5 h-3.5" /> {t('workflow.reset')}
            </button>
            <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 ml-2"><X className="w-4 h-4" /></button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
            <label className="font-bold text-slate-800 shrink-0">{t('workflow.partyType')}<span className="text-rose-500">*</span></label>
            <select value={partyType} onChange={e => setPartyType(e.target.value)} className="flex-1 p-2 border border-slate-300 rounded font-semibold text-slate-800 bg-white">
              <option value="NATURAL">{t('workflow.naturalPerson')}</option>
              <option value="LEGAL">{t('workflow.legalPerson')}</option>
              <option value="GROUP">{t('workflow.groupParty')}</option>
            </select>
          </div>

          {/* Natural Person */}
          {partyType === 'NATURAL' && (
            <div className="space-y-3">
              <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg">
                <div className="flex items-center gap-4">
                  <span className="font-bold text-slate-800">{t('workflow.tutorLabel')}</span>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700">
                    <input type="radio" name="tutor" checked={isUnderTutorship} onChange={() => setIsUnderTutorship(true)} /> {t('workflow.commonYes')}
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700">
                    <input type="radio" name="tutor" checked={!isUnderTutorship} onChange={() => setIsUnderTutorship(false)} /> {t('workflow.commonNo')}
                  </label>
                </div>
                {isUnderTutorship ? (
                  <div className="mt-2.5">
                    <label className="font-bold text-blue-900 block mb-1">{t('workflow.tutorFullNameOrganization')}<span className="text-rose-500">*</span></label>
                    <input type="text" placeholder={t('workflow.tutorLegalNamePlaceholder')} value={tutorName} onChange={e => setTutorName(e.target.value)} className="w-full p-2 border border-blue-300 rounded bg-white" required />
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 mt-1 italic">{t('workflow.tutorshipHelp')}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.firstName')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={naturalForm.first_name} onChange={e => setNaturalForm({...naturalForm, first_name: e.target.value})} required /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.fatherName')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={naturalForm.father_name} onChange={e => setNaturalForm({...naturalForm, father_name: e.target.value})} required /></div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.grandfatherName')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={naturalForm.grandfather_name} onChange={e => setNaturalForm({...naturalForm, grandfather_name: e.target.value})} required /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.motherName')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={naturalForm.mother_name} onChange={e => setNaturalForm({...naturalForm, mother_name: e.target.value})} /></div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.birthDate')}<span className="text-rose-500">*</span></label><input type="date" className="w-full p-2 border border-slate-300 rounded" value={naturalForm.birth_date} onChange={e => setNaturalForm({...naturalForm, birth_date: e.target.value})} /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.birthPlace')}<span className="text-rose-500">*</span></label><input type="text" placeholder={t('workflow.birthPlaceExample')} className="w-full p-2 border border-slate-300 rounded" value={naturalForm.birth_place} onChange={e => setNaturalForm({...naturalForm, birth_place: e.target.value})} /></div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.gender')}<span className="text-rose-500">*</span></label><select className="w-full p-2 border border-slate-300 rounded" value={naturalForm.sex} onChange={e => setNaturalForm({...naturalForm, sex: e.target.value})}><option value="M">{t('workflow.genders.Male')}</option><option value="F">{t('workflow.genders.Female')}</option></select></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.maritalStatus')}<span className="text-rose-500">*</span></label><select className="w-full p-2 border border-slate-300 rounded" value={naturalForm.marital_status} onChange={e => setNaturalForm({...naturalForm, marital_status: e.target.value})}>{['Single', 'Married', 'Divorced', 'Widowed'].map(status => <option key={status} value={status}>{t(`workflow.maritalStatuses.${status}`)}</option>)}</select></div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.tinNumber')}</label><input type="text" placeholder={t('workflow.tinPlaceholder')} className="w-full p-2 border border-slate-300 rounded" value={naturalForm.tin_number} onChange={e => setNaturalForm({...naturalForm, tin_number: e.target.value})} /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.personalIdType')}<span className="text-rose-500">*</span></label><select className="w-full p-2 border border-slate-300 rounded" value={naturalForm.personal_id_type} onChange={e => setNaturalForm({...naturalForm, personal_id_type: e.target.value})}>{['Kebele ID', 'National ID', 'Passport', 'Driving License'].map(idType => <option key={idType} value={idType}>{t(`workflow.personalIdTypes.${idType}`)}</option>)}</select></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.personalId')}<span className="text-rose-500">*</span></label><input type="text" placeholder={t('workflow.idNumberPlaceholder')} className="w-full p-2 border border-slate-300 rounded" value={naturalForm.personal_id} onChange={e => setNaturalForm({...naturalForm, personal_id: e.target.value})} /></div>
              </div>
            </div>
          )}

          {/* Legal Person */}
          {partyType === 'LEGAL' && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="border border-blue-400 bg-blue-50/80 px-2 py-0.5 rounded inline-block"><h4 className="text-[11px] font-bold text-blue-900">{t('workflow.basicInformation')}</h4></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.institutionNameLabel')}<span className="text-rose-500">*</span></label><input type="text" placeholder={t('workflow.institutionPlaceholder')} className="w-full p-2 border border-slate-300 rounded" value={legalForm.institution_name} onChange={e => setLegalForm({...legalForm, institution_name: e.target.value})} required /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.legalPartyTypeLabel')}<span className="text-rose-500">*</span></label><select className="w-full p-2 border border-slate-300 rounded" value={legalForm.legal_party_type} onChange={e => setLegalForm({...legalForm, legal_party_type: e.target.value})}>{['Company', 'Share Company', 'Bank', 'Association', 'Condominium', 'Public Body', 'Embassy', 'Other'].map(type => <option key={type} value={type}>{t(`workflow.legalPartyTypes.${type}`)}</option>)}</select></div>
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.tinNumber')}<span className="text-rose-500">*</span></label><input type="text" placeholder={t('workflow.tinExample')} className="w-full p-2 border border-slate-300 rounded font-mono" value={legalForm.tin_number} onChange={e => setLegalForm({...legalForm, tin_number: e.target.value})} required /></div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <div className="border border-blue-400 bg-blue-50/80 px-2 py-0.5 rounded inline-block"><h4 className="text-[11px] font-bold text-blue-900">{t('workflow.representative')}</h4></div>
                <div className="grid grid-cols-3 gap-3">
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.firstName')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={legalForm.rep_first_name} onChange={e => setLegalForm({...legalForm, rep_first_name: e.target.value})} required /></div>
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.fatherName')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={legalForm.rep_father_name} onChange={e => setLegalForm({...legalForm, rep_father_name: e.target.value})} required /></div>
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.grandfatherName')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={legalForm.rep_grandfather_name} onChange={e => setLegalForm({...legalForm, rep_grandfather_name: e.target.value})} required /></div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.gender')}<span className="text-rose-500">*</span></label><select className="w-full p-2 border border-slate-300 rounded" value={legalForm.rep_gender} onChange={e => setLegalForm({...legalForm, rep_gender: e.target.value})}><option value="M">{t('workflow.genders.Male')}</option><option value="F">{t('workflow.genders.Female')}</option></select></div>
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.personalIdType')}<span className="text-rose-500">*</span></label><select className="w-full p-2 border border-slate-300 rounded" value={legalForm.rep_personal_id_type} onChange={e => setLegalForm({...legalForm, rep_personal_id_type: e.target.value})}>{['Kebele ID', 'National ID', 'Passport', 'Driving License'].map(idType => <option key={idType} value={idType}>{t(`workflow.personalIdTypes.${idType}`)}</option>)}</select></div>
                  <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.personalId')}<span className="text-rose-500">*</span></label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={legalForm.rep_personal_id} onChange={e => setLegalForm({...legalForm, rep_personal_id: e.target.value})} required /></div>
                </div>
              </div>
            </div>
          )}

          {/* Group Party */}
          {partyType === 'GROUP' && (
            <div className="space-y-3">
              <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg">
                <div className="flex items-center gap-4">
                  <span className="font-bold text-slate-800">{t('workflow.tutorLabel')}</span>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700"><input type="radio" name="grouptutor" checked={isUnderTutorship} onChange={() => setIsUnderTutorship(true)} /> {t('workflow.commonYes')}</label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700"><input type="radio" name="grouptutor" checked={!isUnderTutorship} onChange={() => setIsUnderTutorship(false)} /> {t('workflow.commonNo')}</label>
                </div>
                {isUnderTutorship && (
                  <div className="mt-2.5"><label className="font-bold text-blue-900 block mb-1">{t('workflow.tutorInformation')}<span className="text-rose-500">*</span></label><input type="text" placeholder={t('workflow.tutorNamePlaceholder')} value={tutorName} onChange={e => setTutorName(e.target.value)} className="w-full p-2 border border-blue-300 rounded bg-white" required /></div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.groupPartyNameLabel')}<span className="text-rose-500">*</span></label><input type="text" placeholder={t('workflow.groupNamePlaceholder')} className="w-full p-2 border border-slate-300 rounded" value={groupForm.group_party_name} onChange={e => setGroupForm({...groupForm, group_party_name: e.target.value})} required /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.groupPartyTypeLabel')}<span className="text-rose-500">*</span></label><select className="w-full p-2 border border-slate-300 rounded" value={groupForm.group_party_type} onChange={e => setGroupForm({...groupForm, group_party_type: e.target.value})}>{['Family', 'Association', 'Joint Ownership', 'Heirs', 'Other'].map(type => <option key={type} value={type}>{t(`workflow.groupPartyTypes.${type}`)}</option>)}</select></div>
              </div>

              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-700">{t('workflow.groupMembersCount', { count: members.length })}</span>
                  <button type="button" onClick={() => setShowMemberForm(true)} className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold text-[11px] flex items-center gap-1 shadow-sm"><Plus className="w-3 h-3" /> {t('workflow.addMember')}</button>
                </div>

                {showMemberForm && (
                  <div className="p-3 bg-slate-100 rounded-lg border border-slate-300 mb-3 space-y-2">
                    <h5 className="font-bold text-slate-800 text-[11px]">{t('workflow.newMemberDetails')}</h5>
                    <div className="grid grid-cols-3 gap-2">
                      <input type="text" placeholder={t('workflow.firstNameRequired')} value={memberInput.first_name} onChange={e => setMemberInput({...memberInput, first_name: e.target.value})} className="p-1.5 border border-slate-300 rounded" />
                      <input type="text" placeholder={t('workflow.fatherNameRequired')} value={memberInput.father_name} onChange={e => setMemberInput({...memberInput, father_name: e.target.value})} className="p-1.5 border border-slate-300 rounded" />
                      <input type="text" placeholder={t('workflow.grandfatherName')} value={memberInput.grandfather_name} onChange={e => setMemberInput({...memberInput, grandfather_name: e.target.value})} className="p-1.5 border border-slate-300 rounded" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <select value={memberInput.sex} onChange={e => setMemberInput({...memberInput, sex: e.target.value})} className="p-1.5 border border-slate-300 rounded"><option value="M">{t('workflow.genders.Male')}</option><option value="F">{t('workflow.genders.Female')}</option></select>
                      <input type="text" placeholder={t('workflow.sharePercentPlaceholder')} value={memberInput.share_percentage} onChange={e => setMemberInput({...memberInput, share_percentage: e.target.value})} className="p-1.5 border border-slate-300 rounded" />
                      <input type="text" placeholder={t('workflow.nationalIdPlaceholder')} value={memberInput.national_id} onChange={e => setMemberInput({...memberInput, national_id: e.target.value})} className="p-1.5 border border-slate-300 rounded" />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button type="button" onClick={() => setShowMemberForm(false)} className="px-2 py-1 bg-slate-200 rounded font-semibold">{t('workflow.cancel')}</button>
                      <button type="button" onClick={handleAddMember} className="px-3 py-1 bg-emerald-600 text-white rounded font-bold">{t('workflow.add')}</button>
                    </div>
                  </div>
                )}

                <div className="border border-slate-200 rounded overflow-hidden">
                  <table className="w-full text-left text-[11px]">
                    <thead><tr className="bg-slate-200/80 text-slate-700 font-bold"><th className="p-2 w-8">{t('workflow.numberHeading')}</th><th className="p-2">{t('workflow.partyType')}</th><th className="p-2">{t('workflow.holderName')}</th><th className="p-2">{t('workflow.sharePercent')}</th><th className="p-2 text-center w-14">{t('workflow.delete')}</th></tr></thead>
                    <tbody>
                      {members.length === 0 ? (
                        <tr><td colSpan="5" className="p-3 text-center text-slate-400">{t('workflow.noMembersAdded')}</td></tr>
                      ) : (
                        members.map((m, idx) => (
                          <tr key={idx} className="border-t border-slate-100 hover:bg-slate-50">
                            <td className="p-2">{idx + 1}</td>
                            <td className="p-2 font-medium">{t('workflow.naturalPerson')}</td>
                            <td className="p-2 font-bold">{[m.first_name, m.father_name, m.grandfather_name].filter(Boolean).join(' ')}</td>
                            <td className="p-2 font-mono">{m.share_percentage ? `${m.share_percentage}%` : '—'}</td>
                            <td className="p-2 text-center">
                              <button type="button" onClick={() => handleRemoveMember(idx)} className="p-1 text-rose-600 hover:text-rose-800"><Trash2 className="w-3.5 h-3.5" /></button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded">{t('workflow.cancel')}</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded flex items-center gap-1.5 shadow-sm">
              <Save className="w-4 h-4" /> {saving ? t('workflow.saving') : (isEditing ? t('workflow.update') : t('workflow.save'))}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// ═════════════════════════════════════════════════════════════════════════════
// 2. RIGHT MODAL: Matching Screenshot 'Add Right Information Lease'
// ═════════════════════════════════════════════════════════════════════════════
function RightModalMatching({ txn, initialRight, onClose, onSaved, t }) {
  const isEditing = Boolean(initialRight && initialRight.id);

  let existingMeta = {};
  if (initialRight?.description) {
    try {
      if (initialRight.description.startsWith('{')) {
        existingMeta = JSON.parse(initialRight.description);
      }
    } catch (e) {}
  }

  const [form, setForm] = useState({
    right_type: initialRight?.right_type || 'LEASEHOLD',
    acquisition_type: initialRight?.acquisition_type || 'Sale',
    lease_payment: existingMeta.lease_payment || '500,000.00',
    down_payment: existingMeta.down_payment || '50,000.00',
    annual_payment: initialRight?.ground_rent || existingMeta.annual_payment || '500.00',
    payment_per_sqm: existingMeta.payment_per_sqm || '200.00',
    begin_life_span: initialRight?.start_date ? new Date(initialRight.start_date).toISOString().split('T')[0] : '1980-08-12',
    end_life_span: initialRight?.end_date ? new Date(initialRight.end_date).toISOString().split('T')[0] : '2070-08-12',
    lease_payment_end_date: existingMeta.lease_payment_end_date || '2010-08-25'
  });

  const [saving, setSaving] = useState(false);

  // Check if current type is lease-based
  const isLeaseType = ['LEASEHOLD', 'SUB_LEASE', 'CONDOMINIUM'].includes(form.right_type);

  // Modal Title matching Screenshot (Add Right Information Lease / OldPossession)
  const modalTitle = isEditing
    ? t('workflow.modifyRightInformation')
    : form.right_type === 'OLD_POSSESSION'
      ? t('workflow.addRightInformationOld')
      : t('workflow.addRightInformationLease');

  const handleReset = () => {
    setForm({
      right_type: 'LEASEHOLD',
      acquisition_type: 'Sale',
      lease_payment: '',
      down_payment: '',
      annual_payment: '',
      payment_per_sqm: '',
      begin_life_span: '',
      end_life_span: '',
      lease_payment_end_date: ''
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!window.confirm(t('workflow.saveRightConfirm'))) return;
    setSaving(true);
    try {
      const meta = {
        lease_payment: form.lease_payment,
        down_payment: form.down_payment,
        annual_payment: form.annual_payment,
        payment_per_sqm: form.payment_per_sqm,
        lease_payment_end_date: form.lease_payment_end_date
      };

      const cleanAnnualPayment = form.annual_payment
        ? parseFloat(form.annual_payment.toString().replace(/,/g, ''))
        : null;

      const payload = {
        parcel_id: txn.parcel_id,
        transaction_id: txn.id,
        right_type: form.right_type,
        acquisition_type: form.acquisition_type,
        ground_rent: cleanAnnualPayment,
        start_date: form.begin_life_span || null,
        end_date: form.end_life_span || null,
        description: JSON.stringify(meta)
      };

      if (isEditing) {
        await API.put(`/rrr/rights/${initialRight.id}`, payload);
        toast.success(`✅ ${t('workflow.rightModified')}`);
      } else {
        await API.post('/rrr/rights', payload);
        toast.success(`✅ ${t('workflow.rightRegistered')}`);
      }
      onSaved();
    } catch (err) {
      console.error('Save right error:', err);
      toast.error(err.response?.data?.message || t('workflow.failedSaveRight'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        {/* Header Bar matching Screenshot */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <div className="border border-blue-400 bg-blue-50/80 px-3 py-1 rounded">
            <h3 className="font-bold text-xs text-blue-950">
              {modalTitle}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 text-xs space-y-4">
          <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-lg space-y-3">
            <h4 className="text-[12px] font-bold text-slate-800 border-b border-slate-200/80 pb-1.5">
              {t('workflow.rightInformation')}
            </h4>

            {/* Right Type Selector */}
            <div className="grid grid-cols-3 items-center gap-3">
              <label className="font-semibold text-slate-700 text-right">
                {t('workflow.rightType')}<span className="text-rose-500">*</span>
              </label>
              <div className="col-span-2">
                <select
                  value={form.right_type}
                  onChange={e => setForm({...form, right_type: e.target.value})}
                  className="w-full p-2 border border-slate-300 rounded bg-white font-medium"
                >
                  {RIGHT_TYPES.map(option => (
                    <option key={option.value} value={option.value}>{t(`workflow.rightTypes.${option.value}`)}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Acquisition Type Dropdown */}
            <div className="grid grid-cols-3 items-center gap-3">
              <label className="font-semibold text-slate-700 text-right">
                {t('workflow.acquisitionType')}<span className="text-rose-500">*</span>
              </label>
              <div className="col-span-2">
                <select
                  value={form.acquisition_type}
                  onChange={e => setForm({...form, acquisition_type: e.target.value})}
                  className="w-full p-2 border border-slate-300 rounded bg-white font-medium"
                >
                  {ACQUISITION_TYPES.map(option => (
                    <option key={option} value={option}>{t(`workflow.acquisitionTypes.${option}`)}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Lease-Specific Financial Fields matching Screenshot */}
            {isLeaseType && (
              <>
                <div className="grid grid-cols-3 items-center gap-3">
                  <label className="font-semibold text-slate-700 text-right">
                    {t('workflow.leasePayment')}<span className="text-rose-500">*</span>
                  </label>
                  <div className="col-span-2">
                    <input
                      type="text"
                      placeholder={t('workflow.leasePaymentExample')}
                      value={form.lease_payment}
                      onChange={e => setForm({...form, lease_payment: e.target.value})}
                      className="w-full p-2 border border-slate-300 rounded font-mono"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center gap-3">
                  <label className="font-semibold text-slate-700 text-right">
                    {t('workflow.downPayment')}<span className="text-rose-500">*</span>
                  </label>
                  <div className="col-span-2">
                    <input
                      type="text"
                      placeholder={t('workflow.downPaymentExample')}
                      value={form.down_payment}
                      onChange={e => setForm({...form, down_payment: e.target.value})}
                      className="w-full p-2 border border-slate-300 rounded font-mono"
                      required
                    />
                  </div>
                </div>
              </>
            )}

            {/* Annual Payment (with exact Yellow Highlight matching Screenshot) */}
            <div className="grid grid-cols-3 items-center gap-3">
              <label className="font-semibold text-slate-700 text-right">
                {t('workflow.annualPayment')}<span className="text-rose-500">*</span>
              </label>
              <div className="col-span-2">
                <input
                  type="text"
                  placeholder={t('workflow.annualPaymentExample')}
                  value={form.annual_payment}
                  onChange={e => setForm({...form, annual_payment: e.target.value})}
                  className="w-full p-2 border border-amber-300 rounded font-mono font-bold bg-[#fef9c3] text-slate-900 focus:bg-white transition-colors"
                  required
                />
              </div>
            </div>

            {isLeaseType && (
              <div className="grid grid-cols-3 items-center gap-3">
                <label className="font-semibold text-slate-700 text-right">
                  {t('workflow.paymentPerSqm')}<span className="text-rose-500">*</span>
                </label>
                <div className="col-span-2">
                  <input
                    type="text"
                    placeholder={t('workflow.paymentPerSqmExample')}
                    value={form.payment_per_sqm}
                    onChange={e => setForm({...form, payment_per_sqm: e.target.value})}
                    className="w-full p-2 border border-slate-300 rounded font-mono"
                    required
                  />
                </div>
              </div>
            )}

            {/* Begin Life Span */}
            <div className="grid grid-cols-3 items-center gap-3">
              <label className="font-semibold text-slate-700 text-right">
                {t('workflow.beginLifeSpan')}<span className="text-rose-500">*</span>
              </label>
              <div className="col-span-2">
                <input
                  type="date"
                  value={form.begin_life_span}
                  onChange={e => setForm({...form, begin_life_span: e.target.value})}
                  className="w-full p-2 border border-slate-300 rounded"
                  required
                />
              </div>
            </div>

            {/* End Life Span */}
            <div className="grid grid-cols-3 items-center gap-3">
              <label className="font-semibold text-slate-700 text-right">
                {t('workflow.endLifeSpan')}<span className="text-rose-500">*</span>
              </label>
              <div className="col-span-2">
                <input
                  type="date"
                  value={form.end_life_span}
                  onChange={e => setForm({...form, end_life_span: e.target.value})}
                  className="w-full p-2 border border-slate-300 rounded"
                  required={isLeaseType}
                />
              </div>
            </div>

            {/* Lease Payment End Date */}
            {isLeaseType && (
              <div className="grid grid-cols-3 items-center gap-3">
                <label className="font-semibold text-slate-700 text-right">
                  {t('workflow.leasePaymentEndDate')}<span className="text-rose-500">*</span>
                </label>
                <div className="col-span-2">
                  <input
                    type="date"
                    value={form.lease_payment_end_date}
                    onChange={e => setForm({...form, lease_payment_end_date: e.target.value})}
                    className="w-full p-2 border border-slate-300 rounded"
                    required
                  />
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons matching Screenshot: Save and Reset */}
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2 bg-[#2563eb] hover:bg-blue-700 text-white font-bold rounded text-xs flex items-center gap-1.5 shadow-sm">
              <Save className="w-3.5 h-3.5" /> {saving ? t('workflow.saving') : t('workflow.save')}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-6 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded text-xs flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" /> {t('workflow.reset')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 3. MORTGAGE MODAL: Matching Screenshot 4 (Add) & Screenshot 5 (Modify)
// ═════════════════════════════════════════════════════════════════════════════
function ComprehensiveMortgageModal({ txn, initialMortgage, onClose, onSaved, t }) {
  const isEditing = Boolean(initialMortgage && initialMortgage.id);
  const defaultHolder = txn.applicant_name ? `${txn.applicant_name} (Lease)` : 'Solomon Kabede (Lease)';

  let existingMeta = {};
  if (initialMortgage?.description) {
    try { if (initialMortgage.description.startsWith('{')) existingMeta = JSON.parse(initialMortgage.description); } catch(e){}
  }

  const [form, setForm] = useState({
    right_holder: existingMeta.right_holder || defaultHolder,
    amount: initialMortgage?.mortgage_amount || '500000.00',
    interest_rate: existingMeta.interest_rate || '10',
    rank: existingMeta.rank || '1',
    letter_number: initialMortgage?.loan_agreement_number || 'buna145555555',
    begin_loan_period: initialMortgage?.mortgage_date ? new Date(initialMortgage.mortgage_date).toISOString().split('T')[0] : '2010-06-18',
    end_loan_period: existingMeta.end_loan_period || '2011-06-28',

    institution_name: initialMortgage?.mortgagee_name || 'Bunna International',
    legal_party_type: initialMortgage?.mortgagee_type || 'Bank',
    tin_number: existingMeta.tin_number || '9877777777',

    zone: existingMeta.zone || 'South Wollo',
    sub_city: existingMeta.sub_city || '',
    woreda: existingMeta.woreda || '',
    kebele: existingMeta.kebele || '',
    street_name: existingMeta.street_name || '',
    street_number: existingMeta.street_number || '',
    house_number: existingMeta.house_number || '',
    po_box: existingMeta.po_box || ''
  });

  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.institution_name || !form.amount || !form.letter_number) {
      toast.error(t('workflow.mortgageInfoRequired'));
      return;
    }
    if (!window.confirm(t('workflow.saveMortgageConfirm'))) return;

    setSaving(true);
    try {
      const meta = {
        right_holder: form.right_holder,
        interest_rate: form.interest_rate,
        rank: form.rank,
        end_loan_period: form.end_loan_period,
        tin_number: form.tin_number,
        region: REGISTRY_REGION,
        zone: form.zone,
        city: REGISTRY_CITY,
        sub_city: form.sub_city,
        woreda: form.woreda,
        kebele: form.kebele,
        street_name: form.street_name,
        street_number: form.street_number,
        house_number: form.house_number,
        po_box: form.po_box
      };

      const payload = {
        parcel_id: txn.parcel_id,
        transaction_id: txn.id,
        mortgagee_name: form.institution_name,
        mortgagee_type: form.legal_party_type,
        mortgage_amount: parseFloat(form.amount),
        currency: 'ETB',
        mortgage_date: form.begin_loan_period || new Date().toISOString().split('T')[0],
        loan_agreement_number: form.letter_number,
        description: JSON.stringify(meta)
      };

      if (isEditing) {
        await API.put(`/mortgages/${initialMortgage.id}`, payload);
        toast.success(`✅ ${t('workflow.mortgageModified')}`);
      } else {
        await API.post('/mortgages', payload);
        toast.success(`✅ ${t('workflow.mortgageRegistered')}`);
      }
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedSaveMortgage'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <div className="border border-blue-400 bg-blue-50/80 px-3 py-1 rounded">
            <h3 className="font-bold text-xs text-blue-950">
              {isEditing ? t('workflow.modifyMortgageInformation') : t('workflow.addMortgageInformation')}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 text-xs space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Left Column */}
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.mortgageInformation')}</h4>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.rightHolder')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded bg-slate-100 font-medium" value={form.right_holder} onChange={e => setForm({...form, right_holder: e.target.value})} />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.amount')}:*</label>
                    <input type="number" step="0.01" className="w-full p-2 border border-slate-300 rounded font-mono" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} required />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.interestRate')}:*</label>
                    <input type="number" step="0.01" className="w-full p-2 border border-slate-300 rounded" value={form.interest_rate} onChange={e => setForm({...form, interest_rate: e.target.value})} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.rank')}:*</label>
                    <select className="w-full p-2 border border-slate-300 rounded" value={form.rank} onChange={e => setForm({...form, rank: e.target.value})}>
                      <option value="1">1</option><option value="2">2</option><option value="3">3</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.letterNumber')}:*</label>
                    <input type="text" className="w-full p-2 border border-slate-300 rounded font-mono" value={form.letter_number} onChange={e => setForm({...form, letter_number: e.target.value})} required />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.beginLoanPeriod')}:*</label>
                    <input type="date" className="w-full p-2 border border-slate-300 rounded" value={form.begin_loan_period} onChange={e => setForm({...form, begin_loan_period: e.target.value})} required />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.endLoanPeriod')}:*</label>
                    <input type="date" className="w-full p-2 border border-slate-300 rounded" value={form.end_loan_period} onChange={e => setForm({...form, end_loan_period: e.target.value})} required />
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.basicInformation')}</h4>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.institutionNameLabel')}*</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded font-bold" value={form.institution_name} onChange={e => setForm({...form, institution_name: e.target.value})} required />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.legalPartyTypeLabel')}*</label>
                    <select className="w-full p-2 border border-slate-300 rounded" value={form.legal_party_type} onChange={e => setForm({...form, legal_party_type: e.target.value})}>
                      {['Bank', 'Microfinance', 'Private Lender', 'Other'].map(type => <option key={type} value={type}>{t(`workflow.legalPartyTypes.${type}`)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">{t('workflow.tinNumber')}*</label>
                    <input type="text" className="w-full p-2 border border-slate-300 rounded font-mono" value={form.tin_number} onChange={e => setForm({...form, tin_number: e.target.value})} />
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Address Information matching Screenshot 5 */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.addressInformation')}</h4>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="font-semibold text-slate-700 block mb-1">{t('workflow.region')}</span>
                  <p className="w-full p-2 border border-slate-300 rounded bg-slate-100">{REGISTRY_REGION}</p>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.zone')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.zone} onChange={e => setForm({...form, zone: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="font-semibold text-slate-700 block mb-1">{t('workflow.city')}</span>
                  <p className="w-full p-2 border border-slate-300 rounded bg-slate-100">{REGISTRY_CITY}</p>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.subCity')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.sub_city} onChange={e => setForm({...form, sub_city: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.woreda')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.woreda} onChange={e => setForm({...form, woreda: e.target.value})} />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.kebele')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.kebele} onChange={e => setForm({...form, kebele: e.target.value})} />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.streetName')}</label>
                <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.street_name} onChange={e => setForm({...form, street_name: e.target.value})} />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.streetNumber')}</label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.street_number} onChange={e => setForm({...form, street_number: e.target.value})} /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.houseNumber')}</label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.house_number} onChange={e => setForm({...form, house_number: e.target.value})} /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.poBox')}</label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.po_box} onChange={e => setForm({...form, po_box: e.target.value})} /></div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 rounded font-bold">{t('workflow.cancel')}</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold flex items-center gap-1.5 shadow-sm">
              <Save className="w-4 h-4" /> {saving ? t('workflow.saving') : t('workflow.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 4. MORTGAGE RELEASE MODAL: Matching Screenshot 5 (Release)
// ═════════════════════════════════════════════════════════════════════════════
function MortgageReleaseModal({ mortgage, onClose, onSaved, t }) {
  let meta = {};
  if (mortgage.description) {
    try { if (mortgage.description.startsWith('{')) meta = JSON.parse(mortgage.description); } catch(e){}
  }

  const [letterNumber, setLetterNumber] = useState('');
  const [releaseDate, setReleaseDate] = useState(new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  const handleRelease = async (e) => {
    e.preventDefault();
    if (!letterNumber) {
      toast.error(t('workflow.releaseLetterNumberRequired'));
      return;
    }
    if (!window.confirm(t('workflow.releaseMortgageConfirm'))) return;

    setSaving(true);
    try {
      await API.post(`/mortgages/${mortgage.id}/cancel`, {
        cancellation_reference: `Letter: ${letterNumber} (Date: ${releaseDate})`
      });
      toast.success(`✅ ${t('workflow.mortgageReleased')}`);
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedCancelMortgage'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <div className="border border-blue-400 bg-blue-50/80 px-3 py-1 rounded">
            <h3 className="font-bold text-xs text-blue-950">{t('workflow.mortgageCancellationRelease')}</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleRelease} className="p-6 text-xs space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.mortgageInformation')}</h4>
                <div>
                  <span className="font-semibold text-slate-600 block">{t('workflow.rightHolder')}</span>
                  <span className="font-bold text-slate-800">{meta.right_holder || 'Ayale Kebede (Lease)'}</span>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.letterNumber')}<span className="text-rose-500">*</span></label>
                  <input type="text" placeholder={t('workflow.cancellationLetterNumberPlaceholder')} value={letterNumber} onChange={e => setLetterNumber(e.target.value)} className="w-full p-2 border border-slate-300 rounded font-mono" required />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.releaseDate')}<span className="text-rose-500">*</span></label>
                  <input type="date" value={releaseDate} onChange={e => setReleaseDate(e.target.value)} className="w-full p-2 border border-slate-300 rounded" required />
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.basicInformation')}</h4>
                <div><span className="text-slate-500 block">{t('workflow.institutionNameLabel')}</span><span className="font-bold text-slate-800">{mortgage.mortgagee_name}</span></div>
                <div><span className="text-slate-500 block">{t('workflow.legalPartyTypeLabel')}</span><span className="font-medium text-slate-700">{mortgage.mortgagee_type ? t(`workflow.legalPartyTypes.${mortgage.mortgagee_type}`) : t('workflow.legalPartyTypes.Bank')}</span></div>
                <div><span className="text-slate-500 block">{t('workflow.tinNumber')}</span><span className="font-mono text-slate-700">{meta.tin_number || '—'}</span></div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.addressInformation')}</h4>
              <div className="grid grid-cols-2 gap-2 text-slate-700">
                <div><span className="text-slate-500 block">{t('workflow.region')}</span> {REGISTRY_REGION}</div>
                <div><span className="text-slate-500 block">{t('workflow.zone')}</span> {meta.zone || 'South Wollo'}</div>
                <div><span className="text-slate-500 block">{t('workflow.city')}</span> {REGISTRY_CITY}</div>
                <div><span className="text-slate-500 block">{t('workflow.subCity')}</span> {meta.sub_city || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.woreda')}</span> {meta.woreda || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.kebele')}</span> {meta.kebele || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.streetName')}</span> {meta.street_name || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.houseNumber')}</span> {meta.house_number || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.poBox')}</span> {meta.po_box || '—'}</div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 rounded font-bold">{t('workflow.cancel')}</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold flex items-center gap-1">
              <Check className="w-4 h-4" /> {saving ? t('workflow.releasing') : t('workflow.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 5. COURT INJUNCTION MODAL: Matching Screenshot 1 (Add Court Injunction)
// ═════════════════════════════════════════════════════════════════════════════
function CourtInjunctionModalMatching({ txn, initialInjunction, onClose, onSaved, t }) {
  const isEditing = Boolean(initialInjunction && initialInjunction.id);
  const defaultHolder = txn.applicant_name ? `${txn.applicant_name} Lease` : 'Ayele Kebede Lease';

  let existingMeta = {};
  if (initialInjunction?.description) {
    try { if (initialInjunction.description.startsWith('{')) existingMeta = JSON.parse(initialInjunction.description); } catch(e){}
  }

  const [form, setForm] = useState({
    // Left Box: Court Injunction Information
    right_holder: existingMeta.right_holder || defaultHolder,
    begin_life_span: initialInjunction?.injunction_date ? new Date(initialInjunction.injunction_date).toISOString().split('T')[0] : '',
    court_name: initialInjunction?.court_name || 'Ledeta Kefetegna',
    letter_number: initialInjunction?.case_number || 'Ledeta3655899998',
    tin_number: existingMeta.tin_number || '',

    // Right Box: Address (Court Address)
    zone: existingMeta.zone || 'South Wollo',
    sub_city: existingMeta.sub_city || '',
    woreda: existingMeta.woreda || '',
    kebele: existingMeta.kebele || '',
    street_name: existingMeta.street_name || '',
    street_number: existingMeta.street_number || '',
    house_number: existingMeta.house_number || '',
    po_box: existingMeta.po_box || ''
  });

  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.court_name || !form.letter_number) {
      toast.error(t('workflow.courtNameRequired'));
      return;
    }
    if (!window.confirm(t('workflow.saveCourtInjunctionConfirm'))) return;

    setSaving(true);
    try {
      const meta = {
        right_holder: form.right_holder,
        tin_number: form.tin_number,
        region: REGISTRY_REGION,
        zone: form.zone,
        city: REGISTRY_CITY,
        sub_city: form.sub_city,
        woreda: form.woreda,
        kebele: form.kebele,
        street_name: form.street_name,
        street_number: form.street_number,
        house_number: form.house_number,
        po_box: form.po_box
      };

      const payload = {
        parcel_id: txn.parcel_id,
        transaction_id: txn.id,
        court_name: form.court_name,
        case_number: form.letter_number,
        injunction_date: form.begin_life_span || new Date().toISOString().split('T')[0],
        issued_by: form.court_name,
        description: JSON.stringify(meta)
      };

      if (isEditing) {
        await API.put(`/injunctions/${initialInjunction.id}`, payload);
        toast.success(`✅ ${t('workflow.courtInjunctionUpdated')}`);
      } else {
        await API.post('/injunctions', payload);
        toast.success(`✅ ${t('workflow.courtInjunctionRegistered')}`);
      }
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedSaveCourtInjunction'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <div className="border border-blue-400 bg-blue-50/80 px-3 py-1 rounded">
            <h3 className="font-bold text-xs text-blue-950">{t('workflow.addCourtInjunctionInformation')}</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 text-xs space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Left Column: Court Injunction Information */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.courtInjunctionInformation')}</h4>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.rightHolder')}</label>
                <input type="text" className="w-full p-2 border border-slate-300 rounded bg-slate-100 font-medium" value={form.right_holder} onChange={e => setForm({...form, right_holder: e.target.value})} />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.beginLifeSpan')}*</label>
                <input type="date" className="w-full p-2 border border-slate-300 rounded" value={form.begin_life_span} onChange={e => setForm({...form, begin_life_span: e.target.value})} required />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.courtName')}*</label>
                <input type="text" placeholder={t('workflow.courtNameExample')} className="w-full p-2 border border-slate-300 rounded font-bold" value={form.court_name} onChange={e => setForm({...form, court_name: e.target.value})} required />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.letterNumber')}*</label>
                <input type="text" placeholder={t('workflow.courtLetterNumberPlaceholder')} className="w-full p-2 border border-slate-300 rounded font-mono" value={form.letter_number} onChange={e => setForm({...form, letter_number: e.target.value})} required />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.tinNumber')}</label>
                <input type="text" className="w-full p-2 border border-slate-300 rounded font-mono" value={form.tin_number} onChange={e => setForm({...form, tin_number: e.target.value})} />
              </div>
            </div>

            {/* Right Column: Court Address */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.courtAddress')}</h4>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="font-semibold text-slate-700 block mb-1">{t('workflow.region')}</span>
                  <p className="w-full p-2 border border-slate-300 rounded bg-slate-100">{REGISTRY_REGION}</p>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.zone')}*</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.zone} onChange={e => setForm({...form, zone: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="font-semibold text-slate-700 block mb-1">{t('workflow.city')}</span>
                  <p className="w-full p-2 border border-slate-300 rounded bg-slate-100">{REGISTRY_CITY}</p>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.subCity')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.sub_city} onChange={e => setForm({...form, sub_city: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.woreda')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.woreda} onChange={e => setForm({...form, woreda: e.target.value})} />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">{t('workflow.kebele')}</label>
                  <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.kebele} onChange={e => setForm({...form, kebele: e.target.value})} />
                </div>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.streetName')}</label>
                <input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.street_name} onChange={e => setForm({...form, street_name: e.target.value})} />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.streetNumber')}</label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.street_number} onChange={e => setForm({...form, street_number: e.target.value})} /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.houseNumber')}</label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.house_number} onChange={e => setForm({...form, house_number: e.target.value})} /></div>
                <div><label className="font-semibold text-slate-700 block mb-1">{t('workflow.poBox')}</label><input type="text" className="w-full p-2 border border-slate-300 rounded" value={form.po_box} onChange={e => setForm({...form, po_box: e.target.value})} /></div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 rounded font-bold">{t('workflow.cancel')}</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold flex items-center gap-1.5 shadow-sm">
              <Save className="w-4 h-4" /> {saving ? t('workflow.saving') : t('workflow.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 6. COURT INJUNCTION RELEASE MODAL: Matching Screenshot 2 (Cancel/Release)
// ═════════════════════════════════════════════════════════════════════════════
function CourtInjunctionReleaseModal({ injunction, onClose, onSaved, t }) {
  let meta = {};
  if (injunction.description) {
    try { if (injunction.description.startsWith('{')) meta = JSON.parse(injunction.description); } catch(e){}
  }

  const [releaseLetterNo, setReleaseLetterNo] = useState('');
  const [releaseDate, setReleaseDate] = useState(new Date().toISOString().split('T')[0]);
  const [saving, setSaving] = useState(false);

  const handleRelease = async (e) => {
    e.preventDefault();
    if (!releaseLetterNo) {
      toast.error(t('workflow.releaseInjunctionLetterRequired'));
      return;
    }
    if (!window.confirm(t('workflow.releaseInjunctionConfirm'))) return;

    setSaving(true);
    try {
      await API.post(`/injunctions/${injunction.id}/cancel`, {
        cancellation_reference: `Release Letter: ${releaseLetterNo} (Date: ${releaseDate})`
      });
      toast.success(`✅ ${t('workflow.courtInjunctionReleased')}`);
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedCancelInjunction'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <div className="border border-blue-400 bg-blue-50/80 px-3 py-1 rounded">
            <h3 className="font-bold text-xs text-blue-950">{t('workflow.courtInjunctionCancellation')}</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleRelease} className="p-6 text-xs space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Left Column matching Screenshot 2 */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.courtInjunctionInformation')}</h4>
              <div>
                <span className="font-semibold text-slate-600 block">{t('workflow.rightHolder')}</span>
                <span className="font-bold text-slate-800">{meta.right_holder || 'Solomon G/Medhen OldPossession'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600 block">{t('workflow.courtName')}*</span>
                <span className="font-bold text-slate-800">{injunction.court_name}</span>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.releaseLetterNo')}*</label>
                <input type="text" placeholder={t('workflow.courtReleaseLetterPlaceholder')} value={releaseLetterNo} onChange={e => setReleaseLetterNo(e.target.value)} className="w-full p-2 border border-slate-300 rounded font-mono" required />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.releaseDate')}*</label>
                <input type="date" value={releaseDate} onChange={e => setReleaseDate(e.target.value)} className="w-full p-2 border border-slate-300 rounded" required />
              </div>
            </div>

            {/* Right Column: Court Address info matching Screenshot 2 */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.addressInformation')}</h4>
              <div className="grid grid-cols-2 gap-2 text-slate-700">
                <div><span className="text-slate-500 block">{t('workflow.region')}</span> {REGISTRY_REGION}</div>
                <div><span className="text-slate-500 block">{t('workflow.zone')}</span> {meta.zone || 'South Wollo'}</div>
                <div><span className="text-slate-500 block">{t('workflow.city')}</span> {REGISTRY_CITY}</div>
                <div><span className="text-slate-500 block">{t('workflow.subCity')}</span> {meta.sub_city || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.woreda')}</span> {meta.woreda || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.kebele')}</span> {meta.kebele || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.streetName')}</span> {meta.street_name || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.houseNumber')}</span> {meta.house_number || '—'}</div>
                <div><span className="text-slate-500 block">{t('workflow.poBox')}</span> {meta.po_box || '—'}</div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 rounded font-bold">{t('workflow.cancel')}</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold flex items-center gap-1">
              <Check className="w-4 h-4" /> {saving ? t('workflow.releasing') : t('workflow.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 7. GENERAL RESTRICTION MODAL: Matching Screenshot 3 (Add General Restriction)
// ═════════════════════════════════════════════════════════════════════════════
function GeneralRestrictionModalMatching({ txn, initialRestriction, onClose, onSaved, t }) {
  const isEditing = Boolean(initialRestriction && initialRestriction.id);
  const defaultHolder = txn.applicant_name ? `${txn.applicant_name} Lease` : 'Tsilahun Kebede Lease';

  const [form, setForm] = useState({
    right_holder: defaultHolder,
    restriction_type: initialRestriction?.restriction_type || 'Building Restriction',
    begin_life_span: initialRestriction?.imposed_date ? new Date(initialRestriction.imposed_date).toISOString().split('T')[0] : '',
    end_life_span: '',
    description: initialRestriction?.description || ''
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.description) {
      toast.error(t('workflow.restrictionDescriptionRequired'));
      return;
    }
    if (!window.confirm(t('workflow.saveRestrictionConfirm'))) return;

    setSaving(true);
    try {
      const payload = {
        parcel_id: txn.parcel_id,
        transaction_id: txn.id,
        restriction_type: form.restriction_type,
        description: form.description,
        imposed_by: form.right_holder,
        imposed_date: form.begin_life_span || new Date().toISOString().split('T')[0]
      };

      if (isEditing) {
        await API.put(`/restrictions/${initialRestriction.id}`, payload);
        toast.success(`✅ ${t('workflow.restrictionModified')}`);
      } else {
        await API.post('/restrictions', payload);
        toast.success(`✅ ${t('workflow.restrictionRegistered')}`);
      }
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedSaveRestriction'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <div className="border border-blue-400 bg-blue-50/80 px-3 py-1 rounded">
            <h3 className="font-bold text-xs text-blue-950">{t('workflow.addGeneralRestriction')}</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 text-xs space-y-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <h4 className="text-[11px] font-bold text-slate-800">{t('workflow.restrictionInformation')}</h4>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">{t('workflow.rightHolder')}</label>
              <input type="text" className="w-full p-2 border border-slate-300 rounded bg-slate-100 font-medium" value={form.right_holder} onChange={e => setForm({...form, right_holder: e.target.value})} />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">{t('workflow.restrictionType')}*</label>
              <select className="w-full p-2 border border-slate-300 rounded bg-white font-medium" value={form.restriction_type} onChange={e => setForm({...form, restriction_type: e.target.value})}>
                {RESTRICTION_TYPES.map(type => <option key={type} value={type}>{t(`workflow.restrictionTypes.${type}`)}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.beginLifeSpan')}*</label>
                <input type="date" className="w-full p-2 border border-slate-300 rounded" value={form.begin_life_span} onChange={e => setForm({...form, begin_life_span: e.target.value})} required />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">{t('workflow.endLifeSpan')}*</label>
                <input type="date" className="w-full p-2 border border-slate-300 rounded" value={form.end_life_span} onChange={e => setForm({...form, end_life_span: e.target.value})} />
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">{t('workflow.description')}*</label>
              <textarea rows={3} placeholder={t('workflow.restrictionDescriptionPlaceholder')} className="w-full p-2 border border-rose-300 rounded focus:border-blue-500" value={form.description} onChange={e => setForm({...form, description: e.target.value})} required />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setForm({...form, description: '', begin_life_span: '', end_life_span: ''})} className="px-4 py-2 bg-slate-100 rounded font-bold">{t('workflow.reset')}</button>
            <button type="submit" disabled={saving} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold flex items-center gap-1">
              <Save className="w-4 h-4" /> {saving ? t('workflow.saving') : t('workflow.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 8. GENERAL RESTRICTION RELEASE MODAL
// ═════════════════════════════════════════════════════════════════════════════
function GeneralRestrictionReleaseModal({ restriction, onClose, onSaved, t }) {
  const [releaseRef, setReleaseRef] = useState('');
  const [saving, setSaving] = useState(false);

  const handleRelease = async (e) => {
    e.preventDefault();
    if (!window.confirm(t('workflow.releaseRestrictionConfirm'))) return;
    setSaving(true);
    try {
      await API.post(`/restrictions/${restriction.id}/cancel`, {
        cancellation_reference: releaseRef || 'Administrative Cancellation Decision'
      });
      toast.success(`✅ ${t('workflow.restrictionReleased')}`);
      onSaved();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedCancelRestriction'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between rounded-t-xl">
          <h3 className="font-bold text-xs text-slate-800">{t('workflow.cancelGeneralRestriction')}</h3>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <form onSubmit={handleRelease} className="p-5 text-xs space-y-3">
          <p className="text-slate-600">
            {t('workflow.restrictionConfirmCancellation', { restrictionType: t(`workflow.restrictionTypes.${restriction.restriction_type}`) })}
          </p>
          <div className="p-2.5 bg-slate-50 border rounded text-slate-700 italic">
            "{restriction.description}"
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">{t('workflow.cancellationReferenceLetter')}</label>
            <input type="text" placeholder={t('workflow.restrictionReleaseReferencePlaceholder')} className="w-full p-2 border border-slate-300 rounded font-mono" value={releaseRef} onChange={e => setReleaseRef(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 rounded font-bold">{t('workflow.cancel')}</button>
            <button type="submit" disabled={saving} className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold">
              {saving ? t('workflow.releasing') : t('workflow.confirmRelease')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 9. DIGITIZE / UPLOAD DOCUMENT MODAL (Registration Officer)
// ═════════════════════════════════════════════════════════════════════════════
function DigitizeDocumentModal({ txn, onClose, onSaved, t }) {
  const [category, setCategory] = useState('RRR');
  const [documentType, setDocumentType] = useState('Lease Contract Agreement (የሊዝ ውል)');
  const [customDocType, setCustomDocType] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [description, setDescription] = useState('');
  const [physicalLocation, setPhysicalLocation] = useState('');
  const [file, setFile] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Standard predefined document types categorized
  const CATEGORY_DOC_TYPES = {
    APPLICANT: [
      'Kebele Identification Card',
      'National ID / Fanus Card',
      'Passport / Travel Document',
      'Power of Attorney (ውክልና)',
      'Marriage Certificate (የጋብቻ ምስክር ወረቀት)',
      'Court Succession / Heir Decision',
      'Guardianship / Tutorship Court Letter',
      'Other'
    ],
    PARCEL: [
      'Cadastral Survey Plan (የይዞታ ፕላን)',
      'Boundary Demarcation Minutes (የወሰን ማካለል ቃለ ጉባኤ)',
      'Old Title Deed / ካርታ (የቀድሞ ይዞታ)',
      'Site Inspection & Verification Report',
      'Master Plan Zoning Compliance Extract',
      'Topographic / Spatial Map Sheet',
      'Other'
    ],
    RRR: [
      'Lease Contract Agreement (የሊዝ ውል)',
      'Property Sale / Transfer Agreement (የሽያጭ ውል)',
      'Court Injunction Decree (የፍርድ ቤት እግድ ደብዳቤ)',
      'Court Injunction Release Order (የእግድ ማንሻ ደብዳቤ)',
      'Bank Mortgage Agreement (የብድርና ሞርጌጅ ውል)',
      'Mortgage Release Confirmation Letter',
      'Tax Clearance Certificate (የግብር ክሊራንስ)',
      'Donation / Gift Agreement (የስጦታ ውል)',
      'Other'
    ]
  };

  // Sync default documentType when category changes
  const handleCategoryChange = (cat) => {
    setCategory(cat);
    const defaults = CATEGORY_DOC_TYPES[cat] || [];
    setDocumentType(defaults[0] || '');
    setCustomDocType('');
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      if (selectedFile.size > 10 * 1024 * 1024) {
        toast.error(t('workflow.fileSizeLimit'));
        return;
      }
      setFile(selectedFile);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.size > 10 * 1024 * 1024) {
        toast.error(t('workflow.fileSizeLimit'));
        return;
      }
      setFile(droppedFile);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const finalDocType = documentType === 'Other' ? customDocType.trim() : documentType;
    if (!finalDocType) {
      toast.error(t('workflow.specifyDocumentType'));
      return;
    }

    if (!file) {
      toast.error(t('workflow.selectDocumentToDigitize'));
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('application_id', txn.application_id || '');
      formData.append('transaction_id', txn.id || '');
      formData.append('category', category);
      formData.append('document_type', finalDocType);
      if (referenceNumber.trim()) {
        formData.append('reference_number', referenceNumber.trim());
      }
      const combinedNotes = [
        description.trim(),
        physicalLocation.trim() ? `[Physical Location: ${physicalLocation.trim()}]` : null
      ].filter(Boolean).join(' ');

      if (combinedNotes) {
        formData.append('description', combinedNotes);
      }
      formData.append('file', file);

      await API.post('/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      toast.success(`✅ ${t('workflow.documentDigitizedSuccess')}`);
      onSaved();
    } catch (err) {
      console.error('Digitize document error:', err);
      toast.error(err.response?.data?.message || t('workflow.failedDigitizeDocument'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-3 overflow-y-auto" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full my-6 overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-blue-700 to-indigo-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scan className="w-5 h-5 text-blue-200" />
            <div>
              <h3 className="font-bold text-sm">{t('workflow.digitizeUploadTitle')}</h3>
              <p className="text-[11px] text-blue-100">{t('workflow.attachScannedDocuments')}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 text-white/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 text-xs space-y-4">
          {/* Reference Meta Banner */}
          <div className="grid grid-cols-3 gap-3 p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-[11px]">
            <div>
              <span className="text-blue-900/70 block font-semibold">{t('workflow.transactionIdLabel')}</span>
              <span className="font-mono font-bold text-blue-950 truncate block">{txn.transaction_number}</span>
            </div>
            <div>
              <span className="text-blue-900/70 block font-semibold">{t('workflow.applicationNumberLabel')}</span>
              <span className="font-mono font-bold text-blue-950 truncate block">{txn.application_number || '—'}</span>
            </div>
            <div>
              <span className="text-blue-900/70 block font-semibold">{t('workflow.parcelUpidLabel')}</span>
              <span className="font-mono font-bold text-blue-950 truncate block">{txn.parcel_code || '—'}</span>
            </div>
          </div>

          {/* 1. Category Selection */}
          <div>
            <label className="font-bold text-slate-800 block mb-1.5">
              {t('workflow.stepDocumentCategory')} <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { id: 'RRR', label: t('workflow.rrrCategory'), desc: t('workflow.rrrCategoryDescription') },
                { id: 'PARCEL', label: t('workflow.parcelCategory'), desc: t('workflow.parcelCategoryDescription') },
                { id: 'APPLICANT', label: t('workflow.applicantCategory'), desc: t('workflow.applicantCategoryDescription') },
              ].map(cat => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => handleCategoryChange(cat.id)}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    category === cat.id
                      ? 'border-blue-600 bg-blue-50/80 ring-1 ring-blue-600'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className={`font-bold text-[11px] ${category === cat.id ? 'text-blue-900' : 'text-slate-800'}`}>
                    {cat.label}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">{cat.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Document Type */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-800 block mb-1">
                {t('workflow.stepDocumentType')} <span className="text-rose-500">*</span>
              </label>
              <select
                value={documentType}
                onChange={e => setDocumentType(e.target.value)}
                className="w-full p-2 border border-slate-300 rounded text-xs bg-white focus:ring-2 focus:ring-blue-500"
                required
              >
                {(CATEGORY_DOC_TYPES[category] || []).map(dt => (
                  <option key={dt} value={dt}>{t(`workflow.digitizedDocumentTypes.${dt}`) === `workflow.digitizedDocumentTypes.${dt}` ? dt : t(`workflow.digitizedDocumentTypes.${dt}`)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                {t('workflow.documentReferenceOptional')}
              </label>
              <input
                type="text"
                placeholder={t('workflow.documentReferencePlaceholder')}
                value={referenceNumber}
                onChange={e => setReferenceNumber(e.target.value)}
                className="w-full p-2 border border-slate-300 rounded text-xs font-mono"
              />
            </div>
          </div>

          {documentType === 'Other' && (
            <div>
              <label className="font-bold text-slate-800 block mb-1">{t('workflow.specifyCustomDocumentType')} <span className="text-rose-500">*</span></label>
              <input
                type="text"
                placeholder={t('workflow.customDocumentTitlePlaceholder')}
                value={customDocType}
                onChange={e => setCustomDocType(e.target.value)}
                className="w-full p-2 border border-slate-300 rounded text-xs"
                required
              />
            </div>
          )}

          {/* 3. Physical Storage & Notes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                {t('workflow.physicalStorageLocation')}
              </label>
              <input
                type="text"
                placeholder={t('workflow.archiveLocationPlaceholder')}
                value={physicalLocation}
                onChange={e => setPhysicalLocation(e.target.value)}
                className="w-full p-2 border border-slate-300 rounded text-xs"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                {t('workflow.digitizationNotes')}
              </label>
              <input
                type="text"
                placeholder={t('workflow.documentNotesPlaceholder')}
                value={description}
                onChange={e => setDescription(e.target.value)}
                className="w-full p-2 border border-slate-300 rounded text-xs"
              />
            </div>
          </div>

          {/* 4. Drag & Drop File Upload / Scanner Area */}
          <div>
            <label className="font-bold text-slate-800 block mb-1.5">
              {t('workflow.stepScannedFileUpload')} <span className="text-rose-500">*</span>
            </label>
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-5 text-center transition-all ${
                isDragOver
                  ? 'border-blue-500 bg-blue-50'
                  : file
                    ? 'border-emerald-400 bg-emerald-50/50'
                    : 'border-slate-300 hover:border-blue-400 bg-slate-50/60'
              }`}
            >
              {file ? (
                <div className="flex items-center justify-between p-2 bg-white rounded-lg border border-emerald-200">
                  <div className="flex items-center gap-3 truncate text-left">
                    <div className="p-2 bg-emerald-100 rounded-lg text-emerald-700">
                      <FileCheck className="w-5 h-5" />
                    </div>
                    <div className="truncate">
                      <p className="font-bold text-slate-800 text-xs truncate">{file.name}</p>
                      <p className="text-[10px] text-slate-500 font-mono">
                        {(file.size / 1024).toFixed(1)} KB • {file.type || 'file'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFile(null)}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                    title={t('workflow.removeFile')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="mx-auto w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-700">{t('workflow.clickToBrowse')}</span> {t('workflow.dragAndDrop')}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    {t('workflow.fileTypeSupport')} • {t('workflow.highResolutionScanRecommended')}
                  </p>
                  <label className="inline-block mt-1 px-4 py-1.5 bg-white border border-slate-300 rounded text-slate-700 font-semibold cursor-pointer hover:bg-slate-100 shadow-sm text-xs">
                    {t('workflow.browseFile')}
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,application/pdf,image/*"
                      onChange={handleFileChange}
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-bold"
            >
              {t('workflow.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || !file}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <Scan className="w-3.5 h-3.5" />
              {submitting ? t('workflow.digitizingUploading') : t('workflow.digitizeSaveDocument')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


// ═════════════════════════════════════════════════════════════════════════════
// 10. PREVIEW DOCUMENT MODAL
// ═════════════════════════════════════════════════════════════════════════════
function PreviewDocumentModal({ doc, onClose, t }) {
  const token = localStorage.getItem('crprs_token') || '';
  const previewUrl = `/api/documents/${doc.id}/preview?token=${token}`;
  const downloadUrl = `/api/documents/${doc.id}/download?token=${token}`;
  const isImage = (doc.mime_type || doc.mimeType || '').startsWith('image/');

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full h-[90vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Top Bar */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2 truncate">
            <FileText className="w-4 h-4 text-blue-700 shrink-0" />
            <div className="truncate">
              <h3 className="font-bold text-xs text-slate-800 truncate">
                {doc.document_type || doc.documentType || t('workflow.document')} — {doc.file_name || doc.fileName}
              </h3>
              <p className="text-[10px] text-slate-500 font-mono">{t('workflow.referenceShort')} {doc.reference_number || doc.referenceNumber || '—'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-xs flex items-center gap-1 shadow-sm"
            >
              <Download className="w-3.5 h-3.5" /> {t('workflow.download')}
            </a>
            <button
              onClick={() => window.open(previewUrl, '_blank')}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold text-xs flex items-center gap-1 shadow-sm"
            >
              <ExternalLink className="w-3.5 h-3.5" /> {t('workflow.openNewTab')}
            </button>
            <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 bg-slate-900/10 flex items-center justify-center overflow-auto p-4">
          {isImage ? (
            <img
              src={`/api/documents/${doc.id}/view?token=${token}`}
              alt={doc.file_name || doc.fileName}
              className="max-h-full max-w-full object-contain rounded shadow"
            />
          ) : (
            <iframe
              src={previewUrl}
              title={doc.file_name || doc.fileName}
              className="w-full h-full border-0 rounded bg-white shadow"
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-[11px] text-slate-600">
          <div>
            {t('workflow.category')}: <strong className="text-slate-800">{doc.category ? t(`workflow.documentCategories.${doc.category}`) : '—'}</strong> • {t('workflow.sourceUploader')}: <strong className="text-slate-800">{doc.uploader_name || doc.uploader_role || t('workflow.frontDeskIntake')}</strong>
          </div>
          <button onClick={onClose} className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 font-bold rounded text-xs text-slate-700">
            {t('workflow.close')}
          </button>
        </div>
      </div>
    </div>
  );
}