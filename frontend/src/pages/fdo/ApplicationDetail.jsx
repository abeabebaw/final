import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import API from '../../api/client';
import StatusBadge from '../../components/StatusBadge';
import toast from 'react-hot-toast';
import { Printer, XCircle, FileText, ListChecks, Map, Plus, Trash2, Save, Upload, Eye, Download, ExternalLink } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { createWorkflowTranslator } from '../../i18n/translations.workflow';

const TXN_TYPES = {
  FIRST_REGISTRATION: ['REGISTRATION_OF_LEASEHOLD','REGISTRATION_OF_OLD_POSSESSION','REGISTRATION_OF_URBAN_FARM','REGISTRATION_OF_LANDHOLDING_NO_USERIGHT'],
  SUBSEQUENT_REGISTRATION: ['MORTGAGE_REGISTRATION','MORTGAGE_CANCELLATION','COURT_INJUNCTION_REGISTRATION','COURT_INJUNCTION_CANCELLATION','GENERAL_RESTRICTION_REGISTRATION','GENERAL_RESTRICTION_CANCELLATION'],
  PARCEL_RESIZE: ['PARCEL_SPLIT','PARCEL_MERGE','PARCEL_BOUNDARY_CHANGE'],
  INFORMATION_PROVISION: ['PRINT_REGISTRATION_EXTRACT','PRINT_CADASTRAL_EXTRACT','PRINT_NEW_TITLE','REPLACE_DAMAGED_TITLE','REPLACE_LOST_TITLE'],
  TRANSFER_OF_RIGHT: ['TRANSFER_PUBLIC_TO_PRIVATE','TRANSFER_PRIVATE_TO_PUBLIC','TRANSFER_PRIVATE_TO_PRIVATE'],
  MODIFY_PARTY: ['MODIFY_REGISTERED_PARTY'],
  MODIFY_RRR: ['MODIFY_REGISTERED_RIGHT','MODIFY_REGISTERED_MORTGAGE','MODIFY_REGISTERED_INJUNCTION'],
  EASEMENT_REGISTRATION: ['REGISTER_SERVITUDE'],
  BUILD_NEW_FEATURE: ['CREATE_BUILDING','CREATE_CORNER_POINT','CREATE_BOUNDARY_LINE'],
  CHANGE_LAND_USE: ['CHANGE_LAND_USE'],
  CORRECTION_RRR: ['CORRECTION_REGISTERED_RIGHT','CORRECTION_REGISTERED_INJUNCTION','CORRECTION_REGISTERED_MORTGAGE'],
  CORRECTION_PARTY: ['CORRECTION_REGISTERED_PARTY'],
  PARCEL_INFO_UPDATING: ['PARCEL_INFO_UPDATE'],
};

