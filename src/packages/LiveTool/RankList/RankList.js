// Rank payloads and panel names follow the RL implementation. Keep values keyed by room and period.
const rankPeriods = new Map([["dayrk", "day"], ["weekrk", "week"], ["monthrk", "month"], ["totalrk", "all"]]);
const rankData = new Map();
const rankPanelSelector = '.layout-Player-rank, .layout-Player-rankAll, [class*="RankDetail"], [class*="rankDetail"], [class*="RankAll"], [class*="rankAll"]';
const rankLists = '[class*="ChatRankWeek-listContent"], [class*="ChatDayRank"] ul, [class*="ChatRankWeek"] ul, .OnlineRankAll-list, [class*="RankAll"] ul';
let rankPath;
let rankFrame = 0;

function refreshRankRoom() {
    if (location.pathname !== rankPath) {
        rankPath = location.pathname;
        rankData.clear();
    }
}

function rankValues(list, singlePeriod) {
    const values = new Map();
    for (const row of Array.isArray(list) ? list : [list]) {
        const name = String(row?.nickname || row?.nn || "").trim();
        const raw = row?.gold ?? (singlePeriod ? row?.val : row?.score ?? row?.act ?? row?.active ?? row?.val);
        if (!name || raw == null || raw === "" || !Number.isFinite(Number(raw))) continue;
        values.set(name, row.gold != null || singlePeriod ? Number(raw) / 100 : Number(raw));
    }
    return values;
}

function initPkg_LiveTool_RankList_Handle(text) {
    const type = getType(text);
    if (type !== "ranklist" && !rankPeriods.has(type)) return;
    refreshRankRoom();
    const packet = stt_deserialize(text.slice(text.indexOf("type@=")));
    const currentRoom = unsafeWindow.$ROOM?.room_id || unsafeWindow.room_id || /^\/(\d+)(?:\/|$)/.exec(location.pathname)?.[1] || rid;
    if (!packet || (packet.rid && currentRoom && String(packet.rid) !== String(currentRoom))) return;
    if (type === "ranklist") {
        for (const [key, period] of [["list_day","day"], ["list","week"], ["list_month","month"], ["list_all","all"]]) {
            if (key in packet) rankData.set(period, rankValues(packet[key], false));
        }
    } else if ("list" in packet) {
        rankData.set(rankPeriods.get(type), rankValues(packet.list, true));
    }
    scheduleRankRender();
}

function rankPeriodFor(list, names) {
    const panel = list.closest(rankPanelSelector) || list.parentElement;
    const selected = Array.from(panel.querySelectorAll('[aria-selected="true"], [class*="active" i], [class*="selected" i], [class*="current" i]'))
        .map(tab => tab.textContent.trim());
    if (selected.some(label => /^(在线榜|钻粉|贵宾榜?|粉丝榜)$/.test(label))) return;
    for (const [label, period] of [["日","day"], ["周","week"], ["月","month"], ["总","all"]]) {
        if (selected.some(text => text === label + "榜" || text === label + "活跃榜" || text === "活跃" + label + "榜")) return period;
    }
    if (list.closest('[class*="ChatDayRank"]')) return "day";
    if (list.closest('.layout-Player-rankAll, [class*="RankAll"]')) return "all";
    // Some layouts reuse the same list for every tab. Resolve it only on an unambiguous match.
    let best = 0, period;
    for (const [key, values] of rankData) {
        const score = names.reduce((total, name) => total + Number(values.has(name)), 0);
        if (score > best) { best = score; period = key; }
        else if (score === best) period = undefined;
    }
    return period || (list.closest(".ChatRankWeek") ? "week" : undefined);
}

function renderRankValues() {
    rankFrame = 0;
    refreshRankRoom();
    const lists = new Set(document.querySelectorAll(rankLists));
    for (const row of document.querySelectorAll('.ChatRankWeek-listItem')) lists.add(row.parentElement);
    for (const list of lists) {
        const rows = Array.from(list.children);
        const names = rows.map(row => row.querySelector('[class*="nickname" i]')?.textContent.trim());
        const values = rankData.get(rankPeriodFor(list, names));
        rows.forEach((row, index) => {
            let badge = row.querySelector(".ex-rank-val");
            const value = values?.get(names[index]);
            if (value == null) { badge?.remove(); return; }
            if (!badge) {
                badge = document.createElement("span");
                badge.className = "ex-rank-val";
                row.appendChild(badge);
                if (getComputedStyle(row).position === "static") row.style.position = "relative";
            }
            if (badge.textContent !== String(value)) badge.textContent = String(value);
        });
    }
}

function scheduleRankRender() {
    if (!rankFrame) rankFrame = requestAnimationFrame(renderRankValues);
}

function initPkg_LiveTool_RankList() {
    subscribeRoomRanks(initPkg_LiveTool_RankList_Handle);
    const observer = new MutationObserver(records => {
        if (records.some(record => record.target.parentElement?.closest(rankPanelSelector) ||
            Array.from(record.addedNodes).some(node => node.nodeType === 1 && (node.matches(rankPanelSelector) || node.querySelector(rankPanelSelector))))) scheduleRankRender();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener("click", event => {
        if (event.target.closest?.(rankPanelSelector)) scheduleRankRender();
    }, true);
    scheduleRankRender();
}
