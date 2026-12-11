import { expect } from 'vitest';
import { setTestRoute, shallowMount } from '../../../helpers/testUtils';
import { createMemoryHistory, createRouter as createVueRouter } from 'vue-router';
import chatApi from '@/api/chat';
import uploadApi from '@/api/upload';
import EditReplyDialog from '@/components/timeline/dialogs/EditReplyDialog.vue';


const createRouter = (overrides = {}) => {
  const router = createVueRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: {} }],
  });
  return setTestRoute(router, overrides.route || '/');
};

const baseStubs = {
  ComposerPickers: false,
  ConfirmDialog: true,
  MediaInput: true,
  TagSelector: true,
  WaveformRecord: true,
  LoginRequiredDialog: true,
  TimelineEditorDialog: {
    template: '<div><slot name="mobile-actions"/><slot/><slot name="actions"/></div>',
  },
  UiField: {
    props: {
      controlId: String,
      counter: Boolean,
    },
    template: `
      <div :data-counter-enabled="counter ? 'true' : 'false'">
        <slot :controlAttrs="{ id: controlId }"/>
      </div>
    `,
  },
  UiAvatar: { template: '<span><slot/></span>' },
  UiButton: true,
  UiIcon: true,
  UiProgress: true,
  UiTooltip: { template: '<span><slot/></span>' },
};

const createStoreMock = (overrides = {}) => ({
  getters: {
    lang: 'ja',
    floorId: 'floor-1',
    roomId: 'room-1',
    userId: 'user-1',
    userIsLogin: true,
    openaiTranscriptionAvailable: true,
    openaiAnalysisAvailable: true,
    ...overrides.getters,
  },
  dispatch: overrides.dispatch || (() => {}),
});

const createWrapper = (overrides = {}) =>
  shallowMount(EditReplyDialog, {
    stubs: { ...baseStubs, ...(overrides.stubs || {}) },
    router: overrides.router || createRouter({ route: overrides.route }),
    props: {
      dialogVisible: true,
      roomTags: [],
      postValue: null,
      replyValue: null,
      targetLangs: [],
      isGuestReactionOnly: false,
      roomQuickTextGroups: [],
      roomQuickTextItemsByGroup: {},
      ...(overrides.props || {}),
    },
    mocks: {
      $store: overrides.store || createStoreMock(),
      $t: (key) => key,
      $i18n: { locale: 'ja' },
      ...(overrides.mocks || {}),
    },
  });

