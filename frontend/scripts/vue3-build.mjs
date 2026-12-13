#!/usr/bin/env node
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import viteConfig from '../vite.config.js';
import {
  parseArguments,
  resolveBuildRequest,
} from './vue3-build-contract.mjs';

const frontendRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const requiredPublicFiles = [
  'manifest.json',
  'shortcut-manifest.json',
  'web-app-manifest.js',
  'OneSignalSDKWorker.js',
];
const forbiddenPublicDirectories = ['media', 'profile', 'upload'];
const fail = (message) => {
  throw new Error(`[vue3-build] ${message}`);
};

const verifyPublicBuildOutput = async (outputDirectory) => {
  for (const relativePath of requiredPublicFiles) {
    const stat = await fs.lstat(path.join(outputDirectory, relativePath)).catch(() => null);
    if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
      fail(`必要な公開ファイルがありません: ${relativePath}`);
    }
  }
  for (const relativePath of forbiddenPublicDirectories) {
    if (await fs.lstat(path.join(outputDirectory, relativePath)).catch(() => null)) {
      fail(`成果物に実行時データのディレクトリが含まれています: ${relativePath}`);
    }
  }
};

export const buildFrontend = async ({
  mode,
  kind = 'local',
  releaseTag = null,
  edition = null,
  releaseCommit = null,
  releaseId,
  outDir = path.join(frontendRoot, 'dist'),
  cacheDir,
  loadEnvironment,
}) => {
  if (!['development', 'staging', 'production'].includes(mode)) fail('対応していないビルドモードです');
  if (!releaseId || typeof releaseId !== 'string') fail('リリースIDを指定してください');

  const resolvedOutDir = path.resolve(outDir);
  if (resolvedOutDir === frontendRoot || resolvedOutDir === path.parse(resolvedOutDir).root) {
    fail('ビルド出力先にフロントエンドのルートまたはファイルシステムのルートは指定できません');
  }
  await fs.mkdir(path.dirname(resolvedOutDir), { recursive: true });

  const htmlEntry = path.join(frontendRoot, 'index.html');
  const input = await fs
    .access(htmlEntry)
    .then(() => htmlEntry)
    .catch(() => path.join(frontendRoot, 'src/main.js'));
  const config = await viteConfig({
    command: 'build',
    mode,
    outDir: resolvedOutDir,
    input,
    releaseId,
    cacheDir,
    ...(loadEnvironment ? { loadEnvironment } : {}),
  });

  if (edition !== null) {
    if (!/^[sl][1-9][0-9]{0,7}$/.test(edition)) fail('版番号が不正です');
    if (mode === 'production') {
      const expected = resolveBuildRequest({
        '--mode': mode, '--edition': edition, '--release-tag': releaseTag, '--release-commit': releaseCommit,
      });
      if (kind !== 'release' || expected.releaseId !== releaseId) fail('リリース情報が不正です');
      // Reserve a new directory. Vite must never empty an existing version.
      await fs.mkdir(resolvedOutDir);
    } else if (mode !== 'development' || releaseId !== 'edition-' + edition) {
      fail('開発用の識別子が不正です');
    }
    config.base = '/__ui/' + edition + '/';
    config.define.__ISEEETL_EDITION__ = JSON.stringify(edition);
  }
  await build({ ...config, configFile: false, mode });
  await verifyPublicBuildOutput(resolvedOutDir);
  const html = await fs.readFile(path.join(resolvedOutDir, 'index.html'), 'utf8');
  const manifestScriptIndex = html.indexOf('/web-app-manifest.js');
  const moduleEntryIndex = html.indexOf('type="module"');
  if (
    manifestScriptIndex === -1 ||
    moduleEntryIndex === -1 ||
    manifestScriptIndex > moduleEntryIndex
  ) {
    fail('マニフェスト用スクリプトをViteの起動スクリプトより前に配置してください');
  }
  const generatedJavaScript = (await fs.readdir(path.join(resolvedOutDir, 'assets')))
    .filter((fileName) => fileName.endsWith('.js'));
  let releaseIdMatches = 0;
  for (const fileName of generatedJavaScript) {
    const source = await fs.readFile(path.join(resolvedOutDir, 'assets', fileName), 'utf8');
    if (source.includes(releaseId)) releaseIdMatches += 1;
  }
  if (releaseIdMatches !== 1) {
    fail(`リリースIDを含む生成JavaScriptファイルは1つである必要があります。検出数: ${releaseIdMatches}`);
  }
  if (html.includes('<%=') || html.includes('VUE_APP_') || html.includes('VITE_')) {
    fail('成果物のHTMLに旧形式または未置換の環境変数のプレースホルダが残っています');
  }

  const manifest = {
    schemaVersion: 1,
    kind,
    mode,
    releaseTag,
    releaseCommit,
    releaseId,
    createdAt: new Date().toISOString(),
  };
  if (edition && mode === 'production') {
    manifest.edition = edition;
    manifest.sha256 = {};
    for (const file of (await fs.readdir(resolvedOutDir, { recursive: true })).sort()) {
      const absolute = path.join(resolvedOutDir, file);
      const stat = await fs.lstat(absolute);
      if (stat.isDirectory()) continue;
      if (!stat.isFile()) fail('通常ファイルだけを収録できます');
      manifest.sha256[file.split(path.sep).join('/')] = createHash('sha256')
        .update(await fs.readFile(absolute)).digest('hex');
    }
  }
  await fs.writeFile(
    path.join(resolvedOutDir, 'vue3-build-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
  return { output: resolvedOutDir, ...manifest };
};

const main = async () => {
  const request = resolveBuildRequest(parseArguments(process.argv.slice(2)));
  if (request.edition) request.outDir = path.join(frontendRoot, 'dist-editions', request.edition);
  const result = await buildFrontend(request);
  process.stdout.write(`${JSON.stringify(result)}\n`);
};

export { parseArguments, resolveBuildRequest };

const executedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (executedPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
