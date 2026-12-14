const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const sharp = require('sharp');
const { createTestRuntime } = require('../../_helpers/testRuntime');
const { createVideoThumbnail } = require('../../../services/upload/videoProcessor');

const execFileAsync = promisify(execFile);
const runtime = createTestRuntime('backend/video-thumbnail');

describe('実際のFFmpegで動画サムネイルを生成する', () => {
  test.each([0.5, 1, 3])('%s秒の動画からPNGを生成し、原本は保持する', async (duration) => {
    const dir = runtime.createTestTempDir('clip');
    try {
      const video = { filename: 'clip.mp4', path: path.join(dir, 'clip.mp4') };
      await execFileAsync('ffmpeg', [
        '-nostdin', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'color=c=blue:s=64x48:r=10',
        '-t', String(duration), '-c:v', 'libx264', '-threads', '1', video.path,
      ], { timeout: 15000 });
      const original = await fs.promises.readFile(video.path);
      const thumb = await createVideoThumbnail(video);
      expect(thumb).toEqual({ filename: 'clip.png', path: path.join(dir, 'clip.png') });
      const image = sharp(thumb.path);
      expect((await image.metadata()).format).toBe('png');
      expect((await image.stats()).channels[2].mean).toBeGreaterThan(200);
      expect(await fs.promises.readFile(video.path)).toEqual(original);
    } finally {
      await runtime.removeDirSafe(dir);
    }
  });
});