describe('返信の作成・編集', () => {
  it('本文だけの編集は保存言語・添付・画面情報を再送しない', async () => {
    const original = chatApi.updateReply;
    const calls = [];
    chatApi.updateReply = (body) => { calls.push(body); return Promise.resolve({ data: {} }); };
    const wrapper = createWrapper({ props: {
      postValue: { _id: 'post' },
      replyValue: { _id: 'reply', content: 'before', lang: 'en', room_tags: [], animation: null, image_name: 'old.png' },
    } });
    try {
      wrapper.vm.openedDialog();
      wrapper.vm.content = 'after';
      wrapper.vm.notifyAll = false;
      await wrapper.vm.editReply();
      expect(calls).to.deep.equal([{ room_id: 'room-1', post_id: 'post', _id: 'reply', content: 'after' }]);
    } finally { chatApi.updateReply = original; wrapper.unmount(); }
  });

  it('コメント入力欄は4行分を確保し共通カウンターを使用する', () => {
    const wrapper = createWrapper();
    const field = wrapper.find('.timeline-comment-field');

    expect(field.attributes('data-counter-enabled')).to.equal('true');
    expect(wrapper.find('#reply_content').attributes('rows')).to.equal('4');
    expect(wrapper.find('.text-count').exists()).to.equal(false);
  });

  it('外部サービス利用可否にかかわらず全ルームタグを選択・送信できる', () => {
    const roomTags = [
      { _id: 'normal', name: '通常', order: 1 },
      { _id: 'analysis', name: '音解析', order: 2 },
      { _id: 'new-analysis', name: '画像解析', order: 3 },
    ];
    const wrapper = createWrapper({
      props: {
        roomTags,
        postValue: { _id: 'post-1', room_tags: [] },
        replyValue: { _id: 'reply-1', content: null, animation: null, room_tags: ['analysis'] },
      },
      store: createStoreMock({ getters: { openaiAnalysisAvailable: false } }),
    });

    wrapper.vm.openedDialog();
    expect(wrapper.findComponent({ name: 'TagSelector' }).props('tags').map((tag) => tag._id)).to.deep.equal([
      'normal',
      'analysis',
      'new-analysis',
    ]);
    expect(wrapper.vm.roomTagsSelected).to.deep.equal(['analysis']);

    wrapper.vm.roomTagsSelected = ['analysis', 'new-analysis'];
    expect(wrapper.vm.submittableRoomTagIds).to.deep.equal(['analysis', 'new-analysis']);
  });

  it('文字起こし無効時も録音音声を保持しAPI処理を呼ばない', async () => {
    const wrapper = createWrapper({
      store: createStoreMock({ getters: { openaiTranscriptionAvailable: false } }),
    });
    let transcribeCalls = 0;
    wrapper.vm.transcribeAudio = () => {
      transcribeCalls += 1;
    };
    const originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = () => 'blob:test';
    try {
      await wrapper.vm.handleBlob({ blob: new Blob(['audio'], { type: 'audio/webm' }), duration: 2 });
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
    }

    expect(transcribeCalls).to.equal(0);
    expect(wrapper.vm.audioFile).not.to.equal(null);
    expect(wrapper.vm.transcribing).to.equal(false);
  });

  it('返信用MediaInputへ固定prefixを渡す', () => {
    const wrapper = createWrapper();
    expect(wrapper.findComponent({ name: 'MediaInput' }).props('idPrefix')).to.equal('timeline-reply-media');
  });

  it('空グループを除きグループ名で候補を切り替える', async () => {
    const wrapper = createWrapper({ props: {
      roomQuickTextGroups: ['g1', 'g2', 'empty'].map(_id => ({ _id, title: _id, lang: 'ja' })),
      roomQuickTextItemsByGroup: { g1: [{ _id: '1', label: '一' }], g2: [{ _id: '2', label: '二' }] },
    } });
    expect(wrapper.findAll('.group-name').map(el => el.text())).to.deep.equal(['g1', 'g2']);
    const buttons = wrapper.findAll('[data-picker="phrases"]');
    expect(buttons).to.have.length(2);
    expect(wrapper.get('.acc-legend-toggle').attributes('aria-label')).to.include('タグ');
    await buttons[0].trigger('click');
    expect(buttons[0].attributes('aria-expanded')).to.equal('true');
    await buttons[1].trigger('click');
    expect(buttons[0].attributes('aria-expanded')).to.equal('false');
    expect(buttons[1].attributes('aria-expanded')).to.equal('true');
    expect(wrapper.get('#' + buttons[1].attributes('aria-controls')).text()).to.equal('二');
  });

  it('insertReaction はカーソル位置に追加する', async () => {
    const wrapper = createWrapper();
    let focused = false;
    let selectionArgs = null;
    const textarea = wrapper.vm.$refs.replyContentRef;
    textarea.focus = () => {
      focused = true;
    };
    textarea.setSelectionRange = (start, end) => {
      selectionArgs = [start, end];
    };

    wrapper.setData({ content: 'ab' });
    await wrapper.vm.$nextTick();

    textarea.selectionStart = 1;
    textarea.selectionEnd = 1;
    wrapper.vm.updateContentSelection({ target: textarea });
    textarea.selectionStart = 2;
    textarea.selectionEnd = 2;

    wrapper.vm.insertReaction('X');
    await wrapper.vm.$nextTick();

    expect(wrapper.vm.content).to.equal('aXb');
    expect(wrapper.vm.contentSelectionStart).to.equal(2);
    expect(wrapper.vm.contentSelectionEnd).to.equal(2);
    expect(focused).to.equal(true);
    expect(selectionArgs).to.deep.equal([2, 2]);
  });

  it('絵文字と定型文は1行に並び、一方を開くと他方を閉じる', async () => {
    const wrapper = createWrapper({ props: {
      roomQuickTextGroups: [{ _id: 'g1', title: 'あいさつ', lang: 'ja' }],
      roomQuickTextItemsByGroup: { g1: [{ _id: '1', label: 'こんにちは' }] },
    } });
    const emoji = wrapper.get('[data-picker="emoji"]');
    const phrase = wrapper.get('[data-picker="phrases"]');
    expect(phrase.get('.group-name').text()).to.equal('あいさつ');
    expect(emoji.attributes('aria-expanded')).to.equal('false');
    expect(phrase.attributes('aria-expanded')).to.equal('false');
    await emoji.trigger('click');
    expect(emoji.attributes('aria-expanded')).to.equal('true');
    await phrase.trigger('click');
    expect(emoji.attributes('aria-expanded')).to.equal('false');
    expect(phrase.attributes('aria-expanded')).to.equal('true');
    await phrase.trigger('click');
    expect(phrase.attributes('aria-expanded')).to.equal('false');
  });

  it('リアクション専用ゲストには絵文字を最初から開く', () => {
    const wrapper = createWrapper({ props: { isGuestReactionOnly: true } });
    expect(wrapper.find('.picker-tools').exists()).to.equal(false);
    expect(wrapper.get('.choices').element.style.display).not.to.equal('none');
  });

  it('ログイン中は全員通知を直接選べ、初期状態はオフ', async () => {
    const wrapper = createWrapper();
    const notify = wrapper.get('#input_notify_all');
    expect(notify.isVisible()).to.equal(true);
    expect(notify.element.checked).to.equal(false);
    await notify.setValue(true);
    expect(wrapper.vm.notifyAll).to.equal(true);
  });

  it('タグタイトルクリックでタグアコーディオンを開閉できる', async () => {
    const wrapper = createWrapper();
    const titleButton = wrapper.find('[data-testid="dialog-edit-reply-tags-title-toggle"]');

    expect(titleButton.exists()).to.equal(true);
    expect(wrapper.vm.isAccordionOpen('tags')).to.equal(true);

    await titleButton.trigger('click');
    expect(wrapper.vm.isAccordionOpen('tags')).to.equal(false);

    await titleButton.trigger('click');
    expect(wrapper.vm.isAccordionOpen('tags')).to.equal(true);
  });

  it('候補が空のとき定型文のボタンを隠す', () => {
    const wrapper = createWrapper({ props: { roomQuickTextGroups: [{ _id: 'empty' }] } });
    expect(wrapper.find('[data-picker="phrases"]').exists()).to.equal(false);
  });

  it('表示中の単語を挿入直後に安全なデータで通知し、後のキャンセルでは取り消さない', async () => {
    const wrapper = createWrapper();
    const item = {
      _id: 'quick-1',
      label: 'base label',
      lang: 'en',
      translations: [{ lang: 'ja', content: '表示文言' }],
    };

    wrapper.vm.selectQuickTextItem(item);
    await wrapper.vm.$nextTick();
    wrapper.vm.onPressCancelButton();

    expect(wrapper.vm.content).to.equal('表示文言');
    expect(wrapper.emitted()['quick-text-inserted']).to.deep.equal([
      [{ contentType: 'reply', quickTextId: 'quick-1', quickTextLabel: 'base label' }],
    ]);
    expect(wrapper.emitted()['content-saved']).to.equal(undefined);
  });

  it('新規返信は持ち越しタグがあってもタグ未選択で開始する', () => {
    const wrapper = createWrapper({
      props: {
        postValue: { _id: 'post-1', room_tags: ['parent-tag'] },
      },
      store: createStoreMock({
        getters: { tagList: ['previous-post-tag'] },
      }),
    });
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = () => 0;

    try {
      wrapper.setData({ roomTagsSelected: ['stale-tag'] });
      wrapper.vm.openedDialog();

      expect(wrapper.vm.roomTagsSelected).to.deep.equal([]);
    } finally {
      global.setTimeout = originalSetTimeout;
      document.removeEventListener('keydown', wrapper.vm.handleEditorShortcut);
      wrapper.unmount();
    }
  });

  it('返信編集は編集対象返信のタグで開始する', () => {
    const wrapper = createWrapper({
      props: {
        postValue: { _id: 'post-1', room_tags: ['parent-tag'] },
        replyValue: {
          _id: 'reply-1',
          content: 'reply',
          room_tags: ['reply-tag'],
        },
      },
      store: createStoreMock({
        getters: { tagList: ['previous-post-tag'] },
      }),
    });
    const originalSetTimeout = global.setTimeout;
    global.setTimeout = () => 0;

    try {
      wrapper.vm.openedDialog();

      expect(wrapper.vm.roomTagsSelected).to.deep.equal(['reply-tag']);
    } finally {
      global.setTimeout = originalSetTimeout;
      document.removeEventListener('keydown', wrapper.vm.handleEditorShortcut);
      wrapper.unmount();
    }
  });

  it('本文が上限超過なら返信を行わない', async () => {
    const wrapper = createWrapper();

    let editCount = 0;
    wrapper.vm.editReply = () => {
      editCount += 1;
      return Promise.resolve();
    };
    wrapper.vm.editGuestReply = () => {
      editCount += 1;
      return Promise.resolve();
    };

    wrapper.setData({ content: 'a'.repeat(401) });
    await wrapper.vm.$nextTick();

    await wrapper.vm.submitReply(false);

    expect(editCount).to.equal(0);
    expect(wrapper.emitted()['content-saved']).to.equal(undefined);
  });

  it('新規返信成功は応答のアニメーション・タグとアップロード前メディアスナップショットを通知する', async () => {
    const wrapper = createWrapper({
      props: { postValue: { _id: 'post-1', room_tags: [] }, replyValue: null },
    });
    wrapper.setData({
      postId: 'post-1',
      replyId: null,
      content: 'reply',
      roomTagsSelected: ['tag-request'],
      videoFile: {},
    });
    await wrapper.vm.$nextTick();
    wrapper.vm.videoUpload = async () => {
      wrapper.vm.videoFile = null;
      wrapper.vm.videoName = 'uploaded.mp4';
    };
    wrapper.vm.editReply = () =>
      Promise.resolve({ data: { animation: 'server-animation', room_tags: ['tag-response'] } });

    await wrapper.vm.submitReply(false);

    expect(wrapper.emitted()['content-saved']).to.deep.equal([
      [
        {
          contentType: 'reply',
          actionType: 'create',
          presentationAnimation: 'server-animation',
          mediaType: 'video',
          previousTagIds: [],
          nextTagIds: ['tag-response'],
        },
      ],
    ]);
    expect(wrapper.vm.videoFile).to.equal(null);
  });

  it.each([
    [
      '動画',
      'handleVideoChange',
      { name: 'replacement.mp4', type: 'video/mp4', size: 10 },
      'uploadTimelineVideo',
      { video_name: 'replacement.mp4', video_thumbnail_name: 'replacement-thumbnail.png' },
      { image: null, video: { description: null, file_name: 'replacement.mp4', thumbnail_name: 'replacement-thumbnail.png', subtitle: null } },
    ],
    [
      '音声',
      'handleAudioChange',
      { name: 'replacement.mp3', type: 'audio/mpeg', size: 10 },
      'uploadTimelineAudio',
      { audio_name: 'replacement.mp3' },
      { image: null, audio: { file_name: 'replacement.mp3', title: null, description: null } },
    ],
  ])('保存済み画像から%sへ切り替えると、画像情報を残さず新しいメディアを更新データへ送る', async (
    _label,
    handler,
    file,
    uploadMethod,
    uploadResponse,
    expectedMedia
  ) => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalUpload = uploadApi[uploadMethod];
    const originalUpdate = chatApi.updateReply;
    let sentPayload = null;
    let wrapper;

    URL.createObjectURL = () => 'blob:replacement';
    uploadApi[uploadMethod] = () => Promise.resolve({ data: uploadResponse });
    chatApi.updateReply = (payload) => {
      sentPayload = payload;
      return Promise.resolve({ data: { ...payload, room_tags: [] } });
    };

    try {
      wrapper = createWrapper({
        props: {
          postValue: { _id: 'post-1', room_tags: [] },
          replyValue: {
            _id: 'reply-1',
            content: 'body',
            animation: null,
            room_tags: [],
            image_name: 'saved.png',
            image_thumbnail_name: 'saved-thumbnail.png',
            image_caption: 'saved caption',
          },
        },
      });
      wrapper.vm.openedDialog();
      wrapper.vm[handler](file);
      await wrapper.vm.$nextTick();

      await wrapper.vm.submitReply(false);

      expect(sentPayload.media).to.deep.equal(expectedMedia);
      expect(sentPayload).not.to.have.property('image_name');
    } finally {
      if (wrapper) wrapper.unmount();
      chatApi.updateReply = originalUpdate;
      uploadApi[uploadMethod] = originalUpload;
      URL.createObjectURL = originalCreateObjectURL;
    }
  });

  it('保存済み画像を維持する返信更新ではメディアを再送しない', async () => {
    const originalUpdate = chatApi.updateReply;
    let sentPayload = null;
    const wrapper = createWrapper({
      props: {
        postValue: { _id: 'post-1', room_tags: [] },
        replyValue: {
          _id: 'reply-1',
          content: 'body',
          animation: null,
          room_tags: [],
          image_name: 'saved.png',
          image_thumbnail_name: 'saved-thumbnail.png',
          image_caption: 'saved caption',
        },
      },
    });
    chatApi.updateReply = (payload) => {
      sentPayload = payload;
      return Promise.resolve({ data: { ...payload, room_tags: [] } });
    };

    try {
      wrapper.vm.openedDialog();
      await wrapper.vm.editReply();

      expect(sentPayload).not.to.have.property('media');
      expect(sentPayload).not.to.have.property('image_name');
      expect(wrapper.vm.imageCaption).to.equal('saved caption');
    } finally {
      chatApi.updateReply = originalUpdate;
      wrapper.unmount();
    }
  });

  it.each([
    ['未選択の音声', 'handleAudioChange', null],
    ['不正形式の動画', 'handleVideoChange', { name: 'invalid.txt', type: 'text/plain', size: 10 }],
  ])('%sでは保存済み画像とキャプションを変更しない', (_label, handler, file) => {
    const wrapper = createWrapper({
      props: {
        postValue: { _id: 'post-1', room_tags: [] },
        replyValue: {
          _id: 'reply-1',
          content: 'body',
          animation: null,
          room_tags: [],
          image_name: 'saved.png',
          image_thumbnail_name: 'saved-thumbnail.png',
          image_caption: 'saved caption',
        },
      },
    });
    wrapper.vm.openedDialog();

    wrapper.vm[handler](file);

    expect(wrapper.vm.imageName).to.equal('saved.png');
    expect(wrapper.vm.imageThumbnailName).to.equal('saved-thumbnail.png');
    expect(wrapper.vm.imageCaption).to.equal('saved caption');
    wrapper.unmount();
  });

  it('録音音声へ切り替えると画像情報を残さず返信更新データへ送る', async () => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalUpload = uploadApi.uploadTimelineAudio;
    const originalUpdate = chatApi.updateReply;
    let sentPayload = null;
    let wrapper;

    URL.createObjectURL = () => 'blob:recording';
    uploadApi.uploadTimelineAudio = () => Promise.resolve({ data: { audio_name: 'recording.mp3' } });
    chatApi.updateReply = (payload) => {
      sentPayload = payload;
      return Promise.resolve({ data: { ...payload, room_tags: [] } });
    };

    try {
      wrapper = createWrapper({
        props: {
          postValue: { _id: 'post-1', room_tags: [] },
          replyValue: {
            _id: 'reply-1',
            content: 'body',
            animation: null,
            room_tags: [],
            image_name: 'saved.png',
            image_thumbnail_name: 'saved-thumbnail.png',
            image_caption: 'saved caption',
          },
        },
        store: createStoreMock({ getters: { openaiTranscriptionAvailable: false } }),
      });
      wrapper.vm.openedDialog();
      await wrapper.vm.handleBlob({ blob: new Blob(['audio'], { type: 'audio/mpeg' }), duration: 2 });
      await wrapper.vm.$nextTick();

      await wrapper.vm.submitReply(false);

      expect(sentPayload.media).to.deep.equal({
        image: null,
        audio: { file_name: 'recording.mp3', title: null, description: null },
      });
    } finally {
      if (wrapper) wrapper.unmount();
      chatApi.updateReply = originalUpdate;
      uploadApi.uploadTimelineAudio = originalUpload;
      URL.createObjectURL = originalCreateObjectURL;
    }
  });

  it('録音blobがnullなら保存済み画像とキャプションを変更しない', async () => {
    const wrapper = createWrapper({
      props: {
        postValue: { _id: 'post-1', room_tags: [] },
        replyValue: {
          _id: 'reply-1',
          content: 'body',
          animation: null,
          room_tags: [],
          image_name: 'saved.png',
          image_thumbnail_name: 'saved-thumbnail.png',
          image_caption: 'saved caption',
        },
      },
      store: createStoreMock({ getters: { openaiTranscriptionAvailable: false } }),
    });
    wrapper.vm.openedDialog();

    await wrapper.vm.handleBlob({ blob: null, duration: null });

    expect(wrapper.vm.imageName).to.equal('saved.png');
    expect(wrapper.vm.imageThumbnailName).to.equal('saved-thumbnail.png');
    expect(wrapper.vm.imageCaption).to.equal('saved caption');
    wrapper.unmount();
  });

  it('通信失敗時のsubmitReplyはPromiseを失敗として返さない', async () => {
    const wrapper = createWrapper();

    wrapper.setData({ content: 'ok' });
    await wrapper.vm.$nextTick();

    const networkError = Object.assign(new Error('Network Error'), {
      isAxiosError: true,
      request: {},
    });
    wrapper.vm.editReply = () => Promise.reject(networkError);

    let rejected = false;
    await wrapper.vm.submitReply(false).catch(() => {
      rejected = true;
    });

    expect(rejected).to.equal(false);
    expect(wrapper.vm.sending).to.equal(false);
    expect(wrapper.vm.progressAmount).to.equal(0);
    expect(wrapper.emitted()['content-saved']).to.equal(undefined);
  });

  it('submitReply はアップロード後に4xxで返信を拒否された時だけ未添付メディアを破棄する', async () => {
    const wrapper = createWrapper();
    const originalDiscard = uploadApi.discardTimelineMedia;
    const calls = [];
    uploadApi.discardTimelineMedia = (payload) => {
      calls.push(payload);
      return Promise.resolve();
    };
    wrapper.setData({ content: 'ok', imageFile: {} });
    await wrapper.vm.$nextTick();
    wrapper.vm.imageUpload = async () => {
      wrapper.vm.imageFile = null;
      wrapper.vm.imageName = 'image.png';
      wrapper.vm.imageThumbnailName = 'thumb.png';
    };
    wrapper.vm.editReply = () =>
      Promise.reject(
        Object.assign(new Error('Bad Request'), {
          isAxiosError: true,
          response: { status: 400 },
        })
      );

    try {
      await wrapper.vm.submitReply(false);
      expect(calls).to.deep.equal([
        {
          room_id: 'room-1',
          file_names: ['image.png', 'thumb.png'],
        },
      ]);
    } finally {
      uploadApi.discardTimelineMedia = originalDiscard;
    }
  });

  it('想定外のエラー時のsubmitReplyはPromiseを失敗として返す', async () => {
    const wrapper = createWrapper();

    wrapper.setData({ content: 'ok' });
    await wrapper.vm.$nextTick();

    wrapper.vm.editReply = () => Promise.reject(new Error('Unexpected Error'));

    let rejected = false;
    await wrapper.vm.submitReply(false).catch(() => {
      rejected = true;
    });

    expect(rejected).to.equal(true);
    expect(wrapper.vm.sending).to.equal(false);
    expect(wrapper.vm.progressAmount).to.equal(0);
  });

  it('guest_reaction_only の Ctrl/Cmd+Enter は流す送信を実行する', () => {
    const wrapper = createWrapper({
      props: { isGuestReactionOnly: true },
    });
    let calledWith = null;
    let prevented = false;
    wrapper.vm.submitReply = (isFlow) => {
      calledWith = isFlow;
    };

    wrapper.vm.handleEditorShortcut({
      ctrlKey: true,
      metaKey: false,
      key: 'Enter',
      keyCode: 13,
      preventDefault: () => {
        prevented = true;
      },
    });

    expect(prevented).to.equal(true);
    expect(calledWith).to.equal(true);
  });

  it('通常ルームの Ctrl/Cmd+Enter は通常返信送信を実行する', () => {
    const wrapper = createWrapper({
      props: { isGuestReactionOnly: false },
    });
    let calledWith = null;
    let prevented = false;
    wrapper.vm.submitReply = (isFlow) => {
      calledWith = isFlow;
    };

    wrapper.vm.handleEditorShortcut({
      ctrlKey: true,
      metaKey: false,
      key: 'Enter',
      keyCode: 13,
      preventDefault: () => {
        prevented = true;
      },
    });

    expect(prevented).to.equal(true);
    expect(calledWith).to.equal(false);
  });

  it('字幕だけをアップロードして既存動画と字幕表示名を保持する', async () => {
    const wrapper = createWrapper();
    const originalUpload = uploadApi.uploadTimelineVideo;
    let uploadedFormData = null;
    uploadApi.uploadTimelineVideo = (formData) => {
      uploadedFormData = formData;
      return Promise.resolve({
        data: {
          video_name: null,
          video_thumbnail_name: null,
          video_subtitle_name: 'new-subtitle.vtt',
        },
      });
    };
    wrapper.setData({
      videoName: 'existing.mp4',
      videoThumbnailName: 'existing.png',
      videoFile: null,
      videoSubtitleFile: { name: 'new.vtt' },
      videoSubtitleOriginalName: 'new.vtt',
    });
    await wrapper.vm.$nextTick();

    try {
      await wrapper.vm.videoUpload();

      expect(uploadedFormData.has('video_file')).to.equal(false);
      expect(uploadedFormData.has('video_subtitle_file')).to.equal(true);
      expect(wrapper.vm.videoName).to.equal('existing.mp4');
      expect(wrapper.vm.videoThumbnailName).to.equal('existing.png');
      expect(wrapper.vm.videoSubtitleName).to.equal('new-subtitle.vtt');
      expect(wrapper.vm.videoSubtitleOriginalName).to.equal('new.vtt');
      expect(wrapper.vm.videoSubtitleFile).to.equal(null);
    } finally {
      uploadApi.uploadTimelineVideo = originalUpload;
    }
  });

  it('返信送信ボタンはタイムラインと同じreplyアイコンを使う', () => {
    const wrapper = createWrapper({
      stubs: {
        UiButton: { template: '<button v-bind="$attrs"><slot /></button>' },
        UiIcon: {
          props: ['name'],
          template: '<span class="ui-icon-stub">{{ name }}</span>',
        },
      },
    });

    const buttons = wrapper.findAll('[data-testid="dialog-edit-reply-submit"]');
    expect(buttons.length).to.equal(2);
    buttons.forEach((button) => {
      const icon = button.find('.ui-icon-stub');
      expect(icon.exists()).to.equal(true);
      expect(icon.text()).to.equal('reply');
      expect(icon.classes()).to.include('reply-submit-icon');
    });

    wrapper.unmount();
  });

  it('流す送信ボタンは各レイアウトで共通の操作識別子を持つ', () => {
    const wrapper = createWrapper({
      stubs: {
        UiButton: { template: '<button v-bind="$attrs"><slot /></button>' },
        UiIcon: true,
      },
    });

    const buttons = wrapper.findAll('[data-testid="dialog-edit-reply-flow-submit"]');
    expect(buttons.length).to.equal(2);

    wrapper.unmount();
  });

  it('401応答ではログアウトしてログイン画面へ移動し、エラーを再送出する', () => {
    const dispatchCalls = [];
    const snackbarCalls = [];
    const pushCalls = [];
    const router = createRouter();
    router.push = (payload) => {
      pushCalls.push(payload);
      return Promise.resolve();
    };
    const wrapper = createWrapper({
      router,
      store: createStoreMock({
        dispatch: (type, payload) => dispatchCalls.push({ type, payload }),
      }),
    });
    wrapper.vm.setSnackbar = (message, role) => snackbarCalls.push({ message, role });

    const err = { response: { status: 401 } };
    expect(() => wrapper.vm.handleHttpError(err, '返信に失敗しました')).to.throw();
    expect(dispatchCalls.map((c) => c.type)).to.include('doLogout');
    expect(pushCalls).to.deep.equal([{ name: 'Login' }]);
    expect(snackbarCalls).to.have.lengthOf(1);
    expect(snackbarCalls[0].role).to.equal('alert');
  });
});


