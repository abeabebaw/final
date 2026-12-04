const path = require('path');
const db = require('../config/db');
const storageService = require('../utils/storage');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'text/plain',
]);

function isExternalUrl(filePath) {
  return typeof filePath === 'string' && /^https?:\/\//i.test(filePath.trim());
}

function cleanupUploadedFile(file) {
  if (file?.path) {
    storageService.deleteLocalFile(file.path);
  }
}

exports.getAnnouncements = async (req, res, next) => {
  try {
    const result = await db.query("SELECT * FROM announcements WHERE is_published=TRUE ORDER BY published_at DESC");
    if (result.rows.length === 0) {
      // Default public announcements matching CRPRS Manual
      return res.json([
        {
          id: 'anc-1',
          title: 'Public Notice: Cadastral Boundary Survey in Kombolcha City',
          title_am: 'የሕዝብ ማስታወቂያ፡ በኮምቦልቻ ከተማ የካዳስተር ድንበር ቅየሳ',
          content: 'Cadastral surveying teams from the Real Property Registration Agency will conduct field verifications beginning next Monday.',
          category: 'SURVEY',
          is_published: true,
          published_at: new Date('2026-08-01')
        },
        {
          id: 'anc-2',
          title: 'Notice on Verification of Leasehold Titles and Conversions',
          title_am: 'የሊዝ ይዞታ ማረጋገጫ እና ምዝገባ ማስታወቂያ',
          content: 'Holders of provisional certificates are advised to present their documentation for formal title deed issuance.',
          category: 'REGISTRATION',
          is_published: true,
          published_at: new Date('2026-08-15')
        }
      ]);
    }
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.getServices = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM services ORDER BY service_name');
    if (result.rows.length === 0) {
      return res.json([
        { id: 'srv-1', service_name: 'First Registration of Real Property', fee_amount: 500, processing_days: 5, category: 'REGISTRATION' },
        { id: 'srv-2', service_name: 'Title Deed Extract / Duplicate Issuance', fee_amount: 250, processing_days: 2, category: 'TITLE' },
        { id: 'srv-3', service_name: 'Mortgage / Encumbrance Registration', fee_amount: 300, processing_days: 3, category: 'ENCUMBRANCE' },
        { id: 'srv-4', service_name: 'Cadastral Parcel Split & Merge Survey', fee_amount: 800, processing_days: 10, category: 'CADASTRE' }
      ]);
    }
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.getPublicDocuments = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM public_documents ORDER BY created_at DESC');
    if (result.rows.length === 0) {
      return res.json([
        {
          id: 'doc-1',
          title: 'Land Registration Regulation 324/2014',
          description: 'Official regulation governing land registration and title issuance.',
          document_category: 'LEGAL',
          file_path: '/uploads/land-registration-regulation.pdf',
          file_name: 'Land Registration Regulation 324_2014.pdf',
          mime_type: 'application/pdf',
          file_size: 450000,
          created_at: new Date('2026-08-01')
        },
        {
          id: 'doc-2',
          title: 'Registration Service Application Form 19',
          description: 'Application form for first-time title registration.',
          document_category: 'FORM',
          file_path: '/uploads/form-19.pdf',
          file_name: 'Form_19.pdf',
          mime_type: 'application/pdf',
          file_size: 280000,
          created_at: new Date('2026-08-10')
        }
      ]);
    }
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.getAnnouncementsAdmin = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM announcements ORDER BY published_at DESC, created_at DESC');
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.getServicesAdmin = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM services ORDER BY service_name ASC');
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.getPublicDocumentsAdmin = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM public_documents ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.createAnnouncement = async (req, res, next) => {
  try {
    const { title, content, category, is_published, published_at } = req.body;
    if (!title || !title.trim() || !content || !content.trim()) {
      return res.status(400).json({ message: 'Announcement title and content are required' });
    }

    const result = await db.query(
      `INSERT INTO announcements (title, content, category, is_published, published_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [title.trim(), content.trim(), category || 'NEWS', is_published !== undefined ? Boolean(is_published) : true, published_at || new Date(), req.user?.id || null]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
};

exports.updateAnnouncement = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Announcement not found' });
    }

    const existingRes = await db.query('SELECT * FROM announcements WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: 'Announcement not found' });
    }
    const existing = existingRes.rows[0];

    const { title, content, category, is_published, published_at } = req.body;
    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    const nextContent = content !== undefined ? String(content).trim() : existing.content;
    if (!nextTitle || !nextContent) {
      return res.status(400).json({ message: 'Announcement title and content are required' });
    }

    const nextCategory = category !== undefined ? category : existing.category;
    const nextPublished = is_published !== undefined ? Boolean(is_published) : existing.is_published;
    const nextPublishedAt = published_at !== undefined ? published_at : existing.published_at;

    const result = await db.query(
      `UPDATE announcements
       SET title = $1, content = $2, category = $3, is_published = $4, published_at = $5, updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [nextTitle, nextContent, nextCategory, nextPublished, nextPublishedAt, id]
    );

    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

exports.deleteAnnouncement = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Announcement not found' });
    }

    const result = await db.query('DELETE FROM announcements WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Announcement not found' });
    }

    res.json({ message: 'Announcement deleted successfully' });
  } catch (err) { next(err); }
};