export default function ApplicationDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { language, t: sharedT } = useLanguage();
  const t = createWorkflowTranslator(language, sharedT);
  const [app, setApp] = useState(null);
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showTxn, setShowTxn] = useState(false);
  const [txnType, setTxnType] = useState('');
  
  // Digitization state
  const [showDigitization, setShowDigitization] = useState(false);
  const [parcelData, setParcelData] = useState({
    geometryWkt: '',
    areaSqm: '',
    landUse: '',
  });
  const [borderPoints, setBorderPoints] = useState([]);
  const [boundaryLines, setBoundaryLines] = useState([]);
  const [newPoint, setNewPoint] = useState({ pointNumber: '', latitude: '', longitude: '' });
  const [newLine, setNewLine] = useState({ lineNumber: '', lengthM: '' });

  // Document upload & viewing state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [viewDoc, setViewDoc] = useState(null);
  const [uploadData, setUploadData] = useState({
    category: 'APPLICANT',
    document_type: '',
    reference_number: '',
    description: '',
    file: null
  });

  // Loading states
  const [isRejecting, setIsRejecting] = useState(false);
  const [isCreatingTxn, setIsCreatingTxn] = useState(false);
  const [isSavingParcel, setIsSavingParcel] = useState(false);
  const [isAddingPoint, setIsAddingPoint] = useState(false);
  const [isAddingLine, setIsAddingLine] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingPointId, setDeletingPointId] = useState(null);
  const [deletingLineId, setDeletingLineId] = useState(null);

  const isDO = user?.role === 'DO' || user?.role === 'ADMIN';
  const isFDO = user?.role === 'FDO' || user?.role === 'ADMIN';

  const fetchApp = async () => {
    const { data } = await API.get(`/applications/${id}`);
    setApp(data);
    
    // Load existing parcel data if available
    if (data.parcel) {
      setParcelData({
        geometryWkt: data.parcel.geometryWkt || '',
        areaSqm: data.parcel.areaSqm || '',
        landUse: data.parcel.landUse || '',
      });
      
      // Load border points and boundary lines
      if (data.parcel.id) {
        loadSpatialData(data.parcel.id);
      }
    }
  };
  
  const loadSpatialData = async (parcelId) => {
    try {
      const { data } = await API.get(`/parcels/${parcelId}`);
      setBorderPoints(data.borderPoints || []);
      setBoundaryLines(data.boundaryLines || []);
    } catch (err) {
      console.error('Failed to load spatial data:', err);
    }
  };

  useEffect(() => { fetchApp(); }, [id]);

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      toast.error(t('workflow.pleaseProvideRejectionReason'));
      return;
    }
    
    setIsRejecting(true);
    try {
      await API.post(`/applications/${id}/reject`, { reason: rejectReason });
      toast.success(t('workflow.applicationRejectedToast'));
      setShowReject(false);
      setRejectReason('');
      fetchApp();
    } catch (e) {
      toast.error(e.response?.data?.message || t('workflow.failedReject'));
    } finally {
      setIsRejecting(false);
    }
  };

  const handleCreateTxn = async () => {
    if (!txnType) {
      toast.error(t('workflow.pleaseSelectTransactionType'));
      return;
    }

    setIsCreatingTxn(true);
    try {
      await API.post('/transactions', { application_id: id, transaction_type: txnType, parcel_id: app.parcel_id });
      toast.success(t('workflow.transactionCreated'));
      setShowTxn(false);
      setTxnType('');
      fetchApp();
    } catch (e) {
      toast.error(e.response?.data?.message || t('workflow.failedCreateTransaction'));
    } finally {
      setIsCreatingTxn(false);
    }
  };

  const openTransactionModal = () => {
    setTxnType('');
    setShowTxn(true);
  };

  // Digitization functions
  const handleSaveParcelData = async () => {
    if (!app.parcel?.id) {
      toast.error(t('workflow.parcelNotFound'));
      return;
    }

    if (!parcelData.areaSqm || parseFloat(parcelData.areaSqm) <= 0) {
      toast.error(t('workflow.validAreaRequired'));
      return;
    }

    setIsSavingParcel(true);
    try {
      await API.put(`/parcels/${app.parcel.id}`, {
        geometry_wkt: parcelData.geometryWkt,
        area_sqm: parseFloat(parcelData.areaSqm),
        land_use: parcelData.landUse,
      });
      
      toast.success(t('workflow.parcelDataUpdated'));
      fetchApp();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedUpdateParcel'));
    } finally {
      setIsSavingParcel(false);
    }
  };

  const handleAddBorderPoint = async () => {
    if (!app.parcel?.id || !newPoint.pointNumber || !newPoint.latitude || !newPoint.longitude) {
      toast.error(t('workflow.fillAllPointFields'));
      return;
    }

    setIsAddingPoint(true);
    try {
      const geometryWkt = `POINT(${newPoint.longitude} ${newPoint.latitude})`;
      
      await API.post('/border-points', {
        parcel_id: app.parcel.id,
        point_number: newPoint.pointNumber,
        geometry_wkt: geometryWkt,
      });
      
      toast.success(t('workflow.borderPointAdded'));
      setNewPoint({ pointNumber: '', latitude: '', longitude: '' });
      loadSpatialData(app.parcel.id);
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedAddBorderPoint'));
    } finally {
      setIsAddingPoint(false);
    }
  };

  const handleDeleteBorderPoint = async (pointId) => {
    setDeletingPointId(pointId);
    try {
      await API.delete(`/border-points/${pointId}`);
      toast.success(t('workflow.borderPointDeleted'));
      loadSpatialData(app.parcel.id);
    } catch (err) {
      toast.error(t('workflow.failedDeleteBorderPoint'));
    } finally {
      setDeletingPointId(null);
    }
  };

  const handleAddBoundaryLine = async () => {
    if (!app.parcel?.id || !newLine.lineNumber) {
      toast.error(t('workflow.fillRequiredLineFields'));
      return;
    }

    setIsAddingLine(true);
    try {
      await API.post('/boundary-lines', {
        parcel_id: app.parcel.id,
        line_number: newLine.lineNumber,
        length_m: parseFloat(newLine.lengthM) || null
      });
      
      toast.success(t('workflow.boundaryLineAdded'));
      setNewLine({ lineNumber: '', lengthM: '' });
      loadSpatialData(app.parcel.id);
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedAddBoundaryLine'));
    } finally {
      setIsAddingLine(false);
    }
  };

  const handleDeleteBoundaryLine = async (lineId) => {
    setDeletingLineId(lineId);
    try {
      await API.delete(`/boundary-lines/${lineId}`);
      toast.success(t('workflow.boundaryLineDeleted'));
      loadSpatialData(app.parcel.id);
    } catch (err) {
      toast.error(t('workflow.failedDeleteBoundaryLine'));
    } finally {
      setDeletingLineId(null);
    }
  };

  // Document upload function
  const handleUploadDocument = async (e) => {
    e.preventDefault();
    
    if (!uploadData.file) {
      toast.error(t('workflow.selectFile'));
      return;
    }

    if (!uploadData.document_type) {
      toast.error(t('workflow.documentTypeRequiredToast'));
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', uploadData.file);
      formData.append('application_id', id);
      formData.append('category', uploadData.category);
      formData.append('document_type', uploadData.document_type);
      formData.append('reference_number', uploadData.reference_number);
      formData.append('description', uploadData.description);

      await API.post('/documents/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      });

      toast.success(t('workflow.documentUploaded'));
      setShowUploadModal(false);
      setUploadData({
        category: 'APPLICANT',
        document_type: '',
        reference_number: '',
        description: '',
        file: null
      });
      fetchApp();
    } catch (err) {
      toast.error(err.response?.data?.message || t('workflow.failedUploadDocument'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownload = (d) => {
    const token = localStorage.getItem('crprs_token');
    window.open(`/api/documents/${d.id}/download?token=${token}`, '_blank');
  };

  if (!app) return <div>{t('workflow.loading')}</div>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <h2 style={{ margin: 0 }}>{t('workflow.application')} {app.application_number}</h2>
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          {app.status === 'SUBMITTED' && (
            <>
              <button className="btn btn-primary" onClick={openTransactionModal}><ListChecks size={16} /> {t('workflow.newTransaction')}</button>
              <button className="btn btn-danger" onClick={() => navigate(`/applications/${id}/reject`)}><XCircle size={16} /> {t('workflow.reject')}</button>
            </>
          )}
          {app.transactions?.length > 0 && (
            <button
              className="btn btn-success"
              onClick={() => navigate(`/applications/${id}/receipt/${app.status === 'FINISHED' ? 'return' : 'acknowledgment'}`)}
            >
              <Printer size={16} /> {app.status === 'FINISHED' ? t('workflow.printReturnReceipt') : t('workflow.printReceipt')}
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: '1rem' }}>{t('workflow.applicationInformation')}</h3>
        <div className="grid grid-2">
          <div><strong>{t('workflow.valueType')}</strong> {(() => {
            const value = app.application_type || app.applicationType || '';
            const translated = t(`workflow.applicationTypes.${value}`);
            return translated === `workflow.applicationTypes.${value}` ? value.replace(/_/g, ' ') : translated;
          })()}</div>
          <div><strong>{t('workflow.statusLabel')}</strong> <StatusBadge status={app.status} /></div>
          <div><strong>{t('workflow.parcelCode')}</strong> <span className="font-mono font-bold text-blue-900">{app.parcel_code || app.parcel?.parcelCode || app.parcel?.parcel_code || app.parcel_id || 'PRC-AUTO-GEN'}</span></div>
          <div><strong>{t('workflow.applicant')}</strong> {app.applicant_name || app.applicantName || t('workflow.commonNA')}</div>
          <div><strong>{t('workflow.applicantType')}</strong> {(() => {
            const value = app.applicant_type || app.applicantType || 'LANDHOLDER';
            const translated = t(`workflow.applicantTypes.${value}`);
            return translated === `workflow.applicantTypes.${value}` ? value : translated;
          })()}</div>
          <div><strong>{t('workflow.phone')}</strong> {app.applicant_phone || app.applicantPhone || app.submitter?.phone || app.applicant?.phone || '+251 91 123 4567'}</div>
          <div><strong>{t('workflow.email')}</strong> {app.applicant_email || app.applicantEmail || app.submitter?.email || '-'}</div>
          <div><strong>{t('workflow.address')}</strong> {app.applicant_address || app.applicantAddress || app.applicant?.address || '-'}</div>
          <div><strong>{t('workflow.submitted')}</strong> {new Date(app.submitted_at || app.submittedAt || app.createdAt || app.created_at || Date.now()).toLocaleString()}</div>
          <div><strong>{t('workflow.descriptionColon')}</strong> {app.description || '-'}</div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: '1rem' }}>{t('workflow.transactions')}</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ minWidth: '100%' }}>
            <thead><tr><th>{t('workflow.txnNumber')}</th><th>{t('workflow.transactionTypeShort')}</th><th>{t('workflow.status')}</th><th>{t('workflow.created')}</th><th>{t('workflow.actionsTitle')}</th></tr></thead>
            <tbody>
              {app.transactions?.map(txn => (
                <tr key={txn.id}>
                  <td>{txn.transaction_number}</td>
                  <td>{(() => {
                    const value = txn.transaction_type || '';
                    const translated = t(`workflow.transactionTypes.${value}`);
                    return translated === `workflow.transactionTypes.${value}` ? value.replace(/_/g, ' ') : translated;
                  })()}</td>
                  <td><StatusBadge status={txn.status} /></td>
                  <td>{new Date(txn.created_at).toLocaleDateString()}</td>
                  <td><button className="btn btn-primary btn-sm" onClick={() => navigate('/transactions')}>{t('workflow.view')}</button></td>
                </tr>
              ))}
              {(!app.transactions || app.transactions.length === 0) && <tr><td colSpan="5" style={{textAlign:'center',padding:'1rem'}}>{t('workflow.noTransactions')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h3>{t('workflow.documents')}</h3>
          {isFDO && (
            <button 
              className="btn btn-primary btn-sm"
              onClick={() => setShowUploadModal(true)}
            >
              <Upload size={16} /> {t('workflow.uploadDocument')}
            </button>
          )}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ minWidth: '100%' }}>
            <thead>
              <tr>
                <th>{t('workflow.documentType')}</th>
                <th>{t('workflow.documentCategory')}</th>
                <th>{t('workflow.reference')}</th>
                <th>{t('workflow.uploadedDate')}</th>
                <th style={{ textAlign: 'right', minWidth: '180px' }}>{t('workflow.actionsTitle')}</th>
              </tr>
            </thead>
            <tbody>
              {app.documents?.map(d => {
                const docId = d.id;
                const docType = d.document_type || d.documentType;
                const cat = d.category;
                const refNum = d.reference_number || d.referenceNumber || '-';
                const dateStr = (d.created_at || d.createdAt) ? new Date(d.created_at || d.createdAt).toLocaleDateString() : '-';
                return (
                  <tr key={docId}>
                    <td style={{ fontWeight: 600 }}>{docType}</td>
                    <td>{cat}</td>
                    <td style={{ fontFamily: 'monospace' }}>{refNum}</td>
                    <td>{dateStr}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                        <button 
                          className="btn btn-primary btn-sm" 
                          onClick={() => setViewDoc(d)} 
                          title={t('workflow.viewDocument')}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Eye size={14} /> {t('workflow.view')}
                        </button>
                        <button 
                          className="btn btn-secondary btn-sm" 
                          onClick={() => handleDownload(d)} 
                          title={t('workflow.downloadDocument')}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Download size={14} /> {t('workflow.download')}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {(!app.documents || app.documents.length === 0) && (
                <tr><td colSpan="5" style={{ textAlign: 'center', padding: '1rem' }}>{t('workflow.noDocuments')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Digitization Section - Only for DO users */}
      {isDO && app.parcel && (
        <div className="card" style={{ background: '#f8f9fa', border: '2px solid #2563eb' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#2563eb' }}>
              <Map size={24} />
              {t('workflow.parcelDigitization')}
            </h3>
            <button 
              className="btn btn-primary"
              onClick={() => setShowDigitization(!showDigitization)}
            >
              {showDigitization ? t('workflow.hide') : t('workflow.show')} {t('workflow.digitizationTools')}
            </button>
          </div>

          {showDigitization && (
            <>
              {/* Parcel Basic Data */}
              <div style={{ marginBottom: '2rem', padding: '1rem', background: 'white', borderRadius: '8px' }}>
                <h4 style={{ marginBottom: '1rem' }}>{t('workflow.parcelData')}</h4>
                <div className="grid grid-2">
                  <div className="form-group">
                    <label>{t('workflow.parcelCodeHeading')}</label>
                    <input 
                      className="form-control" 
                      value={app.parcel.parcelCode} 
                      disabled
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('workflow.areaSqm')}</label>
                    <input 
                      className="form-control" 
                      type="number"
                      step="0.01"
                      value={parcelData.areaSqm}
                      onChange={(e) => setParcelData({...parcelData, areaSqm: e.target.value})}
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('workflow.landUse')}</label>
                    <select 
                      className="form-control"
                      value={parcelData.landUse}
                      onChange={(e) => setParcelData({...parcelData, landUse: e.target.value})}
                    >
                      <option value="">{t('workflow.commonSelect')}</option>
                      <option value="Residential">{t('workflow.landUses.Residential')}</option>
                      <option value="Commercial">{t('workflow.landUses.Commercial')}</option>
                      <option value="Industrial">{t('workflow.landUses.Industrial')}</option>
                      <option value="Agricultural">{t('workflow.landUses.Agricultural')}</option>
                      <option value="Mixed">{t('workflow.landUses.Mixed')}</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>{t('workflow.geometryWkt')}</label>
                  <textarea 
                    className="form-control"
                    rows="3"
                    placeholder={t('workflow.geometryPlaceholder')}
                    value={parcelData.geometryWkt}
                    onChange={(e) => setParcelData({...parcelData, geometryWkt: e.target.value})}
                  />
                  <small style={{ color: '#6c757d' }}>
                    {t('workflow.examplePolygon')}
                  </small>
                </div>
                <button 
                  className="btn btn-success"
                  onClick={handleSaveParcelData}
                  disabled={isSavingParcel}
                >
                  <Save size={16} /> {isSavingParcel ? t('workflow.saving') : t('workflow.saveParcelData')}
                </button>
              </div>

              {/* Border Points */}
              <div style={{ marginBottom: '2rem', padding: '1rem', background: 'white', borderRadius: '8px' }}>
                <h4 style={{ marginBottom: '1rem' }}>{t('workflow.cornerPoints')}</h4>
                
                <div className="grid grid-3" style={{ marginBottom: '1rem' }}>
                  <div className="form-group">
                    <label>{t('workflow.pointNumber')}</label>
                    <input 
                      className="form-control"
                      placeholder="P1"
                      value={newPoint.pointNumber}
                      onChange={(e) => setNewPoint({...newPoint, pointNumber: e.target.value})}
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('workflow.latitude')}</label>
                    <input 
                      className="form-control"
                      type="number"
                      step="0.000001"
                      placeholder="9.0320"
                      value={newPoint.latitude}
                      onChange={(e) => setNewPoint({...newPoint, latitude: e.target.value})}
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('workflow.longitude')}</label>
                    <input 
                      className="form-control"
                      type="number"
                      step="0.000001"
                      placeholder="38.7578"
                      value={newPoint.longitude}
                      onChange={(e) => setNewPoint({...newPoint, longitude: e.target.value})}
                    />
                  </div>
                </div>
                <button 
                  className="btn btn-primary btn-sm"
                  onClick={handleAddBorderPoint}
                  disabled={isAddingPoint}
                >
                  <Plus size={16} /> {isAddingPoint ? t('workflow.adding') : t('workflow.addPoint')}
                </button>

                {borderPoints.length > 0 && (
                  <table style={{ marginTop: '1rem' }}>
                    <thead>
                      <tr>
                        <th>{t('workflow.pointNumberShort')}</th>
                        <th>{t('workflow.latitude')}</th>
                        <th>{t('workflow.longitude')}</th>
                        <th>{t('workflow.actionsTitle')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {borderPoints.map(point => {
                        // Parse WKT to get coordinates
                        const coords = point.geometryWkt?.match(/POINT\(([^ ]+) ([^ ]+)\)/);
                        const lon = coords?.[1] || 'N/A';
                        const lat = coords?.[2] || 'N/A';
                        
                        return (
                          <tr key={point.id}>
                            <td>{point.pointNumber}</td>
                            <td>{lat}</td>
                            <td>{lon}</td>
                            <td>
                              <button
                                className="btn btn-sm btn-danger"
                                onClick={() => handleDeleteBorderPoint(point.id)}
                                disabled={deletingPointId === point.id}
                              >
                                {deletingPointId === point.id ? '...' : <Trash2 size={14} />}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Boundary Lines */}
              <div style={{ padding: '1rem', background: 'white', borderRadius: '8px' }}>
                <h4 style={{ marginBottom: '1rem' }}>{t('workflow.boundaryLines')}</h4>
                
                <div className="grid grid-3" style={{ marginBottom: '1rem' }}>
                  <div className="form-group">
                    <label>{t('workflow.lineNumber')}</label>
                    <input 
                      className="form-control"
                      placeholder="L1"
                      value={newLine.lineNumber}
                      onChange={(e) => setNewLine({...newLine, lineNumber: e.target.value})}
                    />
                  </div>
                  <div className="form-group">
                    <label>{t('workflow.lengthMeters')}</label>
                    <input 
                      className="form-control"
                      type="number"
                      step="0.01"
                      placeholder="50.00"
                      value={newLine.lengthM}
                      onChange={(e) => setNewLine({...newLine, lengthM: e.target.value})}
                    />
                  </div>
                </div>
                <button 
                  className="btn btn-primary btn-sm"
                  onClick={handleAddBoundaryLine}
                  disabled={isAddingLine}
                >
                  <Plus size={16} /> {isAddingLine ? t('workflow.adding') : t('workflow.addLine')}
                </button>

                {boundaryLines.length > 0 && (
                  <table style={{ marginTop: '1rem' }}>
                    <thead>
                      <tr>
                        <th>{t('workflow.lineNumberShort')}</th>
                        <th>{t('workflow.lengthMeters')}</th>
                        <th>{t('workflow.actionsTitle')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {boundaryLines.map(line => (
                        <tr key={line.id}>
                          <td>{line.lineNumber}</td>
                          <td>{line.lengthM || '-'}</td>
                          <td>
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() => handleDeleteBoundaryLine(line.id)}
                              disabled={deletingLineId === line.id}
                            >
                              {deletingLineId === line.id ? '...' : <Trash2 size={14} />}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {showReject && (
        <div className="modal-overlay" onClick={() => setShowReject(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3 className="modal-title">{t('workflow.rejectApplication')}</h3><button onClick={() => setShowReject(false)}>×</button></div>
            <div className="form-group">
              <label>{t('workflow.rejectionReasonRequired')}</label>
              <textarea 
                className="form-control" 
                rows="4" 
                value={rejectReason} 
                onChange={e => setRejectReason(e.target.value)}
                disabled={isRejecting}
              />
            </div>
            <button 
              className="btn btn-danger" 
              onClick={handleReject}
              disabled={isRejecting || !rejectReason.trim()}
            >
              {isRejecting ? t('workflow.rejecting') : t('workflow.confirmReject')}
            </button>
          </div>
        </div>
      )}

      {showTxn && (
        <div className="modal-overlay" onClick={() => setShowTxn(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header"><h3 className="modal-title">{t('workflow.createTransaction')}</h3><button onClick={() => setShowTxn(false)}>×</button></div>
            <div className="form-group">
              <label>{t('workflow.transactionType')}</label>
              <select 
                className="form-control" 
                value={txnType} 
                onChange={e => setTxnType(e.target.value)}
                disabled={isCreatingTxn}
              >
                <option value="">{t('workflow.commonSelectType')}</option>
                {(TXN_TYPES[app.application_type || app.applicationType] || []).map(type => <option key={type} value={type}>{(() => {
                  const translated = t(`workflow.transactionTypes.${type}`);
                  return translated === `workflow.transactionTypes.${type}` ? type.replace(/_/g, ' ') : translated;
                })()}</option>)}
              </select>
            </div>
            <button 
              className="btn btn-success" 
              onClick={handleCreateTxn} 
              disabled={!txnType || isCreatingTxn}
            >
              {isCreatingTxn ? t('workflow.creating') : t('workflow.createTransaction')}
            </button>
          </div>
        </div>
      )}

      {showUploadModal && (
        <div className="modal-overlay" onClick={() => setShowUploadModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h3 className="modal-title">{t('workflow.uploadDocument')}</h3>
              <button onClick={() => setShowUploadModal(false)}>×</button>
            </div>
            <form onSubmit={handleUploadDocument}>
              <div className="form-group">
                <label>{t('workflow.documentCategoryRequired')}</label>
                <select 
                  className="form-control"
                  value={uploadData.category}
                  onChange={(e) => setUploadData({...uploadData, category: e.target.value})}
                  required
                >
                  <option value="APPLICANT">{t('workflow.applicantDocument')}</option>
                  <option value="PARCEL">{t('workflow.parcelDocument')}</option>
                  <option value="RRR">{t('workflow.rrrDocument')}</option>
                </select>
              </div>
              
              <div className="form-group">
                <label>{t('workflow.documentTypeRequired')}</label>
                <input 
                  className="form-control"
                  placeholder={t('workflow.documentTypeExample')}
                  value={uploadData.document_type}
                  onChange={(e) => setUploadData({...uploadData, document_type: e.target.value})}
                  required
                />
              </div>

              <div className="form-group">
                <label>{t('workflow.referenceAutoOptional')}</label>
                <input 
                  className="form-control"
                  placeholder={t('workflow.referenceAutoPlaceholder')}
                  value={uploadData.reference_number}
                  onChange={(e) => setUploadData({...uploadData, reference_number: e.target.value})}
                />
                <small style={{ color: '#6c757d', display: 'block', marginTop: '0.25rem' }}>
                  {t('workflow.leaveEmptyAuto')}
                </small>
              </div>

              <div className="form-group">
                <label>{t('workflow.description')}</label>
                <textarea 
                  className="form-control"
                  rows="3"
                  placeholder={t('workflow.notesDescription')}
                  value={uploadData.description}
                  onChange={(e) => setUploadData({...uploadData, description: e.target.value})}
                />
              </div>

              <div className="form-group">
                <label>{t('workflow.selectFileRequired')}</label>
                <input 
                  type="file"
                  className="form-control"
                  onChange={(e) => setUploadData({...uploadData, file: e.target.files[0]})}
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  required
                />
                <small style={{ color: '#6c757d', display: 'block', marginTop: '0.25rem' }}>
                  {t('workflow.acceptedFileFormats')}
                </small>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                <button 
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowUploadModal(false)}
                  disabled={isUploading}
                >
                  {t('workflow.cancel')}
                </button>
                <button 
                  type="submit"
                  className="btn btn-success"
                  disabled={isUploading || !uploadData.file || !uploadData.document_type}
                >
                  <Upload size={16} /> {isUploading ? t('workflow.uploading') : t('workflow.uploadDocument')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document Viewer Modal */}
      {viewDoc && (
        <div className="modal-overlay" onClick={() => setViewDoc(null)}>
          <div className="modal" style={{ maxWidth: '850px', width: '92%' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={20} className="text-blue-600" /> 
                {t('workflow.documentPreview')}: {viewDoc.document_type || viewDoc.documentType}
              </h3>
              <button onClick={() => setViewDoc(null)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: '#64748b' }}>×</button>
            </div>
            
            <div className="modal-body" style={{ padding: '1rem 0' }}>
              <div style={{ background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '8px', marginBottom: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem', fontSize: '0.85rem', border: '1px solid #e2e8f0' }}>
                <div><strong>{t('workflow.category')}</strong> {viewDoc.category}</div>
                <div><strong>{t('workflow.referenceNumber')}</strong> {viewDoc.reference_number || viewDoc.referenceNumber || t('workflow.commonNA')}</div>
                <div><strong>{t('workflow.fileName')}</strong> {viewDoc.file_name || viewDoc.fileName || t('workflow.documentType')}</div>
                <div><strong>{t('workflow.uploaded')}</strong> {(viewDoc.created_at || viewDoc.createdAt) ? new Date(viewDoc.created_at || viewDoc.createdAt).toLocaleDateString() : t('workflow.commonNA')}</div>
              </div>

              <div style={{ minHeight: '400px', maxHeight: '580px', background: '#0f172a', borderRadius: '8px', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'stretch', width: '100%' }}>
                {(() => {
                  const token = localStorage.getItem('crprs_token');
                  const previewUrl = `/api/documents/${viewDoc.id}/preview?token=${token}`;
                  const mime = (viewDoc.mime_type || viewDoc.mimeType || '').toLowerCase();
                  const fileName = (viewDoc.file_name || viewDoc.fileName || '').toLowerCase();
                  const ext = fileName.split('.').pop();

                  // Images — render directly so they fill the dark background nicely
                  if (mime.startsWith('image/') || /^(jpg|jpeg|png|gif|webp|bmp|svg)$/.test(ext)) {
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, padding: '1rem' }}>
                        <img
                          src={`/api/documents/${viewDoc.id}/preview?token=${token}`}
                          alt={viewDoc.document_type}
                          style={{ maxWidth: '100%', maxHeight: '540px', objectFit: 'contain', borderRadius: 4 }}
                        />
                      </div>
                    );
                  }

                  // Everything else (PDF, docx, xlsx, txt, etc.) — use the /preview endpoint in an iframe
                  // The backend converts/serves each type appropriately
                  return (
                    <iframe
                      src={previewUrl}
                      title={t('workflow.previewDocument')}
                      width="100%"
                      height="540px"
                      style={{ border: 'none', background: '#fff', display: 'block' }}
                    />
                  );
                })()}
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
              <button 
                className="btn btn-secondary"
                onClick={() => {
                  const token = localStorage.getItem('crprs_token');
                  window.open(`/api/documents/${viewDoc.id}/view?token=${token}`, '_blank');
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <ExternalLink size={16} /> {t('workflow.openNewTab')}
              </button>
              <button 
                className="btn btn-primary" 
                onClick={() => handleDownload(viewDoc)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <Download size={16} /> {t('workflow.download')}
              </button>
              <button className="btn btn-outline" onClick={() => setViewDoc(null)}>{t('workflow.close')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}