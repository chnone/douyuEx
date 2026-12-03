// ==UserScript==
// @name         斗鱼甜品叠塔 · 画面对齐助手
// @namespace    local.douyu.sweetstack
// @downloadURL   https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js
// @updateURL     https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js
// @version      0.1.0
// @description  手动开局后，根据标签页画面预测对齐时刻，点击选定的游戏控件。
// @match        https://*.douyu.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  // A sampled stripe must have one unambiguous contiguous patch of this colour.
  function locate(row, colour, minWidth, maxWidth) {
    let start = 0;
    const hits = [];
    for (let x = 0; x <= row.length / 4; x++) {
      const i = x * 4;
      const match = i < row.length && colour.every((c, k) => Math.abs(c - row[i + k]) <= 23);
      if (match) continue;
      const width = x - start;
      if (width >= minWidth && width <= maxWidth) hits.push({ x: (start + x - 1) / 2, width });
      start = x + 1;
    }
    return hits.length === 1 ? hits[0] : null;
  }

  function crossing(a, b, goal, lead) {
    const dt = b.t - a.t;
    if (dt <= 0 || dt > 100) return false;
    const dx = b.x - a.x;
    const speed = dx / dt;
    if (Math.abs(dx) < 0.4 || Math.abs(speed) > 4) return false;
    const eta = (goal - b.x) / speed;
    return eta >= lead - dt / 2 && eta < lead + dt / 2;
  }

  const topFrame = window === window.top;
  const channel = 'dy-sweet-stack-v1';
  const allowed = origin => /^https:\/\/(?:[a-z0-9-]+\.)*douyu\.com$/i.test(origin);
  let anchor, lastPointer, panel, video, stream, target, sample, goal, previous;
  let active = false, departed = false, count = 0, generation = 0, pending = false;
  let lastClick = 0, status, preview, lead, ctx;
  document.addEventListener('pointermove', e => {
    if (e.isTrusted) lastPointer = { el: e.target, x: e.clientX, y: e.clientY };
  }, true);

  // Select the actual event receiver in its own frame without consuming a game click.
  window.addEventListener('keydown', e => {
    if (!e.isTrusted || !e.altKey || e.code !== 'KeyS' || !lastPointer) return;
    const { el, x, y } = lastPointer;
    if (!(el instanceof Element) || panel?.contains(el)) return;
    anchor = { el, x, y, key: crypto.randomUUID() };
    window.top.postMessage({ channel, kind: 'anchor', key: anchor.key }, '*');
    e.preventDefault();
  }, true);

  window.addEventListener('message', e => {
    const m = e.data;
    if (!allowed(e.origin) || m?.channel !== channel) return;
    if (m.kind === 'anchor' && topFrame && panel && !active) {
      target = { frame: e.source, origin: e.origin, key: m.key };
      status.textContent = '放置位置已选。请校准预览，再启动。';
    }
    if (m.kind === 'drop' && e.source === window.top && anchor?.key === m.key) {
      const { el, x, y } = anchor;
      const ok = el.isConnected && document.elementFromPoint(x, y) === el;
      if (ok) {
        const opts = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
          const down = type.endsWith('down');
          const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
          el.dispatchEvent(new Ctor(type, { ...opts, buttons: down ? 1 : 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
        }
      }
      e.source.postMessage({ channel, kind: 'ack', key: m.key, ok }, e.origin);
    }
    if (m.kind === 'ack' && active && pending && target?.frame === e.source && target.key === m.key) {
      pending = false;
      if (!m.ok) return stop('放置控件已移动或被遮挡，已停止。');
      count++;
      if (count >= 15) return stop('已发出 15 次放置点击，请查看实际层数。');
      status.textContent = '已发出 ' + count + ' 次放置点击。';
    }
  });

  if (!topFrame) return;
  function stop(message) {
    active = false;
    pending = false;
    generation++;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    if (video) video.srcObject = null;
    if (panel) status.textContent = message;
  }

  function update(t, id) {
    if (id !== generation || !stream) return;
    if (video.videoWidth && video.videoHeight) {
      if (!preview.width || preview.dataset.ready !== '1') {
        preview.width = Math.min(video.videoWidth, 1200);
        preview.height = Math.round(preview.width * video.videoHeight / video.videoWidth);
        preview.dataset.ready = '1';
      }
      ctx.drawImage(video, 0, 0, preview.width, preview.height);
      if (active && sample && !pending) {
        const row = ctx.getImageData(0, sample.y, preview.width, 1).data;
        const hit = locate(row, sample.colour, Math.max(3, sample.width * 0.65), sample.width * 1.4);
        if (!hit) previous = null;
        else {
          const now = { x: hit.x, t };
          if (Math.abs(now.x - goal) > Math.max(8, sample.width / 2)) departed = true;
          if (departed && previous && t - lastClick > 450 && crossing(previous, now, goal, Number(lead.value))) {
            departed = false;
            pending = true;
            lastClick = t;
            target.frame.postMessage({ channel, kind: 'drop', key: target.key }, target.origin);
          }
          previous = now;
        }
      } else if (active && pending && t - lastClick > 500) return stop('放置控件未响应，已停止。');
    }
    video.requestVideoFrameCallback((time) => update(time, id));
  }

  async function capture() {
    stop('请选择正在玩游戏的当前标签页。');
    const id = generation;
    try {
      const media = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 60 }, audio: false, preferCurrentTab: true });
      if (id !== generation) { media.getTracks().forEach(track => track.stop()); return; }
      stream = media;
      const track = media.getVideoTracks()[0];
      if (track.getSettings().displaySurface !== 'browser') return stop('请重新选择浏览器标签页。');
      track.onended = () => { if (generation === id) stop('画面共享已结束。'); };
      video.srcObject = media;
      await video.play();
      if (generation !== id) return;
      sample = null; goal = null; preview.dataset.ready = '';
      status.textContent = '点击预览中移动蛋糕中央的一段独特色带。';
      update(performance.now(), id);
    } catch (err) {
      if (generation === id) stop('画面读取失败：' + err.message);
    }
  }

  function open() {
    if (panel) return;
    panel = document.createElement('section');
    panel.style.cssText = 'all:initial;position:fixed;top:8px;left:8px;width:min(340px,40vw);padding:10px;z-index:2147483647;background:#fff;color:#222;font:14px/1.45 sans-serif;border:1px solid #666';
    panel.innerHTML = '<b>甜品叠塔</b><p>手动开局后，将鼠标移到放置按钮或游戏点击区，按 Option/Alt + S。请让面板避开游戏。</p><button>读取当前标签页</button> <button>移到另一侧</button> <button>关闭</button><canvas style="display:block;width:100%;cursor:crosshair"></canvas><label>点击提前量（毫秒） <input type="number" min="0" max="250" value="0" style="width:50px"></label> <button>启动</button> <button>停止</button><div role="status"></div>';
    document.body.append(panel);
    status = panel.querySelector('[role=status]');
    preview = panel.querySelector('canvas');
    video = document.createElement('video'); video.muted = true;
    ctx = preview.getContext('2d', { willReadFrequently: true });
    lead = panel.querySelector('input');
    const [read, move, close, run, halt] = panel.querySelectorAll('button');
    read.onclick = capture;
    move.onclick = () => {
      const left = panel.style.left === '8px';
      panel.style.left = left ? 'auto' : '8px'; panel.style.right = left ? '8px' : 'auto';
    };
    close.onclick = () => { stop(''); panel.remove(); panel = null; target = null; };
    halt.onclick = () => stop('已停止。');
    preview.onclick = e => {
      if (!stream || active || preview.dataset.ready !== '1') return;
      const rect = preview.getBoundingClientRect();
      const x = Math.floor((e.clientX - rect.left) * preview.width / rect.width);
      const y = Math.floor((e.clientY - rect.top) * preview.height / rect.height);
      if (!sample || goal !== null) {
        const row = ctx.getImageData(0, y, preview.width, 1).data;
        const colour = Array.from(row.slice(4*x, 4*x+3));
        const alike = i => colour.every((c,k) => Math.abs(c-row[4*i+k])<=23);
        let lo=x, hi=x;
        while (lo>0 && alike(lo-1)) lo--;
        while (hi+1<preview.width && alike(hi+1)) hi++;
        const width=hi-lo+1;
        if (width<3 || width>preview.width/3 || !locate(row,colour,Math.max(3,width*.65),width*1.4)) {
          status.textContent='这段颜色不够独特，请重新点选。'; return;
        }
        sample={ y, colour, width }; goal=null;
        status.textContent='再点塔顶正中心。请选择与移动蛋糕中心对称的色带。';
      } else {
        goal=x; status.textContent='已选定塔顶中心，可启动。重新点预览可校准。';
      }
    };
    run.onclick = () => {
      if (active) return;
      if (!stream || !sample || goal===null || !target || !lead.checkValidity()) {
        status.textContent='请先选择放置控件、读取画面并完成两次预览点选。'; return;
      }
      active=true; departed=false; previous=null; count=0; lastClick=0;
      status.textContent='正在等待移动蛋糕经过目标位置。';
    };
  }
  GM_registerMenuCommand('打开甜品叠塔助手', open);
})();
