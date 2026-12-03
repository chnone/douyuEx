// ==UserScript==
// @name         斗鱼甜品叠塔 · 画面对齐助手
// @namespace    local.douyu.sweetstack
// @downloadURL   https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js
// @updateURL     https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js
// @version      0.3.0
// @description  直接读取蛋糕与塔顶的网页坐标，在对齐时点击放置控件。
// @match        https://*.douyu.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  const activity = /甜品叠塔|钻粉节暖冬食光|钻粉暖冬/;
  const dropText = /^(?:点击|立即)?(?:放置|放下|落下|投放)(?:蛋糕|甜品)?$/;
  let timer, scanEpoch = 0, seeking = false;
  const selections = [];
  let panel, message, run, reset, lead, frame = 0;
  let running = false, previous, ready, clicks, lastClick;

  function hint(text) {
    message.textContent = text;
  }

  function stop(text) {
    running = false;
    seeking = false;
    scanEpoch++;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (run) run.textContent = '自动识别';
    if (message) hint(text);
  }

  function clear() {
    stop('开局后将自动识别游戏控件，也可点击「自动识别」。');
    selections.length = 0;
  }

  function open() {
    if (panel) return;
    panel = document.createElement('section');
    panel.style.cssText = 'all:initial;position:fixed;top:8px;left:8px;width:min(285px,65vw);padding:10px;background:#fff;color:#222;font:14px/1.5 sans-serif;border:1px solid #888;border-radius:6px;z-index:2147483647';
    const shadow = panel.attachShadow({mode:'open'});
    shadow.innerHTML = '<strong>甜品叠塔 · 控件定位</strong><p role="status"></p><label>点击提前量（毫秒） <input type="number" value="0" min="0" max="150" required style="width:48px"></label><p><button>自动识别</button> <button>取消</button> <button>换边</button> <button>关闭</button></p>';
    message = shadow.querySelector('p');
    lead = shadow.querySelector('input');
    const buttons = shadow.querySelectorAll('button');
    [run, reset] = buttons;
    run.onclick = () => running || seeking ? stop('已停止。') : beginSearch(true);
    reset.onclick = clear;
    buttons[2].onclick = () => {
      const left = panel.style.left === '8px';
      panel.style.left = left ? 'auto' : '8px';
      panel.style.right = left ? '8px' : 'auto';
    };
    buttons[3].onclick = () => { clear(); panel.remove(); panel = null; };
    document.documentElement.append(panel);
    clear();
  }

  function visible(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 &&
      r.left < innerWidth && r.top < innerHeight && getComputedStyle(el).visibility === 'visible';
  }

  function label(el) {
    return (el.getAttribute('aria-label') || el.getAttribute('alt') || el.textContent || '').trim();
  }

  function buttons() {
    const nodes = document.querySelectorAll('button,[role="button"],a,span,div,img,[aria-label]');
    const matches = Array.from(nodes).filter(el => el.childElementCount < 4 &&
      dropText.test(label(el)) && visible(el));
    return matches.filter(el => !matches.some(child => child !== el && el.contains(child)));
  }

  function nearbyPieces(button) {
    // Restrict the search to the nearest game container with at least two sprites.
    let root = button.parentElement;
    const selector = 'img,svg image,[class*="cake" i],[class*="dessert" i],[class*="block" i],[class*="layer" i],[class*="piece" i],[class*="stack" i],[style*="background-image"]';
    while (root) {
      if (root === document.body && window === window.top) break;
      const candidates = Array.from(root.querySelectorAll(selector)).filter(el =>
        el !== button && !el.contains(button) && !button.contains(el) && visible(el));
      const leaves = candidates.filter(el => !candidates.some(other => other !== el && el.contains(other)));
      if (leaves.length >= 2) return leaves;
      root = root.parentElement;
    }
    return [];
  }

  function identify(before, pieces) {
    const tracked = pieces.filter(el => el.isConnected).map(el => {
      const r = el.getBoundingClientRect(), old = before.get(el);
      return {el, r, dx: Math.abs(r.left-old.left), dy: Math.abs(r.top-old.top)};
    });
    const moving = tracked.filter(item => item.dx >= 3 && item.dy < 2);
    if (moving.length !== 1) return [];
    const piece = moving[0];
    const bases = tracked.filter(item => item !== piece && item.dx < 1 && item.dy < 1 &&
      item.r.top >= piece.r.top + piece.r.height * 0.45 &&
      item.r.width >= piece.r.width * 0.45 && item.r.width <= piece.r.width * 2 &&
      item.r.height >= piece.r.height * 0.4 && item.r.height <= piece.r.height * 2 &&
      Math.abs(item.r.left-piece.r.left) <= piece.r.width * 3)
      .sort((a,b) => a.r.top-b.r.top);
    if (!bases.length || (bases[1] && bases[1].r.top-bases[0].r.top < 2)) return [];
    return [piece.el,bases[0].el];
  }

  function beginSearch(newRound) {
    if (document.hidden) return;
    open();
    stop('');
    selections.length = 0;
    if (newRound) { clicks = 0; lastClick = -Infinity; }
    seeking = true;
    run.textContent = '停止';
    hint('正在识别移动蛋糕、塔顶和放置控件…');
    const epoch = scanEpoch;
    const deadline = performance.now() + 12000;
    function scan() {
      if (epoch !== scanEpoch) return;
      if (performance.now() >= deadline) {
        const canvas = Array.from(document.querySelectorAll('canvas')).some(visible);
        return stop(canvas ? '发现可见 Canvas，未识别出独立游戏控件。' : '未能唯一识别本局的蛋糕、塔顶和放置控件。');
      }
      const drops = buttons();
      const pieces = drops.length === 1 ? nearbyPieces(drops[0]) : [];
      const before = new Map(pieces.map(el => [el,el.getBoundingClientRect()]));
      timer = setTimeout(() => {
        if (epoch !== scanEpoch) return;
        const found = identify(before,pieces);
        if (found.length && drops[0].isConnected && visible(drops[0])) {
          selections.push(...[...found,drops[0]].map(el => ({el,fx:0.5,fy:0.5})));
          seeking = false;
          return start();
        }
        timer = setTimeout(scan,180);
      },90);
    }
    scan();
  }

  // A normal start click supplies the game context before the lobby disappears.
  document.addEventListener('click', e => {
    if (!e.isTrusted) return;
    if (e.composedPath().some(el => el instanceof Element && el.childElementCount < 4 && /^开始游戏$/.test(label(el))) &&
        activity.test(document.body?.innerText || '')) {
      beginSearch(true);
    }
  },true);

  function start() {
    if (selections.length !== 3 || !lead.checkValidity()) return stop('请检查点击提前量（0 至 150 毫秒）。');
    running = true;
    previous = null;
    ready = false;
    run.textContent = '停止';
    hint('正在等候移动蛋糕靠近塔顶。');
    frame = requestAnimationFrame(tick);
  }

  function tick(t) {
    if (!running) return;
    const [piece, tower, button] = selections;
    if (document.hidden || selections.some(s => !s.el.isConnected || !s.el.getClientRects().length)) {
      return document.hidden ? stop('页面已隐藏，已停止。') : beginSearch(false);
    }
    const p = piece.el.getBoundingClientRect();
    const q = tower.el.getBoundingClientRect();
    if (!p.width || !q.width) return beginSearch(false);
    const delta = p.left + p.width / 2 - q.left - q.width / 2;
    if (previous && t - lastClick > 450) {
      const dt = t - previous.t;
      const step = delta - previous.delta;
      if (Math.abs(delta) > Math.max(4, p.width * 0.12)) ready = true;
      if (ready && dt > 0 && dt < 80 && Math.abs(step) > 0.1 && Math.abs(step) < Math.min(p.width,q.width)/2) {
        const eta = -delta * dt / step;
        const offset = Number(lead.value);
        if (eta >= offset - dt/2 && eta < offset + dt/2) {
          const b = button.el.getBoundingClientRect();
          const x = b.left + button.fx*b.width, y = b.top + button.fy*b.height;
          const hit = button.el.getRootNode().elementFromPoint(x,y);
          if (!hit || !button.el.contains(hit)) return stop('放置位置被遮挡，请检查游戏控件。');
          const opts = {bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,button:0};
          for (const type of ['pointerdown','mousedown','pointerup','mouseup','click']) {
            const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
            hit.dispatchEvent(new Ctor(type,{...opts,buttons:type.endsWith('down')?1:0,pointerType:'mouse',pointerId:1,isPrimary:true}));
          }
          clicks++;
          ready = false;
          lastClick = t;
          if (clicks >= 15) return stop('已发出 15 次点击，请查看游戏结果。');
          return beginSearch(false);
        }
      }
    }
    previous = {delta,t};
    frame = requestAnimationFrame(tick);
  }

  if (window === window.top) GM_registerMenuCommand('打开甜品叠塔助手', open);
  document.addEventListener('visibilitychange', () => {
    if ((running || seeking) && document.hidden) stop('页面已隐藏，已停止。');
  });
})();
