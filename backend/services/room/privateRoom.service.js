const { buildInviteTokenExpiry, createInviteToken } = require('../_shared/inviteToken');
const Room = require('../../models/Room');
const User = require('../../models/User');
const KickedUser = require('../../models/KickedUser');
const ROLES = require('../../constants/roles');
const AppError = require('../../utils/appError');
const { findRoomWithFloor } = require('../_shared/activeResource');
const { canManageFloor } = require('../_shared/floorAccess');


const fail = (code = 'FORBIDDEN') => { throw new AppError({ code }); };
const has = (ids, id) => (ids || []).some(v => String(v) === String(id));
const isAdmin = role => role === ROLES.ADMINISTRATOR;
const fields = '+private_acl';
const read = async id => {
  const room = await Room.findOne({ _id: id, private_room: true, delete_flg: false }).select(fields).lean();
  if (!room?.private_acl) fail('NOT_FOUND');
  return room.private_acl;
};
const canEnter = (acl, uid, role) => isAdmin(role) ||
  Boolean(acl && !acl.paused && !acl.pending && has(acl.members, uid));
const canManage = (acl, uid, role) => isAdmin(role) || has(acl?.managers, uid);
const resolveUser = async (mail, floor) => {
  if (typeof mail !== 'string' || !mail.trim() || mail.length > 254) fail('INVALID_PARAMS');
  const user = await User.findOne({ mail: mail.trim().toLowerCase(), delete_flg: false }).select('_id');
  if (!user || await KickedUser.exists({ user: user._id, floor })) fail('INVALID_PARAMS');
  return String(user._id);
};

// Only initialize membership on creation or the first switch to private.
// Regular edits must never restore a creator who has left the room.
function configure(body, uid) {
  if (body.private_room !== true) return {};
  if (!body.member_only || !uid) fail('INVALID_PARAMS');
  const creator = String(uid);
  return {
    private_room: true, member_only: true, external_sns_button: false,
    room_display_hidden: false, guest_conversation_enabled: false, guest_reaction_only: false,
    private_acl: {
      managers: [creator], members: [creator], invited: [], links: [],
      paused: false, revision: 0,
    },
  };
}

async function manageRoom(room, args) {
  if (!room?.private_room) return canManageFloor(args);
  const acl = await read(room._id);
  return canEnter(acl, args.uid, args.role) && canManage(acl, args.uid, args.role) && !(await KickedUser.exists({ floor: room.floor, user: args.uid }));
}

// Return only the flags needed by this viewer. The access list is never part of room metadata.
function flags(acl, uid, role) {
  return {
    private_paused: acl.paused, private_floor_pause: Boolean(acl.pausedByFloor), private_pending: Boolean(acl.pending),
    manager_offer: String(acl.pending) === String(uid), invited: has(acl.invited, uid),
    current_user_is_room_member: has(acl.members, uid),
    private_manager: canManage(acl, uid, role), private_access: canEnter(acl, uid, role),
  };
}
async function decorate(rooms, uid, role, floorAccess) {
  const ids = rooms.filter(r => r.private_room).map(r => r._id);
  if (!ids.length) return rooms;
  if (!uid) return rooms.filter(r => !r.private_room);
  const data = await Room.find({ _id: { $in: ids }, private_room: true, delete_flg: false })
    .select('_id private_acl').lean();
  const byId = new Map(data.map(r => [String(r._id), r.private_acl]));
  return rooms.filter(r => {
    if (!r.private_room) return true;
    const acl = byId.get(String(r._id));
    if (!acl) return false;
    const view = flags(acl, uid, role);
    if (!floorAccess && !view.current_user_is_room_member && !view.manager_offer && !view.invited) return false;
    if (view.private_manager) {
      view.request_count = liveLinks(acl).reduce((total, link) => total + link.requests.length, 0);
    }
    Object.assign(r, view);
    if (!view.private_access) {
      r.last_post_date = null;
      r.empty_message = '';
      r.empty_message_translations = [];
      r.image_name = null;
    }
    return true;
  });
}

const liveLinks = acl => (acl.links || []).filter(link => link.expires > new Date());

async function linkOverview(acl) {
  const ids = [...new Set(acl.links.flatMap(link => link.requests))];
  const users = ids.length
    ? await User.find({ _id: { $in: ids }, delete_flg: false }).select('username').lean()
    : [];
  return {
    links: acl.links.map(({ token, expires, approval }) => ({ token, expires, approval })),
    requests: users,
  };
}

