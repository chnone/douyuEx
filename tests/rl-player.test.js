const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const load = path => fs.readFileSync(require.resolve("../" + path), "utf8");
const startup = load("startup/player.js");

test("首次取流只调整斗鱼播放请求，12秒后可手动切换，换房重新生效", async () => {
  let now = 100, body;
  class Xhr { open() {} send(value) { body = value; } }
  const page = { location: new URL("https://www.douyu.com/123"), URLSearchParams, Request,
    localStorage: { setItem() {} }, XMLHttpRequest: Xhr,
    fetch: async (_url, options) => { body = options.body; } };
  vm.runInNewContext(startup + "\ninstallOriginalQuality(page)", {page, URL, Date: { now: () => now }});
  const url = "/lapi/live/getH5PlayV1/123";
  const options = {body: "token=abc&rate=3"};
  await page.fetch(url, options);
  assert.equal(body, "token=abc&rate=0");
  assert.equal(options.body, "token=abc&rate=3");
  await page.fetch("https://other.example" + url, options);
  assert.equal(body, options.body);
  now += 13000;
  const xhr = new Xhr();
  xhr.open("POST", url);
  xhr.send(options.body);
  assert.equal(body, options.body);
  page.location.pathname = "/456";
  xhr.send("id=1");
  assert.equal(body, "id=1&rate=0");
});

test("P2P 开关沿用旧配置，启用后接口可调用且不会创建真实连接", async () => {
  const native = class { constructor() { throw new Error("opened real connection"); } };
  let enabled = false;
  const page = { location: new URL("https://www.douyu.com/123"), EventTarget, DOMException,
    RTCPeerConnection: native, webkitRTCPeerConnection: native,
    localStorage: {getItem: () => JSON.stringify({isKillP2P: enabled})} };
  const start = vm.runInNewContext(startup + "\nstartPlayerHooks");
  start(page);
  assert.equal(page.RTCPeerConnection, native);
  enabled = true;
  start(page);
  const peer = new page.webkitRTCPeerConnection();
  assert.equal(peer.createDataChannel().readyState, "closed");
  assert.equal((await peer.getStats()).size, 0);
  await assert.rejects(peer.createOffer(), {name: "NotSupportedError"});
});

test("月榜和分期报文按房间分开，同名用户切换日月榜时使用所选榜单", () => {
  const env = vm.createContext({location: {pathname: "/123"}, unsafeWindow: {}, requestAnimationFrame: () => 1,
    getType: s => s.match(/type@=([^/]+)/)[1] });
  vm.runInContext(load("src/require/STT/STT.js") + load("src/packages/LiveTool/RankList/RankList.js"), env);
  env.initPkg_LiveTool_RankList_Handle("type@=ranklist/rid@=123/list_day@=nn@AA=张三@ASgold@AA=900@AS/list_month@=nn@AA=张三@ASgold@AA=2500@AS/");
  const value = label => {
    env.list = {closest: () => ({querySelectorAll: () => [{textContent: label}]})};
    return vm.runInContext('rankData.get(rankPeriodFor(list, ["张三"])).get("张三")', env);
  };
  assert.equal(value("日榜"), 9);
  assert.equal(value("月榜"), 25);
  env.initPkg_LiveTool_RankList_Handle("type@=monthrk/rid@=456/list@=nn@AA=张三@ASval@AA=800@AS/");
  assert.equal(value("月榜"), 25);
  env.initPkg_LiveTool_RankList_Handle("type@=monthrk/rid@=123/list@=nn@AA=张三@ASval@AA=800@AS/");
  assert.equal(value("月榜"), 8);
});
