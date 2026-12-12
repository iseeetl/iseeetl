const AppError = require('../../utils/appError');
const { isOneSignalEnabled } = require('../../config/featureFlags');
const User = require('../../models/User');
const { buildDeliveryId } = require('../../integrations/onesignal/identity');
const { findActiveUser } = require('../_shared/activeResource');
const { removeFileBestEffort } = require('../upload/fileCleanup');

const getUserDetail = (userId) =>
  findActiveUser(userId, {
    select: [
      'username',
      'image_name',
      'lang',
      'eye_friendly_mode',
      'push_enabled',
      'reply_push_enabled',
      'replied_post_push_enabled',
    ].join(' '),
  });

const removePreviousProfileImage = async ({ userId, fileName }) => {
  await removeFileBestEffort({
    baseDir: process.env.PROFILE_PATH,
    segments: [userId],
    fileName,
    context: { userId: String(userId), kind: 'profile-image' },
  });
};

const PUSH_SETTING_FIELDS = [
  'push_enabled',
  'reply_push_enabled',
  'replied_post_push_enabled',
];

const pushDisabledError = () => new AppError({
  code: 'EXTERNAL_FEATURE_DISABLED',
  details: { feature: 'oneSignalPush' },
});

const deliveryAccount = (userId) => findActiveUser(userId, {
  select: 'push_enabled push_delivery_version',
  error: { code: 'INVALID_PERMISSION' },
});

const enablePush = async (userId, confirmedId) => {
  if (!isOneSignalEnabled()) throw pushDisabledError();

  const user = await deliveryAccount(userId);
  if (!confirmedId || confirmedId !== buildDeliveryId(user)) throw new AppError({ code: 'INVALID_PARAMS' });
  if (user.push_enabled === true) return { push_enabled: true };

  // A concurrent enable may have activated this generation. Never resurrect an older one.
  const result = await User.updateOne(
    { _id: userId, delete_flg: false, push_enabled: { $ne: true }, push_delivery_version: user.push_delivery_version ?? null },
    { $set: { push_enabled: true, updated_at: Date.now() }, $inc: { push_delivery_version: 1 } },
    { runValidators: true }
  );
  if (!result.matchedCount) {
    const current = await deliveryAccount(userId);
    if (!current.push_enabled || confirmedId !== buildDeliveryId(current)) {
      throw new AppError({ code: 'INVALID_PARAMS' });
    }
  }
  return { push_enabled: true };
};

const resolvePushSettings = (body, foundUser) => {
  if (isOneSignalEnabled()) {
    // 他の端末からの変更を上書きしないよう、送信された設定だけを更新する。
    return Object.fromEntries(
      PUSH_SETTING_FIELDS.filter((field) => Object.hasOwn(body, field))
        // Only the verified opt-in endpoint may resume delivery. A legacy client can still stop it.
        .filter(field => field !== 'push_enabled' || body[field] === false)
        .map((field) => [field, body[field]])
    );
  }

  const enablesNewSetting = PUSH_SETTING_FIELDS.some(
    (field) => body[field] === true && foundUser[field] !== true
  );
  if (enablesNewSetting) throw pushDisabledError();
  return {};
};

const updateUser = async (body, userId) => {
  const username = body.username;
  const imageName = body.image_name;
  const lang = body.lang;
  const eyeFriendlyMode = body.eye_friendly_mode;
  const foundUser = await findActiveUser(userId, { error: { code: 'INVALID_PERMISSION' } });
  const pushSettings = resolvePushSettings(body, foundUser);
  const updateData = {
    username,
    image_name: imageName,
    lang,
    eye_friendly_mode: eyeFriendlyMode,
    ...pushSettings,
    updated_at: Date.now(),
  };

  const updatedUser = await User.findByIdAndUpdate(userId, updateData, { new: true, runValidators: true }).select({
    username: 1,
    image_name: 1,
    lang: 1,
    eye_friendly_mode: 1,
    push_enabled: 1,
    reply_push_enabled: 1,
    replied_post_push_enabled: 1,
  });

  if (foundUser.image_name && foundUser.image_name !== imageName) {
    await removePreviousProfileImage({ userId, fileName: foundUser.image_name });
  }

  return updatedUser;
};

module.exports = {
  getUserDetail,
  enablePush,
  updateUser,
};
