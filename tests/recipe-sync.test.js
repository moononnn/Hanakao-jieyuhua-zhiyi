// 配方同步自检：仓库源码与 Hana 已安装副本是否逐文件一致。
//
// 背景：知意的 Ask 配方同时存在两份——仓库里的源码（随发布包走）和
// ~/.hanako/recipes/zhiyi-ask（平台托管副本，show_card 实际只认这份）。
// 平台对非市场来源的配方关掉了 update 入口，只剩 install 通道，
// 所以两者会漂移。这里在改完配方后跑一次，漂移就当场暴露，不用等真机出问题才发现。
//
// 判据：文件集合相同 + 每个文件内容哈希相同。
// 没装这份配方的机器（比如 CI）直接跳过，不算失败。
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import { homedir } from "node:os";

const REPO_RECIPE = new URL("../recipes/zhiyi-ask/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const INSTALLED_RECIPE = join(homedir(), ".hanako", "recipes", "zhiyi-ask");

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

async function collect(root, prefix = "") {
  const entries = await readdir(join(root, prefix), { withFileTypes: true });
  const files = new Map();
  for (const entry of entries) {
    const rel = prefix ? `${prefix}${sep}${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      for (const [k, v] of await collect(root, rel)) files.set(k, v);
    } else {
      files.set(rel, sha256(await readFile(join(root, rel))));
    }
  }
  return files;
}

test("已安装的 Ask 配方副本与仓库源码逐文件一致", async (t) => {
  if (!existsSync(INSTALLED_RECIPE)) {
    t.skip(`本机没有安装 zhiyi-ask 配方副本（${INSTALLED_RECIPE}），跳过`);
    return;
  }
  const [repo, installed] = await Promise.all([collect(REPO_RECIPE), collect(INSTALLED_RECIPE)]);

  const onlyRepo = [...repo.keys()].filter((k) => !installed.has(k));
  const onlyInstalled = [...installed.keys()].filter((k) => !repo.has(k));
  assert.deepEqual(onlyRepo, [], `仓库有、已安装副本缺：${onlyRepo.join(", ")}`);
  assert.deepEqual(onlyInstalled, [], `已安装副本有、仓库缺：${onlyInstalled.join(", ")}`);

  const drifted = [...repo.keys()].filter((k) => repo.get(k) !== installed.get(k));
  assert.deepEqual(
    drifted,
    [],
    `这些文件两边不一致：${drifted.map((k) => relative(REPO_RECIPE, k)).join(", ")}。` +
      "走 extension_manager 的 recipe install（source=local 指向仓库 recipes/zhiyi-ask）同步，然后在 App 里确认。"
  );
});
