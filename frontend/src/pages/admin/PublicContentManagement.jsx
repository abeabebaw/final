import React, { useEffect, useRef, useState } from 'react';
import API from '../../api/client';
import toast from 'react-hot-toast';
import {
  Globe,
  Megaphone,
  Briefcase,
  FileText,
  Plus,
  Download,
  Edit2,
  Trash2,
  Upload,
  Eye,
  EyeOff,
  X,
  Save,
} from 'lucide-react';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const tabs = [
  { key: 'announcements', label: 'Announcements', singular: 'Announcement', icon: Megaphone },
  { key: 'services', label: 'Services', singular: 'Service', icon: Briefcase },
  { key: 'documents', label: 'Documents', singular: 'Document', icon: FileText },
];

const initialForms = {
  announcements: {
    title: '',
    content: '',
    category: 'NEWS',
    is_published: true,
  },
  services: {
    service_name: '',
    description: '',
    required_documents: '',
    fee_amount: '',
    processing_time_hours: '',
  },
  documents: {
    title: '',
    description: '',
    document_category: 'GENERAL',
    existingFileName: '',
    existingMimeType: '',
  },
};

function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!num || Number.isNaN(num)) return '';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function getDocumentDownloadUrl(item) {
  const rawPath = item.file_path || item.filePath;
  if (rawPath && /^https?:\/\//i.test(rawPath)) {
    return rawPath;
  }
  if (item.id && UUID_REGEX.test(item.id)) {
    return `/api/public/documents/${item.id}/download`;
  }
  return rawPath || null;
}

