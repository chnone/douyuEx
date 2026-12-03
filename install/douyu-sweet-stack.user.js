// ==UserScript==
// @name         斗鱼甜品叠塔 · 画面对齐助手
// @namespace    local.douyu.sweetstack
// @downloadURL   https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js
// @updateURL     https://raw.githubusercontent.com/chnone/douyuEx/refs/heads/feat/anchor-star-lottery/install/douyu-sweet-stack.user.js
// @version      0.2.0
// @description  直接读取蛋糕与塔顶的网页坐标，在对齐时点击放置控件。
// @match        https://*.douyu.com/*
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  const labels = ['移动蛋糕', '塔顶', '放置按钮或点击区'];
  const selections = [];
  let panel, message, run, reset, lead, frame = 0;
  let running = false, previous, ready, clicks, lastClick;

  function hint(text) {
    message.textContent = text;
  }

  function stop(text) {
    running = false;
    cancelAnimationFrame(frame);
    if (run) run.textContent = '启动';
    if (message) hint(text);
  }

  function clear() {
    stop('按住 Alt（Mac 用 Option），依次右键点选移动蛋糕、塔顶、放置位置。');
    selections.length = 0;
  }

  function open() {
    if (panel) return;
    panel = document.createElement('section');
    panel.style.cssText = 'all:initial;position:fixed;top:8px;left:8px;width:min(285px,65vw);padding:10px;background:#fff;color:#222;font:14px/1.5 sans-serif;border:1px solid #888;border-radius:6px;z-index:2147483647';
    const shadow = panel.attachShadow({mode:'open'});
    shadow.innerHTML = '<strong>甜品叠塔 · 控件定位</strong><p role="status"></p><label>点击提前量（毫秒） <input type="number" value="0" min="0" max="150" required style="width:48px"></label><p><button>启动</button> <button>重新点选</button> <button>换边</button> <button>关闭</button></p>';
    message = shadow.querySelector('p');
    lead = shadow.querySelector('input');
    const buttons = shadow.querySelectorAll('button');
    [run, reset] = buttons;
    run.onclick = () => running ? stop('已停止。') : start();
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

  // The context-menu event is delivered inside the frame containing the game,
  // including when keyboard focus is still in the parent document.
  document.addEventListener('contextmenu', e => {
    if (!e.altKey || !e.isTrusted || e.composedPath().includes(panel)) return;
    e.preventDefault();
    if (!panel) open();
    if (running || selections.length === 3) return;
    const el = e.composedPath()[0];
    if (!(el instanceof Element)) return;
    if (selections.length < 2 && el.closest('canvas, video, iframe')) {
      hint('命中 ' + el.localName + '，这里没有可单独读取的蛋糕控件。活动页：' + location.origin + location.pathname);
      return;
    }
    if (selections.length === 1 && (el.contains(selections[0].el) || selections[0].el.contains(el))) {
      hint('蛋糕和塔顶需要各自独立的元素。请重新点选塔顶。'); return;
    }
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    selections.push({el, fx:(e.clientX-rect.left)/rect.width, fy:(e.clientY-rect.top)/rect.height});
    hint(selections.length < 3 ? '已选 ' + labels[selections.length-1] + '，接下来 Alt + 右键点选' + labels[selections.length] + '。' : '三个控件已选好，可以启动。');
  }, true);

  function start() {
    if (selections.length !== 3 || !lead.checkValidity()) return hint('请完成三次点选，提前量范围为 0 至 150 毫秒。');
    running = true;
    previous = null;
    ready = false;
    clicks = 0;
    lastClick = -Infinity;
    run.textContent = '停止';
    hint('正在等候移动蛋糕靠近塔顶。');
    frame = requestAnimationFrame(tick);
  }

  function tick(t) {
    if (!running) return;
    const [piece, tower, button] = selections;
    if (document.hidden || selections.some(s => !s.el.isConnected || !s.el.getClientRects().length)) {
      return stop('页面已隐藏或游戏更换了控件，请重新点选。');
    }
    const p = piece.el.getBoundingClientRect();
    const q = tower.el.getBoundingClientRect();
    if (!p.width || !q.width) return stop('控件已隐藏，请重新点选。');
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
          hint('已发出 ' + clicks + ' 次点击。');
        }
      }
    }
    previous = {delta,t};
    frame = requestAnimationFrame(tick);
  }

  if (window === window.top) GM_registerMenuCommand('打开甜品叠塔助手', open);
  document.addEventListener('visibilitychange', () => {
    if (running && document.hidden) stop('页面已隐藏，已停止。');
  });
})();