exports.createService = async (req, res, next) => {
  try {
    const { service_name, description, required_documents, fee_amount, processing_time_hours } = req.body;
    if (!service_name || !service_name.trim()) {
      return res.status(400).json({ message: 'Service name is required' });
    }

    const result = await db.query(
      `INSERT INTO services (service_name, description, required_documents, fee_amount, processing_time_hours)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [service_name.trim(), description || '', required_documents || '', fee_amount || 0, processing_time_hours || 0]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
};

exports.updateService = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Service not found' });
    }

    const existingRes = await db.query('SELECT * FROM services WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: 'Service not found' });
    }
    const existing = existingRes.rows[0];

    const { service_name, description, required_documents, fee_amount, processing_time_hours } = req.body;
    const nextName = service_name !== undefined ? String(service_name).trim() : existing.service_name;
    if (!nextName) {
      return res.status(400).json({ message: 'Service name is required' });
    }

    const nextDescription = description !== undefined ? description : existing.description;
    const nextRequiredDocs = required_documents !== undefined ? required_documents : existing.required_documents;
    const nextFee = fee_amount !== undefined && fee_amount !== '' ? Number(fee_amount) : (fee_amount === '' ? 0 : existing.fee_amount);
    const nextHours = processing_time_hours !== undefined && processing_time_hours !== '' ? Number(processing_time_hours) : (processing_time_hours === '' ? 0 : existing.processing_time_hours);

    const result = await db.query(
      `UPDATE services
       SET service_name = $1, description = $2, required_documents = $3, fee_amount = $4, processing_time_hours = $5
       WHERE id = $6
       RETURNING *`,
      [nextName, nextDescription || '', nextRequiredDocs || '', nextFee || 0, nextHours || 0, id]
    );

    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

exports.deleteService = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Service not found' });
    }

    const result = await db.query('DELETE FROM services WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Service not found' });
    }

    res.json({ message: 'Service deleted successfully' });
  } catch (err) { next(err); }
};

exports.createPublicDocument = async (req, res, next) => {
  try {
    const { title, description, document_category, file_path, file_name, file_size, mime_type } = req.body;

    if (!title || !title.trim()) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Document title is required' });
    }

    if (req.file) {
      if (!ALLOWED_DOCUMENT_MIMES.has(req.file.mimetype)) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({ message: 'Unsupported file type. Allowed: PDF, DOC, DOCX, XLS, XLSX, JPG, PNG, TXT' });
      }
    } else if (!file_path || !file_path.trim()) {
      return res.status(400).json({ message: 'Document file is required' });
    }

    const storedPath = req.file ? `/uploads/${req.file.filename}` : file_path.trim();
    const storedName = req.file ? req.file.originalname : (file_name || title.trim());
    const storedSize = req.file ? req.file.size : (Number(file_size) || 0);
    const storedMime = req.file ? req.file.mimetype : (mime_type || 'application/pdf');

    const result = await db.query(
      `INSERT INTO public_documents (title, description, document_category, file_path, file_name, file_size, mime_type, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [title.trim(), description || '', document_category || 'GENERAL', storedPath, storedName, storedSize, storedMime, req.user?.id || null]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    cleanupUploadedFile(req.file);
    next(err);
  }
};

exports.updatePublicDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      cleanupUploadedFile(req.file);
      return res.status(404).json({ message: 'Public document not found' });
    }

    const existingRes = await db.query('SELECT * FROM public_documents WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      cleanupUploadedFile(req.file);
      return res.status(404).json({ message: 'Public document not found' });
    }
    const existing = existingRes.rows[0];

    const { title, description, document_category } = req.body;
    const nextTitle = title !== undefined ? String(title).trim() : existing.title;
    if (!nextTitle) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Document title is required' });
    }

    if (req.file && !ALLOWED_DOCUMENT_MIMES.has(req.file.mimetype)) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ message: 'Unsupported file type. Allowed: PDF, DOC, DOCX, XLS, XLSX, JPG, PNG, TXT' });
    }

    const nextDescription = description !== undefined ? description : existing.description;
    const nextCategory = document_category !== undefined ? document_category : existing.document_category;
    const nextFilePath = req.file ? `/uploads/${req.file.filename}` : existing.file_path;
    const nextFileName = req.file ? req.file.originalname : existing.file_name;
    const nextFileSize = req.file ? req.file.size : existing.file_size;
    const nextMimeType = req.file ? req.file.mimetype : existing.mime_type;

    const result = await db.query(
      `UPDATE public_documents
       SET title = $1, description = $2, document_category = $3, file_path = $4, file_name = $5, file_size = $6, mime_type = $7
       WHERE id = $8
       RETURNING *`,
      [nextTitle, nextDescription || '', nextCategory || 'GENERAL', nextFilePath, nextFileName, nextFileSize, nextMimeType, id]
    );

    if (req.file && existing.file_path && !isExternalUrl(existing.file_path)) {
      await storageService.deleteLocalFile(existing.file_path);
    }

    res.json(result.rows[0]);
  } catch (err) {
    cleanupUploadedFile(req.file);
    next(err);
  }
};

