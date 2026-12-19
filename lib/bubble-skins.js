/**
 * 气泡皮肤清单与配置（知意「消息气泡」）
 *
 * 皮肤 id / 名字 / 分组全部对齐解语花·茶话会（lib/bubble-skins.js）；
 * 样式实体在 assets/bubbles-host.css（从茶话会的 bubble-skins.css / bubble-gallery.css
 * 改写选择器得到，见 _tmp/build-zhiyi-bubble-css.mjs 的记录）。
 *
 * 配置按三个位置 × 两侧存：
 *   { casual: { me, ta }, chat: { me, ta }, code: { me, ta } }
 * 值是皮肤 id；"plain" 表示不换、保留宿主原样。
 */

export const BUBBLE_SURFACES = [
  { id: 'casual', label: '闲聊', hint: '主页闲聊里的消息' },
  { id: 'chat', label: '聊天', hint: '普通对话里的消息' },
  { id: 'code', label: 'Code 页', hint: 'Code 页对话里的消息' },
]

export const BUBBLE_SIDES = [
  { id: 'me', label: '我发的' },
  { id: 'ta', label: '伙伴发的' },
]

export const BUBBLE_GROUPS = [
  { id: 'everyday', label: '日常简约' },
  { id: 'illustrated', label: '插画装饰', subs: [
    { id: 'animals', label: '小动物' },
    { id: 'waterside', label: '水边小景' },
    { id: 'flora', label: '花草风物' },
    { id: 'food', label: '吃喝' },
  ] },
  { id: 'effects', label: '光效' },
]

export const BUBBLE_GROUP_LABELS = Object.fromEntries(BUBBLE_GROUPS.map((g) => [g.id, g.label]))

