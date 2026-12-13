const AppError = require('../../utils/appError');

const channels = ['latest', 'stable'];

// Only accept a channel after the normal floor-edit permission check.
// Earlier clients and edits to unrelated fields must preserve the selection.
function editionPatch(body, floor = null) {
  if (!Object.prototype.hasOwnProperty.call(body, 'ui_channel')) return {};
  if (process.env.NODE_ENV !== 'production' || !require('node:path').isAbsolute(process.env.ISEEETL_UI_ROOT || '') ||
      floor?.delete_flg || !channels.includes(body.ui_channel)) {
    throw new AppError({ code: 'INVALID_PARAMS' });
  }
  return { ui_channel: body.ui_channel };
}

async function readFloorChannel(floorId) {
  const Floor = require('../../models/Floor');
  const floor = await Floor.findOne({ _id: floorId, delete_flg: false })
    .select('ui_channel').lean();
  return floor?.ui_channel ?? 'latest';
}

module.exports = { editionPatch, readFloorChannel };
