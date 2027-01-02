import express, { Router } from 'express';
import { z } from 'zod';
import { authenticate, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { FileMetadataModel } from '../../database/models/MasterData.js';
import {
  createSignedObjectUrl,
  readLocalStoredObject,
  verifyLocalSignedToken,
  writeLocalStoredObject,
} from '../../services/storage.service.js';

export const storageRouter = Router();

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
] as const;

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const signedUploadSchema = z.object({
  category: z.enum(['resume', 'company_doc', 'offer_letter']),
  fileName: z.string().min(1).max(180),
  mimeType: z
    .enum(ALLOWED_MIME_TYPES)
    .default('application/pdf'),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_FILE_SIZE_BYTES, 'File size must not exceed 5 MB')
    .default(1024),
});

const signedDownloadSchema = z.object({
  key: z.string().min(1),
});

function sanitizeDownloadFileName(name: string): string {
  const cleaned = name.replace(/[\r\n"\\]/g, '_').replace(/[^\x20-\x7E]/g, '_').trim();
  return cleaned || 'resume.pdf';
}

storageRouter.post('/signed-upload', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = signedUploadSchema.parse(req.body);
    const safeName = parsed.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${parsed.category}/${req.user!.id}/${Date.now()}-${safeName}`;
    const signed = createSignedObjectUrl(key, 'PUT', 300);

    const metadata = await FileMetadataModel.create({
      ownerId: req.user!.id,
      category: parsed.category,
      s3Key: signed.key,
      originalName: parsed.fileName,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.sizeBytes,
      status: 'pending_upload',
    });

    res.json({
      success: true,
      message: 'Expiring upload URL generated',
      data: { ...signed, fileId: metadata.id },
    });
  } catch (err) {
    next(err);
  }
});

storageRouter.post('/signed-download', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = signedDownloadSchema.parse(req.body);
    const meta = await FileMetadataModel.findOne({ s3Key: parsed.key }).lean();
    if (
      meta &&
      meta.ownerId.toString() !== req.user!.id &&
      !['super_admin', 'admin', 'hr_head', 'company_owner', 'employer_hr', 'recruiter'].includes(
        req.user!.role
      )
    ) {
      res.status(403).json({ success: false, message: 'Forbidden: cannot access private file' });
      return;
    }

    const signed = createSignedObjectUrl(parsed.key, 'GET', 300);
    res.json({
      success: true,
      message: 'Expiring download URL generated',
      data: signed,
    });
  } catch (err) {
    next(err);
  }
});

storageRouter.put(
  '/local-object',
  express.raw({ type: '*/*', limit: '6mb' }),
  async (req, res, next) => {
    try {
      const key = String(req.query.key ?? '');
      const method = String(req.query.method ?? '');
      const expires = String(req.query.expires ?? '');
      const sig = String(req.query.sig ?? '');

      if (
        !key ||
        method !== 'PUT' ||
        !expires ||
        !sig ||
        !verifyLocalSignedToken(key, method, expires, sig)
      ) {
        res.status(403).json({ success: false, message: 'Invalid or expired signed upload URL' });
        return;
      }

      const bodyBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (bodyBuffer.length === 0) {
        res.status(400).json({ success: false, message: 'No file content received' });
        return;
      }
      if (bodyBuffer.length > MAX_FILE_SIZE_BYTES) {
        res.status(400).json({ success: false, message: 'File size must not exceed 5 MB' });
        return;
      }

      const written = await writeLocalStoredObject(key, bodyBuffer);
      if (!written) {
        res.status(400).json({ success: false, message: 'Invalid storage object key' });
        return;
      }

      await FileMetadataModel.findOneAndUpdate(
        { s3Key: key },
        {
          status: 'uploaded',
          sizeBytes: bodyBuffer.length,
          contentBase64: bodyBuffer.toString('base64'),
        }
      );

      res.json({
        success: true,
        message: 'File uploaded to storage',
        data: { key, sizeBytes: bodyBuffer.length },
      });
    } catch (err) {
      next(err);
    }
  }
);

storageRouter.get('/local-object', async (req, res, next) => {
  try {
    const key = String(req.query.key ?? '');
    const method = String(req.query.method ?? '');
    const expires = String(req.query.expires ?? '');
    const sig = String(req.query.sig ?? '');

    if (
      !key ||
      method !== 'GET' ||
      !expires ||
      !sig ||
      !verifyLocalSignedToken(key, method, expires, sig)
    ) {
      res.status(403).json({ success: false, message: 'Invalid or expired signed download URL' });
      return;
    }

    const meta = await FileMetadataModel.findOne({ s3Key: key }).select('+contentBase64').lean();
    let buffer = await readLocalStoredObject(key);
    if (!buffer && meta?.contentBase64) {
      buffer = Buffer.from(meta.contentBase64, 'base64');
      // Best-effort restore to local disk cache
      writeLocalStoredObject(key, buffer).catch(() => {});
    }
    if (!buffer || buffer.length === 0) {
      res.status(404).json({
        success: false,
        message: 'File bytes not found in storage. Please re-upload your resume.',
      });
      return;
    }

    const fileName = sanitizeDownloadFileName(
      meta?.originalName || key.split('/').pop() || 'download'
    );
    const inferredMime = (() => {
      if (meta?.mimeType && meta.mimeType !== 'application/octet-stream') return meta.mimeType;
      const lower = fileName.toLowerCase();
      if (lower.endsWith('.pdf')) return 'application/pdf';
      if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      if (lower.endsWith('.doc')) return 'application/msword';
      if (lower.endsWith('.png')) return 'image/png';
      if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
      return 'application/octet-stream';
    })();

    const wantsInline = String(req.query.inline) === '1';
    const isSafeInlineType =
      inferredMime === 'application/pdf' || inferredMime.startsWith('image/');
    const disposition = wantsInline && isSafeInlineType ? 'inline' : 'attachment';

    res.setHeader('Content-Type', inferredMime);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

storageRouter.all('/local-object', (req, res) => {
  const key = String(req.query.key ?? '');
  const method = String(req.query.method ?? '');
  const expires = String(req.query.expires ?? '');
  const sig = String(req.query.sig ?? '');

  if (!key || !method || !expires || !sig || !verifyLocalSignedToken(key, method, expires, sig)) {
    res.status(403).json({ success: false, message: 'Invalid or expired signed URL' });
    return;
  }

  res.status(405).json({
    success: false,
    message: 'Method not allowed for signed storage object',
  });
});