export const BUBBLE_SKINS = [
  {
    "id": "plain",
    "label": "原版",
    "group": "everyday",
    "hint": "不换气泡，跟着 Hana 原来的样子"
  },
  {
    "id": "qunqing",
    "label": "群青",
    "group": "everyday",
    "hint": "偏紫的蓝，颜料加水后的淡彩"
  },
  {
    "id": "shiqing",
    "label": "石青",
    "group": "everyday",
    "hint": "偏青绿的蓝，矿物色的清透淡彩"
  },
  {
    "id": "shilv",
    "label": "石绿",
    "group": "everyday",
    "hint": "矿物青绿，稳当又安静"
  },
  {
    "id": "zhilv",
    "label": "汁绿",
    "group": "everyday",
    "hint": "藤黄调花青的嫩绿，像新叶的淡彩"
  },
  {
    "id": "tenghuang",
    "label": "藤黄",
    "group": "everyday",
    "hint": "暖黄淡彩，像旧纸上化开的藤黄"
  },
  {
    "id": "zhusha",
    "label": "朱砂",
    "group": "everyday",
    "hint": "淡朱红，暖调里有精神"
  },
  {
    "id": "yanzhi",
    "label": "胭脂",
    "group": "everyday",
    "hint": "偏紫的玫红，软而清透"
  },
  {
    "id": "ill-croc",
    "label": "团团小鳄",
    "group": "illustrated",
    "sub": "animals",
    "hint": "小爪先后轻扒框沿，下角叶片轻摇，动一阵歇一阵"
  },
  {
    "id": "ill-fox",
    "label": "杏桃小狐",
    "group": "illustrated",
    "sub": "animals",
    "hint": "耳尖、尾尖偶尔轻动，闭眼安静地歇着"
  },
  {
    "id": "ill-berry",
    "label": "草莓奶霜",
    "group": "illustrated",
    "sub": "food",
    "hint": "叶片轻摇，奶油心微微亮起，动完歇一会儿"
  },
  {
    "id": "ill-whale",
    "label": "奶蓝云鲸",
    "group": "illustrated",
    "sub": "waterside",
    "hint": "尾巴和鳍轻动，偶尔冒泡，动一阵歇一阵"
  },
  {
    "id": "art-rabbit",
    "label": "桃桃垂耳兔",
    "group": "illustrated",
    "sub": "animals",
    "hint": "耳朵轻轻摆两下，趴着等你回话"
  },
  {
    "id": "art-capybara",
    "label": "奶茶水豚",
    "group": "illustrated",
    "sub": "animals",
    "hint": "头顶叶子轻晃一阵，再安静歇一会儿"
  },
  {
    "id": "art-chick",
    "label": "黄油小鸡",
    "group": "illustrated",
    "sub": "animals",
    "hint": "翅膀扑两下就停，黄油色暖烘烘的"
  },
  {
    "id": "art-jellyfish",
    "label": "月光水母",
    "group": "illustrated",
    "sub": "waterside",
    "hint": "触须轻轻浮着，光从里头透出来"
  },
  {
    "id": "art-mossdeer",
    "label": "苔藓小鹿",
    "group": "illustrated",
    "sub": "animals",
    "hint": "白花边暖光慢慢呼吸，几点萤光在角上轻轻飘起"
  },
  {
    "id": "art-paperduck",
    "label": "纸船小鸭",
    "group": "illustrated",
    "sub": "waterside",
    "hint": "水面水光一闪一闪，几颗小水珠轻轻浮起来"
  },
  {
    "id": "art-patchbear",
    "label": "拼布小熊",
    "group": "illustrated",
    "sub": "animals",
    "hint": "纽扣旁暖光呼吸，偶尔闪一颗小星点"
  },
  {
    "id": "art-pixelcat",
    "label": "像素小橘",
    "group": "illustrated",
    "sub": "animals",
    "hint": "像素星点一格一格地闪，猫身旁有暖光呼吸"
  },
  {
    "id": "art-silldaisy",
    "label": "窗台雏菊",
    "group": "illustrated",
    "sub": "flora",
    "hint": "花心暖光一呼一吸，几点花粉轻轻飘起来"
  },
  {
    "id": "art-lilybird",
    "label": "铃兰小鸟",
    "group": "illustrated",
    "sub": "flora",
    "hint": "铃兰边暖光呼吸，浅黄光点慢慢浮起"
  },
  {
    "id": "art-mintlime",
    "label": "薄荷青柠",
    "group": "illustrated",
    "sub": "food",
    "hint": "杯里的小气泡往上冒，薄荷叶边泛一点冷光"
  },
  {
    "id": "art-mintchime",
    "label": "薄荷风铃",
    "group": "illustrated",
    "sub": "flora",
    "hint": "玻璃风铃和露珠闪几下，薄荷叶旁凉光轻轻亮"
  },
  {
    "id": "art-crochetflower",
    "label": "钩织小花",
    "group": "illustrated",
    "sub": "flora",
    "hint": "纽扣旁暖光呼吸，绒毛光点慢慢飘起来"
  },
  {
    "id": "rainbow",
    "label": "彩虹糖",
    "group": "effects",
    "hint": "七色光边慢慢绕着气泡转，里面透一点呼吸的彩光，白底彩框"
  },
  {
    "id": "liuli",
    "label": "琉璃",
    "group": "effects",
    "hint": "水彩琉璃感的气泡，浅青白底，一道水光慢慢扫过"
  },
  {
    "id": "zheguang",
    "label": "折光",
    "group": "effects",
    "hint": "玻璃折光感的气泡，奶白偏青，水光缓缓滑过"
  },
  {
    "id": "xinghe",
    "label": "星河",
    "group": "effects",
    "hint": "深蓝水彩星夜气泡，几颗星错开轻闪，星云慢慢呼吸"
  },
  {
    "id": "jinbo",
    "label": "金箔",
    "group": "effects",
    "hint": "暖象牙纸面嵌碎金，金箔上的光点细细闪，暖金微亮"
  },
  {
    "id": "jiguang",
    "label": "极光",
    "group": "effects",
    "hint": "哑光纸边绕着薄荷青绿与淡蓝紫的极光带，光带光晕慢慢流动"
  },
  {
    "id": "liuying",
    "label": "流萤",
    "group": "effects",
    "hint": "暮色苔绿的水彩夜气泡，几只萤火在草边各自游着、错开明灭"
  },
  {
    "id": "zhubei",
    "label": "珠贝",
    "group": "effects",
    "hint": "暖奶白珠母贝气泡，边沿泛着粉蓝紫珠光，细碎闪粉错开亮起"
  }
]

const SKIN_IDS = new Set(BUBBLE_SKINS.map((skin) => skin.id))

export const BUBBLE_CONFIG_KEY = 'bubbleConfig'

function normalizeSkin(value) {
  const id = String(value ?? '').trim()
  return SKIN_IDS.has(id) ? id : 'plain'
}

/** 读进来什么形状都收成标准的三处 × 两侧；认不得的皮肤回「原样」，不报错。 */
export function normalizeBubbleConfig(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const config = {}
  for (const surface of BUBBLE_SURFACES) {
    const one = source[surface.id] && typeof source[surface.id] === 'object' ? source[surface.id] : {}
    config[surface.id] = { me: normalizeSkin(one.me), ta: normalizeSkin(one.ta) }
  }
  return config
}

export function bubbleConfigHasSkin(config) {
  return Object.values(config || {}).some((side) => side && (side.me !== 'plain' || side.ta !== 'plain'))
}

/** 发给宿主窗口轮询脚本的属性快照：data-zy-<surface>-<side> = 皮肤 id，原样则删属性。 */
export function bubbleHostAttributes(config) {
  const out = {}
  const cfg = normalizeBubbleConfig(config)
  for (const surface of BUBBLE_SURFACES) {
    for (const side of BUBBLE_SIDES) {
      const id = cfg[surface.id][side.id]
      out[`data-zy-${surface.id}-${side.id}`] = id === 'plain' ? '' : id
    }
  }
  return out
}
