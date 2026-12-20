import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const execPath = path.join(appRoot, 'assets', 'exec', 'zhiyi-bubble-install.mjs');

const BUNDLE = 'function fi(e,t,a){return 1;}function cp(e){return 2;}';
const HTML = '<!doctype html><html><head><title>x</title></head><body></body></html>';

function makeHome(bundle) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'zy-bubble-'));
  const renderer = path.join(home, 'renderer');
  fs.mkdirSync(path.join(renderer, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(home, 'artifacts'), { recursive: true });
  fs.writeFileSync(path.join(renderer, 'assets', 'VoiceCallStage-test.js'), bundle, 'utf8');
  fs.writeFileSync(path.join(renderer, 'index.html'), HTML, 'utf8');
  fs.writeFileSync(path.join(renderer, 'quick-chat.html'), HTML, 'utf8');
  fs.writeFileSync(
    path.join(home, 'artifacts', 'desktop-target.json'),
    JSON.stringify({ current: { renderer: { version: 'test-1', versionDir: renderer } } }),
    'utf8',
  );
  return { home, renderer };
}

function runExec(home, action) {
  const res = spawnSync(process.execPath, [execPath, action], {
    env: { ...process.env, HANA_HOME: home },
    encoding: 'utf8',
  });
  let json = null;
  try { json = JSON.parse(res.stdout); } catch { /* 留着 stdout 给断言看 */ }
  return { status: res.status, json, stdout: res.stdout, stderr: res.stderr };
}

function cleanup(home) {
  try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* 忽略 */ }
}

test('气泡素材只留一份，安装器读 ui/assets/bubble-art', () => {
  assert.equal(fs.existsSync(path.join(appRoot, 'assets', 'bubbles')), false);
  assert.ok(fs.statSync(path.join(appRoot, 'ui', 'assets', 'bubble-art')).isDirectory());
});

test('贴表情素材只留一份，安装器读 ui/assets/reactions', () => {
  assert.equal(fs.existsSync(path.join(appRoot, 'assets', 'reactions')), false);
  assert.ok(fs.statSync(path.join(appRoot, 'ui', 'assets', 'reactions')).isDirectory());
});

test('安装器：check → install → check → 同大小改内容判不过 → uninstall 全清且还原宿主脚本', () => {
  const { home, renderer } = makeHome(BUNDLE);
  try {
    const before = runExec(home, 'check');
    assert.equal(before.status, 0);
    assert.equal(before.json.ok, false);
    assert.equal(before.json.baseOk, false);
    assert.equal(before.json.patch, 'unpatched');

    const installed = runExec(home, 'install');
    assert.equal(installed.status, 0);
    assert.equal(installed.json.ok, true);
    assert.equal(installed.json.baseOk, true);
    assert.equal(installed.json.patch, 'patched');

    const themes = path.join(renderer, 'themes');
    assert.ok(fs.existsSync(path.join(themes, 'zhiyi-bubbles.css')));
    assert.ok(fs.existsSync(path.join(themes, 'zhiyi-bubbles', 'light-bubbles', 'jiguang.webp')));
    assert.ok(fs.existsSync(path.join(themes, 'zy-reactions', 'food', 'coffee.png')));
    assert.ok(fs.existsSync(path.join(renderer, 'modules', 'zhiyi-bubbles.js')));
    for (const name of ['index.html', 'quick-chat.html']) {
      const html = fs.readFileSync(path.join(renderer, name), 'utf8');
      assert.ok(html.includes('data-zhiyi-bubbles="1"'), name);
    }

    // 宿主脚本打了补丁，没有 H.__zyReactions 时仍走原函数
    const bundleFile = path.join(renderer, 'assets', 'VoiceCallStage-test.js');
    const patched = fs.readFileSync(bundleFile, 'utf8');
    assert.ok(patched.includes('function __zyFiOrig(e,t,a){'));
    const sandbox = vm.createContext({ window: {} });
    vm.runInContext(patched, sandbox);
    assert.equal(vm.runInContext('fi({}, 1, 2)', sandbox), 1);

    const again = runExec(home, 'install');
    assert.equal(again.json.ok, true);
    assert.equal(again.json.changed, false);

    // 同大小但内容被改：靠哈希能判出来
    const cssFile = path.join(themes, 'zhiyi-bubbles.css');
    const css = fs.readFileSync(cssFile, 'utf8');
    fs.writeFileSync(cssFile, 'X' + css.slice(1), 'utf8');
    const tampered = runExec(home, 'check');
    assert.equal(tampered.json.ok, false);
    assert.equal(tampered.json.baseOk, false);
    assert.equal(tampered.json.checks.cssOk, false);

    const removed = runExec(home, 'uninstall');
    assert.equal(removed.status, 0);
    assert.equal(removed.json.ok, true);
    assert.equal(removed.json.cleaned, true);
    assert.deepEqual(removed.json.leftover, []);
    assert.equal(fs.existsSync(cssFile), false);
    assert.equal(fs.existsSync(path.join(themes, 'zhiyi-bubbles')), false);
    assert.equal(fs.existsSync(path.join(themes, 'zy-reactions')), false);
    assert.equal(fs.existsSync(path.join(renderer, 'modules', 'zhiyi-bubbles.js')), false);
    for (const name of ['index.html', 'quick-chat.html']) {
      const html = fs.readFileSync(path.join(renderer, name), 'utf8');
      assert.equal(html.includes('data-zhiyi-bubbles="1"'), false, name);
    }
    assert.equal(fs.readFileSync(bundleFile, 'utf8'), BUNDLE);

    const after = runExec(home, 'check');
    assert.equal(after.json.ok, false);
    assert.equal(after.json.baseOk, false);
  } finally {
    cleanup(home);
  }
});

test('安装器：认不出宿主脚本时标 unsupported，不动原文件，卸下仍能清干净', () => {
  const stranger = 'function nope(e) { return e + 1; }';
  const { home, renderer } = makeHome(stranger);
  try {
    const installed = runExec(home, 'install');
    assert.equal(installed.status, 0);
    assert.equal(installed.json.ok, false);
    assert.equal(installed.json.baseOk, true);
    assert.equal(installed.json.patch, 'unsupported');
    assert.equal(fs.readFileSync(path.join(renderer, 'assets', 'VoiceCallStage-test.js'), 'utf8'), stranger);
    assert.ok(fs.existsSync(path.join(renderer, 'themes', 'zhiyi-bubbles.css')));

    const removed = runExec(home, 'uninstall');
    assert.equal(removed.json.ok, true);
    assert.equal(removed.json.cleaned, true);
    assert.equal(fs.readFileSync(path.join(renderer, 'assets', 'VoiceCallStage-test.js'), 'utf8'), stranger);
  } finally {
    cleanup(home);
  }
});
