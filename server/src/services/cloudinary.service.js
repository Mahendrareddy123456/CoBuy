import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';

let configured = false;

function ensureConfigured() {
  if (!env.integrations.cloudinaryConfigured) {
    return false;
  }
  if (!configured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    configured = true;
  }
  return true;
}

export function isCloudinaryConfigured() {
  return env.integrations.cloudinaryConfigured;
}

/**
 * Generates a short-lived signed upload payload so browsers upload directly
 * to Cloudinary without ever exposing CLOUDINARY_API_SECRET.
 */
export function createSignedUploadParams({ folder = 'cobuy/products' } = {}) {
  if (!ensureConfigured()) {
    return {
      configured: false,
      error: 'CLOUDINARY_NOT_CONFIGURED',
    };
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const safeFolder = String(folder).replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 80) || 'cobuy/products';
  const paramsToSign = { timestamp, folder: safeFolder };
  const signature = cloudinary.utils.api_sign_request(paramsToSign, env.CLOUDINARY_API_SECRET);

  return {
    configured: true,
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    timestamp,
    folder: safeFolder,
    signature,
  };
}

export async function deleteAsset(publicId) {
  if (!publicId || !ensureConfigured()) {
    return { deleted: false };
  }
  const result = await cloudinary.uploader.destroy(publicId);
  return { deleted: result?.result === 'ok', raw: result };
}
