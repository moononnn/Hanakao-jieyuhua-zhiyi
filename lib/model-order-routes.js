// 模型排序的路由。
//
// 知意这边只做两件事：拿宿主公开的模型目录（只有名字，没有 Key）、把拖好的顺序记下来。
// 真正改 provider-catalog.json 的是对话里的伙伴——见 lib/model-order.js 开头的分工说明。
//
// 所以这里没有任何文件读写宿主配置的代码，也不需要 app/resources.write 那个权限。

import {
  PLAN_STORAGE_KEY,
  providersFromCatalog,
  applyProviderNames,
  mergePlan,
  validatePlan,
  buildPlanRecord,
  describePlan,
  handoffMessage,
  planFilePath,
  readFavorites,
} from "./model-order.js";
import { sendToConversation, friendlySendError } from "./send.js";

function describe(error) {
  return String(error?.message || error || "未知错误").slice(0, 300);
}

/** 目录 + 已存的顺序，合成页面要的样子。 */
async function loadState(sdk) {
  let rows = [];
  try {
    rows = await sdk.models.list();
  } catch (error) {
    throw new Error(`读不到模型目录：${describe(error)}`);
  }
  const providers = applyProviderNames(providersFromCatalog(rows), rows);
  const saved = await sdk.storage.global.get(PLAN_STORAGE_KEY, null);
  const merged = mergePlan(providers, saved);
  const favorites = await readFavorites(sdk);
  return { providers: merged, saved, favorites, planPath: planFilePath(sdk.dataDir) };
}

function payloadOf(state) {
  return {
    ok: true,
    providers: state.providers.map((item) => ({
      id: item.id,
      label: item.label,
      channel: item.channel,
      models: item.models,
    })),
    favorites: state.favorites.items,
    favoritesError: state.favorites.error,
    savedAt: typeof state.saved?.savedAt === "string" ? state.saved.savedAt : "",
    planPath: state.planPath,
  };
}

export function registerModelOrderRoutes(app, sdk) {
  app.get("/model-order", async (c) => {
    try {
      return c.json(payloadOf(await loadState(sdk)));
    } catch (error) {
      return c.json({ ok: false, error: describe(error) }, 503);
    }
  });

  app.post("/model-order/save", async (c) => {
    let body;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: "没收到要记的顺序。" }, 400);
    }
    try {
      // 每次保存都重新拉一遍目录：期间她可能在 Hana 里加了模型，拿旧快照会校验失败。
      const state = await loadState(sdk);
      validatePlan(body, state.providers, state.favorites.items);
      const record = buildPlanRecord(state.providers, body, { favorites: state.favorites.items });
      await sdk.storage.global.set(PLAN_STORAGE_KEY, record);

      // 另存一份可读清单：伙伴不用猜知意的 storage 长什么样，读这个文件就行。
      let planPath = state.planPath;
      if (planPath) {
        try {
          await sdk.resources.write({ kind: "local-file", path: planPath }, `${JSON.stringify(record, null, 2)}\n`);
        } catch (error) {
          // 清单写不出去不影响顺序已经记下，只是伙伴要麻烦一点，如实说出来。
          planPath = "";
          await sdk.logger?.warn?.("模型顺序清单没写出去", { code: error?.code || "" });
        }
      }

      const merged = mergePlan(state.providers, record);
      return c.json({
        ok: true,
        savedAt: record.savedAt,
        planPath,
        description: describePlan(record, merged),
        ...payloadOf({ providers: merged, saved: record, planPath }),
      });
    } catch (error) {
      const text = describe(error);
      const status = /对不上|不认识|重复|没有这个模型/.test(text) ? 409 : 503;
      return c.json({ ok: false, error: text }, status);
    }
  });

  app.post("/model-order/handoff", async (c) => {
    try {
      const state = await loadState(sdk);
      if (!state.saved) {
        return c.json({ ok: false, error: "还没记下顺序，先拖好点保存。" }, 409);
      }
      const record = buildPlanRecord(state.providers, state.saved);
      const text = handoffMessage(record, state.providers, state.planPath || "知意的数据目录");
      await sendToConversation(sdk, { text });
      return c.json({ ok: true });
    } catch (error) {
      const text = friendlySendError(error);
      return c.json({ ok: false, error: text || describe(error) }, 503);
    }
  });
}