describe('返信の選択元表示', () => {
  it.each([null, { _id: 'reply', content: 'reply', room_tags: ['t2'] }])('作成と編集で操作元を強調し、個別変更で解除する: %j', async (reply) => {
    const wrapper = createWrapper({ stubs: { TagSelector: false }, props: {
      postValue: { _id: 'parent', room_tags: ['t1'] }, replyValue: reply,
      roomTags: [{ _id: 't1', name: 'Parent' }, { _id: 't2', name: 'Previous' }],
    }, store: createStoreMock({ getters: { tagList: ['t2'], tagClipboardList: ['t1', 't2'] } }) });
    wrapper.vm.openedDialog(); await wrapper.vm.$nextTick();
    expect(wrapper.vm.tagSource).toBe(reply ? null : 'clear');
    expect(wrapper.vm.roomTagsSelected).toEqual(reply ? ['t2'] : []);
    expect(wrapper.find('[data-testid="tag-selector-this-tab"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tag-selector-this-tab"]').attributes('disabled')).toBeDefined();
    for (const [selector, source, expected] of [
      ['button[aria-label="元投稿"]', 'original', ['t1']],
      ['button[aria-label="前回投稿"]', 'previous', ['t2']],
      ['[data-testid="tag-selector-paste-button"]', 'paste', ['t1', 't2']],
    ]) {
      await wrapper.find(selector).trigger('click');
      expect(wrapper.vm.tagSource).toBe(source);
      expect(wrapper.find(selector).attributes('aria-pressed')).toBe('true');
      expect(wrapper.vm.roomTagsSelected).toEqual(expected);
      await wrapper.find('input[data-tag-id="t1"]').setValue(!expected.includes('t1'));
      expect(wrapper.vm.tagSource).toBe(null);
      expect(wrapper.findAll('button[aria-pressed="true"]')).toHaveLength(0);
      expect(wrapper.find('[data-testid="post-tag-source"]').exists()).toBe(false);
    }
    wrapper.unmount();
  });
});


