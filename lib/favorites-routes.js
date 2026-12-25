import { FavoritesError, createFavoritesStore } from "./favorites.js";

function statusForCode(code) {
  switch (code) {
    case "bad_body":
    case "invalid_boolean":
    case "invalid_text":
    case "empty_text":
    case "too_long":
    case "invalid_group":
    case "group_too_long":
    case "invalid_revision":
      return 400;
    case "not_found":
      return 404;
    case "conflict":
    case "duplicate":
    case "duplicate_group":
      return 409;
    default:
      return 503;
  }
}

async function readBody(c) {
  try {
    return await c.req.json();
  } catch {
    throw new FavoritesError("bad_body", "参数读不出来。");
  }
}

export function registerFavoritesRoutes(app, sdk, store) {
  const favorites = store || createFavoritesStore(sdk);

  const fail = (c, error) => {
    const code = error instanceof FavoritesError ? error.code : "failed";
    const message = error instanceof FavoritesError ? error.message : "收藏这次没存成，再试一次。";
    return c.json({ ok: false, code, error: message }, statusForCode(code));
  };

  app.get("/favorites", async (c) => {
    try {
      const result = await favorites.list();
      return c.json({ ok: true, groups: result.groups, items: result.items, storageOk: result.storageOk });
    } catch (error) { return fail(c, error); }
  });

  app.post("/favorites/update", async (c) => {
    try {
      const body = await readBody(c);
      const result = await favorites.update(body);
      return c.json({ ok: true, item: result.item, groups: result.groups });
    } catch (error) { return fail(c, error); }
  });

  app.post("/favorites/delete", async (c) => {
    try {
      const body = await readBody(c);
      await favorites.removeItem(body);
      const result = await favorites.list();
      return c.json({ ok: true, groups: result.groups, items: result.items });
    } catch (error) { return fail(c, error); }
  });

  for (const [suffix, method] of [
    ["group-create", "createGroup"],
    ["group-rename", "renameGroup"],
    ["group-delete", "deleteGroup"],
  ]) {
    app.post(`/favorites/${suffix}`, async (c) => {
      try {
        const body = await readBody(c);
        const result = await favorites[method](body);
        const payload = { ok: true, groups: result.groups, items: result.items };
        if (result.affected !== undefined) payload.affected = result.affected;
        return c.json(payload);
      } catch (error) { return fail(c, error); }
    });
  }

  return favorites;
}
