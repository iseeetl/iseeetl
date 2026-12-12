const { dispatchNotification } = require('../../../integrations/onesignal/notification.client');
const { getOneSignalConfig, isOneSignalEnabled } = require('../../../config/featureFlags');
const logger = require('../../../utils/logger');
const User = require('../../../models/User');
const { buildDeliveryId } = require('../../../integrations/onesignal/identity');
const { filterAuthorizedRoomUserIds } = require('../../room/roomAccess.service');

const dispatchPushNotification = async ({ userIds, roomId, headings, contents, url, appId }) => {
  if (!userIds || !userIds.length || !roomId) return [];
  if (!isOneSignalEnabled()) return [];

  const resolvedAppId = appId || getOneSignalConfig().appId;
  if (!resolvedAppId) return [];

  let recipientUserIds, externalUserIds;
  try {
    const authorized = await filterAuthorizedRoomUserIds(userIds, roomId);
    if (!authorized.length) return [];
    const recipients = await User.find({
      _id: { $in: authorized }, push_enabled: true, delete_flg: false,
    }).select('_id push_enabled push_delivery_version').lean();
    const deliveryIds = new Map(recipients.map((user) => [String(user._id), buildDeliveryId(user)]));
    recipientUserIds = authorized.filter((id) => deliveryIds.get(String(id)));
    externalUserIds = [...new Set(recipientUserIds.map((id) => deliveryIds.get(String(id))))];
  } catch (error) {
    logger.warn(
      `[OneSignal] recipient authorization failed for room ${String(roomId)}:`,
      (error && error.message) || error
    );
    return [];
  }

  if (!externalUserIds.length) return [];

  dispatchNotification({
    app_id: resolvedAppId,
    include_external_user_ids: externalUserIds,
    channel_for_external_user_ids: 'push',
    headings,
    contents,
    url,
  });

  return recipientUserIds;
};

module.exports = {
  dispatchPushNotification,
};