it('keeps saved tags until This tab is explicitly selected, then clears feedback on manual change', async () => {
  const wrapper = createWrapper({ stubs: { TagSelector: false }, props: {
    postValue: { _id: 'post', room_tags: ['parent'] }, replyValue: { _id: 'reply', room_tags: ['saved'] },
    roomTags: [{ _id: 'saved', name: 'Saved' }, { _id: 'guide', name: 'Guide' }], columnTagIds: ['guide'],
  } });
  wrapper.vm.openedDialog(); await wrapper.vm.$nextTick();
  expect(wrapper.vm.roomTagsSelected).toEqual(['saved']);
  expect(wrapper.findAll('.tag-action-button')).toHaveLength(5);
  const button = wrapper.find('[data-testid="tag-selector-this-tab"]');
  expect(button.attributes('disabled')).toBeUndefined();
  await button.trigger('click');
  expect(wrapper.vm.roomTagsSelected).toEqual(['guide']);
  expect(button.attributes('aria-pressed')).toBe('true');
  await wrapper.find('input[data-tag-id="saved"]').setValue(true);
  expect(wrapper.vm.roomTagsSelected).toEqual(['guide', 'saved']);
  expect(wrapper.findAll('.tag-action-button[aria-pressed="true"]')).toHaveLength(0);
  wrapper.unmount();
});


