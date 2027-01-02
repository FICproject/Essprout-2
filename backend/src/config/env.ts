import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const cleanEnv = (value?: string) => (value ?? '').trim().replace(/^['"]|['"]$/g, '');

const resolvedRazorpayKeyId =
  cleanEnv(process.env.RAZORPAY_KEY_ID) || cleanEnv(process.env.PAYMENT_KEY_ID);
const resolvedRazorpayKeySecret = cleanEnv(process.env.RAZORPAY_KEY_ID)
  ? cleanEnv(process.env.RAZORPAY_KEY_SECRET) || cleanEnv(process.env.PAYMENT_KEY_SECRET)
  : cleanEnv(process.env.PAYMENT_KEY_SECRET) || cleanEnv(process.env.RAZORPAY_KEY_SECRET);
const resolvedRazorpayWebhookSecret =
  cleanEnv(process.env.RAZORPAY_WEBHOOK_SECRET) ||
  cleanEnv(process.env.PAYMENT_WEBHOOK_SECRET) ||
  'dev-webhook-secret';

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: Number(process.env.PORT ?? 5000),
  FRONTEND_URL: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  MONGODB_URI: process.env.MONGODB_URI ?? '',
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret',
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN ?? '8h',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  AWS_REGION: process.env.AWS_REGION ?? 'ap-south-1',
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ?? '',
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ?? '',
  AWS_S3_BUCKET: process.env.AWS_S3_BUCKET ?? 'essprout-private-documents',
  AWS_S3_ENDPOINT: process.env.AWS_S3_ENDPOINT ?? '',
  PAYMENT_KEY_ID: resolvedRazorpayKeyId,
  PAYMENT_KEY_SECRET: resolvedRazorpayKeySecret,
  PAYMENT_WEBHOOK_SECRET: resolvedRazorpayWebhookSecret,
  RAZORPAY_KEY_ID: resolvedRazorpayKeyId,
  RAZORPAY_KEY_SECRET: resolvedRazorpayKeySecret,
  RAZORPAY_WEBHOOK_SECRET: resolvedRazorpayWebhookSecret,
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME ?? '',
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY ?? '',
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET ?? '',
  CLOUDINARY_FOLDER: process.env.CLOUDINARY_FOLDER ?? 'essprout',
  EMAIL_HOST: cleanEnv(process.env.EMAIL_HOST),
  EMAIL_PORT: Number(process.env.EMAIL_PORT ?? 587) || 587,
  EMAIL_SECURE: cleanEnv(process.env.EMAIL_SECURE).toLowerCase() === 'true',
  EMAIL_USER: cleanEnv(process.env.EMAIL_USER),
  EMAIL_PASSWORD: cleanEnv(process.env.EMAIL_PASSWORD),
  EMAIL_FROM: cleanEnv(process.env.EMAIL_FROM) || cleanEnv(process.env.EMAIL_USER) || 'noreply@essprout.com',
  EXECUTIVE_HIRING_NOTIFY_EMAIL:
    cleanEnv(process.env.EXECUTIVE_HIRING_NOTIFY_EMAIL) || 'gowrishankar@essprout.com',
};
