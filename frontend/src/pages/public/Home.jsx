import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import API from '../../api/client';
import { useLanguage } from '../../i18n/LanguageContext';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import {
  isPublicServicesUpdatedStorageEvent,
  PUBLIC_SERVICES_UPDATED_EVENT,
} from '../../utils/publicContentEvents';
import { 
  Globe, FileText, MapPin, Newspaper, Search, Download, Layers, Map as MapIcon, 
  HelpCircle, Settings, Shield, Plus, Info, X, ExternalLink, CheckCircle, Clock, Eye
} from 'lucide-react';
import toast from 'react-hot-toast';

export default function PublicHome() {
  const { t, language } = useLanguage();
  const [activePortalTab, setActivePortalTab] = useState('home'); // home, status, layers, documents, services, announcements, admin
  const [announcements, setAnnouncements] = useState([]);
  const [publicServices, setPublicServices] = useState([]);
  const [publicDocuments, setPublicDocuments] = useState([]);
  const [previewDocument, setPreviewDocument] = useState(null);
  
  // Application Status Tracking State
  const [searchAppId, setSearchAppId] = useState('');
  const [statusResult, setStatusResult] = useState(null);
  const [isSearchingStatus, setIsSearchingStatus] = useState(false);

  useEffect(() => {
    fetchPublicData();
  }, []);

  useEffect(() => {
    const refreshServices = async () => {
      try {
        const { data } = await API.get('/public/services');
        setPublicServices(Array.isArray(data) ? data : []);
      } catch (error) {
        toast.error(error.response?.data?.message || error.message || t('searchApplicationFailed'));
      }
    };
    const handleStorage = (event) => {
      if (isPublicServicesUpdatedStorageEvent(event)) {
        refreshServices();
      }
    };

    window.addEventListener(PUBLIC_SERVICES_UPDATED_EVENT, refreshServices);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(PUBLIC_SERVICES_UPDATED_EVENT, refreshServices);
      window.removeEventListener('storage', handleStorage);
    };
  }, [t]);

  const fetchPublicData = async () => {
    try {
      const [announcementsRes, servicesRes, documentsRes] = await Promise.all([
        API.get('/public/announcements'),
        API.get('/public/services'),
        API.get('/public/documents')
      ]);

      setAnnouncements(Array.isArray(announcementsRes.data) ? announcementsRes.data : []);
      setPublicServices(Array.isArray(servicesRes.data) ? servicesRes.data : []);
      setPublicDocuments(Array.isArray(documentsRes.data) ? documentsRes.data : []);
    } catch (err) {
      setAnnouncements([
        { id: '1', title: 'New Title Certificate Standard Issued', title_am: 'አዲስ የይዞታ ማረጋገጫ ደረጃ ወጥቷል', published_at: new Date(), content: 'FULLPRIA has officially issued updated security features for national title certificates.', content_am: 'FULLPRIA ለብሔራዊ የይዞታ ማረጋገጫዎች የተዘመኑ የደህንነት ባህሪያትን በይፋ አውጥቷል።' },
        { id: '2', title: 'Kombolcha City Cadastre System', title_am: 'የኮምቦልቻ ከተማ ካዳስተር ስርዓት', published_at: new Date(), content: 'Digital land registration and cadastral services for Kombolcha City.', content_am: 'ለኮምቦልቻ ከተማ ዲጂታል የመሬት ምዝገባ እና የካዳስተር አገልግሎቶች።' }
      ]);
      setPublicServices([]);
      setPublicDocuments([
        { id: 'doc-1', title: 'Land Registration Regulation 324/2014', title_am: 'የመሬት ምዝገባ ደንብ 324/2014', document_category: 'Legal Framework', document_category_am: 'የሕግ ማዕቀፍ', file_path: '#', file_name: 'Land Registration Regulation 324_2014.pdf' },
        { id: 'doc-2', title: 'First Registration Service Application Form 19', title_am: 'የመጀመሪያ ምዝገባ አገልግሎት ማመልከቻ ቅጽ 19', document_category: 'Application Form', document_category_am: 'የማመልከቻ ቅጽ', file_path: '#', file_name: 'Form_19.pdf' }
      ]);
    }
  };

  const handleTrackApplication = async (e) => {
    e.preventDefault();
    const applicationId = searchAppId.trim();
    if (!applicationId) {
      toast.error(t('pleaseProvideApplicationId'));
      return;
    }

    setStatusResult(null);
    setIsSearchingStatus(true);
    try {
      const { data } = await API.get('/public/application-status', {
        params: { applicationId },
      });
      const returnedApplicationId = data?.application_number || data?.applicationNumber;

      if (
        typeof returnedApplicationId !== 'string' ||
        returnedApplicationId.trim().toUpperCase() !== applicationId.toUpperCase()
      ) {
        toast.error(t('applicationNotFound'));
        return;
      }

      setStatusResult(data);
      toast.success(t('applicationStatusRetrieved'));
    } catch (error) {
      setStatusResult(null);
      toast.error(
        error.response?.status === 404
          ? t('applicationNotFound')
          : error.response?.data?.message || t('searchApplicationFailed')
      );
    } finally {
      setIsSearchingStatus(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col font-sans">
      {/* Top Header / Portal Navbar */}
      <header className="bg-slate-900 text-white shadow-md border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 h-16 flex justify-between items-center text-xs">
          <div className="flex items-center gap-3">
            <Globe className="w-6 h-6 text-blue-400" />
            <div>
              <div className="font-bold text-sm tracking-wide text-white">{t('portalTitle')}</div>
              <div className="text-[10px] text-slate-400">{t('portalDescription')}</div>
            </div>
          </div>

          <nav className="flex items-center gap-5 font-medium">
            <button onClick={() => setActivePortalTab('home')} className={`hover:text-blue-400 transition ${activePortalTab==='home'?'text-blue-400 border-b-2 border-blue-400 pb-1':''}`}>{t('home')}</button>
            <button onClick={() => setActivePortalTab('status')} className={`hover:text-blue-400 transition ${activePortalTab==='status'?'text-blue-400 border-b-2 border-blue-400 pb-1':''}`}>{t('applicationStatus')}</button>
            <button onClick={() => setActivePortalTab('services')} className={`hover:text-blue-400 transition ${activePortalTab==='services'?'text-blue-400 border-b-2 border-blue-400 pb-1':''}`}>{t('services')}</button>
            <button onClick={() => setActivePortalTab('documents')} className={`hover:text-blue-400 transition ${activePortalTab==='documents'?'text-blue-400 border-b-2 border-blue-400 pb-1':''}`}>{t('documents')}</button>
            <button onClick={() => setActivePortalTab('announcements')} className={`hover:text-blue-400 transition ${activePortalTab==='announcements'?'text-blue-400 border-b-2 border-blue-400 pb-1':''}`}>{t('announcements')}</button>
            <LanguageSwitcher />
            <Link to="/login" className="px-3 py-1.5 bg-blue-700 hover:bg-blue-600 text-white rounded font-semibold flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" /> {t('staffLogin')}
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Portal Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6">
        {/* HERO SECTION */}
        {activePortalTab === 'home' && (
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white p-10 rounded-2xl shadow-xl relative overflow-hidden text-center space-y-4">
              <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">{t('landRegistry')}</h1>
              <p className="max-w-2xl mx-auto text-slate-300 text-xs md:text-sm leading-relaxed">
                {t('portalIntroduction')}
              </p>
              <div className="flex justify-center gap-4 pt-2">
                <button onClick={() => setActivePortalTab('status')} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-semibold text-xs flex items-center gap-2 shadow-lg">
                  <Search className="w-4 h-4" /> {t('trackApplicationStatus')}
                </button>
                <button onClick={() => setActivePortalTab('documents')} className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-semibold text-xs flex items-center gap-2 shadow-lg">
                  <Download className="w-4 h-4" /> {t('downloadForms')}
                </button>
              </div>
            </div>

            {/* Quick Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div onClick={() => setActivePortalTab('status')} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition cursor-pointer text-center space-y-2">
                <Clock className="w-10 h-10 text-amber-500 mx-auto" />
                <h3 className="font-bold text-slate-900 text-sm">{t('applicationTracking')}</h3>
                <p className="text-xs text-slate-500">Track the real-time processing status of your land registration application using your unique App ID.</p>
              </div>

              <div onClick={() => setActivePortalTab('services')} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition cursor-pointer text-center space-y-2">
                <FileText className="w-10 h-10 text-blue-600 mx-auto" />
                <h3 className="font-bold text-slate-900 text-sm">{t('registryServices')}</h3>
                <p className="text-xs text-slate-500">Review required supporting documents, fees, and service standard lead times for all 12 land registry services.</p>
              </div>

              <div onClick={() => setActivePortalTab('documents')} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition cursor-pointer text-center space-y-2">
                <Download className="w-10 h-10 text-emerald-600 mx-auto" />
                <h3 className="font-bold text-slate-900 text-sm">{t('downloadableLawsForms')}</h3>
                <p className="text-xs text-slate-500">Download official registration directives, proclamations, regulations, and official applicant forms in PDF.</p>
              </div>
            </div>
          </div>
        )}

        {/* APPLICATION STATUS TRACKER TAB */}
        {activePortalTab === 'status' && (
          <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm max-w-2xl mx-auto space-y-6">
            <div className="text-center space-y-2">
              <h2 className="text-xl font-bold text-slate-900 flex justify-center items-center gap-2">
                <Search className="w-6 h-6 text-blue-600" /> {t('searchApplicationStatus')}
              </h2>
              <p className="text-xs text-slate-500">{t('enterCityApplicationId')}</p>
            </div>

            <form onSubmit={handleTrackApplication} className="space-y-4 text-xs">
              <div>
                <span className="block font-semibold text-slate-700 mb-1">{t('registryCity')}:</span>
                <div className="w-full p-2.5 border border-slate-300 rounded-lg bg-slate-100">{t('registryPortalCity')}</div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">{t('applicationIdNumber')} *:</label>
                <input
                  type="text"
                  value={searchAppId}
                  onChange={e => {
                    setSearchAppId(e.target.value);
                    setStatusResult(null);
                  }}
                  placeholder={t('applicationIdExample')}
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
                  maxLength={50}
                  disabled={isSearchingStatus}
                  required
                />
              </div>

              <button type="submit" disabled={isSearchingStatus} className="w-full py-2.5 bg-blue-900 hover:bg-blue-800 text-white font-bold rounded-lg text-xs flex justify-center items-center gap-2 shadow">
                <Search className="w-4 h-4" /> {isSearchingStatus ? t('searchingRegistry') : t('searchStatus')}
              </button>
            </form>

            {statusResult && (
              <div className="mt-6 border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-3 text-xs">
                <div className="font-bold text-slate-900 text-sm border-b border-slate-200 pb-2 flex justify-between items-center">
                  <span>{t('result')}: {statusResult.applicationNumber || statusResult.application_number}</span>
                  {(() => {
                    const status = statusResult.status || '';
                    const statusKey = `status_${status.toLowerCase()}`;
                    const translatedStatus = t(statusKey);
                    return <span className={`badge badge-${status.toLowerCase()}`}>{translatedStatus === statusKey ? status : translatedStatus}</span>;
                  })()}
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-700">
                  <div><strong>{t('applicantNameLabel')}:</strong> {statusResult.applicantName || statusResult.applicant_name}</div>
                  <div><strong>{t('applicationTypeLabel')}:</strong> {statusResult.applicationType || statusResult.application_type}</div>
                  <div><strong>{t('parcelCode')}:</strong> {statusResult.parcelCode || statusResult.parcel_code || t('notAvailable')}</div>
                  <div><strong>{t('registryCity')}:</strong> {statusResult.city || t('registryPortalCity')}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SERVICES CATALOG TAB */}
        {activePortalTab === 'services' && (
          <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex items-center gap-4 border-b border-slate-200 pb-5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
                <FileText className="h-6 w-6 text-blue-300" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-blue-700">{t('registryPortalCity')}</p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  {t('registryServices')}
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {publicServices.length === 0 ? (
                <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
                  <FileText className="mx-auto h-9 w-9 text-slate-400" />
                  <h3 className="mt-3 text-sm font-semibold text-slate-800">{t('noPublicServices')}</h3>
                  <p className="mt-1 text-xs text-slate-500">{t('publicServicesWillAppearHere')}</p>
                </div>
              ) : publicServices.map((service, idx) => {
                const serviceName = language === 'am'
                  ? (service.service_name_am || service.serviceNameAm || service.service_name || service.serviceName)
                  : (service.service_name || service.serviceName);
                const category = service.category || service.service_category;

                return (
                  <article
                    key={service.id || idx}
                    className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-lg"
                  >
                    <div className="flex min-h-36 flex-col justify-between gap-4 border-b border-slate-700 bg-slate-900 p-5 text-white">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-200">
                          {t('serviceName')}
                        </span>
                        {category && (
                          <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wide text-slate-100">
                            {category}
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-bold leading-snug sm:text-xl">
                        {serviceName || t('notAvailable')}
                      </h3>
                    </div>

                    <div className="flex flex-1 flex-col">
                      {service.description && (
                        <p className="flex-1 px-5 py-4 text-sm leading-relaxed text-slate-600">{service.description}</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* DOCUMENTS TAB */}
        {activePortalTab === 'documents' && (
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-3">
              <Download className="w-6 h-6 text-emerald-600" /> {t('downloadCenter')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {(publicDocuments.length ? publicDocuments : []).map((doc, idx) => {
                const rawPath = doc.file_path || doc.filePath;
                const isExternal = rawPath && /^https?:\/\//i.test(rawPath);
                const isUuid = doc.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(doc.id);
                const downloadHref = isExternal ? rawPath : (isUuid ? `/api/public/documents/${doc.id}/download` : (rawPath || '#'));
                const previewHref = isUuid ? `/api/public/documents/${doc.id}/download?inline=true` : (rawPath || '#');
                const documentTitle = language === 'am' ? (doc.title_am || doc.titleAm || doc.title) : doc.title;
                return (
                  <div key={doc.id || idx} className="p-4 border border-slate-200 rounded-lg flex items-center justify-between hover:border-blue-300 transition bg-slate-50">
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{documentTitle}</div>
                      <div className="text-slate-500 mt-1">{language === 'am' ? (doc.document_category_am || doc.documentCategoryAm || doc.document_category || doc.documentCategory || t('general')) : (doc.document_category || doc.documentCategory || t('general'))} | {(doc.mime_type || doc.mimeType || 'PDF').toUpperCase()}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {previewHref !== '#' && (
                        <button
                          type="button"
                          onClick={() => setPreviewDocument({ title: documentTitle, previewHref, downloadHref })}
                          className="px-3 py-1.5 border border-slate-300 hover:bg-slate-100 text-slate-700 rounded font-medium flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" /> {t('preview')}
                        </button>
                      )}
                      {downloadHref !== '#' && (
                        <a href={downloadHref} target="_blank" rel="noreferrer" className="px-3 py-1.5 bg-blue-900 hover:bg-blue-800 text-white rounded font-medium flex items-center gap-1.5">
                          <Download className="w-3.5 h-3.5" /> {t('download')}
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ANNOUNCEMENTS TAB */}
        {activePortalTab === 'announcements' && (
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2 border-b border-slate-200 pb-3">
              <Newspaper className="w-6 h-6 text-amber-500" /> {t('announcementsNews')}
            </h2>
            <div className="space-y-4 text-xs">
              {announcements.map(a => (
                <div key={a.id} className="p-4 border border-slate-200 rounded-lg bg-slate-50 space-y-1">
                  <h3 className="font-bold text-sm text-blue-900">{language === 'am' ? (a.title_am || a.title) : a.title}</h3>
                  {(a.category_am || a.category) && <div className="text-[10px] text-slate-500">{language === 'am' ? (a.category_am || a.category) : a.category}</div>}
                  <div className="text-[10px] text-slate-500">{t('published')}: {new Date(a.published_at || Date.now()).toLocaleDateString(language === 'am' ? 'am-ET' : 'en-ET')}</div>
                  <p className="text-slate-700 leading-relaxed pt-1">{language === 'am' ? (a.content_am || a.content) : a.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {previewDocument && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setPreviewDocument(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="document-preview-title"
            className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3">
              <h2 id="document-preview-title" className="truncate font-bold text-slate-900">
                {previewDocument.title}
              </h2>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={previewDocument.downloadHref}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 rounded bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                >
                  <Download className="h-3.5 w-3.5" /> {t('download')}
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDocument(null)}
                  aria-label={t('close')}
                  className="rounded p-2 text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe
              src={previewDocument.previewHref}
              title={previewDocument.title}
              className="min-h-0 flex-1 border-0"
            />
          </section>
        </div>
      )}

      {/* Portal Footer */}
      <footer className="bg-slate-900 text-slate-400 text-xs p-6 border-t border-slate-800 text-center">
        <div>{t('publicCopyright')}</div>
      </footer>
    </div>
  );
}