it('corrects only the text language without changing the display language or body',async()=>{
  const original=chatApi.updateReply;const calls=[];
  chatApi.updateReply=body=>{calls.push(body);return Promise.resolve({data:{room_tags:[]}})};
  const wrapper=createWrapper({props:{replyValue:{_id:'post',content:'Hello.',lang:'ja',room_tags:[],animation:null},postValue:{_id:'parent'}}});
  try{wrapper.vm.openedDialog();wrapper.vm.sourceLanguage='en';wrapper.vm.notifyAll=false;await wrapper.vm.editReply();
    expect(calls).to.deep.equal([{room_id:'room-1',post_id:'parent',_id:'post',lang:'en'}]);expect(wrapper.vm.$i18n.locale).to.equal('ja');
  }finally{chatApi.updateReply=original;wrapper.unmount();}
});

it('ゲストの画面がインドネシア語でも日本語の本文はインドネシア語に翻訳する', async () => {
  const original = chatApi.createGuestReply;
  const calls = [];
  chatApi.createGuestReply = body => { calls.push(body); return Promise.resolve({ data: { room_tags: [] } }); };
  const wrapper = createWrapper({
    props: { targetLangs: ['ja', 'en'] },
    store: createStoreMock({ getters: { userIsLogin: false, userId: null, floorTargetLangs: ['ja', 'id', 'en'] } }),
    mocks: { $i18n: { locale: 'id' } },
  });
  try {
    await wrapper.setData({ content: '好きな食べ物は何ですか？', sourceLanguage: 'ja' });
    await wrapper.vm.editGuestReply();
    expect(calls[0].lang).to.equal('ja');
    expect(calls[0].target_langs).to.deep.equal(['en', 'id']);
    await wrapper.setData({ content: 'Saya suka nasi.', sourceLanguage: 'id' });
    await wrapper.vm.editGuestReply();
    expect(calls[1].target_langs).to.deep.equal(['ja', 'en']);
  } finally { chatApi.createGuestReply = original; wrapper.unmount(); }
});
