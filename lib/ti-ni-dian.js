// 替你点：不抢鼠标的电脑操作。
//
// 做的事：把「点一下、打几个字、滚一下、拖一下」发给指定的那个窗口，
// 用 UI Automation 或窗口消息完成，全程不动系统光标、不抢键盘焦点。
// 主人可以在别的窗口里继续打字，不会被弹走。
//
// 为什么要有这个东西：Hana 内置的 computer 工具会真的移动光标、抢焦点。
// 主人一边在干活一边被抢，体验很差。这里换一条路：所有动作必须带目标窗口 hwnd，
// 坐标只在那一个窗口里解释，永远不按屏幕坐标猜。
//
// 为什么真正的活交给 PowerShell：Windows 的 UIA 和窗口消息都要 P/Invoke，
// 在 Node 里做要编原生扩展。知意跑的 Hana 环境也不允许直接读系统目录。
// 真正的窗口操作交给 assets/ti-ni-dian-sidecar.ps1，一个常驻的 STA 进程，
// 用一行 JSON 进出说话。它只在第一次真要动手时才起，关掉开关就杀。
//
// 踩过的坑，别改回去：
//   1. child_process 只能动态 import。顶层静态引入会在 App 加载阶段就把它带进来，
//      触发宿主权限模型的 PERM0002 警告，整个 App 判加载失败。
//   2. spawn 要带 -STA。UIA 客户端在 MTA 线程里调会又慢又不稳。
//   3. 不要加 -WindowStyle Hidden 依赖。windowsHide 就够，stdin 必须是 pipe。

import path from "node:path";
import { fileURLToPath } from "node:url";

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
export const SIDECAR_SCRIPT = path.join(LIB_DIR, "..", "assets", "ti-ni-dian-sidecar.ps1");

const BOOT_TIMEOUT_MS = 45_000;
const DEFAULT_TIMEOUT_MS = 30_000;
const ACTION_TIMEOUTS = {
  capture: 60_000,
  windows: 25_000,
  click: 30_000,
  type: 40_000,
  key: 25_000,
  scroll: 25_000,
  drag: 60_000,
};

