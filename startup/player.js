// Player-side adaptations from xayahcore/DouyuEx-RL. Run before the first stream request.
function installOriginalQuality(page) {
  let pathname = page.location.pathname;
  let enteredAt = Date.now();
  function enteringRoom() {
    if (pathname !== page.location.pathname) {
      pathname = page.location.pathname;
      enteredAt = Date.now();
    }
    return Date.now() - enteredAt < 12000;
  }
  function requestType(input) {
    try {
      const url = new URL(input.url || input, page.location.href);
      if (!/(^|\.)douyu\.com$/.test(url.hostname)) return "";
      if (/\/getH5Play[^/]*\/|\/super\/stream\//i.test(url.pathname)) return "stream";
      if (url.pathname.startsWith("/betard/")) return "room";
    } catch {}
    return "";
  }
  function originalRate(body) {
    if (typeof body === "string") {
      return /(^|&)rate=/.test(body) ? body.replace(/(^|&)rate=[^&]*/, "$1rate=0") : body + (body ? "&" : "") + "rate=0";
    }
    if (body instanceof page.URLSearchParams) {
      const copy = new page.URLSearchParams(body);
      copy.set("rate", "0");
      return copy;
    }
    return body;
  }
  function roomMetadata(text) {
    try {
      const data = JSON.parse(text);
      const rate = data.room?.multirates?.[0]?.type;
      if (rate != null && data.room.rate !== rate) {
        data.room.rate = rate;
        return JSON.stringify(data);
      }
    } catch {}
    return text;
  }

  // Use the native player cache format. The separate login compatibility module owns rateRecordTime_h5p_room.
  const now = Date.now();
  const record = JSON.stringify({ c: now, e: now + 31536000000, v: "0", r: 1 });
  for (const key of ["realRateModel2_h5p_room", "player_storage_quality_h5p_room",
                     "player_storage_rate_h5p_room", "realRateModel2", "player_storage_quality"]) {
    try { page.localStorage.setItem(key, record); } catch {}
  }

  // Keep the user's manual quality selection available after the initial load.
  for (const key of ["preloadStreamUrlPromise", "getLegacyFirstStream"]) {
    const descriptor = Object.getOwnPropertyDescriptor(page, key);
    if (descriptor && (!descriptor.configurable || !("value" in descriptor))) continue;
    let value;
    function assign(next) {
      value = key === "getLegacyFirstStream" && typeof next === "function" ? function(options, ...args) {
        if (enteringRoom() && options && typeof options === "object") options = { ...options, rate: 0 };
        return next.call(this, options, ...args);
      } : next;
    }
    assign(page[key]);
    Object.defineProperty(page, key, {
      configurable: true, enumerable: descriptor?.enumerable ?? true,
      get() { return key === "preloadStreamUrlPromise" && enteringRoom() ? undefined : value; },
      set: assign
    });
  }
  const fetch = page.fetch;
  if (fetch) page.fetch = async function(input, options) {
    const type = enteringRoom() && requestType(input);
    if (type === "stream") {
      if (options?.body != null) options = { ...options, body: originalRate(options.body) };
      else if (page.Request && input instanceof page.Request && input.body &&
               input.headers.get("content-type")?.includes("application/x-www-form-urlencoded")) {
        try { options = { ...options, body: originalRate(await input.clone().text()) }; } catch {}
      }
    }
    const response = await fetch.call(this, input, options);
    if (type === "room") {
      try {
        const text = await response.clone().text();
        const updated = roomMetadata(text);
        if (updated !== text) return new page.Response(updated, response);
      } catch {}
    }
    return response;
  };
  const xhr = page.XMLHttpRequest.prototype;
  const open = xhr.open, send = xhr.send;
  const types = new WeakMap();
  xhr.open = function(method, url, ...args) {
    types.set(this, requestType(url));
    return open.call(this, method, url, ...args);
  };
  xhr.send = function(body) {
    if (enteringRoom()) {
      const type = types.get(this);
      if (type === "stream") body = originalRate(body);
      if (type === "room" && !Object.hasOwn(this, "responseText")) {
        Object.defineProperty(this, "responseText", {
          configurable: true,
          get() {
            const text = Reflect.get(xhr, "responseText", this);
            return types.get(this) === "room" && enteringRoom() ? roomMetadata(text) : text;
          }
        });
      }
    }
    return send.call(this, body);
  };
}

function installP2PBlocker(page) {
  class BlockedConnection extends page.EventTarget {
    connectionState = "failed";
    iceConnectionState = "failed";
    signalingState = "closed";
    iceGatheringState = "complete";
    localDescription = null;
    remoteDescription = null;
    createDataChannel() {
      return Object.assign(new page.EventTarget(), { readyState: "closed", send() {}, close() {} });
    }
    async createOffer() { throw new page.DOMException("P2P disabled", "NotSupportedError"); }
    createAnswer() { return this.createOffer(); }
    async setLocalDescription() {}
    async setRemoteDescription() {}
    async addIceCandidate() {}
    async getStats() { return new Map(); }
    close() {}
  }
  for (const key of ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection", "msRTCPeerConnection"]) {
    if (key in page) page[key] = BlockedConnection;
  }
}

function startPlayerHooks(page) {
  if (!/^(www\.)?douyu\.com$/.test(page.location.hostname) ||
      !/^\/(?:\d|beta\/|topic\/)/.test(page.location.pathname)) return;
  for (const [key, flag, install] of [
    ["ExSave_HighestVideoQuality", "isHighestVideoQuality", installOriginalQuality],
    ["ExSave_P2P", "isKillP2P", installP2PBlocker]
  ]) {
    try {
      if (JSON.parse(page.localStorage.getItem(key))?.[flag]) install(page);
    } catch (error) { console.warn("[DouyuEx]", key, error); }
  }
}

// Some rank updates arrive on the site's signed-in socket before the tools panel exists.
function observeRoomRanks(page) {
  const Socket = page.WebSocket;
  if (!Socket || !/^(www\.)?douyu\.com$/.test(page.location.hostname) ||
      !/^\/(?:\d|beta\/|topic\/)/.test(page.location.pathname)) return () => {};
  const pending = new Map();
  let receive;
  const decoder = new TextDecoder();
  function read(data, path) {
    if (page.location.pathname !== path) return;
    const text = typeof data === "string" ? data : decoder.decode(data);
    for (const packet of text.split("\0")) {
      const match = /type@=(ranklist|dayrk|weekrk|monthrk|totalrk)\//.exec(packet);
      if (!match) continue;
      const message = packet.slice(match.index);
      if (receive) receive(message);
      else pending.set(match[1], { path, message });
    }
  }
  page.WebSocket = new Proxy(Socket, {
    construct(target, args, newTarget) {
      const socket = Reflect.construct(target, args, newTarget);
      const path = page.location.pathname;
      if (/^wss?:\/\/(?:[\w-]+\.)*douyu\.com(?=[:/]|$)/i.test(String(args[0]))) {
        socket.addEventListener("message", event => {
          const data = event.data;
          if (typeof data === "string" || ArrayBuffer.isView(data) ||
              data instanceof page.ArrayBuffer) read(data, path);
          else if (data?.arrayBuffer) data.arrayBuffer().then(buffer => read(buffer, path)).catch(() => {});
        });
      }
      return socket;
    }
  });
  return callback => {
    receive = callback;
    for (const {path, message} of pending.values()) if (path === page.location.pathname) receive(message);
    pending.clear();
  };
}