async function action(body, jwt, io) {
  const { room_id: id, action: op } = body;
  const uid = String(jwt.user_id);
  const role = jwt.user_role;
  const { room, floor } = await findRoomWithFloor(id);
  if (!room.private_room || await KickedUser.exists({ floor: floor._id, user: uid })) fail();
  const acl = await read(id);
  const manager = canManage(acl, uid, role);
  const member = has(acl.members, uid);
  const target = typeof body.user_id === 'string' ? body.user_id : '';
  const without = (ids, v) => ids.filter(x => String(x) !== v);
  const offer = String(acl.pending) === uid;
  if (op === 'list') {
    if (!canEnter(acl, uid, role)) fail();
    const ids = manager ? [...acl.members, ...acl.invited] : acl.members;
    const users = await User.find({ _id: { $in: ids }, delete_flg: false }).select('username').lean();
    return users.map(u => ({ ...u, self: String(u._id) === uid, manager: has(acl.managers, u._id), invited: has(acl.invited, u._id) }));
  }
  // Keep links, requests and membership in the same revision-checked write.
  acl.links = liveLinks(acl);
  const link = acl.links.find(item => item.token === body.token);
  const pendingFor = user => acl.links.find(item => has(item.requests, user));
  const admit = user => {
    if (!has(acl.members, user)) acl.members.push(user);
    acl.invited = without(acl.invited, user);
    for (const item of acl.links) item.requests = without(item.requests, user);
  };
  let resultBody = { ok: true };
  if (op === 'links') {
    if (!manager) fail();
    return linkOverview(acl);
  }
  if (op === 'issueLink') {
    if (!manager || acl.pending || acl.paused) fail();
    if (body.approval !== undefined && typeof body.approval !== 'boolean') fail('INVALID_PARAMS');
    const token = createInviteToken();
    acl.links.unshift({ token, expires: buildInviteTokenExpiry(body.period),
      approval: body.approval === true, requests: [], excluded: [] });
    resultBody = { token };
  } else if (op === 'revokeLink') {
    if (!manager || !link) fail();
    acl.links = acl.links.filter(item => item !== link);
  } else if (op === 'inspectLink' || op === 'joinLink') {
    if (!link || acl.paused || acl.pending || has(link.excluded, uid) ||
        String(floor._id) !== body.floor_id) fail('NOT_FOUND');
    const status = member ? 'joined' : link.approval && pendingFor(uid) ? 'waiting' : 'ready';
    const info = { title: room.title, approval: link.approval, status };
    if (op === 'inspectLink' || status !== 'ready') return info;
    // A whole class can use the same link at once. Only touch this user's
    // membership, checking link validity and the pause state in the write.
    const selector = {
      _id: id, private_room: true, delete_flg: false,
      'private_acl.paused': false, 'private_acl.pending': null,
      'private_acl.members': { $ne: uid },
      'private_acl.links': { $elemMatch: {
        token: link.token, approval: link.approval, expires: { $gt: new Date() }, excluded: { $ne: uid },
      } },
    };
    const change = link.approval
      ? { $addToSet: { 'private_acl.links.$.requests': uid } }
      : { $addToSet: { 'private_acl.members': uid },
        $pull: { 'private_acl.invited': uid, 'private_acl.links.$[].requests': uid } };
    if (link.approval) selector['private_acl.links.requests'] = { $ne: uid };
    const applied = await Room.updateOne(selector, {
      ...change, $inc: { 'private_acl.revision': 1 },
    }, { runValidators: true });
    if (applied.modifiedCount !== 1) {
      const current = await action({ ...body, action: 'inspectLink' }, jwt, io);
      if (current.status === 'ready') fail('CONFLICT');
      return current;
    }
    return { ...info, status: link.approval ? 'waiting' : 'joined' };
  } else if (op === 'approve' || op === 'reject') {
    if (!manager || acl.paused || acl.pending || !pendingFor(target)) fail();
    if (op === 'approve') {
      if (!await User.exists({ _id: target, delete_flg: false }) ||
          await KickedUser.exists({ user: target, floor: floor._id })) fail();
      admit(target);
    } else {
      const source = pendingFor(target);
      source.requests = without(source.requests, target);
      source.excluded.push(target);
    }
  } else if (op === 'pause' || op === 'resume') {
    const floorAdmin = await canManageFloor({ floor, uid, role });
    if (!manager && !floorAdmin) fail();
    if (op === 'resume' && acl.pausedByFloor && !floorAdmin) fail();
    if (op === 'pause' && !acl.paused) acl.pausedByFloor = floorAdmin;
    acl.paused = op === 'pause';
  } else if (op === 'accept') {
    if (acl.paused || (!offer && !has(acl.invited, uid))) fail();
    if (offer) { acl.pending = null; acl.managers.push(uid); }
    admit(uid);
  } else if (op === 'leave' || op === 'remove') {
    const victim = op === 'leave' ? uid : target;
    if (op === 'remove' && !manager) fail();
    if (!has(acl.members, victim) && !has(acl.invited, victim)) fail();
    if (has(acl.managers, victim) && acl.managers.length < 2) fail('CONFLICT');
    // A removed member cannot immediately reuse a previously distributed link.
    if (op === 'remove' && has(acl.members, victim)) {
      for (const item of acl.links) if (!has(item.excluded, victim)) item.excluded.push(victim);
    }
    for (const name of ['members', 'managers', 'invited']) acl[name] = without(acl[name], victim);
  } else {
    if (!manager || acl.pending || acl.paused) fail();
    if (op === 'invite') {
      const user = await resolveUser(body.mail, floor._id);
      if (has(acl.members, user) || has(acl.invited, user)) fail('CONFLICT');
      acl.invited.push(user);
    } else if (op === 'promote') {
      if (!has(acl.members, target) || has(acl.managers, target)) fail('INVALID_PARAMS');
      acl.managers.push(target);
    } else fail('INVALID_PARAMS');
  }
  // Compare-and-swap protects the last manager and prevents stale invites being accepted.
  const revision = acl.revision;
  acl.revision++;
  const result = await Room.updateOne({ _id: id, private_room: true, delete_flg: false,
    'private_acl.revision': revision }, { $set: { private_acl: acl } }, { runValidators: true });
  if (result.modifiedCount !== 1) fail('CONFLICT');
  if (['leave', 'remove', 'pause'].includes(op)) await require('../../socket/configurationRevocation').revalidateRestrictedRoom(io, id);
  return resultBody;
}
module.exports = { read, canEnter, canManage, configure, manageRoom, decorate, action };
