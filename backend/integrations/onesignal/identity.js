const crypto = require('crypto');
const { getOneSignalConfig } = require('../../config/featureFlags');

const EXTERNAL_ID_PREFIX = 'osv1_';
const MIN_SECRET_BYTES = 32;

const resolveSecret = () => {
  const secret = getOneSignalConfig()?.externalIdSecret || '';
  if (Buffer.byteLength(secret, 'utf8') < MIN_SECRET_BYTES) return null;
  return secret;
};

const buildOneSignalExternalId = (userId) => {
  const normalizedUserId = userId == null ? '' : String(userId).trim();
  const secret = resolveSecret();
  if (!normalizedUserId || !secret) return null;

  const digest = crypto
    .createHmac('sha256', secret)
    .update(`iseeetl:onesignal:user:${normalizedUserId}`)
    .digest('hex');
  return `${EXTERNAL_ID_PREFIX}${digest}`;
};

// Preserve the identity of accounts already receiving notifications. When delivery
// resumes, only browsers that explicitly opt in will log into the new identity.
function buildDeliveryId(user) {
  if (!user?._id) return null;
  const version = (user.push_delivery_version ?? 0) + (user.push_enabled === true ? 0 : 1);
  if (!Number.isSafeInteger(version) || version < 0) return null;
  return buildOneSignalExternalId(version ? `${user._id}:delivery:${version}` : user._id);
}

module.exports = {
  buildDeliveryId,
  buildOneSignalExternalId,
  EXTERNAL_ID_PREFIX,
  MIN_SECRET_BYTES,
};
