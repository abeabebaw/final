import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../../api/client';
import { 
  Map, FileText, CheckCircle, Clock, RotateCw, RotateCcw, FlipHorizontal, FlipVertical,
  ZoomIn, ZoomOut, Crop, Trash2, Save, Scan, HardDrive, Search, UserCheck, Archive, FolderCheck,
  Upload, Eye, ArrowRightLeft, Filter, RefreshCw, X, Download
} from 'lucide-react';
import toast from 'react-hot-toast';

const getRequiredDocumentTypes = (application) => {
  const types = application?.required_document_types || application?.requiredDocumentTypes;
  return Array.isArray(types) ? types.filter(type => typeof type === 'string' && type.trim()) : [];
};

const normalizeDoc = (doc) => {
  if (!doc) return doc;
  const app = doc.application || {};
  const parcel = app.parcel || {};
  const checkedOutUser = doc.checkedOutUser || doc.checked_out_user || null;
  const checkoutMeta = doc.checkoutMeta || doc.checkout_meta || null;
  return {
    ...doc,
    referenceNumber: doc.referenceNumber || doc.reference_number || '',
    documentType: doc.documentType || doc.document_type || doc.docType || '',
    fileName: doc.fileName || doc.file_name || '',
    physicalStorageLocation: doc.physicalStorageLocation ?? doc.physical_storage_location ?? null,
    archived: Boolean(doc.archived),
    archivedAt: doc.archivedAt || doc.archived_at || null,
    checkedOutBy: doc.checkedOutBy || doc.checked_out_by || null,
    checkedOutAt: doc.checkedOutAt || doc.checked_out_at || null,
    checkedOutUser: checkedOutUser
      ? {
          id: checkedOutUser.id,
          fullName: checkedOutUser.fullName || checkedOutUser.full_name || '',
          username: checkedOutUser.username || '',
          role: checkedOutUser.role || '',
        }
      : null,
    checkoutMeta: checkoutMeta
      ? {
          borrowerName: checkoutMeta.borrowerName || checkoutMeta.borrower_name || '',
          purpose: checkoutMeta.purpose || '',
          expectedReturnDate: checkoutMeta.expectedReturnDate || checkoutMeta.expected_return_date || '',
          checkedOutByName: checkoutMeta.checkedOutByName || checkoutMeta.checked_out_by_name || '',
        }
      : null,
    applicationNumber: app.applicationNumber || app.application_number || '',
    applicantName: app.applicantName || app.applicant_name || '',
    parcelCode: parcel.parcelCode || parcel.parcel_code || '',
    createdAt: doc.createdAt || doc.created_at || null,
  };
};

const formatArchiveLocationPreview = (loc) => {
  const parts = [];
  if (loc.region?.trim()) parts.push(`REG-${loc.region.trim()}`);
  if (loc.city?.trim()) parts.push(`CITY-${loc.city.trim()}`);
  if (loc.wereda?.trim()) parts.push(`WER-${loc.wereda.trim()}`);
  if (loc.block?.trim()) parts.push(`BLK-${loc.block.trim()}`);
  if (loc.section?.trim()) parts.push(`SEC-${loc.section.trim()}`);
  if (loc.shelfNumber?.trim()) parts.push(`SH-${loc.shelfNumber.trim()}`);
  if (loc.cellNumber?.trim()) parts.push(`CELL-${loc.cellNumber.trim()}`);
  return parts.join('/') || 'ARCHIVE';
};

