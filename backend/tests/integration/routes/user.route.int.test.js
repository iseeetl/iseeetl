const syntheticMail = require('../../_helpers/syntheticMail');
const oldPass = require('node:crypto').randomBytes(6).toString('hex');
const newPass = require('node:crypto').randomBytes(6).toString('hex');
const badPass = require('node:crypto').randomBytes(6).toString('hex');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
jest.mock('../../../config/featureFlags', () => ({
  ...jest.requireActual('../../../config/featureFlags'),
  isOneSignalEnabled: jest.fn(() => true),
  getOneSignalConfig: () => ({ externalIdSecret: 'synthetic-delivery-test-only'.repeat(2) }),
  isMailDeliveryEnabled: jest.fn(() => false),
}));
const User = require('../../../models/User');
const CategoryTag = require('../../../models/CategoryTag');
const AIAnalysisSetting = require('../../../models/AIAnalysisSetting');
const router = require('../../../routes/user.route');
const { attachErrorHandler } = require('../_helpers/app');

describe('ユーザAPI', () => {
  let app;

  const SECRET = process.env.JWT_SECRET || 'test-secret';
  if (!process.env.JWT_SECRET) process.env.JWT_SECRET = SECRET;

  const buildToken = (payload) => jwt.sign(payload, SECRET);

  const buildApp = () => {
    const a = express();
    a.use(express.json());
    a.use('/user', router);
    a.use('/auth', require('../../../routes/auth.route'));
    return attachErrorHandler(a);
  };

  beforeEach(() => {
    app = buildApp();
  });

  describe('ユーザ詳細の取得', () => {
    test('有効なトークンでユーザ詳細を返す（HTTP 200）', async () => {
      const user = await User.create({
        username: 'Alice',
        mail: syntheticMail('alice'),
        lang: 'ja',
        role: 'User',
      });
      const token = buildToken({ user_id: user._id.toString(), user_role: 'User' });

      const res = await request(app).get('/user/detail').set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.username).toBe('Alice');
      expect(res.body.lang).toBe('ja');
    });

    test('認証ヘッダがなければ拒否する（HTTP 401）', async () => {
      const res = await request(app).get('/user/detail');
      expect(res.status).toBe(401);
    });
  });

  describe('Push通知の有効化', () => {
    test('認証が必要で、他の項目の指定を拒否する', async () => {
      await request(app).post('/user/push/enable').send({}).expect(401);
      const user = await User.create({ username: 'Alice', role: 'User' });
      const token = buildToken({ user_id: user.id, user_role: 'User' });
      await request(app)
        .post('/user/push/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ user_id: user.id, reply_push_enabled: false })
        .expect(400);
      expect((await User.findById(user.id)).push_enabled).toBe(false);
    });

    test('2アカウント・3端末で、旧購読を復帰させず、確認した端末だけ同じ配信先を使う', async () => {
      const { buildDeliveryId } = require('../../../integrations/onesignal/identity');
      const account = await User.create({ username: 'Alice', role: 'User', push_enabled: false });
      const other = await User.create({ username: 'Bob', role: 'User', push_enabled: true });
      const auth = user => 'Bearer ' + buildToken({ user_id: user.id, user_role: 'User' });
      const read = async user => (await request(app).get('/auth/push-identity')
        .set('Authorization', auth(user)).expect(200)).body;
      const enable = (user, delivery) => request(app).post('/user/push/enable')
        .set('Authorization', auth(user)).send({ onesignal_delivery_id: delivery });
      const profile = { username: 'Alice', image_name: null, lang: 'ja', eye_friendly_mode: false };
      const update = data => request(app).post('/user/update').set('Authorization', auth(account))
        .send({ ...profile, ...data }).expect(200);
      const recipient = async () => buildDeliveryId(await User.findById(account.id).select('+push_delivery_version').lean());
      const phone = await read(account);
      const tablet = await read(account);
      const pc = await read(other);
      expect(pc.onesignal_delivery_id).toBe(pc.onesignal_external_id);
      expect(phone.onesignal_delivery_id).not.toBe(phone.onesignal_external_id);
      expect(phone.onesignal_delivery_id).toBe(tablet.onesignal_delivery_id);
      await enable(account, pc.onesignal_delivery_id).expect(400);
      await enable(account, phone.onesignal_external_id).expect(400);
      await update({ push_enabled: true });
      expect((await read(account)).push_enabled).toBe(false);
      await Promise.all([phone, tablet].map(device => enable(account, device.onesignal_delivery_id).expect(200)));
      expect(await recipient()).toBe(phone.onesignal_delivery_id);
      expect(await recipient()).not.toBe(phone.onesignal_external_id);
      await update({ lang: 'id' });
      expect(await recipient()).toBe(tablet.onesignal_delivery_id);
      expect(await read(other)).toEqual(pc);
      await update({ push_enabled: false });
      const next = await read(account);
      expect(next.push_enabled).toBe(false);
      expect(next.onesignal_delivery_id).not.toBe(phone.onesignal_delivery_id);
      await enable(account, tablet.onesignal_delivery_id).expect(400);
      await enable(account, next.onesignal_delivery_id).expect(200);
      expect(await recipient()).toBe(next.onesignal_delivery_id);
      expect(await read(other)).toEqual(pc);
      const detail = await request(app).get('/user/detail').set('Authorization', auth(account)).expect(200);
      expect(detail.body).not.toHaveProperty('push_delivery_version');
    });

    test('通知を有効にした後も、別端末のプロフィール保存で未指定の設定を維持する', async () => {
      const user = await User.create({
        username: 'Alice', role: 'User', lang: 'ja', reply_push_enabled: false,
      });
      const token = buildToken({ user_id: user.id, user_role: 'User' });
      const auth = `Bearer ${token}`;
      const { buildDeliveryId } = require('../../../integrations/onesignal/identity');
      const delivery = { onesignal_delivery_id: buildDeliveryId(user) };
      await request(app).post('/user/push/enable').set('Authorization', auth).send({}).expect(400);
      await request(app).post('/user/push/enable').set('Authorization', auth).send(delivery).expect(200, { push_enabled: true });
      await request(app).post('/user/push/enable').set('Authorization', auth).send(delivery).expect(200, { push_enabled: true });
      const profile = { username: 'Alice2', image_name: null, lang: 'ja', eye_friendly_mode: true };
      await request(app).post('/user/update').set('Authorization', auth).send(profile).expect(200);
      expect(await User.findById(user.id)).toMatchObject({
        ...profile, push_enabled: true, reply_push_enabled: false, replied_post_push_enabled: true,
      });
      await request(app)
        .post('/user/update')
        .set('Authorization', auth)
        .send({ ...profile, replied_post_push_enabled: false })
        .expect(200);
      expect(await User.findById(user.id)).toMatchObject({
        push_enabled: true, reply_push_enabled: false, replied_post_push_enabled: false,
      });
    });
  });

  describe('プロフィールの更新', () => {
    test('ユーザ情報を更新できる（HTTP 200）', async () => {
      const user = await User.create({
        username: 'Alice',
        mail: syntheticMail('alice'),
        lang: 'ja',
        image_name: null,
        role: 'User',
      });
      const token = buildToken({ user_id: user._id.toString(), user_role: 'User' });

      const payload = {
        username: 'Alice2',
        image_name: null,
        lang: 'ja',
        eye_friendly_mode: true,
        push_enabled: true,
        reply_push_enabled: false,
        replied_post_push_enabled: true,
      };

      const res = await request(app).post('/user/update').set('Authorization', `Bearer ${token}`).send(payload);

      expect(res.status).toBe(200);
      expect(res.body.username).toBe('Alice2');
      expect(res.body.image_name).toBeNull();
      expect(res.body.eye_friendly_mode).toBe(true);
    });
  });

  describe('パスワードの変更', () => {
    test('現在のパスワードが一致すれば変更できる（HTTP 200）', async () => {
      const password = oldPass;
      const hashed = await bcrypt.hash(password, 10);
      const user = await User.create({
        username: 'Changer',
        mail: syntheticMail('changer'),
        lang: 'ja',
        role: 'User',
        password: hashed,
      });

      const token = buildToken({ user_id: user._id.toString(), user_role: 'User' });

      const res = await request(app)
        .post('/user/changepassword')
        .set('Authorization', `Bearer ${token}`)
        .send({ old_password: password, new_password: newPass });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({});

      const updated = await User.findById(user._id).select('+password');
      const ok = await updated.comparePassword(newPass);
      expect(ok).toBe(true);
      expect(updated.session_version).toBe(1);

      const oldTokenRes = await request(app)
        .get('/user/detail')
        .set('Authorization', `Bearer ${token}`);
      expect(oldTokenRes.status).toBe(401);

      const login = await request(app).post('/auth/login').send({ mail: user.mail, password: newPass });
      expect(login.status).toBe(200);
      const newTokenPayload = jwt.verify(login.body.token, SECRET);
      expect(newTokenPayload.session_version).toBe(1);
      const newTokenRes = await request(app)
        .get('/user/detail')
        .set('Authorization', `Bearer ${login.body.token}`);
      expect(newTokenRes.status).toBe(200);
    });

    test('現在のパスワードが違えば変更を拒否する（HTTP 400）', async () => {
      const password = oldPass;
      const hashed = await bcrypt.hash(password, 10);
      const user = await User.create({
        username: 'ChangerFail',
        mail: syntheticMail('changer-fail'),
        lang: 'ja',
        role: 'User',
        password: hashed,
      });

      const token = buildToken({ user_id: user._id.toString(), user_role: 'User' });

      const res = await request(app)
        .post('/user/changepassword')
        .set('Authorization', `Bearer ${token}`)
        .send({ old_password: badPass, new_password: newPass });

      expect(res.status).toBe(400);
    });
  });

  describe('管理用ユーザ一覧の取得', () => {
    test('管理者は一覧を取得できる（HTTP 200）', async () => {
      const admin = await User.create({
        username: 'Admin',
        mail: syntheticMail('admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      await User.create({
        username: 'Bob',
        mail: syntheticMail('bob'),
        lang: 'ja',
        role: 'User',
      });

      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const res = await request(app)
        .post('/user/management/paginate')
        .set('Authorization', `Bearer ${token}`)
        .send({ page: 1, search: null });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('docs');
      const names = res.body.docs.map((u) => u.username);
      expect(names).toEqual(expect.arrayContaining(['Bob']));
    });

    test('200: search と delete_flg の組合せを total/pages/docs へ反映する', async () => {
      const admin = await User.create({
        username: 'FilterAdmin',
        mail: syntheticMail('filter-admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      const prefix = 'UserLifecycleFilter';
      await User.create([
        ...Array.from({ length: 11 }, (_, index) => ({
          username: `${prefix} Active ${index}`,
          mail: syntheticMail(`user-filter-active-${index}`),
          lang: 'ja',
          role: 'Author',
          delete_flg: false,
        })),
        ...Array.from({ length: 2 }, (_, index) => ({
          username: `${prefix} Deleted ${index}`,
          mail: syntheticMail(`user-filter-deleted-${index}`),
          lang: 'ja',
          role: 'Author',
          delete_flg: true,
          deleted_at: new Date(),
        })),
        {
          username: 'UnmatchedUser',
          mail: syntheticMail('user-filter-unmatched'),
          lang: 'ja',
          role: 'Author',
        },
      ]);
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const paginate = (payload) =>
        request(app)
          .post('/user/management/paginate')
          .set('Authorization', `Bearer ${token}`)
          .send({ page: 1, search: prefix, ...payload });

      const [active, deleted, all] = await Promise.all([
        paginate({ delete_flg: false }),
        paginate({ delete_flg: true }),
        paginate({}),
      ]);

      expect(active.status).toBe(200);
      expect(active.body).toMatchObject({ total: 11, pages: 2, page: 1 });
      expect(active.body.docs).toHaveLength(10);
      expect(active.body.docs.every((user) => user.delete_flg === false)).toBe(true);
      expect(deleted.status).toBe(200);
      expect(deleted.body).toMatchObject({ total: 2, pages: 1, page: 1 });
      expect(deleted.body.docs).toHaveLength(2);
      expect(deleted.body.docs.every((user) => user.delete_flg === true)).toBe(true);
      expect(all.status).toBe(200);
      expect(all.body).toMatchObject({ total: 13, pages: 2, page: 1 });
      expect(all.body.docs).toHaveLength(10);
      expect(all.body.docs.every((user) => user.username.includes(prefix))).toBe(true);
    });

    test('管理者以外の一覧取得を拒否する（HTTP 403）', async () => {
      const user = await User.create({
        username: 'Bob',
        mail: syntheticMail('bob'),
        lang: 'ja',
        role: 'User',
      });
      const token = buildToken({ user_id: user._id.toString(), user_role: 'User' });

      const res = await request(app)
        .post('/user/management/paginate')
        .set('Authorization', `Bearer ${token}`)
        .send({ page: 1, search: null });

      expect(res.status).toBe(403);
    });

    test('GETのクエリでページを指定して一覧を取得できる（HTTP 200）', async () => {
      const admin = await User.create({
        username: 'AdminQuery',
        mail: syntheticMail('admin-query'),
        lang: 'ja',
        role: 'Administrator',
      });
      await User.create({
        username: 'QueryUser',
        mail: syntheticMail('query-user'),
        lang: 'ja',
        role: 'User',
      });

      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const res = await request(app)
        .get('/user/management/paginate?page=1&search=')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('docs');
    });
  });

  describe('ユーザの削除状態の変更', () => {
    test('404: 存在しない対象ユーザを状態変更しない', async () => {
      const admin = await User.create({
        username: 'MissingTargetAdmin',
        mail: syntheticMail('missing-target-admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });

      const response = await request(app)
        .post('/user/management/delete-state')
        .set('Authorization', `Bearer ${token}`)
        .send({ _id: '507f1f77bcf86cd799439011', delete_flg: true });

      expect(response.status).toBe(404);
      expect(response.body?.error?.code).toBe('NOT_FOUND');
    });

    test('200: username/mail/role等を変えず論理削除・復元する', async () => {
      const admin = await User.create({
        username: 'LifecycleAdmin',
        mail: syntheticMail('lifecycle-admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      const target = await User.create({
        username: 'LifecycleTarget',
        mail: syntheticMail('lifecycle-target'),
        lang: 'en',
        image_name: 'profile.png',
        role: 'Editor',
        eye_friendly_mode: true,
        push_enabled: true,
        reply_push_enabled: false,
        replied_post_push_enabled: false,
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const unchanged = {
        username: target.username,
        mail: target.mail,
        lang: target.lang,
        image_name: target.image_name,
        role: target.role,
        eye_friendly_mode: target.eye_friendly_mode,
        push_enabled: target.push_enabled,
        reply_push_enabled: target.reply_push_enabled,
        replied_post_push_enabled: target.replied_post_push_enabled,
      };
      const setState = (delete_flg) =>
        request(app)
          .post('/user/management/delete-state')
          .set('Authorization', `Bearer ${token}`)
          .send({ _id: target._id.toString(), delete_flg });

      const deleted = await setState(true);
      const deletedUser = await User.findById(target._id).lean();
      expect(deleted.status).toBe(200);
      expect(deleted.body).toMatchObject({ ...unchanged, delete_flg: true });
      expect(deletedUser).toMatchObject({ ...unchanged, delete_flg: true, session_version: 1 });
      expect(deletedUser.deleted_at).toBeInstanceOf(Date);

      const restored = await setState(false);
      const restoredUser = await User.findById(target._id).lean();
      expect(restored.status).toBe(200);
      expect(restored.body).toMatchObject({ ...unchanged, delete_flg: false });
      expect(restoredUser).toMatchObject({ ...unchanged, delete_flg: false, session_version: 1 });
      expect(restoredUser.deleted_at).toBeNull();
    });

    test('管理者と有効なAI解析設定の投稿者は削除しない（HTTP 409）', async () => {
      const admin = await User.create({
        username: 'ProtectedAdminActor',
        mail: syntheticMail('protected-admin-actor'),
        lang: 'ja',
        role: 'Administrator',
      });
      const resultUser = await User.create({
        username: 'ProtectedResultUser',
        mail: syntheticMail('protected-result-user'),
        lang: 'ja',
        role: 'Author',
      });
      const categoryTag = await CategoryTag.create({
        user: admin._id,
        order: 1,
        name: 'Protected User Setting Tag',
        lang: 'ja',
      });
      await AIAnalysisSetting.create({
        category_tag: categoryTag._id,
        analysis_kind: 'vision',
        additional_prompt: '',
        result_user: resultUser._id,
        user: admin._id,
        updated_by: admin._id,
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const deleteTarget = (_id) =>
        request(app)
          .post('/user/management/delete-state')
          .set('Authorization', `Bearer ${token}`)
          .send({ _id: _id.toString(), delete_flg: true });

      const [administratorResponse, referencedResponse] = await Promise.all([
        deleteTarget(admin._id),
        deleteTarget(resultUser._id),
      ]);

      expect(administratorResponse.status).toBe(409);
      expect(administratorResponse.body?.error?.code).toBe('CONFLICT');
      expect(referencedResponse.status).toBe(409);
      expect(referencedResponse.body?.error?.code).toBe('CONFLICT');
      expect((await User.findById(admin._id).lean()).delete_flg).toBe(false);
      expect((await User.findById(resultUser._id).lean()).delete_flg).toBe(false);
    });
  });

  describe('管理者によるユーザ情報の更新', () => {
    test('管理者はユーザのプロフィールを更新できる（HTTP 200）', async () => {
      const admin = await User.create({
        username: 'AdminUpdate',
        mail: syntheticMail('admin-update'),
        lang: 'ja',
        role: 'Administrator',
      });
      const user = await User.create({
        username: 'Target',
        mail: syntheticMail('target'),
        lang: 'ja',
        role: 'User',
      });

      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const res = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          _id: user._id.toString(),
          username: 'TargetUpdated',
          mail: syntheticMail('target-updated'),
          role: 'Author',
          delete_flg: false,
        });

      expect(res.status).toBe(200);
      expect(res.body.username).toBe('TargetUpdated');
      expect(res.body.mail).toBe(syntheticMail('target-updated'));
      const unchangedUser = await User.findById(user._id);
      expect(unchangedUser.session_version).toBe(0);
    });

    test('同じ削除状態なら編集でき、反対状態は409で状態も編集項目も維持する', async () => {
      const admin = await User.create({
        username: 'NullMailAdmin',
        mail: syntheticMail('null-mail-admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      const target = await User.create({
        username: 'NullMailTarget',
        mail: null,
        lang: 'ja',
        role: 'Author',
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const basePayload = {
        _id: target._id.toString(),
        username: 'NullMailTarget',
        mail: null,
      };

      const updateRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          role: 'Editor',
          delete_flg: false,
        });
      const conflictRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          role: 'Author',
          delete_flg: true,
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body).toMatchObject({ mail: null, role: 'Editor', delete_flg: false });
      expect(conflictRes.status).toBe(409);
      const unchanged = await User.findById(target._id).lean();
      expect(unchanged).toMatchObject({ mail: null, role: 'Editor', delete_flg: false });
      expect(unchanged.deleted_at).toBeNull();
    });

    test('mail=nullのユーザへメールを設定でき、重複メールは拒否する', async () => {
      const admin = await User.create({
        username: 'SetMailAdmin',
        mail: syntheticMail('set-mail-admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      const target = await User.create({
        username: 'SetMailTarget',
        mail: null,
        lang: 'ja',
        role: 'Author',
      });
      await User.create({
        username: 'SetMailOther',
        mail: syntheticMail('set-mail-other'),
        lang: 'ja',
        role: 'Author',
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const basePayload = {
        _id: target._id.toString(),
        username: 'SetMailTarget',
        role: 'Author',
        delete_flg: false,
      };

      const setMailRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          mail: ` ${syntheticMail('New-Line').toUpperCase()} `,
        });
      const duplicateRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          mail: syntheticMail('set-mail-other'),
        });

      expect(setMailRes.status).toBe(200);
      expect(setMailRes.body.mail).toBe(syntheticMail('new-line'));
      expect(duplicateRes.status).toBe(409);
      const unchangedTarget = await User.findById(target._id);
      expect(unchangedTarget.mail).toBe(syntheticMail('new-line'));
    });

    test('管理者がパスワードを変更すると発行済みの全JWTが無効になる（HTTP 200）', async () => {
      const admin = await User.create({
        username: 'AdminPassword',
        mail: syntheticMail('admin-password'),
        lang: 'ja',
        role: 'Administrator',
      });
      const user = await User.create({
        username: 'PasswordTarget',
        mail: syntheticMail('password-target'),
        password: oldPass,
        lang: 'ja',
        role: 'User',
      });
      const adminToken = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const oldTokens = ['device-a', 'device-b'].map((device_id) =>
        buildToken({
          user_id: user._id.toString(),
          user_role: 'User',
          session_version: 0,
          device_id,
        })
      );

      const updateRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          _id: user._id.toString(),
          username: 'PasswordTarget',
          mail: syntheticMail('password-target'),
          password: newPass,
          role: 'Author',
          delete_flg: false,
        });

      expect(updateRes.status).toBe(200);
      const updatedUser = await User.findById(user._id).select('+password');
      expect(updatedUser.session_version).toBe(1);
      await expect(updatedUser.comparePassword(newPass)).resolves.toBe(true);

      const oldSessionResponses = await Promise.all(
        oldTokens.map((token) => request(app).get('/user/detail').set('Authorization', `Bearer ${token}`))
      );
      oldSessionResponses.forEach((res) => expect(res.status).toBe(401));
    });

    test('管理者への昇格は拒否し、開発者への変更は許可する', async () => {
      const admin = await User.create({
        username: 'RoleGuardAdmin',
        mail: syntheticMail('role-guard-admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      const target = await User.create({
        username: 'RoleGuardTarget',
        mail: syntheticMail('role-guard-target'),
        lang: 'ja',
        role: 'Author',
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const basePayload = {
        _id: target._id.toString(),
        username: 'RoleGuardTarget',
        mail: syntheticMail('role-guard-target'),
        delete_flg: false,
      };

      const promoteRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          role: 'Administrator',
        });
      const developerRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          role: 'developer',
        });

      expect(promoteRes.status).toBe(409);
      expect(developerRes.status).toBe(200);
      const updatedTarget = await User.findById(target._id);
      expect(updatedTarget.role).toBe('developer');
    });

    test('409: 管理者は降格も論理削除もできない', async () => {
      const admin = await User.create({
        username: 'AdminActor',
        mail: syntheticMail('admin-actor'),
        lang: 'ja',
        role: 'Administrator',
      });
      const target = await User.create({
        username: 'ProtectedAdmin',
        mail: syntheticMail('protected-admin'),
        lang: 'ja',
        role: 'Administrator',
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const basePayload = {
        _id: target._id.toString(),
        username: 'ProtectedAdmin',
        mail: syntheticMail('protected-admin'),
      };

      const demoteRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          role: 'Editor',
          delete_flg: false,
        });
      const deleteRes = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...basePayload,
          role: 'Administrator',
          delete_flg: true,
        });

      expect(demoteRes.status).toBe(409);
      expect(deleteRes.status).toBe(409);
      const unchangedTarget = await User.findById(target._id);
      expect(unchangedTarget.role).toBe('Administrator');
      expect(unchangedTarget.delete_flg).toBe(false);
    });

    test('200: 管理者のロールと論理削除状態を維持すればユーザ情報を更新できる', async () => {
      const admin = await User.create({
        username: 'ProfileAdminActor',
        mail: syntheticMail('profile-admin-actor'),
        lang: 'ja',
        role: 'Administrator',
      });
      const target = await User.create({
        username: 'ProfileAdminTarget',
        mail: syntheticMail('profile-admin-target'),
        lang: 'ja',
        role: 'Administrator',
      });
      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });

      const res = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          _id: target._id.toString(),
          username: 'UpdatedAdminTarget',
          mail: syntheticMail('updated-admin-target'),
          role: 'Administrator',
          delete_flg: false,
        });

      expect(res.status).toBe(200);
      expect(res.body.username).toBe('UpdatedAdminTarget');
      expect(res.body.mail).toBe(syntheticMail('updated-admin-target'));
      expect(res.body.role).toBe('Administrator');
      expect(res.body.delete_flg).toBe(false);
    });

    test('メールアドレスの重複を拒否する（HTTP 409）', async () => {
      const admin = await User.create({
        username: 'AdminDup',
        mail: syntheticMail('admin-dup'),
        lang: 'ja',
        role: 'Administrator',
      });
      const user = await User.create({
        username: 'DupTarget',
        mail: syntheticMail('dup-target'),
        lang: 'ja',
        role: 'User',
      });
      await User.create({
        username: 'DupOther',
        mail: syntheticMail('dup-other'),
        lang: 'ja',
        role: 'User',
      });

      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const res = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          _id: user._id.toString(),
          username: 'DupTarget',
          mail: syntheticMail('dup-other'),
          role: 'Author',
          delete_flg: false,
        });

      expect(res.status).toBe(409);
    });

    test('不正なロールを拒否する（HTTP 400）', async () => {
      const admin = await User.create({
        username: 'AdminBadRole',
        mail: syntheticMail('admin-badrole'),
        lang: 'ja',
        role: 'Administrator',
      });
      const user = await User.create({
        username: 'BadRoleTarget',
        mail: syntheticMail('badrole-target'),
        lang: 'ja',
        role: 'User',
      });

      const token = buildToken({ user_id: admin._id.toString(), user_role: 'Administrator' });
      const res = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          _id: user._id.toString(),
          username: 'BadRoleTarget',
          mail: syntheticMail('badrole-target'),
          role: 'invalid-role',
          delete_flg: false,
        });

      expect(res.status).toBe(400);
    });

    test('管理者以外の更新を拒否する（HTTP 403）', async () => {
      const user = await User.create({
        username: 'NotAdmin',
        mail: syntheticMail('not-admin'),
        lang: 'ja',
        role: 'User',
      });
      const target = await User.create({
        username: 'TargetUser',
        mail: syntheticMail('target-user'),
        lang: 'ja',
        role: 'User',
      });

      const token = buildToken({ user_id: user._id.toString(), user_role: 'User' });
      const res = await request(app)
        .post('/user/management/update')
        .set('Authorization', `Bearer ${token}`)
        .send({
          _id: target._id.toString(),
          username: 'TargetUser',
          mail: syntheticMail('target-user'),
          role: 'Author',
          delete_flg: false,
        });

      expect(res.status).toBe(403);
    });
  });
});