// 解释器候选：机器上有 PowerShell 7 就用 7，没有就用 Windows 自带的 5.1。
//
// 这里不查文件存不存在。知意跑在 Hana 的受限环境里，fs 读会被挡（
// 「Access to this API has been restricted」），所以改成直接试着启动、
// 起不来就换下一个。试错成本很低，ENOENT 会立刻报错。
//
// 'pwsh' 不加路径是有意的：让系统自己按 PATH 解析，比我们猜目录靠得住。
function resolvePowerShellCandidates() {
  const list = [];
  const explicit = process.env.TI_NI_DIAN_POWERSHELL;
  if (explicit) list.push(explicit);
  list.push("pwsh");
  list.push("C:\\Program Files\\PowerShell\\7\\pwsh.exe");
  list.push(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"));
  return [...new Set(list)];
}

export class TiNiDianEngine {
  constructor({ log = () => {}, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    this.log = log;
    this.timeoutMs = timeoutMs;
    this.proc = null;
    this.ready = false;
    this.starting = null;
    this.seq = 0;
    this.pending = new Map();
    this.buf = "";
    this.stderr = "";
    this.bootInfo = null;
  }

  get alive() {
    return Boolean(this.proc) && this.ready;
  }

  async ensure() {
    if (this.alive) return;
    if (this.starting) return this.starting;
    this.starting = this.#boot().finally(() => { this.starting = null; });
    return this.starting;
  }

  async #boot() {
    const candidates = resolvePowerShellCandidates();
    if (!candidates.length) {
      throw new Error("这台机器上找不到能用的 PowerShell（7 和 5.1 都没有）");
    }
    // 逐个实测：有 7 先试 7，编译不过或起不来就换下一个。
    // 不能光看文件存不存在就当它能用：.NET 9 底下 System.Drawing 的引用一变，
    // 同一份脚本就会在编译那一步直接挂掉，那是文件检查看不出来的。
    const failures = [];
    for (const shellPath of candidates) {
      try {
        return await this.#bootWith(shellPath);
      } catch (error) {
        const short = String(error?.message || error).split("\n")[0].slice(0, 200);
        failures.push(`${path.basename(shellPath)}: ${short}`);
        this.log(`[替你点] ${path.basename(shellPath)} 用不了，换下一个`);
      }
    }
    throw new Error(`没有能用的 PowerShell：${failures.join(" | ")}`);
  }

  async #bootWith(shellPath) {
    let spawn;
    try {
      ({ spawn } = await import("node:child_process"));
    } catch (error) {
      throw new Error(`拿不到启动外部程序的权限：${String(error?.message || error).slice(0, 120)}`);
    }

    this.#kill();
    this.ready = false;
    this.buf = "";
    this.stderr = "";

    const child = spawn(
      shellPath,
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", SIDECAR_SCRIPT],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
    );
    this.proc = child;
    this.shellPath = shellPath;

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk) => this.#onData(chunk));
    child.stderr?.on("data", (chunk) => {
      this.stderr = (this.stderr + chunk).slice(-4000);
      this.log(`[替你点 sidecar] ${String(chunk).trim().slice(0, 400)}`);
    });
    child.on("error", (error) => {
      this.#failAll(new Error(`替你点 sidecar 起不来：${String(error?.message || error).slice(0, 160)}`));
      // 命令不存在时也要把 proc 置空，不然启动循环会干等到超时
      this.ready = false;
      this.proc = null;
    });
    child.on("exit", (code) => {
      const detail = this.stderr ? `：${this.stderr.slice(-600)}` : "";
      this.ready = false;
      this.proc = null;
      this.#failAll(new Error(`替你点 sidecar 退出了（code=${code}）${detail}`));
    });

    const startedAt = Date.now();
    while (!this.ready) {
      if (!this.proc) throw new Error(`起不来${this.stderr ? `：${this.stderr.slice(-600)}` : ""}`);
      if (Date.now() - startedAt > BOOT_TIMEOUT_MS) {
        this.#kill();
        throw new Error(`启动超时${this.stderr ? `：${this.stderr.slice(-600)}` : ""}`);
      }
      await new Promise((resolve) => { const timer = setTimeout(resolve, 60); timer.unref?.(); });
    }
    return this.bootInfo;
  }

  #onData(chunk) {
    this.buf += chunk;
    let index;
    while ((index = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, index).replace(/\r$/, "").trim();
      this.buf = this.buf.slice(index + 1);
      if (!line) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        this.log(`[替你点 sidecar] 非 JSON 输出：${line.slice(0, 200)}`);
        continue;
      }
      if (message.event === "ready") {
        this.bootInfo = message;
        this.ready = true;
        continue;
      }
      const waiter = this.pending.get(message.id);
      if (!waiter) continue;
      this.pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.ok) waiter.resolve(message.result);
      else waiter.reject(new Error(message.error || "替你点 sidecar 返回错误"));
    }
  }

  #failAll(error) {
    for (const [, waiter] of this.pending) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.pending.clear();
  }

  #kill() {
    const child = this.proc;
    this.proc = null;
    this.ready = false;
    if (!child) return;
    try { child.stdin?.end(); } catch { /* 已经关了 */ }
    try { child.kill(); } catch { /* 已经退了 */ }
  }

  async request(cmd, args = {}, timeoutMs = null) {
    await this.ensure();
    const child = this.proc;
    if (!child?.stdin) throw new Error("替你点没有可用的连接");
    const id = ++this.seq;
    const limit = timeoutMs ?? ACTION_TIMEOUTS[cmd] ?? this.timeoutMs;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`替你点动作超时：${cmd}`));
      }, limit);
      this.pending.set(id, { resolve, reject, timer });
      try {
        child.stdin.write(`${JSON.stringify({ id, cmd, ...args })}\n`);
      } catch (error) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(new Error(`发不出去：${String(error?.message || error).slice(0, 120)}`));
      }
    });
  }

  dispose() {
    const child = this.proc;
    if (child?.stdin) {
      try { child.stdin.write(`${JSON.stringify({ id: ++this.seq, cmd: "shutdown" })}\n`); } catch { /* 已经断了 */ }
    }
    this.#kill();
    this.bootInfo = null;
  }
}