exports.deletePublicDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Public document not found' });
    }

    const existingRes = await db.query('SELECT * FROM public_documents WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ message: 'Public document not found' });
    }
    const existing = existingRes.rows[0];

    await db.query('DELETE FROM public_documents WHERE id = $1', [id]);

    if (existing.file_path && !isExternalUrl(existing.file_path)) {
      await storageService.deleteLocalFile(existing.file_path);
    }

    res.json({ message: 'Document deleted successfully' });
  } catch (err) { next(err); }
};

exports.downloadPublicDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Public document not found' });
    }

    const result = await db.query('SELECT * FROM public_documents WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Public document not found' });
    }

    const doc = result.rows[0];
    if (isExternalUrl(doc.file_path)) {
      return res.redirect(doc.file_path);
    }

    const resolvedPath = storageService.resolveLocalPath(doc.file_path);
    if (!resolvedPath) {
      return res.status(404).json({ message: 'Document file not found on server storage' });
    }

    if (req.query.inline === 'true') {
      res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
      res.setHeader('Content-Disposition', `inline; filename="${doc.file_name || path.basename(resolvedPath)}"`);
      return res.sendFile(resolvedPath);
    }

    return res.download(resolvedPath, doc.file_name || path.basename(resolvedPath));
  } catch (err) { next(err); }
};

exports.checkApplicationStatus = async (req, res, next) => {
  try {
    const { applicationId } = req.query;
    if (!applicationId || !applicationId.trim()) {
      return res.status(400).json({ message: 'Application number is required' });
    }

    const cleanAppId = applicationId.trim();
    const result = await db.query(`
      SELECT 
        a.id,
        a.application_number,
        a.application_type,
        a.applicant_name,
        a.status,
        a.submitted_at,
        a.delivered_at,
        p.parcel_code,
        p.city,
        p.sub_city,
        p.woreda,
        p.area_sqm,
        p.land_use
      FROM applications a 
      LEFT JOIN parcels p ON a.parcel_id = p.id
      WHERE UPPER(a.application_number) = UPPER($1)
      LIMIT 1`,
      [cleanAppId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ message: `No application found with number "${cleanAppId}"` });
    }

    res.json(result.rows[0]);
  } catch (err) { next(err); }
};

exports.getLayers = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM map_layers WHERE is_published=TRUE ORDER BY layer_name');
    if (result.rows.length === 0) {
      return res.json([
        { id: 'lyr-1', layer_name: 'Cadastral Parcels', layer_type: 'WMS', is_published: true },
        { id: 'lyr-2', layer_name: 'Administrative Wereda Boundaries', layer_type: 'WFS', is_published: true },
        { id: 'lyr-3', layer_name: 'Block & Neighborhood Grid', layer_type: 'WMS', is_published: true },
        { id: 'lyr-4', layer_name: 'Buildings & Footprints', layer_type: 'WFS', is_published: true }
      ]);
    }
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.getPredefinedMaps = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM predefined_maps ORDER BY created_at DESC');
    res.json(result.rows);
  } catch (err) { next(err); }
};