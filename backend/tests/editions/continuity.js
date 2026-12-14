const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const syntheticMail = require('../_helpers/syntheticMail');
const User = require('../../models/User');
const Floor = require('../../models/Floor');
const Room = require('../../models/Room');
const Chat = require('../../models/Chat');
const Event = require('../../models/ActivityEvent');
const Notification = require('../../models/ActivityNotification');
const { configure } = require('../../services/room/privateRoom.service');

// Exercise the candidate client, including when the compatibility suite pins a legacy stable build.
async function checkContinuity(browser, origin, owner, channel) {
  const passphrase = randomBytes(7).toString('hex');
  const member = await User.create({
    username: 'Reader', lang: 'id', mail: syntheticMail('reader'), password: await bcrypt.hash(passphrase, 4),
  });
  const floor = await Floor.create({
    title: 'History', user: owner.id, lang: 'ja', floor_display_hidden: true, ui_channel: channel,
  });
  const access = configure({ private_room: true, member_only: true }, owner.id);
  access.private_acl.members.push(member.id);
  const room = await Room.create({ title: 'Discussion', user: owner.id, floor: floor.id, lang: 'ja', ...access });
  const now = new Date();
  const posts = await Chat.insertMany(Array.from({ length: 300 }, (_, i) => ({
    floor: floor.id, room: room.id, user: member.id, lang: 'id', content: 'Entry-' + (i + 1),
    created_at: new Date(now.getTime() - (i + 1) * 86400000),
    replies: i === 279 ? [{ user: owner.id, lang: 'ja', content: 'Reply to old post', created_at: now }] : [],
  })));
  const target = posts[279];
  const replyId = target.replies[0]._id;
  const event = await Event.create({
    room_id: room.id, floor_id: floor.id, root_post_id: target.id, reply_id: replyId,
    actor_key: 'user:' + owner.id, owner_key: 'user:' + member.id, idempotency_key: 'fixture-reply',
    type: 'reply', action: 'added', occurred_at: now, materialized_at: now,
  });
  await Notification.create({
    room_id: room.id, event_id: event.id, recipient_key: 'user:' + member.id, reasons: ['ownUpdates'], created_at: now,
  });

  const page = await browser.newPage({ locale: 'id-ID', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const login = async () => {
    await page.locator('#mail').fill(member.mail);
    await page.locator('#password').fill(passphrase);
    await page.getByTestId('login-submit').click();
  };
  const roomUrl = origin + '/floor/' + floor.id + '/room/' + room.id;
  try {
    await page.goto(origin + '/login?floor_id=' + floor.id + '&room_id=' + room.id);
    await login();
    await page.waitForURL(roomUrl);
    await page.getByText('Entry-1', { exact: true }).first().waitFor();
    // Invalidate while the tab is away. No clock sleeps or real push provider.
    await page.goto('about:blank');
    await User.updateOne({ _id: member.id }, { $inc: { session_version: 1 } });
    const notice = roomUrl + '?activity=' + event.id;
    await page.goto(notice);
    await page.waitForURL(url => url.pathname === '/login');
    await login();
    const preview = page.locator('.activity-target');
    await preview.getByText('Reply to old post', { exact: true }).waitFor();
    assert.equal(new URL(page.url()).pathname, new URL(roomUrl).pathname);
    await preview.locator('.target-links button').first().click();
    const column = page.locator('#timeline-inner-0 .timeline-content');
    await column.locator('.activity-timeline-highlight[data-timeline-item-id="' + replyId + '"]').waitFor();
    // Scrolling to the target can itself trigger the next page.
    const items = column.locator('article[data-timeline-item-id]:has(> .post)');
    for (const count of [290, 300]) {
      await column.locator('.scroll-sentinel').scrollIntoViewIfNeeded();
      await items.nth(count - 1).waitFor({ state: 'attached' });
    }
    const ids = await items.evaluateAll(nodes => nodes.map(node => node.dataset.timelineItemId));
    assert.deepEqual(ids, posts.map(post => post.id));
    console.log('PASS private reply after reauthentication, 300 consecutive posts');
  } finally {
    await page.close();
  }
}

module.exports = { checkContinuity };
