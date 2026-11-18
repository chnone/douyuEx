// Source used by the 全民星推荐 beta. Only download the public dictionary after opt-in.
const barrageSuggestUrl = "https://data.ienone.top/danmuku/danmuku_v0.json";
const barrageSuggestCache = "Ex_BarrageSuggest_ienone_v0";

async function loadBarrageSuggestions() {
    const saved = await GM_getValue(barrageSuggestCache, null);
    if (Array.isArray(saved) && saved.length) return saved;

    const rows = await new Promise((resolve, reject) => GM_xmlhttpRequest({
        method: "GET", url: barrageSuggestUrl, anonymous: true, timeout: 120000,
        responseType: "json",
        onload(response) {
            if (response.status === 200 && Array.isArray(response.response)) resolve(response.response);
            else reject(new Error("词库响应异常"));
        },
        onerror: () => reject(new Error("词库下载失败")),
        ontimeout: () => reject(new Error("词库下载超时"))
    }));
    const unique = new Map();
    for (const row of rows) {
        const text = typeof row?.barrage === "string" && row.barrage.trim();
        if (!text) continue;
        const previous = unique.get(text);
        const count = Number(row.cnt) || 0;
        if (!previous || count > previous.count) unique.set(text, {text, count});
    }
    const texts = [...unique.values()].sort((a, b) => b.count - a.count).map(row => row.text);
    if (!texts.length) throw new Error("词库内容为空");
    try { await GM_setValue(barrageSuggestCache, texts); }
    catch { /* The downloaded entries remain available in this tab. */ }
    return texts;
}

function initPkg_BarrageSuggest() {
    const key = "ExSave_BarrageSuggest";
    const label = document.createElement("label");
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = localStorage.getItem(key) === "true";
    label.title = "输入关键词显示候选，点选填入；首次开启下载词库";
    label.append(toggle, "弹幕输入补全");
    document.querySelector(".extool").append(label);

    const popup = document.createElement("div");
    popup.className = "ex-barrage-suggestions";
    popup.hidden = true;
    document.body.append(popup);
    let loading, entries, editor, selected = -1;
    function hide() {
        popup.hidden = true;
        selected = -1;
        popup.replaceChildren();
    }
    function position() {
        if (popup.hidden || !editor) return;
        if (!editor.isConnected) { hide(); return; }
        const rect = editor.getBoundingClientRect();
        popup.style.left = Math.max(0, rect.left) + "px";
        popup.style.width = Math.min(rect.width, window.innerWidth) + "px";
        popup.style.bottom = Math.max(0, window.innerHeight - rect.top + 3) + "px";
    }
    function suggest() {
        hide();
        if (!toggle.checked || !entries || !editor || !editor.contains(document.activeElement)) return;
        const query = (editor.value ?? editor.textContent).trim().toLowerCase();
        if (!query) return;
        for (const entry of entries) {
            if (!entry.search.includes(query)) continue;
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = entry.text;
            button.title = entry.text;
            popup.append(button);
            if (popup.childElementCount === 5) break;
        }
        popup.hidden = !popup.childElementCount;
        position();
    }
    async function enable() {
        if (!toggle.checked) { hide(); return; }
        try {
            if (!entries) {
                loading ??= loadBarrageSuggestions().then(texts => texts.map(text => ({text, search: text.toLowerCase()})));
                entries = await loading;
            }
            suggest();
        } catch (error) {
            loading = null;
            if (toggle.checked) showMessage(error.message + "，可重新开启补全重试", "error");
        }
    }
    function choose(button) {
        if (!editor?.isConnected || !toggle.checked) return;
        const text = button.textContent;
        editor.focus();
        if (editor.tagName === "TEXTAREA") {
            const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
            setter.call(editor, text);
        } else {
            editor.textContent = text;
            const selection = window.getSelection();
            selection.selectAllChildren(editor);
            selection.collapseToEnd();
        }
        editor.dispatchEvent(new Event("input", {bubbles: true}));
        hide();
    }
    toggle.addEventListener("change", () => {
        localStorage.setItem(key, String(toggle.checked));
        enable();
    });
    document.addEventListener("input", event => {
        editor = event.target.closest?.(".ChatSend-txt");
        if (event.isComposing) hide(); else suggest();
    });
    document.addEventListener("focusout", event => { if (editor?.contains(event.target)) hide(); });
    popup.addEventListener("mousedown", event => event.preventDefault());
    popup.addEventListener("click", event => { if (event.target.tagName === "BUTTON") choose(event.target); });
    document.addEventListener("keydown", event => {
        if (popup.hidden || !editor?.contains(event.target) || event.isComposing || event.keyCode === 229) return;
        const count = popup.childElementCount;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            const down = event.key === "ArrowDown";
            selected = selected < 0 ? (down ? 0 : count - 1) : (selected + (down ? 1 : count - 1)) % count;
            Array.from(popup.children).forEach((button, i) => button.classList.toggle("selected", i === selected));
        } else if (event.key === "Enter" && selected >= 0) choose(popup.children[selected]);
        else if (event.key === "Escape") hide();
        else return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    enable();
}
