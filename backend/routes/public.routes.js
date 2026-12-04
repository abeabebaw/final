
// public.routes.js
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const storageService = require('../utils/storage');
const ctrl = require('../controllers/public.controller');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, storageService.getUploadDir());
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }
});

router.get('/announcements', ctrl.getAnnouncements);
router.get('/services', ctrl.getServices);
router.get('/documents', ctrl.getPublicDocuments);
router.get('/documents/:id/download', ctrl.downloadPublicDocument);

router.get('/admin/announcements', authenticate, authorize('ADMIN'), ctrl.getAnnouncementsAdmin);
router.get('/admin/services', authenticate, authorize('ADMIN'), ctrl.getServicesAdmin);
router.get('/admin/documents', authenticate, authorize('ADMIN'), ctrl.getPublicDocumentsAdmin);

router.post('/admin/announcements', authenticate, authorize('ADMIN'), ctrl.createAnnouncement);
router.put('/admin/announcements/:id', authenticate, authorize('ADMIN'), ctrl.updateAnnouncement);
router.delete('/admin/announcements/:id', authenticate, authorize('ADMIN'), ctrl.deleteAnnouncement);

router.post('/admin/services', authenticate, authorize('ADMIN'), ctrl.createService);
router.put('/admin/services/:id', authenticate, authorize('ADMIN'), ctrl.updateService);
router.delete('/admin/services/:id', authenticate, authorize('ADMIN'), ctrl.deleteService);

router.post('/admin/documents', authenticate, authorize('ADMIN'), upload.single('file'), ctrl.createPublicDocument);
router.put('/admin/documents/:id', authenticate, authorize('ADMIN'), upload.single('file'), ctrl.updatePublicDocument);
router.delete('/admin/documents/:id', authenticate, authorize('ADMIN'), ctrl.deletePublicDocument);

router.get('/application-status', ctrl.checkApplicationStatus);
router.get('/application-status/:applicationId', (req, res, next) => {
  req.query.applicationId = req.params.applicationId;
  return ctrl.checkApplicationStatus(req, res, next);
});
router.get('/layers', ctrl.getLayers);
router.get('/maps', ctrl.getPredefinedMaps);

module.exports = router;
