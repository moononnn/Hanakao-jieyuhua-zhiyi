// 模型排序的路由。
//
// 只管收发和错误话术，读写与校验都在 lib/model-order.js。
// 这一页动的是宿主自己的两个配置文件，所以：
//   - 读失败要说清是哪一步、怎么补救，不能只回一句「出错了」；
//   - 写失败一律 409/503 分开：409 = 这份配置不是现在这个样子（或格式改不了），
//     503 = 通道/权限没给，重试或去授权才有用。

import { providerChannelInfo } from "./ask-model.js";
import { readHostState, saveOrder, readOrder, readFavorites } from "./model-order.js";

function describe(error) {
  return String(error?.message || error || "未知错误").slice(0, 300);
}

/** 收藏条目要带上能看懂的来源：哪一家、哪个模型。模型可能已经不在目录里了，如实标出来。 */
function decorateFavorites(favorites, order) {
  const byProvider = new Map(order.map((item) => [item.id, item]));
  return favorites.map((item) => {
    const provider = byProvider.get(item.provider);
    const info = providerChannelInfo(item.provider);
    const model = provider?.models.find((entry) => entry.id === item.id) || null;
    return {
      provider: item.provider,
      id: item.id,
      label: info.family,
      channel: info.channel,
      modelName: model?.name || item.id,
      known: Boolean(model),
    };
  });
}

function payloadOf(state) {
  return {
    ok: true,
    format: state.format,
    writable: state.format === "plain",
    reason: state.format === "sealed"
      ? "这台机器上的供应商配置是加密封装的（HANA-SECRET），知意读得懂但改不了。顺序要在 Hana 设置里手动调。"
      : state.format === "empty"
        ? "还没读到供应商配置。先在 Hana 设置里配好供应商再来。"
        : "",
    providers: readOrder(state.catalog).map((item) => ({
      id: item.id,
      label: item.label,
      channel: item.channel,
      models: item.models,
    })),
    favorites: decorateFavorites(readFavorites(state.prefs), readOrder(state.catalog)),
  };
}

export function registerModelOrderRoutes(app, sdk) {
  app.get("/model-order", async (c) => {
    try {
      const state = await readHostState(sdk);
      return c.json(payloadOf(state));
    } catch (error) {
      return c.json({ ok: false, error: describe(error) }, 503);
    }
  });

  app.post("/model-order/apply", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: "没收到要应用的顺序。" }, 400);
    }
    try {
      // 每次应用都重新读一遍文件，不拿页面加载时的旧快照去覆盖。
      const state = await readHostState(sdk);
      const result = await saveOrder(sdk, state, body);
      const after = await readHostState(sdk);
      return c.json({
        ok: true,
        wrote: result.wrote,
        message: result.message,
        backups: result.backups,
        ...payloadOf(after),
      });
    } catch (error) {
      const text = describe(error);
      const status = /封装|格式|不是合法|找不到|不认识|对不上|重复|没有这个/.test(text) ? 409 : 503;
      return c.json({ ok: false, error: text }, status);
    }
  });
}