export default function PublicContentManagement() {
  const [activeTab, setActiveTab] = useState('announcements');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [publicContent, setPublicContent] = useState({
    announcements: [],
    services: [],
    documents: [],
  });
  const [forms, setForms] = useState(initialForms);
  const [editing, setEditing] = useState({ announcements: null, services: null, documents: null });
  const [selectedFile, setSelectedFile] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetchPublicContent();
  }, []);

  const fetchPublicContent = async () => {
    try {
      setLoading(true);
      const [announcementsRes, servicesRes, documentsRes] = await Promise.all([
        API.get('/public/admin/announcements'),
        API.get('/public/admin/services'),
        API.get('/public/admin/documents'),
      ]);

      setPublicContent({
        announcements: Array.isArray(announcementsRes.data) ? announcementsRes.data : [],
        services: Array.isArray(servicesRes.data) ? servicesRes.data : [],
        documents: Array.isArray(documentsRes.data) ? documentsRes.data : [],
      });
    } catch (error) {
      setPublicContent({
        announcements: [
          {
            id: 'sample-1',
            title: 'New title certificate guideline',
            content: 'Updated policy for duplicate title certificate requests.',
            category: 'NEWS',
            is_published: true,
          },
        ],
        services: [
          {
            id: 'sample-2',
            service_name: 'First Registration of Real Property',
            required_documents: 'Kebele ID, Adjudication Certificate',
            fee_amount: 500,
            processing_time_hours: 120,
          },
        ],
        documents: [
          {
            id: 'sample-3',
            title: 'Land Registration Regulation 324/2014',
            document_category: 'LEGAL',
            file_path: '#',
            file_name: 'Land Registration Regulation 324_2014.pdf',
          },
        ],
      });
      toast.error('Unable to load public content. Showing example data.');
    } finally {
      setLoading(false);
    }
  };

  const updateForm = (type, field, value) => {
    setForms((prev) => ({
      ...prev,
      [type]: {
        ...prev[type],
        [field]: value,
      },
    }));
  };

  const resetForm = (type) => {
    setForms((prev) => ({
      ...prev,
      [type]: initialForms[type],
    }));
    setEditing((prev) => ({
      ...prev,
      [type]: null,
    }));
    if (type === 'documents') {
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    setSelectedFile(file);
  };

  const handleClearFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleEdit = (type, item) => {
    setEditing((prev) => ({ ...prev, [type]: item.id }));

    if (type === 'announcements') {
      setForms((prev) => ({
        ...prev,
        announcements: {
          title: item.title || '',
          content: item.content || '',
          category: item.category || 'NEWS',
          is_published: item.is_published !== undefined ? Boolean(item.is_published) : true,
        },
      }));
      return;
    }

    if (type === 'services') {
      setForms((prev) => ({
        ...prev,
        services: {
          service_name: item.service_name || item.serviceName || '',
          description: item.description || '',
          required_documents: item.required_documents || item.requiredDocuments || '',
          fee_amount: item.fee_amount ?? item.feeAmount ?? '',
          processing_time_hours: item.processing_time_hours ?? item.processingTimeHours ?? '',
        },
      }));
      return;
    }

    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setForms((prev) => ({
      ...prev,
      documents: {
        title: item.title || '',
        description: item.description || '',
        document_category: item.document_category || item.documentCategory || 'GENERAL',
        existingFileName: item.file_name || item.fileName || '',
        existingMimeType: item.mime_type || item.mimeType || '',
      },
    }));
  };

  const handleToggleAnnouncementStatus = async (item) => {
    try {
      const nextStatus = !item.is_published;
      const { data } = await API.put(`/public/admin/announcements/${item.id}`, {
        is_published: nextStatus,
      });
      setPublicContent((prev) => ({
        ...prev,
        announcements: prev.announcements.map((a) => (a.id === item.id ? data : a)),
      }));
      toast.success(nextStatus ? 'Announcement published' : 'Announcement moved to draft');
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Unable to update status';
      toast.error(message);
    }
  };

  const handleDelete = async (type, item) => {
    const labelMap = {
      announcements: 'announcement',
      services: 'service',
      documents: 'document',
    };
    const itemName = item.title || item.service_name || item.serviceName || labelMap[type];
    if (!window.confirm(`Are you sure you want to delete "${itemName}"?`)) {
      return;
    }

    try {
      await API.delete(`/public/admin/${type}/${item.id}`);
      setPublicContent((prev) => ({
        ...prev,
        [type]: prev[type].filter((entry) => entry.id !== item.id),
      }));
      if (editing[type] === item.id) {
        resetForm(type);
      }
      toast.success(`${tabs.find((t) => t.key === type)?.singular} deleted successfully`);
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Unknown error';
      toast.error(`Unable to delete: ${message}`);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const editingId = editing[activeTab];
    const singularLabel = tabs.find((tab) => tab.key === activeTab)?.singular || 'Item';

    if (activeTab === 'announcements') {
      const payload = {
        title: forms.announcements.title.trim(),
        content: forms.announcements.content.trim(),
        category: forms.announcements.category,
        is_published: forms.announcements.is_published,
      };
      if (!payload.title || !payload.content) {
        toast.error('Title and content are required');
        return;
      }

      try {
        setSubmitting(true);
        if (editingId) {
          const { data } = await API.put(`/public/admin/announcements/${editingId}`, payload);
          setPublicContent((prev) => ({
            ...prev,
            announcements: prev.announcements.map((a) => (a.id === editingId ? data : a)),
          }));
          toast.success('Announcement updated successfully');
        } else {
          const { data } = await API.post('/public/admin/announcements', payload);
          setPublicContent((prev) => ({
            ...prev,
            announcements: [data, ...prev.announcements],
          }));
          toast.success('Announcement saved successfully');
        }
        resetForm('announcements');
      } catch (error) {
        const message = error.response?.data?.message || error.message || 'Unknown error';
        toast.error(`Unable to save: ${message}`);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (activeTab === 'services') {
      const payload = {
        service_name: forms.services.service_name.trim(),
        description: forms.services.description,
        required_documents: forms.services.required_documents,
        fee_amount: forms.services.fee_amount === '' ? 0 : Number(forms.services.fee_amount),
        processing_time_hours:
          forms.services.processing_time_hours === '' ? 0 : Number(forms.services.processing_time_hours),
      };
      if (!payload.service_name) {
        toast.error('Service name is required');
        return;
      }

      try {
        setSubmitting(true);
        if (editingId) {
          const { data } = await API.put(`/public/admin/services/${editingId}`, payload);
          setPublicContent((prev) => ({
            ...prev,
            services: prev.services.map((s) => (s.id === editingId ? data : s)),
          }));
          toast.success('Service updated successfully');
        } else {
          const { data } = await API.post('/public/admin/services', payload);
          setPublicContent((prev) => ({
            ...prev,
            services: [data, ...prev.services],
          }));
          toast.success('Service saved successfully');
        }
        resetForm('services');
      } catch (error) {
        const message = error.response?.data?.message || error.message || 'Unknown error';
        toast.error(`Unable to save: ${message}`);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Documents tab (multipart file upload)
    if (!forms.documents.title.trim()) {
      toast.error('Document title is required');
      return;
    }

    if (!editingId && !selectedFile) {
      toast.error('Please select a document file to upload');
      return;
    }

    const formData = new FormData();
    formData.append('title', forms.documents.title.trim());
    formData.append('document_category', forms.documents.document_category);
    formData.append('description', forms.documents.description || '');
    if (selectedFile) {
      formData.append('file', selectedFile);
    }

    try {
      setSubmitting(true);
      if (editingId) {
        const { data } = await API.put(`/public/admin/documents/${editingId}`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setPublicContent((prev) => ({
          ...prev,
          documents: prev.documents.map((d) => (d.id === editingId ? data : d)),
        }));
        toast.success(`${singularLabel} updated successfully`);
      } else {
        const { data } = await API.post('/public/admin/documents', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setPublicContent((prev) => ({
          ...prev,
          documents: [data, ...prev.documents],
        }));
        toast.success(`${singularLabel} uploaded successfully`);
      }
      resetForm('documents');
    } catch (error) {
      const message = error.response?.data?.message || error.message || 'Unknown error';
      console.error('Unable to save document:', error);
      toast.error(`Unable to save: ${message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const renderTable = () => {
    const items = publicContent[activeTab] || [];

    if (activeTab === 'announcements') {
      return (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600">
                <th className="p-3">Title</th>
                <th className="p-3">Category</th>
                <th className="p-3">Status</th>
                <th className="p-3">Published</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No announcements yet.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    className={`border-t border-slate-200 hover:bg-slate-50 ${
                      editing.announcements === item.id ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <td className="p-3 font-bold text-slate-900">{item.title}</td>
                    <td className="p-3">{item.category || 'NEWS'}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          item.is_published
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {item.is_published ? 'Visible' : 'Draft'}
                      </span>
                    </td>
                    <td className="p-3">
                      {item.published_at ? new Date(item.published_at).toLocaleDateString() : 'Today'}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleAnnouncementStatus(item)}
                          title={item.is_published ? 'Move to Draft' : 'Publish'}
                          className={`p-1.5 rounded transition ${
                            item.is_published
                              ? 'text-amber-600 hover:bg-amber-50'
                              : 'text-emerald-600 hover:bg-emerald-50'
                          }`}
                        >
                          {item.is_published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit('announcements', item)}
                          title="Edit Announcement"
                          className="p-1.5 rounded text-blue-600 hover:bg-blue-50 transition"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete('announcements', item)}
                          title="Delete Announcement"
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
      );
    }

    if (activeTab === 'services') {
      return (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600">
                <th className="p-3">Service</th>
                <th className="p-3">Fee</th>
                <th className="p-3">Processing Time</th>
                <th className="p-3">Required Documents</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No services yet.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    className={`border-t border-slate-200 hover:bg-slate-50 ${
                      editing.services === item.id ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <td className="p-3 font-bold text-slate-900">{item.service_name || item.serviceName}</td>
                    <td className="p-3">
                      {item.fee_amount || item.feeAmount ? `ETB ${item.fee_amount || item.feeAmount}` : 'ETB 0'}
                    </td>
                    <td className="p-3">
                      {item.processing_time_hours || item.processingTimeHours
                        ? `${item.processing_time_hours || item.processingTimeHours} hrs`
                        : 'N/A'}
                    </td>
                    <td className="p-3">{item.required_documents || item.requiredDocuments || 'N/A'}</td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleEdit('services', item)}
                          title="Edit Service"
                          className="p-1.5 rounded text-blue-600 hover:bg-blue-50 transition"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete('services', item)}
                          title="Delete Service"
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
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 text-slate-600">
              <th className="p-3">Title</th>
              <th className="p-3">Category</th>
              <th className="p-3">File</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-center text-slate-500">
                  No documents uploaded yet.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const downloadUrl = getDocumentDownloadUrl(item);
                return (
                  <tr
                    key={item.id}
                    className={`border-t border-slate-200 hover:bg-slate-50 ${
                      editing.documents === item.id ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <td className="p-3 font-bold text-slate-900">{item.title}</td>
                    <td className="p-3">{item.document_category || item.documentCategory || 'GENERAL'}</td>
                    <td className="p-3">
                      <div className="font-medium text-slate-700">
                        {item.file_name || item.fileName || 'Document'}
                      </div>
                      {(item.file_size || item.mime_type) && (
                        <div className="text-[11px] text-slate-400">
                          {[formatFileSize(item.file_size), item.mime_type].filter(Boolean).join(' • ')}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {downloadUrl && downloadUrl !== '#' && (
                          <a
                            href={downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="Download Document"
                            className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50 transition"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleEdit('documents', item)}
                          title="Edit Document"
                          className="p-1.5 rounded text-blue-600 hover:bg-blue-50 transition"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete('documents', item)}
                          title="Delete Document"
                          className="p-1.5 rounded text-red-600 hover:bg-red-50 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const renderForm = () => {
    const isEditing = Boolean(editing[activeTab]);

    if (activeTab === 'announcements') {
      return (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
            <input
              value={forms.announcements.title}
              onChange={(e) => updateForm('announcements', 'title', e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
              placeholder="Announcement title"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
            <select
              value={forms.announcements.category}
              onChange={(e) => updateForm('announcements', 'category', e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
            >
              <option value="NEWS">News</option>
              <option value="REGISTRATION">Registration</option>
              <option value="SURVEY">Survey</option>
              <option value="NOTICE">Notice</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Content</label>
            <textarea
              value={forms.announcements.content}
              onChange={(e) => updateForm('announcements', 'content', e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg h-28 bg-white text-xs"
              placeholder="Write the public announcement here"
              required
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={forms.announcements.is_published}
              onChange={(e) => updateForm('announcements', 'is_published', e.target.checked)}
            />
            Publish for public view
          </label>
          <div className="flex gap-2">
            {isEditing && (
              <button
                type="button"
                onClick={() => resetForm('announcements')}
                className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-semibold text-xs"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white py-2.5 rounded-lg font-semibold text-xs flex justify-center items-center gap-2"
            >
              {isEditing ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {isEditing ? 'Update Announcement' : 'Add Announcement'}
            </button>
          </div>
        </form>
      );
    }

    if (activeTab === 'services') {
      return (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Service Name</label>
            <input
              value={forms.services.service_name}
              onChange={(e) => updateForm('services', 'service_name', e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
              placeholder="First Registration of Real Property"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              value={forms.services.description}
              onChange={(e) => updateForm('services', 'description', e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg h-24 bg-white text-xs"
              placeholder="Service summary"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Required Documents</label>
            <input
              value={forms.services.required_documents}
              onChange={(e) => updateForm('services', 'required_documents', e.target.value)}
              className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
              placeholder="Kebele ID, Adjudication Certificate"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Fee (ETB)</label>
              <input
                type="number"
                value={forms.services.fee_amount}
                onChange={(e) => updateForm('services', 'fee_amount', e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
                placeholder="500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Processing Time (hrs)</label>
              <input
                type="number"
                value={forms.services.processing_time_hours}
                onChange={(e) => updateForm('services', 'processing_time_hours', e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
                placeholder="120"
              />
            </div>
          </div>
          <div className="flex gap-2">
            {isEditing && (
              <button
                type="button"
                onClick={() => resetForm('services')}
                className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-semibold text-xs"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white py-2.5 rounded-lg font-semibold text-xs flex justify-center items-center gap-2"
            >
              {isEditing ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {isEditing ? 'Update Service' : 'Add Service'}
            </button>
          </div>
        </form>
      );
    }

    return (
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Document Title</label>
          <input
            value={forms.documents.title}
            onChange={(e) => updateForm('documents', 'title', e.target.value)}
            className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
            placeholder="Land Registration Regulation 324/2014"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Document Category</label>
          <select
            value={forms.documents.document_category}
            onChange={(e) => updateForm('documents', 'document_category', e.target.value)}
            className="w-full p-2.5 border border-slate-300 rounded-lg bg-white text-xs"
          >
            <option value="LEGAL">Legal</option>
            <option value="FORM">Form</option>
            <option value="GENERAL">General</option>
            <option value="GUIDELINE">Guideline</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
          <textarea
            value={forms.documents.description}
            onChange={(e) => updateForm('documents', 'description', e.target.value)}
            className="w-full p-2.5 border border-slate-300 rounded-lg h-20 bg-white text-xs"
            placeholder="Optional document summary"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Upload Document File {isEditing ? '(Optional replacement)' : '*'}
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.txt"
            onChange={handleFileChange}
            className="hidden"
            id="public-doc-file-input"
          />
          <label
            htmlFor="public-doc-file-input"
            className="flex flex-col items-center justify-center w-full p-4 border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-lg bg-white cursor-pointer transition text-center"
          >
            <Upload className="w-6 h-6 text-blue-600 mb-1.5" />
            <span className="text-xs font-semibold text-slate-700">
              {selectedFile ? 'Click to change selected file' : 'Click to select a file from your device'}
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5">
              PDF, DOC, DOCX, XLS, XLSX, JPG, PNG, TXT (max 50MB)
            </span>
          </label>

          {selectedFile && (
            <div className="mt-2 p-2.5 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-blue-950 truncate">{selectedFile.name}</div>
                <div className="text-[11px] text-blue-700">
                  {[formatFileSize(selectedFile.size), selectedFile.type || 'Unknown type'].filter(Boolean).join(' • ')}
                </div>
              </div>
              <button
                type="button"
                onClick={handleClearFile}
                title="Remove selected file"
                className="p-1 text-blue-700 hover:bg-blue-100 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {!selectedFile && isEditing && forms.documents.existingFileName && (
            <div className="mt-2 p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-xs text-slate-700">
              Current file: <span className="font-semibold">{forms.documents.existingFileName}</span>
            </div>
          )}
        </div>
        <div className="flex gap-2">
          {isEditing && (
            <button
              type="button"
              onClick={() => resetForm('documents')}
              className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg font-semibold text-xs"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 bg-blue-900 hover:bg-blue-800 disabled:opacity-60 text-white py-2.5 rounded-lg font-semibold text-xs flex justify-center items-center gap-2"
          >
            {isEditing ? <Save className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
            {isEditing ? 'Update Document' : 'Upload Document'}
          </button>
        </div>
      </form>
    );
  };

  const currentTabMeta = tabs.find((tab) => tab.key === activeTab);
  const isEditingCurrent = Boolean(editing[activeTab]);

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Globe className="w-6 h-6 text-blue-600" /> Public Content Management
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage the public pages for announcements, services, and downloadable documents.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition ${
                  active ? 'bg-blue-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[1.3fr_0.7fr] gap-6">
          <div className="overflow-hidden border border-slate-200 rounded-xl">
            <div className="bg-slate-50 p-3 border-b border-slate-200 text-xs font-bold text-slate-700 uppercase tracking-wide">
              {currentTabMeta?.label} List
            </div>
            <div className="p-4">
              {loading ? (
                <div className="text-sm text-slate-500">Loading public content...</div>
              ) : (
                renderTable()
              )}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50">
            <div className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-700">
              {isEditingCurrent ? `Edit ${currentTabMeta?.singular}` : `Add New ${currentTabMeta?.singular}`}
            </div>
            {renderForm()}
          </div>
        </div>
      </div>
    </div>
  );
}