export default function DOPanel() {
  const [activeTab, setActiveTab] = useState('queue'); // queue, scanner, archive, checkouts
  const [applications, setApplications] = useState([]);
  const [selectedApp, setSelectedApp] = useState(null);
  
  // Scanning studio state
  const [selectedDocCategory, setSelectedDocCategory] = useState('APPLICANT');
  const [docType, setDocType] = useState('Kebele ID');
  const [refNumber, setRefNumber] = useState('');
  const [description, setDescription] = useState('');
  const [rotationAngle, setRotationAngle] = useState(0);
  const [isFlippedH, setIsFlippedH] = useState(false);
  const [isFlippedV, setIsFlippedV] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [scannedImage, setScannedImage] = useState('https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=800&q=80');
  const [uploadedFile, setUploadedFile] = useState(null);

  // Saved documents list for target app
  const [savedDocs, setSavedDocs] = useState([]);

  // Right-click context menu for attached documents
  const [docContextMenu, setDocContextMenu] = useState(null); // { x, y, doc }

  const handleDocContextMenu = (e, doc) => {
    e.preventDefault();
    setDocContextMenu({ x: e.clientX, y: e.clientY, doc });
  };

  const handleDocContextMenuAction = (action, doc) => {
    if (action === 'VIEW') {
      openDocumentView(doc.id);
    }
    setDocContextMenu(null);
  };

  useEffect(() => {
    const handleClick = () => setDocContextMenu(null);
    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, []);

  // Archive physical location state
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveFilter, setArchiveFilter] = useState('ALL'); // ALL, UNARCHIVED, ARCHIVED
  const [archiveDocs, setArchiveDocs] = useState([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [selectedArchiveIds, setSelectedArchiveIds] = useState([]);
  const [archiveLocation, setArchiveLocation] = useState({
    region: 'Amhara',
    city: 'Kombolcha',
    wereda: '01',
    block: '05',
    section: '002',
    shelfNumber: 'ETH-DES-234',
    cellNumber: '334'
  });

  // Check-out / Check-in Tracking List (Physical Folder Management)
  const [checkouts, setCheckouts] = useState([]);
  const [searchDocQuery, setSearchDocQuery] = useState('');
  const [checkoutFilter, setCheckoutFilter] = useState('ALL'); // ALL, AVAILABLE, CHECKED_OUT
  const [searchResults, setSearchResults] = useState([]);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [officers, setOfficers] = useState([]);
  const [checkoutHistory, setCheckoutHistory] = useState([]);
  const [checkoutForm, setCheckoutForm] = useState({
    borrower_user_id: '',
    borrower_name: '',
    purpose: '',
    expected_return_date: '',
  });

  const fileInputRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    loadApplications();
    loadCheckouts();
  }, []);

  useEffect(() => {
    if (activeTab === 'archive') {
      searchDocumentsForArchive(null, archiveFilter);
    } else if (activeTab === 'checkouts') {
      loadCheckouts();
      searchDocumentsForCheckout(null, checkoutFilter);
      loadOfficers();
      loadCheckoutHistory();
    }
  }, [activeTab]);

  useEffect(() => {
    if (selectedApp) {
      setSavedDocs([]);
      loadDocumentsForApp(selectedApp.id);
      const requiredDocumentTypes = getRequiredDocumentTypes(selectedApp);
      if (requiredDocumentTypes.length > 0) {
        setDocType(requiredDocumentTypes[0]);
      } else {
        setDocType('Kebele ID');
      }
    }
  }, [selectedApp]);

  const loadApplications = async () => {
    try {
      const { data } = await API.get('/applications');
      let allApps = Array.isArray(data) ? data : (data.data || []);
      const filtered = allApps.filter(app => ['SUBMITTED', 'READY_FOR_FILE_ATTACHMENT', 'FILE_ATTACHMENT_FINISHED', 'IN_PROGRESS'].includes(app.status));
      setApplications(filtered);
      if (filtered.length > 0 && !selectedApp) {
        setSelectedApp(filtered[0]);
      }
    } catch (err) {
      console.error('Error loading applications:', err);
    }
  };

  const loadDocumentsForApp = async (appId) => {
    try {
      const { data } = await API.get(`/documents/application/${appId}`);
      setSavedDocs(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error loading documents for application:', err);
    }
  };

  const loadCheckouts = async () => {
    try {
      const { data } = await API.get('/documents/search?checked_out=true');
      setCheckouts(Array.isArray(data) ? data.map(normalizeDoc) : []);
    } catch (err) {
      console.error('Error loading checked-out documents:', err);
    }
  };

  const loadOfficers = async () => {
    try {
      const { data } = await API.get('/documents/officers');
      setOfficers(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error loading officers:', err);
    }
  };

  const loadCheckoutHistory = async () => {
    try {
      const { data } = await API.get('/documents/checkout-history');
      setCheckoutHistory(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error loading checkout history:', err);
    }
  };

  const searchDocumentsForArchive = async (e, filterOverride) => {
    if (e) e.preventDefault();
    const activeFilter = filterOverride ?? archiveFilter;
    try {
      setArchiveLoading(true);
      const params = new URLSearchParams();
      if (archiveSearch.trim()) params.set('q', archiveSearch.trim());
      if (activeFilter === 'ARCHIVED') params.set('archived', 'true');
      if (activeFilter === 'UNARCHIVED') params.set('archived', 'false');
      const queryStr = params.toString();
      const { data } = await API.get(`/documents/search${queryStr ? `?${queryStr}` : ''}`);
      const list = Array.isArray(data) ? data.map(normalizeDoc) : [];
      setArchiveDocs(list);
      setSelectedArchiveIds(prev => prev.filter(id => list.some(d => d.id === id)));
    } catch (err) {
      console.error('Error searching documents for archive:', err);
      toast.error('Failed to load archive documents');
    } finally {
      setArchiveLoading(false);
    }
  };

  const searchDocumentsForCheckout = async (e, filterOverride) => {
    if (e) e.preventDefault();
    const activeFilter = filterOverride ?? checkoutFilter;
    try {
      setCheckoutLoading(true);
      const params = new URLSearchParams();
      if (searchDocQuery.trim()) params.set('q', searchDocQuery.trim());
      if (activeFilter === 'AVAILABLE') params.set('checked_out', 'false');
      if (activeFilter === 'CHECKED_OUT') params.set('checked_out', 'true');
      const queryStr = params.toString();
      const { data } = await API.get(`/documents/search${queryStr ? `?${queryStr}` : ''}`);
      setSearchResults(Array.isArray(data) ? data.map(normalizeDoc) : []);
    } catch (err) {
      console.error('Error searching documents for checkout:', err);
      toast.error('Failed to search documents');
    } finally {
      setCheckoutLoading(false);
    }
  };

  const isPdfPreview = uploadedFile?.type === 'application/pdf' || uploadedFile?.name?.toLowerCase().endsWith('.pdf');

  const simulateScan = () => {
    toast.success('Scanner connected: Capturing document pages via TWAIN interface...');
    setScannedImage('https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=800&q=80');
    setRotationAngle(0);
    setIsFlippedH(false);
    setIsFlippedV(false);
    setUploadedFile(null); // Will generate a JPEG blob on save
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setUploadedFile(file);
      const imageUrl = URL.createObjectURL(file);
      setScannedImage(imageUrl);
      toast.success(`Loaded document file: ${file.name}`);
    }
  };

  const handleSaveScannedDocument = async () => {
    if (!selectedApp) {
      toast.error('Select an application from the queue first!');
      return;
    }

    let fileToUpload = uploadedFile;
    if (!fileToUpload) {
      // Create a canvas image blob from the scanned preview
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 400;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 600, 400);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`CRPRS Cadastre & Real Property Registration System`, 30, 50);
      ctx.font = '14px sans-serif';
      ctx.fillText(`Document Category: ${selectedDocCategory}`, 30, 90);
      ctx.fillText(`Document Type: ${docType}`, 30, 120);
      ctx.fillText(`Application: ${selectedApp.application_number || selectedApp.applicationNumber}`, 30, 150);
      ctx.fillText(`Applicant: ${selectedApp.applicant_name || selectedApp.applicantName}`, 30, 180);
      ctx.fillText(`Scanned At: ${new Date().toISOString()}`, 30, 210);
      if (description) {
        ctx.fillText(`Remarks: ${description}`, 30, 240);
      }
      
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
      fileToUpload = new File([blob], `${docType.toLowerCase().replace(/[^a-z0-9]/g, '_')}_scan.jpg`, { type: 'image/jpeg' });
    }

    const formData = new FormData();
    formData.append('file', fileToUpload);
    formData.append('application_id', selectedApp.id);
    formData.append('category', selectedDocCategory === 'LANDHOLDING' ? 'PARCEL' : selectedDocCategory);
    formData.append('document_type', docType);
    if (refNumber.trim()) {
      formData.append('reference_number', refNumber.trim());
    }
    if (description.trim()) {
      formData.append('description', description.trim());
    }

    try {
      const { data } = await API.post('/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success(`Document uploaded successfully: ${data.referenceNumber || 'OK'}`);
      setRefNumber('');
      setDescription('');
      setUploadedFile(null);
      await loadDocumentsForApp(selectedApp.id);
    } catch (err) {
      console.error('Upload document error:', err);
      toast.error(err.response?.data?.message || 'Failed to upload document');
    }
  };

  const handleDeleteDocument = async (docId) => {
    if (!window.confirm('Are you sure you want to delete this document?')) return;
    try {
      await API.delete(`/documents/${docId}`);
      toast.success('Document deleted successfully');
      if (selectedApp) {
        await loadDocumentsForApp(selectedApp.id);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete document');
    }
  };

  const handleFinishAttachment = async (appId) => {
    try {
      await API.post(`/applications/${appId}/transition`, { status: 'FILE_ATTACHMENT_FINISHED' });
      toast.success('Attachment process finished! Status set to FILE_ATTACHMENT_FINISHED');
      loadApplications();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update status');
      loadApplications();
    }
  };

  const buildArchivePayload = () => ({
    region: archiveLocation.region,
    city: archiveLocation.city,
    wereda: archiveLocation.wereda,
    block: archiveLocation.block,
    section: archiveLocation.section,
    shelf: archiveLocation.shelfNumber,
    cell: archiveLocation.cellNumber
  });

  const handleArchiveDocument = async (docId) => {
    try {
      await API.post(`/documents/${docId}/archive`, buildArchivePayload());
      toast.success('Physical storage location updated for document');
      if (selectedApp) loadDocumentsForApp(selectedApp.id);
      if (activeTab === 'archive') searchDocumentsForArchive();
      loadCheckouts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to archive document');
    }
  };

  const handleBatchArchive = async () => {
    if (selectedArchiveIds.length === 0) return;
    try {
      const payload = buildArchivePayload();
      await Promise.all(selectedArchiveIds.map(id => API.post(`/documents/${id}/archive`, payload)));
      toast.success(`Updated archive location for ${selectedArchiveIds.length} document(s)`);
      setSelectedArchiveIds([]);
      if (selectedApp) loadDocumentsForApp(selectedApp.id);
      searchDocumentsForArchive();
      loadCheckouts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to archive selected documents');
    }
  };

  const handleUnarchiveDocument = async (docId) => {
    if (!window.confirm('Clear physical archive location for this document?')) return;
    try {
      await API.post(`/documents/${docId}/unarchive`);
      toast.success('Physical archive assignment cleared');
      if (selectedApp) loadDocumentsForApp(selectedApp.id);
      searchDocumentsForArchive();
      loadCheckouts();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to clear archive location');
    }
  };

  const toggleArchiveSelect = (docId) => {
    setSelectedArchiveIds(prev =>
      prev.includes(docId) ? prev.filter(id => id !== docId) : [...prev, docId]
    );
  };

  const toggleSelectAllArchive = () => {
    if (selectedArchiveIds.length === archiveDocs.length && archiveDocs.length > 0) {
      setSelectedArchiveIds([]);
    } else {
      setSelectedArchiveIds(archiveDocs.map(d => d.id));
    }
  };

  const handleCheckoutDoc = async (docId) => {
    try {
      const payload = {
        ...(checkoutForm.borrower_user_id && { borrower_user_id: checkoutForm.borrower_user_id }),
        ...(checkoutForm.borrower_name.trim() && { borrower_name: checkoutForm.borrower_name.trim() }),
        ...(checkoutForm.purpose.trim() && { purpose: checkoutForm.purpose.trim() }),
        ...(checkoutForm.expected_return_date && { expected_return_date: checkoutForm.expected_return_date }),
      };
      await API.post(`/documents/${docId}/checkout`, payload);
      toast.success('Document folder checked out successfully');
      setCheckoutForm(prev => ({ ...prev, borrower_name: '', purpose: '', expected_return_date: '' }));
      await Promise.all([
        loadCheckouts(),
        searchDocumentsForCheckout(),
        loadCheckoutHistory(),
        selectedApp ? loadDocumentsForApp(selectedApp.id) : Promise.resolve(),
      ]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to check out document');
    }
  };

  const handleReturnFolder = async (docId) => {
    const notes = window.prompt('Optional return condition / remarks (leave blank if none):');
    if (notes === null) return;
    try {
      await API.post(`/documents/${docId}/checkin`, { notes: notes.trim() || undefined });
      toast.success('Folder returned and checked in successfully');
      await Promise.all([
        loadCheckouts(),
        searchDocumentsForCheckout(),
        loadCheckoutHistory(),
        selectedApp ? loadDocumentsForApp(selectedApp.id) : Promise.resolve(),
      ]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to return folder');
    }
  };

  const openDocumentView = (docId) => {
    const token = localStorage.getItem('crprs_token');
    window.open(`/api/documents/${docId}/preview?token=${token}`, '_blank');
  };

  const downloadDocument = (docId) => {
    const token = localStorage.getItem('crprs_token');
    window.open(`/api/documents/${docId}/download?token=${token}`, '_blank');
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-white p-5 rounded-xl border border-slate-200 shadow-sm gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Scan className="w-6 h-6 text-blue-600" /> Document Management System (DMS) & Archiving Studio
          </h2>
          <p className="text-xs text-slate-500 font-medium">Scanning, Document Enhancement, Physical Folder Indexing & Archival Control</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <button onClick={() => setActiveTab('queue')} className={`px-4 py-2 font-bold rounded-lg transition ${activeTab==='queue'?'bg-blue-900 text-white shadow':'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
            Applications Queue ({applications.length})
          </button>
          <button onClick={() => setActiveTab('scanner')} className={`px-4 py-2 font-bold rounded-lg transition ${activeTab==='scanner'?'bg-blue-900 text-white shadow':'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
            Scanning Studio
          </button>
          <button onClick={() => setActiveTab('archive')} className={`px-4 py-2 font-bold rounded-lg transition ${activeTab==='archive'?'bg-blue-900 text-white shadow':'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
            Physical Archive Storage
          </button>
          <button onClick={() => setActiveTab('checkouts')} className={`px-4 py-2 font-bold rounded-lg transition ${activeTab==='checkouts'?'bg-blue-900 text-white shadow':'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
            Folder Check-out Tracker ({checkouts.length})
          </button>
        </div>
      </div>

      {/* TAB 1: Queue */}
      {activeTab === 'queue' && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" /> Pending Digitization & Document Attachment Queue
            </h3>
            <button onClick={loadApplications} className="p-1.5 text-slate-500 hover:text-slate-700 rounded hover:bg-slate-100" title="Refresh">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                  <th className="p-3">App #</th>
                  <th className="p-3">Application Type</th>
                  <th className="p-3">Parcel UPI</th>
                  <th className="p-3">Applicant Name</th>
                  <th className="p-3">FDO Required Documents</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {applications.length === 0 ? (
                  <tr><td colSpan="7" className="p-6 text-center text-slate-400">No applications waiting for file attachment.</td></tr>
                ) : (
                  applications.map(app => (
                    <tr key={app.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="p-3 font-bold text-blue-900">{app.application_number || app.applicationNumber}</td>
                      <td className="p-3">{(app.application_type || app.applicationType)?.replace(/_/g, ' ')}</td>
                      <td className="p-3 font-mono text-xs">{app.parcel?.parcel_code || app.parcel?.parcelCode || 'N/A'}</td>
                      <td className="p-3 font-medium text-slate-800">{app.applicant_name || app.applicantName}</td>
                      <td className="p-3">
                        {getRequiredDocumentTypes(app).length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {getRequiredDocumentTypes(app).map(type => (
                              <span key={type} className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                {type}
                              </span>
                            ))}
                          </div>
                        ) : <span className="text-slate-400">Not specified</span>}
                      </td>
                      <td className="p-3"><span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded font-semibold">{app.status}</span></td>
                      <td className="p-3 text-right space-x-2">
                        <button onClick={() => { setSelectedApp(app); setActiveTab('scanner'); }} disabled={app.status === 'FILE_ATTACHMENT_FINISHED'} className={`px-3 py-1.5 ${app.status === 'FILE_ATTACHMENT_FINISHED' ? 'bg-slate-400 text-slate-600 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'} text-white font-bold rounded shadow-sm`}>
                          Attach Source Document
                        </button>
                        <button onClick={() => handleFinishAttachment(app.id)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded shadow-sm">
                          Finish Attachment
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Scanning Studio */}
      {activeTab === 'scanner' && (
        <div className="grid grid-cols-12 gap-6">
          {/* Left Controls */}
          <div className="col-span-12 lg:col-span-4 bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-900 border-b border-slate-200 pb-2 text-xs flex items-center gap-2">
              <Scan className="w-4 h-4 text-blue-600" /> Scanning Controls & Document Metadata
            </h3>
            
            {selectedApp ? (
              <div className="bg-blue-50 border border-blue-200 p-3 rounded text-xs text-blue-900 space-y-1">
                <div className="font-bold">Target App: {selectedApp.application_number || selectedApp.applicationNumber}</div>
                <div>Applicant: {selectedApp.applicant_name || selectedApp.applicantName}</div>
                <div className="text-slate-500 font-mono text-[11px]">Parcel: {selectedApp.parcel?.parcel_code || selectedApp.parcel?.parcelCode || 'N/A'}</div>
                <div className="border-t border-blue-200 pt-2 mt-2">
                  <div className="font-semibold mb-1">FDO Required Documents:</div>
                  {getRequiredDocumentTypes(selectedApp).length > 0 ? (
                    <ul className="space-y-1">
                      {getRequiredDocumentTypes(selectedApp).map(type => {
                        const uploaded = savedDocs.some(doc => (doc.document_type || doc.documentType) === type);
                        return (
                          <li key={type} className="flex justify-between gap-2">
                            <span>{type}</span>
                            <span className={uploaded ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                              {uploaded ? 'Uploaded' : 'Pending'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <div className="text-slate-500">No document types specified by FDO.</div>}
                </div>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 p-3 rounded text-xs text-amber-800">
                Please select an application from the queue tab first.
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Document Category:</label>
                <select value={selectedDocCategory} onChange={e => setSelectedDocCategory(e.target.value)} className="w-full p-2 border border-slate-300 rounded bg-white">
                  <option value="APPLICANT">Applicant Document (ID, Passport, Driving License)</option>
                  <option value="PARCEL">Parcel / Landholding Document (Title, Contract, Site Plan)</option>
                  <option value="RRR">RRR Document (Mortgage, Court Order, Servitude)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Document Type:</label>
                <select value={docType} onChange={e => setDocType(e.target.value)} className="w-full p-2 border border-slate-300 rounded bg-white">
                  {getRequiredDocumentTypes(selectedApp).length > 0 ? (
                    getRequiredDocumentTypes(selectedApp).map(type => <option key={type} value={type}>{type}</option>)
                  ) : (
                    <>
                      <option value="Kebele ID">Kebele Identification Card</option>
                      <option value="Passport">Passport</option>
                      <option value="Title Certificate">Landholding Title Certificate</option>
                      <option value="Sale Contract">Sale Contract Agreement</option>
                      <option value="Court Injunction">Court Injunction Letter</option>
                      <option value="Mortgage Deed">Mortgage Deed / Loan Contract</option>
                      <option value="Survey Cadastral Plan">Cadastral Survey Plan</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Reference Number (Optional - Auto-generated if blank):</label>
                <input type="text" value={refNumber} onChange={e => setRefNumber(e.target.value)} placeholder="e.g. DOC-202609-APP-00001" className="w-full p-2 border border-slate-300 rounded" />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Description / Remarks:</label>
                <textarea rows="2" value={description} onChange={e => setDescription(e.target.value)} placeholder="Document verification notes..." className="w-full p-2 border border-slate-300 rounded" />
              </div>

              {/* Image Enhancement Tools */}
              <div className="pt-2">
                <label className="block text-slate-700 font-semibold mb-2">Image Enhancement Tools:</label>
                <div className="grid grid-cols-4 gap-1.5">
                  <button onClick={() => setRotationAngle((rotationAngle + 90) % 360)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded text-center text-slate-700" title="Rotate Right 90°"><RotateCw className="w-4 h-4 mx-auto"/></button>
                  <button onClick={() => setRotationAngle((rotationAngle - 90 + 360) % 360)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded text-center text-slate-700" title="Rotate Left 90°"><RotateCcw className="w-4 h-4 mx-auto"/></button>
                  <button onClick={() => setIsFlippedH(!isFlippedH)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded text-center text-slate-700" title="Mirror Flip Horizontal"><FlipHorizontal className="w-4 h-4 mx-auto"/></button>
                  <button onClick={() => setIsFlippedV(!isFlippedV)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded text-center text-slate-700" title="Mirror Flip Vertical"><FlipVertical className="w-4 h-4 mx-auto"/></button>
                  <button onClick={() => setZoomLevel(Math.min(zoomLevel + 25, 200))} className="p-2 bg-slate-100 hover:bg-slate-200 rounded text-center text-slate-700" title="Zoom In"><ZoomIn className="w-4 h-4 mx-auto"/></button>
                  <button onClick={() => setZoomLevel(Math.max(zoomLevel - 25, 50))} className="p-2 bg-slate-100 hover:bg-slate-200 rounded text-center text-slate-700" title="Zoom Out"><ZoomOut className="w-4 h-4 mx-auto"/></button>
                  <button onClick={() => { setRotationAngle(0); setIsFlippedH(false); setIsFlippedV(false); setZoomLevel(100); }} className="p-2 bg-slate-100 hover:bg-slate-200 rounded text-center text-slate-700 col-span-2 text-xs font-semibold">Reset View</button>
                </div>
              </div>

              {/* Upload & Scan Trigger Buttons */}
              <div className="pt-3 space-y-2">
                <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="image/*,.pdf" className="hidden" />
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={simulateScan} className="py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded text-xs flex items-center justify-center gap-1">
                    <Scan className="w-3.5 h-3.5" /> Scan Page
                  </button>
                  <button onClick={() => fileInputRef.current?.click()} className="py-2 bg-slate-700 hover:bg-slate-800 text-white font-bold rounded text-xs flex items-center justify-center gap-1">
                    <Upload className="w-3.5 h-3.5" /> Load File
                  </button>
                </div>
                <button onClick={handleSaveScannedDocument} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded text-xs flex items-center justify-center gap-2 shadow">
                  <Save className="w-4 h-4" /> Save & Archive Document
                </button>
              </div>
            </div>
          </div>

          {/* Right Image Canvas & Saved Documents list */}
          <div className="col-span-12 lg:col-span-8 space-y-4">
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-col justify-center items-center min-h-[420px] overflow-hidden">
              <div 
                className="transition-all duration-300 max-w-full max-h-[380px]"
                style={{
                  transform: `rotate(${rotationAngle}deg) scale(${zoomLevel / 100}) ${isFlippedH ? 'scaleX(-1)' : ''} ${isFlippedV ? 'scaleY(-1)' : ''}`
                }}
              >
                {isPdfPreview ? (
                  <iframe
                    src={scannedImage}
                    title="Loaded PDF document preview"
                    className="w-[min(760px,90vw)] h-[360px] rounded border border-slate-700 bg-white"
                  />
                ) : (
                  <img src={scannedImage} alt="Scanned Document Preview" className="rounded shadow-2xl max-h-[360px] object-contain border border-slate-700" />
                )}
              </div>
              <div className="mt-3 text-slate-400 text-xs font-mono">
                Rotation: {rotationAngle}° | Zoom: {zoomLevel}% | Flip H: {isFlippedH ? 'YES' : 'NO'} | Flip V: {isFlippedV ? 'YES' : 'NO'} {uploadedFile ? `| File: ${uploadedFile.name}` : ''}
              </div>
            </div>

            {/* Saved Documents Table */}
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-slate-800 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" /> Attached Documents ({savedDocs.length})
                </h4>
                {selectedApp && (
                  <button onClick={() => loadDocumentsForApp(selectedApp.id)} className="text-slate-500 hover:text-slate-800 flex items-center gap-1">
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="p-2">Category</th>
                      <th className="p-2">Document Type</th>
                      <th className="p-2">Reference #</th>
                      <th className="p-2">Storage / Physical</th>
                      <th className="p-2">Date Attached</th>
                      <th className="p-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {savedDocs.length === 0 ? (
                      <tr><td colSpan="6" className="p-4 text-center text-slate-400">No documents attached yet for this application.</td></tr>
                    ) : (
                      savedDocs.map(d => (
                        <tr key={d.id} className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer" onContextMenu={(e) => handleDocContextMenu(e, d)}>
                          <td className="p-2"><span className="px-2 py-0.5 bg-blue-50 text-blue-800 rounded font-semibold text-xs">{d.category}</span></td>
                          <td className="p-2 font-medium">{d.documentType || d.docType}</td>
                          <td className="p-2 font-mono text-slate-800">{d.referenceNumber || d.refNumber}</td>
                          <td className="p-2 text-slate-600 font-mono text-[11px]">{d.physicalStorageLocation || 'DIGITAL ONLY'}</td>
                          <td className="p-2 text-slate-500">{new Date(d.createdAt || d.date || Date.now()).toLocaleDateString()}</td>
                          <td className="p-2 text-right space-x-1.5">
                            <button onClick={() => openDocumentView(d.id)} title="View Document" className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded">
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => downloadDocument(d.id)} title="Download Document" className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded">
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleArchiveDocument(d.id)} title="Index to Archive" className="p-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded">
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleDeleteDocument(d.id)} title="Delete Document" className="p-1 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded border border-rose-200">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Right-click Context Menu for Attached Documents */}
              {docContextMenu && (
                <div
                  className="fixed z-50 bg-white text-slate-800 border border-slate-200 shadow-xl rounded-md py-1 min-w-[140px] text-xs font-sans"
                  style={{ top: `${docContextMenu.y}px`, left: `${docContextMenu.x}px` }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    onClick={() => handleDocContextMenuAction('VIEW', docContextMenu.doc)}
                    className="px-4 py-2 hover:bg-slate-100 cursor-pointer flex items-center gap-2"
                  >
                    <Eye className="w-4 h-4" />
                    <span>View Document</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Archive Management */}
      {activeTab === 'archive' && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Archive className="w-5 h-5 text-indigo-600" /> Physical Archive Storage Location Manager
              </h3>
              <p className="text-xs text-slate-500">
                Configure physical folder locations in Kombolcha City (Region, City, Wereda, Block, Section, Shelf, Cell) and assign them to documents.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded font-semibold">
                Shown: {archiveDocs.length}
              </span>
              <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded font-semibold">
                Archived: {archiveDocs.filter(d => d.archived).length}
              </span>
              <span className="px-2.5 py-1 bg-amber-100 text-amber-800 rounded font-semibold">
                Not Indexed: {archiveDocs.filter(d => !d.archived).length}
              </span>
            </div>
          </div>

          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-3 text-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <span className="font-bold text-slate-800">Target Physical Storage Location</span>
              <span className="font-mono text-[11px] px-2.5 py-1 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded">
                Preview: {formatArchiveLocationPreview(archiveLocation)}
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Region:</label>
                <input type="text" value={archiveLocation.region} onChange={e => setArchiveLocation({ ...archiveLocation, region: e.target.value })} className="w-full p-2 border border-slate-300 rounded bg-white" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">City:</label>
                <input type="text" value={archiveLocation.city} onChange={e => setArchiveLocation({ ...archiveLocation, city: e.target.value })} className="w-full p-2 border border-slate-300 rounded bg-white" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Wereda Code:</label>
                <input type="text" value={archiveLocation.wereda} onChange={e => setArchiveLocation({ ...archiveLocation, wereda: e.target.value })} className="w-full p-2 border border-slate-300 rounded bg-white" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Block:</label>
                <input type="text" value={archiveLocation.block} onChange={e => setArchiveLocation({ ...archiveLocation, block: e.target.value })} className="w-full p-2 border border-slate-300 rounded bg-white" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Section:</label>
                <input type="text" value={archiveLocation.section} onChange={e => setArchiveLocation({ ...archiveLocation, section: e.target.value })} className="w-full p-2 border border-slate-300 rounded bg-white font-mono" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Shelf Number:</label>
                <input type="text" value={archiveLocation.shelfNumber} onChange={e => setArchiveLocation({ ...archiveLocation, shelfNumber: e.target.value })} className="w-full p-2 border border-slate-300 rounded bg-white font-mono" />
              </div>
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Cell / Box #:</label>
                <input type="text" value={archiveLocation.cellNumber} onChange={e => setArchiveLocation({ ...archiveLocation, cellNumber: e.target.value })} className="w-full p-2 border border-slate-300 rounded bg-white font-mono" />
              </div>
            </div>
          </div>

          {/* Search & filter documents to apply archive location */}
          <div className="pt-2 space-y-3 text-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: 'ALL', label: 'All Documents' },
                  { key: 'UNARCHIVED', label: 'Not Indexed' },
                  { key: 'ARCHIVED', label: 'Archived' },
                ].map(f => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => {
                      setArchiveFilter(f.key);
                      searchDocumentsForArchive(null, f.key);
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                      archiveFilter === f.key
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {selectedArchiveIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleBatchArchive}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg flex items-center gap-1.5 shadow-sm"
                >
                  <Archive className="w-3.5 h-3.5" /> Apply Location to Selected ({selectedArchiveIds.length})
                </button>
              )}
            </div>

            <form onSubmit={(e) => searchDocumentsForArchive(e)} className="flex gap-2">
              <input
                type="text"
                value={archiveSearch}
                onChange={e => setArchiveSearch(e.target.value)}
                placeholder="Search by reference #, document type, application #, parcel UPI, filename, or location..."
                className="flex-1 p-2 border border-slate-300 rounded text-xs"
              />
              <button type="submit" className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded text-xs flex items-center gap-1">
                <Search className="w-3.5 h-3.5" /> Search
              </button>
              <button
                type="button"
                onClick={() => searchDocumentsForArchive()}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded text-xs flex items-center gap-1"
                title="Refresh list"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </form>

            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="p-2.5 w-8">
                      <input
                        type="checkbox"
                        checked={archiveDocs.length > 0 && selectedArchiveIds.length === archiveDocs.length}
                        onChange={toggleSelectAllArchive}
                        aria-label="Select all documents"
                      />
                    </th>
                    <th className="p-2.5">Reference #</th>
                    <th className="p-2.5">Document Type</th>
                    <th className="p-2.5">Application</th>
                    <th className="p-2.5">Parcel UPI</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Current Location</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {archiveLoading ? (
                    <tr>
                      <td colSpan="8" className="p-6 text-center text-slate-400">Loading archive documents...</td>
                    </tr>
                  ) : archiveDocs.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="p-6 text-center text-slate-400">No matching documents found.</td>
                    </tr>
                  ) : (
                    archiveDocs.map(doc => (
                      <tr key={doc.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="p-2.5">
                          <input
                            type="checkbox"
                            checked={selectedArchiveIds.includes(doc.id)}
                            onChange={() => toggleArchiveSelect(doc.id)}
                            aria-label={`Select ${doc.referenceNumber}`}
                          />
                        </td>
                        <td className="p-2.5 font-mono font-bold text-blue-900">{doc.referenceNumber || 'N/A'}</td>
                        <td className="p-2.5">
                          <div className="font-medium text-slate-800">{doc.documentType}</div>
                          {doc.fileName && <div className="text-[11px] text-slate-400">{doc.fileName}</div>}
                        </td>
                        <td className="p-2.5">{doc.applicationNumber || 'N/A'}</td>
                        <td className="p-2.5 font-mono text-xs">{doc.parcelCode || 'N/A'}</td>
                        <td className="p-2.5">
                          {doc.archived ? (
                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold rounded">ARCHIVED</span>
                          ) : (
                            <span className="px-2 py-0.5 bg-amber-100 text-amber-800 font-bold rounded">DIGITAL ONLY</span>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-xs text-slate-600">
                          <div>{doc.physicalStorageLocation || 'NOT INDEXED'}</div>
                          {doc.archivedAt && (
                            <div className="text-[10px] text-slate-400 font-sans">
                              Indexed {new Date(doc.archivedAt).toLocaleDateString()}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDocumentView(doc.id)}
                              title="View Document"
                              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadDocument(doc.id)}
                              title="Download Document"
                              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleArchiveDocument(doc.id)}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded text-xs"
                            >
                              {doc.archived ? 'Update Location' : 'Apply Location'}
                            </button>
                            {doc.archived && (
                              <button
                                type="button"
                                onClick={() => handleUnarchiveDocument(doc.id)}
                                title="Clear archive location"
                                className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded border border-rose-200"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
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
        </div>
      )}

      {/* TAB 4: Physical Folder Check-out Tracker */}
      {activeTab === 'checkouts' && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-6 text-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <FolderCheck className="w-5 h-5 text-blue-700" /> Physical Folder Check-out & Return Management
              </h3>
              <p className="text-xs text-slate-500">
                Track and register physical archival file folders borrowed by officers or legal investigators
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="px-2.5 py-1 bg-amber-100 text-amber-800 rounded font-semibold">
                Checked Out: {checkouts.length}
              </span>
              <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded font-semibold">
                Available in Catalog: {searchResults.filter(d => !d.checkedOutBy).length}
              </span>
            </div>
          </div>

          {/* Borrower details & Document catalog to check out */}
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-4">
            <div>
              <h4 className="font-bold text-slate-800 mb-2">Check-out Assignment Details (Applied When Checking Out)</h4>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Borrowing Officer:</label>
                  <select
                    value={checkoutForm.borrower_user_id}
                    onChange={e => setCheckoutForm({ ...checkoutForm, borrower_user_id: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded bg-white text-xs"
                  >
                    <option value="">Current Logged-in Officer (Self)</option>
                    {officers.map(o => (
                      <option key={o.id} value={o.id}>
                        {(o.full_name || o.fullName || o.username)} ({o.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">External / Investigator Name:</label>
                  <input
                    type="text"
                    value={checkoutForm.borrower_name}
                    onChange={e => setCheckoutForm({ ...checkoutForm, borrower_name: e.target.value })}
                    placeholder="Optional external recipient"
                    className="w-full p-2 border border-slate-300 rounded bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Purpose / Case Ref:</label>
                  <input
                    type="text"
                    value={checkoutForm.purpose}
                    onChange={e => setCheckoutForm({ ...checkoutForm, purpose: e.target.value })}
                    placeholder="e.g. Court verification / Audit"
                    className="w-full p-2 border border-slate-300 rounded bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Expected Return Date:</label>
                  <input
                    type="date"
                    value={checkoutForm.expected_return_date}
                    onChange={e => setCheckoutForm({ ...checkoutForm, expected_return_date: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded bg-white text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <h4 className="font-bold text-slate-800">Check-out Document or Parcel Folder</h4>
                <div className="flex gap-1.5">
                  {[
                    { key: 'ALL', label: 'All Folders' },
                    { key: 'AVAILABLE', label: 'Available' },
                    { key: 'CHECKED_OUT', label: 'Checked Out' },
                  ].map(f => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => {
                        setCheckoutFilter(f.key);
                        searchDocumentsForCheckout(null, f.key);
                      }}
                      className={`px-3 py-1 rounded font-semibold transition ${
                        checkoutFilter === f.key
                          ? 'bg-blue-900 text-white'
                          : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={(e) => searchDocumentsForCheckout(e)} className="flex gap-2">
                <input
                  type="text"
                  value={searchDocQuery}
                  onChange={e => setSearchDocQuery(e.target.value)}
                  placeholder="Search document by reference #, document type, application #, parcel UPI, filename, or location..."
                  className="flex-1 p-2 border border-slate-300 rounded text-xs bg-white"
                />
                <button type="submit" className="px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white font-bold rounded text-xs flex items-center gap-1.5 shadow">
                  <Search className="w-4 h-4" /> Find Document
                </button>
                <button
                  type="button"
                  onClick={() => searchDocumentsForCheckout()}
                  className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold rounded text-xs flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </form>

              <div className="overflow-x-auto border border-slate-200 rounded bg-white">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                      <th className="p-2.5">Reference #</th>
                      <th className="p-2.5">Document Type</th>
                      <th className="p-2.5">Application / Parcel</th>
                      <th className="p-2.5">Current Location</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkoutLoading ? (
                      <tr>
                        <td colSpan="6" className="p-5 text-center text-slate-400">Loading documents...</td>
                      </tr>
                    ) : searchResults.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="p-5 text-center text-slate-400">No matching documents found.</td>
                      </tr>
                    ) : (
                      searchResults.map(doc => (
                        <tr key={doc.id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="p-2.5 font-mono font-bold text-blue-900">{doc.referenceNumber || 'N/A'}</td>
                          <td className="p-2.5">
                            <div className="font-medium">{doc.documentType}</div>
                            {doc.fileName && <div className="text-[11px] text-slate-400">{doc.fileName}</div>}
                          </td>
                          <td className="p-2.5">
                            <div>{doc.applicationNumber || 'N/A'}</div>
                            {doc.parcelCode && <div className="font-mono text-[11px] text-slate-500">{doc.parcelCode}</div>}
                          </td>
                          <td className="p-2.5 font-mono text-xs">{doc.physicalStorageLocation || 'NOT INDEXED'}</td>
                          <td className="p-2.5">
                            {doc.checkedOutBy ? (
                              <span className="px-2 py-0.5 bg-amber-100 text-amber-800 font-bold rounded">CHECKED OUT</span>
                            ) : (
                              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold rounded">AVAILABLE</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right">
                            {doc.checkedOutBy ? (
                              <button type="button" onClick={() => handleReturnFolder(doc.id)} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-xs">
                                Return
                              </button>
                            ) : (
                              <button type="button" onClick={() => handleCheckoutDoc(doc.id)} className="px-3 py-1 bg-blue-900 hover:bg-blue-800 text-white font-bold rounded text-xs">
                                Check Out
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Currently Checked-out records table */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <h4 className="font-bold text-slate-800">Currently Checked-Out Folders & Documents ({checkouts.length})</h4>
              <button type="button" onClick={loadCheckouts} className="text-slate-500 hover:text-slate-800 flex items-center gap-1 text-xs">
                <RefreshCw className="w-3.5 h-3.5" /> Refresh List
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="p-3">Reference #</th>
                    <th className="p-3">Document Type</th>
                    <th className="p-3">Application / Parcel</th>
                    <th className="p-3">Checked Out To</th>
                    <th className="p-3">Checked Out / Due</th>
                    <th className="p-3">Location</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {checkouts.length === 0 ? (
                    <tr><td colSpan="7" className="p-6 text-center text-slate-400">No documents or folders currently checked out.</td></tr>
                  ) : (
                    checkouts.map(c => {
                      const dueStr = c.checkoutMeta?.expectedReturnDate;
                      const isOverdue = dueStr && new Date(dueStr) < new Date(new Date().toDateString());
                      return (
                        <tr key={c.id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="p-3 font-mono font-bold text-blue-900">{c.referenceNumber || 'N/A'}</td>
                          <td className="p-3 font-medium">{c.documentType}</td>
                          <td className="p-3">
                            <div>{c.applicationNumber || 'N/A'}</div>
                            {c.parcelCode && <div className="font-mono text-[11px] text-slate-500">{c.parcelCode}</div>}
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-slate-800">
                              {c.checkedOutUser?.fullName || c.checkedOutUser?.username || 'Officer'}
                              {c.checkoutMeta?.borrowerName ? ` (${c.checkoutMeta.borrowerName})` : ''}
                            </div>
                            {c.checkoutMeta?.purpose && (
                              <div className="text-[11px] text-slate-500">{c.checkoutMeta.purpose}</div>
                            )}
                          </td>
                          <td className="p-3 text-slate-600">
                            <div>Out: {c.checkedOutAt ? new Date(c.checkedOutAt).toLocaleDateString() : 'Today'}</div>
                            {dueStr && (
                              <div className={`text-[11px] font-semibold ${isOverdue ? 'text-rose-600' : 'text-slate-500'}`}>
                                Due: {new Date(dueStr).toLocaleDateString()}{isOverdue ? ' (OVERDUE)' : ''}
                              </div>
                            )}
                          </td>
                          <td className="p-3 font-mono text-xs">{c.physicalStorageLocation || 'NOT INDEXED'}</td>
                          <td className="p-3 text-right">
                            <button type="button" onClick={() => handleReturnFolder(c.id)} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-xs shadow-sm">
                              Register Return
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

          {/* Recent Check-out / Return History */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <h4 className="font-bold text-slate-800">Recent Check-out & Return History</h4>
              <button type="button" onClick={loadCheckoutHistory} className="text-slate-500 hover:text-slate-800 flex items-center gap-1 text-xs">
                <RefreshCw className="w-3.5 h-3.5" /> Refresh History
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="p-2.5">Date / Time</th>
                    <th className="p-2.5">Action</th>
                    <th className="p-2.5">Document Ref</th>
                    <th className="p-2.5">Officer</th>
                    <th className="p-2.5">Details / Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {checkoutHistory.length === 0 ? (
                    <tr><td colSpan="5" className="p-5 text-center text-slate-400">No check-out or return movements recorded yet.</td></tr>
                  ) : (
                    checkoutHistory.map(log => {
                      const isOut = log.action === 'DOCUMENT_CHECKED_OUT';
                      const docRef = log.document?.reference_number || log.document?.referenceNumber || log.new_value?.reference_number || log.new_value?.referenceNumber || log.entity_id;
                      const actorName = log.user?.full_name || log.user?.fullName || log.user?.username || 'Officer';
                      const borrower = log.new_value?.checked_out_by_name || log.new_value?.checkedOutByName;
                      const extBorrower = log.new_value?.borrower_name || log.new_value?.borrowerName;
                      const note = log.reason || log.new_value?.notes || '';
                      return (
                        <tr key={log.id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="p-2.5 text-slate-500">{new Date(log.created_at || log.createdAt).toLocaleString()}</td>
                          <td className="p-2.5">
                            <span className={`px-2 py-0.5 rounded font-bold ${isOut ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                              {isOut ? 'CHECKED OUT' : 'RETURNED'}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono font-semibold text-blue-900">{docRef}</td>
                          <td className="p-2.5">{borrower || actorName}{extBorrower ? ` → ${extBorrower}` : ''}</td>
                          <td className="p-2.5 text-slate-600">{note || '—'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
