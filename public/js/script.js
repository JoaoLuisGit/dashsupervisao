function escHtml(str) {
    const div = document.createElement("div");
    div.textContent = str ?? "";
    return div.innerHTML;
}

const THEME_STORAGE_KEY = "dashsupervisao_theme";
const LEGACY_THEME_STORAGE_KEY = "dashglpi_theme";

let selectedGroupId = "";
let lineChartInstance = null;
let barChartInstance = null;
let monthlyChartInstance = null;
let ticketsCustomChartInstance = null;
let lastFilteredTicketsForChart = [];
let lastTotalForChart = 0; // total filtrado antes do limite de "Chamados considerados"
let isRefreshing = false;
// Sequência de requisições: respostas antigas (ex.: antes de trocar o grupo) são descartadas
let dashboardReqSeq = 0;
let ticketsReqSeq = 0;
let rankingReqSeq = 0;
// Grupos da hierarquia (id, name, parent_id) vindos do dashboard_data
let hierarchyGroupsCache = [];
// Quando true, o filtro "Grupos Requerentes" é alinhado ao grupo da Visão Geral no próximo carregamento
let pendingRequesterGroupSync = false;
let ticketsListCache = [];
let ticketSortField = "id";     // "id" | "title"
let ticketSortOrder = "desc";   // "desc" | "asc"
let ticketTitleSearchTerm = "";
let selectedRequesterGroups = []; // vazio = todos os grupos presentes na lista
let selectedTicketRequester = "";   // "" = todas as pessoas requerentes
let selectedTicketStatuses = [];  // vazio = todos os status presentes na lista
let ticketDatePreset = "all";       // "all" | "day" | "week" | "month" | "custom"
let ticketDateStart = "";           // "YYYY-MM-DD"
let ticketDateEnd = "";             // "YYYY-MM-DD"

const CUSTOM_CHART_PALETTES = {
    glpi: ["#3b82f6", "#22c55e", "#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"],
    ocean: ["#0284c7", "#0ea5e9", "#06b6d4", "#2dd4bf", "#38bdf8", "#1d4ed8", "#22d3ee", "#0f766e"],
    sunset: ["#f59e0b", "#f97316", "#ef4444", "#ec4899", "#eab308", "#fb7185", "#d97706", "#e11d48"],
    vibrant: ["#3b82f6", "#22c55e", "#eab308", "#ef4444", "#a855f7", "#06b6d4", "#f97316", "#10b981"]
};

const CUSTOM_CHART_DIMENSION_LABELS = {
    status: "Status",
    requester_group: "Grupo Requerente",
    requester_name: "Pessoa Requerente",
    category: "Categoria",
    date: "Data (Dia)"
};

function isAnyFilterMenuOpen() {
    const ids = [
        "masterFiltersMenu",
        "requesterGroupsFilterMenu",
        "ticketStatusFilterMenu",
        "ticketDateFilterMenu"
    ];
    return ids.some(id => {
        const el = document.getElementById(id);
        return el && el.style.display === "block";
    });
}

function formatDateTimeBr(dateObj = new Date()) {
    try {
        return dateObj.toLocaleString("pt-BR", {
            timeZone: "America/Recife",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        }).replace(",", "");
    } catch (e) {
        const day = String(dateObj.getDate()).padStart(2, "0");
        const month = String(dateObj.getMonth() + 1).padStart(2, "0");
        const year = dateObj.getFullYear();
        const hours = String(dateObj.getHours()).padStart(2, "0");
        const minutes = String(dateObj.getMinutes()).padStart(2, "0");
        return `${day}/${month}/${year} ${hours}:${minutes}`;
    }
}

function syncMasterFilterButtonLabel() {
    const labelEl = document.getElementById("masterFiltersLabel");
    if (!labelEl) return;

    let activeCount = 0;
    if (selectedRequesterGroups.length > 0) activeCount++;
    if (selectedTicketRequester) activeCount++;
    if (String(ticketTitleSearchTerm || "").trim()) activeCount++;
    if (selectedTicketStatuses.length > 0) activeCount++;
    if (ticketDatePreset !== "all") activeCount++;

    labelEl.textContent = activeCount > 0
        ? `Selecione seu filtro (${activeCount})`
        : "Selecione seu filtro";
}

function toggleMasterFiltersMenu(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const menu = document.getElementById("masterFiltersMenu");
    if (!menu) return;
    const willOpen = menu.style.display !== "block";
    menu.style.display = willOpen ? "block" : "none";

    if (!willOpen) {
        const groupMenu = document.getElementById("requesterGroupsFilterMenu");
        const statusMenu = document.getElementById("ticketStatusFilterMenu");
        const dateMenu = document.getElementById("ticketDateFilterMenu");
        if (groupMenu) groupMenu.style.display = "none";
        if (statusMenu) statusMenu.style.display = "none";
        if (dateMenu) dateMenu.style.display = "none";
    }
}

function clearAllTicketFilters(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    selectedRequesterGroups = [];
    selectedTicketRequester = "";
    selectedTicketStatuses = [];
    ticketTitleSearchTerm = "";
    ticketDatePreset = "all";
    ticketDateStart = "";
    ticketDateEnd = "";
    setDateWarning("");

    const searchInput = document.getElementById("ticketTitleSearchInput");
    if (searchInput) searchInput.value = "";

    syncRequesterGroupsDropdown(ticketsListCache);
    syncTicketRequesterSelect(ticketsListCache);
    syncTicketStatusDropdown(ticketsListCache);
    syncTicketDateUI();
    renderTicketsFullTable();
}

function toggleTicketDateMenu(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const menu = document.getElementById("ticketDateFilterMenu");
    if (!menu) return;
    menu.style.display = menu.style.display === "block" ? "none" : "block";
}

function updateClockLabel(dateObj = new Date()) {
    const clockEl = document.getElementById("clock");
    if (clockEl) {
        clockEl.textContent = formatDateTimeBr(dateObj);
    }
}

function showPage(pageKey, linkEl, event) {
    if (event) {
        event.preventDefault();
    }

    document.querySelectorAll(".page-section").forEach(sec => sec.classList.remove("active"));
    document.querySelectorAll(".menu-link").forEach(lnk => lnk.classList.remove("active"));

    const map = {
        dashboard: "dashboardSection",
        ranking: "rankingSection",
        tickets: "ticketsSection"
    };

    const targetId = map[pageKey] || "dashboardSection";
    const targetSec = document.getElementById(targetId);
    if (targetSec) {
        targetSec.classList.add("active");
    }

    const customCard = document.getElementById("ticketsCustomChartCard");
    if (customCard) {
        customCard.style.display = pageKey === "tickets" ? "block" : "none";
    }

    if (linkEl) {
        linkEl.classList.add("active");
    } else {
        const matchedLink = document.querySelector(`.menu-link[data-page="${pageKey}"]`);
        if (matchedLink) matchedLink.classList.add("active");
    }

    if (pageKey === "ranking") {
        carregarRanking();
    } else if (pageKey === "tickets") {
        carregarChamados();
    } else {
        carregarDadosDashboard(true);
    }

    return false;
}

function toggleMenu() {
    const sb = document.getElementById("sidebar");
    if (sb) sb.classList.toggle("collapsed");
}

function toggleTVMode() {
    document.body.classList.toggle("tv-mode");
}

function syncThemeIcon(isLight) {
    const iconEl =
        document.querySelector(".theme-toggle i, .theme-toggle svg, #themeToggleIcon, [data-theme-icon]") ||
        document.querySelector(".fa-moon, .fa-sun");
    if (!iconEl) return;

    iconEl.classList.remove("fa-moon", "fa-sun");
    iconEl.classList.add(isLight ? "fa-sun" : "fa-moon");
}

function applySavedTheme() {
    let isLight = document.body.classList.contains("light-theme");
    try {
        let savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
        if (!savedTheme) {
            const legacyTheme = localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
            if (legacyTheme === "light" || legacyTheme === "dark") {
                savedTheme = legacyTheme;
                localStorage.setItem(THEME_STORAGE_KEY, legacyTheme);
            }
        }
        if (savedTheme === "light") {
            document.body.classList.add("light-theme");
            isLight = true;
        } else if (savedTheme === "dark") {
            document.body.classList.remove("light-theme");
            isLight = false;
        }
    } catch (e) {
        console.warn("Não foi possível ler o tema salvo:", e);
    }
    syncThemeIcon(isLight);
}

function toggleTheme() {
    document.body.classList.toggle("light-theme");
    const isLight = document.body.classList.contains("light-theme");

    try {
        localStorage.setItem(THEME_STORAGE_KEY, isLight ? "light" : "dark");
    } catch (e) {
        console.warn("Não foi possível salvar o tema:", e);
    }

    syncThemeIcon(isLight);

    if (document.getElementById("ticketsSection")?.classList.contains("active")) {
        renderTicketsCustomChart(lastFilteredTicketsForChart);
    }

    if (lineChartInstance || barChartInstance || monthlyChartInstance) {
        carregarDadosDashboard(true);
    }
}

/** Nomes do grupo selecionado + subgrupos (para pré-marcar o filtro "Grupos Requerentes") */
function getSelectedHierarchyGroupNames() {
    if (!selectedGroupId) return [];
    const rootId = Number(selectedGroupId);
    const ids = new Set([rootId]);
    let added = true;
    while (added) {
        added = false;
        hierarchyGroupsCache.forEach(g => {
            if (!ids.has(Number(g.id)) && ids.has(Number(g.parent_id))) {
                ids.add(Number(g.id));
                added = true;
            }
        });
    }
    return hierarchyGroupsCache
        .filter(g => ids.has(Number(g.id)))
        .map(g => String(g.name || g.completename || "").trim())
        .filter(Boolean);
}

function onGroupFilterChange(val) {
    selectedGroupId = val;
    pendingRequesterGroupSync = true;
    // Recarrega todas as telas com o novo grupo (carregarDadosDashboard já recarrega os chamados)
    carregarDadosDashboard(true);
    carregarRanking();
}

function toggleRequesterGroupsMenu(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const menu = document.getElementById("requesterGroupsFilterMenu");
    if (!menu) return;
    menu.style.display = menu.style.display === "block" ? "none" : "block";
}

function toggleTicketStatusMenu(event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const menu = document.getElementById("ticketStatusFilterMenu");
    if (!menu) return;
    menu.style.display = menu.style.display === "block" ? "none" : "block";
}

document.addEventListener("click", function (event) {
    const groupWrapper = document.getElementById("requesterGroupsDropdown");
    const groupMenu = document.getElementById("requesterGroupsFilterMenu");
    if (groupWrapper && groupMenu && !groupWrapper.contains(event.target)) {
        groupMenu.style.display = "none";
    }

    const statusWrapper = document.getElementById("ticketStatusDropdown");
    const statusMenu = document.getElementById("ticketStatusFilterMenu");
    if (statusWrapper && statusMenu && !statusWrapper.contains(event.target)) {
        statusMenu.style.display = "none";
    }

    const dateWrapper = document.getElementById("ticketDateDropdown");
    const dateMenu = document.getElementById("ticketDateFilterMenu");
    if (dateWrapper && dateMenu && !dateWrapper.contains(event.target)) {
        dateMenu.style.display = "none";
    }

    const masterWrapper = document.getElementById("masterFiltersDropdown");
    const masterMenu = document.getElementById("masterFiltersMenu");
    if (masterWrapper && masterMenu && !masterWrapper.contains(event.target)) {
        masterMenu.style.display = "none";
    }
});

function normalizeSearchText(str) {
    return String(str ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
}

function splitMultiValues(raw) {
    return String(raw ?? "")
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
}

function getAvailableRequesterGroups(list) {
    const set = new Set();
    (Array.isArray(list) ? list : []).forEach(t => {
        splitMultiValues(t.requester_group).forEach(g => {
            if (g && g !== "-") set.add(g);
        });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function toIsoDateOnly(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function addMonthsIso(isoDateStr, monthsToAdd) {
    const parts = String(isoDateStr || "").split("-");
    if (parts.length !== 3) return "";
    const year = Number(parts[0]);
    const monthIndex = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    if (!year || monthIndex < 0 || !day) return "";

    const target = new Date(year, monthIndex + monthsToAdd, day);
    const expectedMonth = ((monthIndex + monthsToAdd) % 12 + 12) % 12;
    if (target.getMonth() !== expectedMonth) {
        target.setDate(0);
    }
    return toIsoDateOnly(target);
}

function parseTicketRowDate(rawDate) {
    if (!rawDate) return null;
    const str = String(rawDate).trim();

    const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (isoMatch) {
        return new Date(
            Number(isoMatch[1]),
            Number(isoMatch[2]) - 1,
            Number(isoMatch[3]),
            Number(isoMatch[4] || 0),
            Number(isoMatch[5] || 0),
            Number(isoMatch[6] || 0)
        );
    }

    const brMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (brMatch) {
        return new Date(
            Number(brMatch[3]),
            Number(brMatch[2]) - 1,
            Number(brMatch[1]),
            Number(brMatch[4] || 0),
            Number(brMatch[5] || 0),
            Number(brMatch[6] || 0)
        );
    }

    const fallback = new Date(str);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function getEffectiveDateBounds() {
    const now = new Date();
    const todayIso = toIsoDateOnly(now);

    if (ticketDatePreset === "day") {
        return { start: todayIso, end: todayIso };
    }

    if (ticketDatePreset === "week") {
        const dayOfWeek = now.getDay();
        const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
        const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
        return { start: toIsoDateOnly(monday), end: toIsoDateOnly(sunday) };
    }

    if (ticketDatePreset === "month") {
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        return { start: toIsoDateOnly(firstDay), end: toIsoDateOnly(lastDay) };
    }

    if (ticketDatePreset === "custom") {
        return { start: ticketDateStart || "", end: ticketDateEnd || "" };
    }

    return { start: "", end: "" };
}

function syncTicketDateUI() {
    const btnEl = document.getElementById("ticketDateFilterBtn");
    const startInput = document.getElementById("ticketDateStartInput");
    const endInput = document.getElementById("ticketDateEndInput");

    if (startInput && startInput.value !== ticketDateStart) {
        startInput.value = ticketDateStart;
    }
    if (endInput && endInput.value !== ticketDateEnd) {
        endInput.value = ticketDateEnd;
    }

    const presets = ["all", "day", "week", "month"];
    presets.forEach(p => {
        const pBtn = document.getElementById(`datePreset_${p}`);
        if (!pBtn) return;
        const active = ticketDatePreset === p;
        pBtn.style.background = active ? "rgba(59,130,246,0.22)" : "rgba(255,255,255,0.04)";
        pBtn.style.color = active ? "#f8fafc" : "#cbd5e1";
        pBtn.style.borderColor = active ? "rgba(96,165,250,0.75)" : "rgba(148,163,184,0.35)";
    });

    let label = "Data (Todas)";
    if (ticketDatePreset === "day") {
        label = "Data: Do dia";
    } else if (ticketDatePreset === "week") {
        label = "Data: Da semana";
    } else if (ticketDatePreset === "month") {
        label = "Data: Do mês";
    } else if (ticketDatePreset === "custom") {
        const fmt = iso => {
            if (!iso || iso.split("-").length !== 3) return "";
            const [y, m, d] = iso.split("-");
            return `${d}/${m}/${y}`;
        };
        const sTxt = fmt(ticketDateStart);
        const eTxt = fmt(ticketDateEnd);
        if (sTxt && eTxt) label = `Data: ${sTxt} a ${eTxt}`;
        else if (sTxt) label = `Data: a partir de ${sTxt}`;
        else if (eTxt) label = `Data: até ${eTxt}`;
    }

    if (btnEl) {
        btnEl.innerHTML = `
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escHtml(label)}</span>
            <i class="fas fa-chevron-down ms-2" style="font-size: 0.72rem;"></i>
        `;
    }
}

function setDateWarning(msg) {
    const warnEl = document.getElementById("ticketDateRangeWarning");
    if (!warnEl) return;
    if (msg) {
        warnEl.textContent = msg;
        warnEl.style.display = "block";
    } else {
        warnEl.textContent = "";
        warnEl.style.display = "none";
    }
}

function setTicketDatePreset(preset, event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    ticketDatePreset = preset || "all";
    if (ticketDatePreset !== "custom") {
        ticketDateStart = "";
        ticketDateEnd = "";
        setDateWarning("");
    }
    syncTicketDateUI();
    renderTicketsFullTable();
}

function onTicketCustomDateChange(field, val) {
    let start = ticketDateStart;
    let end = ticketDateEnd;

    if (field === "start") start = val || "";
    if (field === "end") end = val || "";

    if (start && end && end < start) {
        if (field === "start") end = start;
        else start = end;
    }

    let warning = "";
    if (start && end) {
        const maxEndFromStart = addMonthsIso(start, 3);
        if (end > maxEndFromStart) {
            if (field === "end") {
                end = maxEndFromStart;
            } else {
                start = addMonthsIso(end, -3);
            }
            warning = "O intervalo máximo permitido é de até 3 meses.";
        }
    }

    ticketDateStart = start;
    ticketDateEnd = end;
    ticketDatePreset = (ticketDateStart || ticketDateEnd) ? "custom" : "all";
    setDateWarning(warning);
    syncTicketDateUI();
    renderTicketsFullTable();
}

function syncRequesterGroupsDropdown(list) {
    const listEl = document.getElementById("requesterGroupsCheckboxList");
    const btnEl = document.getElementById("requesterGroupsFilterBtn");
    const availableGroups = getAvailableRequesterGroups(list);

    selectedRequesterGroups = selectedRequesterGroups.filter(g => availableGroups.includes(g));

    if (listEl) {
        if (availableGroups.length === 0) {
            listEl.innerHTML = `<div style="font-size: 0.82rem; opacity: 0.75; padding: 2px 4px;">Nenhum grupo encontrado</div>`;
        } else {
            listEl.innerHTML = availableGroups.map((grp, idx) => {
                const checked = selectedRequesterGroups.includes(grp) ? "checked" : "";
                const inputId = `reqGroupChk_${idx}`;
                return `
                    <div class="form-check mb-1">
                        <input
                            class="form-check-input"
                            type="checkbox"
                            id="${inputId}"
                            value="${escHtml(grp)}"
                            ${checked}
                            onchange="onRequesterGroupCheckboxChange(this.value, this.checked)"
                        >
                        <label class="form-check-label" for="${inputId}" style="font-size: 0.85rem; cursor: pointer;">
                            ${escHtml(grp)}
                        </label>
                    </div>
                `;
            }).join("");
        }
    }

    if (btnEl) {
        let label = "Grupos Requerentes (Todos)";
        if (selectedRequesterGroups.length === 1) {
            label = `Grupo: ${selectedRequesterGroups[0]}`;
        } else if (selectedRequesterGroups.length > 1) {
            label = `Grupos (${selectedRequesterGroups.length} selecionados)`;
        }
        btnEl.innerHTML = `
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escHtml(label)}</span>
            <i class="fas fa-chevron-down ms-2" style="font-size: 0.72rem;"></i>
        `;
    }
}

function syncTicketRequesterSelect(list) {
    const selectEl = document.getElementById("ticketRequesterFilterSelect");
    if (!selectEl) return;

    const baseByGroup = selectedRequesterGroups.length > 0
        ? (Array.isArray(list) ? list : []).filter(t => {
            const ticketGroups = splitMultiValues(t.requester_group);
            return ticketGroups.some(g => selectedRequesterGroups.includes(g));
        })
        : (Array.isArray(list) ? list : []);

    const peopleSet = new Set();
    baseByGroup.forEach(t => {
        splitMultiValues(t.requester_name).forEach(p => {
            if (p && p !== "Não informado") peopleSet.add(p);
        });
    });

    const peopleList = Array.from(peopleSet).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));

    if (selectedTicketRequester && !peopleList.includes(selectedTicketRequester)) {
        selectedTicketRequester = "";
    }

    selectEl.innerHTML = `<option value="">Todas as pessoas requerentes</option>` +
        peopleList.map(person => {
            const sel = person === selectedTicketRequester ? "selected" : "";
            return `<option value="${escHtml(person)}" ${sel}>${escHtml(person)}</option>`;
        }).join("");
}

function getAvailableTicketStatuses(list) {
    const statusSet = new Set();
    (Array.isArray(list) ? list : []).forEach(t => {
        const st = String(t.table_status_text ?? "").trim();
        if (st) statusSet.add(st);
    });
    return Array.from(statusSet).sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function syncTicketStatusDropdown(list) {
    const listEl = document.getElementById("ticketStatusCheckboxList");
    const btnEl = document.getElementById("ticketStatusFilterBtn");
    const availableStatuses = getAvailableTicketStatuses(list);

    selectedTicketStatuses = selectedTicketStatuses.filter(st => availableStatuses.includes(st));

    if (listEl) {
        if (availableStatuses.length === 0) {
            listEl.innerHTML = `<div style="font-size: 0.82rem; opacity: 0.75; padding: 2px 4px;">Nenhum status encontrado</div>`;
        } else {
            listEl.innerHTML = availableStatuses.map((st, idx) => {
                const checked = selectedTicketStatuses.includes(st) ? "checked" : "";
                const inputId = `ticketStatusChk_${idx}`;
                return `
                    <div class="form-check mb-1">
                        <input
                            class="form-check-input"
                            type="checkbox"
                            id="${inputId}"
                            value="${escHtml(st)}"
                            ${checked}
                            onchange="onTicketStatusCheckboxChange(this.value, this.checked)"
                        >
                        <label class="form-check-label" for="${inputId}" style="font-size: 0.85rem; cursor: pointer;">
                            ${escHtml(st)}
                        </label>
                    </div>
                `;
            }).join("");
        }
    }

    if (btnEl) {
        let label = "Status (Todos)";
        if (selectedTicketStatuses.length === 1) {
            label = `Status: ${selectedTicketStatuses[0]}`;
        } else if (selectedTicketStatuses.length > 1) {
            label = `Status (${selectedTicketStatuses.length} selecionados)`;
        }
        btnEl.innerHTML = `
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escHtml(label)}</span>
            <i class="fas fa-chevron-down ms-2" style="font-size: 0.72rem;"></i>
        `;
    }
}

function onRequesterGroupCheckboxChange(groupName, isChecked) {
    if (isChecked) {
        if (!selectedRequesterGroups.includes(groupName)) {
            selectedRequesterGroups.push(groupName);
        }
    } else {
        selectedRequesterGroups = selectedRequesterGroups.filter(g => g !== groupName);
    }

    syncRequesterGroupsDropdown(ticketsListCache);
    syncTicketRequesterSelect(ticketsListCache);
    renderTicketsFullTable();
}

function setAllRequesterGroups(selectAll, event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    selectedRequesterGroups = selectAll ? getAvailableRequesterGroups(ticketsListCache) : [];
    syncRequesterGroupsDropdown(ticketsListCache);
    syncTicketRequesterSelect(ticketsListCache);
    renderTicketsFullTable();
}

function onTicketRequesterChange(val) {
    selectedTicketRequester = val || "";
    renderTicketsFullTable();
}

function onTicketStatusCheckboxChange(statusName, isChecked) {
    if (isChecked) {
        if (!selectedTicketStatuses.includes(statusName)) {
            selectedTicketStatuses.push(statusName);
        }
    } else {
        selectedTicketStatuses = selectedTicketStatuses.filter(st => st !== statusName);
    }

    syncTicketStatusDropdown(ticketsListCache);
    renderTicketsFullTable();
}

function setAllTicketStatuses(selectAll, event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    selectedTicketStatuses = selectAll ? getAvailableTicketStatuses(ticketsListCache) : [];
    syncTicketStatusDropdown(ticketsListCache);
    renderTicketsFullTable();
}

function onTicketTitleSearch(val) {
    ticketTitleSearchTerm = val || "";
    renderTicketsFullTable();
}

function toggleTicketIdSort() {
    if (ticketSortField === "id") {
        ticketSortOrder = ticketSortOrder === "desc" ? "asc" : "desc";
    } else {
        ticketSortField = "id";
        ticketSortOrder = "desc";
    }
    renderTicketsFullTable();
}

function toggleTicketTitleSort() {
    if (ticketSortField === "title") {
        ticketSortOrder = ticketSortOrder === "asc" ? "desc" : "asc";
    } else {
        ticketSortField = "title";
        ticketSortOrder = "asc";
    }
    renderTicketsFullTable();
}

function getCustomChartConfig() {
    const dimEl = document.getElementById("customChartDimension");
    const typeEl = document.getElementById("customChartType");
    const paletteEl = document.getElementById("customChartPalette");
    const limitEl = document.getElementById("customChartLimit");
    const recentEl = document.getElementById("customChartRecent");
    const legendEl = document.getElementById("customChartShowLegend");

    return {
        recent: recentEl ? Number(recentEl.value) : 0,
        dimension: dimEl ? dimEl.value : "status",
        chartType: typeEl ? typeEl.value : "bar",
        palette: paletteEl ? paletteEl.value : "glpi",
        limit: limitEl ? Number(limitEl.value) : 8,
        showLegend: legendEl ? Boolean(legendEl.checked) : true
    };
}

function onCustomChartConfigChange() {
    // "Chamados considerados" limita tabela e gráfico, então re-renderiza os dois
    renderTicketsFullTable();
}

function resetCustomChartConfig() {
    const dimEl = document.getElementById("customChartDimension");
    const typeEl = document.getElementById("customChartType");
    const paletteEl = document.getElementById("customChartPalette");
    const limitEl = document.getElementById("customChartLimit");
    const legendEl = document.getElementById("customChartShowLegend");

    if (dimEl) dimEl.value = "status";
    if (typeEl) typeEl.value = "bar";
    if (paletteEl) paletteEl.value = "glpi";
    if (limitEl) limitEl.value = "8";
    const recentEl = document.getElementById("customChartRecent");
    if (recentEl) recentEl.value = "0";
    if (legendEl) legendEl.checked = true;

    renderTicketsFullTable();
}

/** Rótulo(s) de um chamado para a dimensão do gráfico personalizado */
function customChartKeys(t, dimension) {
    if (dimension === "status") {
        return [String(t.table_status_text ?? "").trim() || "Sem status"];
    }
    if (dimension === "requester_group") {
        const groups = splitMultiValues(t.requester_group);
        return groups.length > 0 ? groups : ["Sem grupo"];
    }
    if (dimension === "requester_name") {
        const people = splitMultiValues(t.requester_name);
        return people.length > 0 ? people : ["Não informado"];
    }
    if (dimension === "category") {
        return [String(t.category ?? "").trim() || "Sem categoria"];
    }
    if (dimension === "date") {
        const parsed = parseTicketRowDate(t.date);
        return [parsed ? toIsoDateOnly(parsed) : (String(t.date ?? "").trim() || "Sem data")];
    }
    return [];
}

function buildCustomChartSeries(tickets, dimension, limit) {
    const list = Array.isArray(tickets) ? tickets : [];
    const counts = new Map();

    list.forEach(t => {
        customChartKeys(t, dimension).forEach(k => counts.set(k, (counts.get(k) || 0) + 1));
    });

    let entries = Array.from(counts.entries());

    if (dimension === "date") {
        entries.sort((a, b) => a[0].localeCompare(b[0]));
    } else {
        entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR", { sensitivity: "base" }));
    }

    // Top N: exibe exatamente N itens (os de maior volume)
    if (limit > 0 && entries.length > limit) {
        entries = entries.slice(0, limit);
    }

    // Chamados representados pelos itens exibidos
    const shownKeys = new Set(entries.map(([k]) => k));
    const shownTickets = list.filter(t => customChartKeys(t, dimension).some(k => shownKeys.has(k))).length;

    return {
        labels: entries.map(([k]) => k),
        values: entries.map(([, v]) => v),
        shownTickets
    };
}

/** "Chamados considerados": mantém só os N mais recentes (por data, depois ID); 0 = todos */
function applyRecentTicketsLimit(list) {
    const recent = getCustomChartConfig().recent;
    if (!(recent > 0) || list.length <= recent) return list;
    return [...list].sort((a, b) => {
        const da = parseTicketRowDate(a.date);
        const db = parseTicketRowDate(b.date);
        const diff = (db ? db.getTime() : 0) - (da ? da.getTime() : 0);
        return diff !== 0 ? diff : Number(b.id || 0) - Number(a.id || 0);
    }).slice(0, recent);
}

function renderTicketsCustomChart(tickets, totalAvailable) {
    const list = Array.isArray(tickets) ? tickets : [];
    if (typeof totalAvailable === "number") {
        lastTotalForChart = totalAvailable;
    } else if (list !== lastFilteredTicketsForChart) {
        lastTotalForChart = list.length;
    }
    lastFilteredTicketsForChart = list;

    const countBadge = document.getElementById("customChartCountBadge");
    const subtitleEl = document.getElementById("customChartSubtitle");
    const canvasEl = document.getElementById("ticketsCustomChart");

    const totalFiltered = Math.max(lastTotalForChart, lastFilteredTicketsForChart.length);

    const cfg = getCustomChartConfig();
    const dimLabel = CUSTOM_CHART_DIMENSION_LABELS[cfg.dimension] || "Item";

    if (subtitleEl) {
        subtitleEl.textContent = `Agrupado por ${dimLabel} · Atualizado com os filtros ativos`;
    }

    const series = buildCustomChartSeries(lastFilteredTicketsForChart, cfg.dimension, cfg.limit);

    // Badge: chamados representados no gráfico (recentes + Top N) de total filtrado
    if (countBadge) {
        const label = totalFiltered === 1 ? "chamado" : "chamados";
        countBadge.textContent = series.shownTickets < totalFiltered
            ? `${series.shownTickets} de ${totalFiltered} ${label}`
            : `${totalFiltered} ${label}`;
    }

    if (typeof Chart === "undefined" || !ensureCanvasReady(canvasEl)) {
        return;
    }

    const hasData = series.values.some(v => v > 0);
    const labels = hasData ? series.labels : ["Sem dados"];
    const values = hasData ? series.values : [0];

    const baseColors = CUSTOM_CHART_PALETTES[cfg.palette] || CUSTOM_CHART_PALETTES.glpi;
    const itemColors = labels.map((_, idx) => baseColors[idx % baseColors.length]);

    const isHorizontal = cfg.chartType === "horizontalBar";
    const resolvedType = isHorizontal ? "bar" : cfg.chartType;
    const isCircular = resolvedType === "pie" || resolvedType === "doughnut";
    const isLight = document.body.classList.contains("light-theme");
    const tickColor = isLight ? "#334155" : "#cbd5e1";
    const gridColor = isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.08)";

    if (ticketsCustomChartInstance) {
        ticketsCustomChartInstance.destroy();
        ticketsCustomChartInstance = null;
    }

    const datasetConfig = {
        label: `Chamados (${dimLabel})`,
        data: values,
        backgroundColor: isCircular
            ? itemColors
            : (resolvedType === "line" ? "rgba(59, 130, 246, 0.18)" : itemColors),
        borderColor: resolvedType === "line" ? baseColors[0] : itemColors,
        borderWidth: resolvedType === "line" ? 2.5 : 1,
        fill: resolvedType === "line",
        tension: 0.35
    };

    const optionsConfig = {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        indexAxis: isHorizontal ? "y" : "x",
        plugins: {
            legend: {
                display: cfg.showLegend,
                labels: {
                    color: tickColor
                }
            }
        }
    };

    if (!isCircular) {
        optionsConfig.scales = {
            x: {
                beginAtZero: !isHorizontal,
                ticks: { color: tickColor, precision: isHorizontal ? 0 : undefined },
                grid: { color: gridColor }
            },
            y: {
                beginAtZero: true,
                ticks: { color: tickColor, precision: !isHorizontal ? 0 : undefined },
                grid: { color: gridColor }
            }
        };
    }

    ticketsCustomChartInstance = new Chart(canvasEl.getContext("2d"), {
        type: resolvedType,
        data: {
            labels,
            datasets: [datasetConfig]
        },
        options: optionsConfig
    });
}

function getActiveFiltersSummaryText() {
    const parts = [];

    if (selectedRequesterGroups.length > 0) {
        parts.push(`Grupos: ${selectedRequesterGroups.join(", ")}`);
    }
    if (selectedTicketRequester) {
        parts.push(`Pessoa Requerente: ${selectedTicketRequester}`);
    }
    if (String(ticketTitleSearchTerm || "").trim()) {
        parts.push(`Busca por título: "${String(ticketTitleSearchTerm).trim()}"`);
    }
    if (selectedTicketStatuses.length > 0) {
        parts.push(`Status: ${selectedTicketStatuses.join(", ")}`);
    }

    const bounds = getEffectiveDateBounds();
    if (bounds.start || bounds.end) {
        const fmt = iso => {
            if (!iso || iso.split("-").length !== 3) return "";
            const [y, m, d] = iso.split("-");
            return `${d}/${m}/${y}`;
        };
        const s = fmt(bounds.start);
        const e = fmt(bounds.end);
        if (s && e) parts.push(`Período: ${s} a ${e}`);
        else if (s) parts.push(`A partir de: ${s}`);
        else if (e) parts.push(`Até: ${e}`);
    }

    return parts.length > 0 ? parts.join(" | ") : "Nenhum filtro específico (Todos os chamados da hierarquia)";
}

function exportTicketsAndChartToPdf() {
    const tickets = Array.isArray(lastFilteredTicketsForChart) ? lastFilteredTicketsForChart : [];
    const hierarchyText = document.getElementById("hierarchy-summary")?.textContent?.trim() || "Grupo Requerente";
    const generatedAt = formatDateTimeBr(new Date());
    const filtersSummary = getActiveFiltersSummaryText();

    const cfg = getCustomChartConfig();
    const dimLabel = CUSTOM_CHART_DIMENSION_LABELS[cfg.dimension] || "Status";

    let chartImageHtml = "";
    const canvasEl = document.getElementById("ticketsCustomChart");
    if (canvasEl && tickets.length > 0) {
        try {
            const chartDataUrl = canvasEl.toDataURL("image/png", 1.0);
            chartImageHtml = `
                <div class="section-box">
                    <div class="section-title">Gráfico Personalizado — Agrupado por ${escHtml(dimLabel)}</div>
                    <div class="chart-wrapper">
                        <img src="${chartDataUrl}" alt="Gráfico Personalizado dos Chamados" />
                    </div>
                </div>
            `;
        } catch (e) {
            console.warn("Não foi possível capturar a imagem do gráfico:", e);
        }
    }

    const rowsHtml = tickets.length === 0
        ? `<tr><td colspan="7" style="text-align: center; padding: 16px;">Nenhum chamado encontrado para os filtros aplicados.</td></tr>`
        : tickets.map(t => `
            <tr>
                <td><strong>${escHtml(t.ticket)}</strong></td>
                <td>${escHtml(t.title)}</td>
                <td>${escHtml(t.requester_name)}</td>
                <td>${escHtml(t.requester_group || "-")}</td>
                <td>${escHtml(t.category)}</td>
                <td>${escHtml(t.table_status_text)}</td>
                <td style="white-space: nowrap;">${escHtml(t.date)}</td>
            </tr>
        `).join("");

    const printWindow = window.open("", "_blank", "width=1100,height=800");
    if (!printWindow) {
        alert("Permita pop-ups no navegador para gerar o PDF.");
        return;
    }

    const htmlContent = `
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
            <meta charset="UTF-8">
            <title>Relatório de Chamados do Grupo - ${escHtml(generatedAt)}</title>
            <style>
                @page {
                    size: A4 landscape;
                    margin: 12mm;
                }
                * {
                    box-sizing: border-box;
                }
                body {
                    font-family: 'Segoe UI', Arial, sans-serif;
                    color: #0f172a;
                    background: #ffffff;
                    margin: 0;
                    padding: 0;
                    font-size: 11px;
                    line-height: 1.4;
                }
                .header {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    border-bottom: 2px solid #1e293b;
                    padding-bottom: 10px;
                    margin-bottom: 14px;
                }
                .header h1 {
                    font-size: 18px;
                    margin: 0 0 4px 0;
                    color: #0f172a;
                }
                .meta {
                    font-size: 10.5px;
                    color: #475569;
                }
                .badge-total {
                    background: #1d4ed8;
                    color: #ffffff;
                    font-weight: 700;
                    padding: 6px 12px;
                    border-radius: 6px;
                    font-size: 12px;
                    white-space: nowrap;
                }
                .filters-bar {
                    background: #f8fafc;
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                    padding: 8px 12px;
                    margin-bottom: 14px;
                    font-size: 10.5px;
                    color: #334155;
                }
                .section-box {
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                    padding: 10px 12px;
                    margin-bottom: 16px;
                    page-break-inside: avoid;
                }
                .section-title {
                    font-size: 12px;
                    font-weight: 700;
                    color: #1e293b;
                    margin-bottom: 8px;
                }
                .chart-wrapper {
                    background: #0f172a;
                    border-radius: 6px;
                    padding: 10px;
                    text-align: center;
                }
                .chart-wrapper img {
                    max-width: 100%;
                    max-height: 230px;
                    object-fit: contain;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 10px;
                }
                thead {
                    display: table-header-group;
                }
                tr {
                    page-break-inside: avoid;
                }
                th {
                    background: #1e293b;
                    color: #ffffff;
                    text-align: left;
                    padding: 7px 8px;
                    font-weight: 600;
                    text-transform: uppercase;
                    font-size: 9px;
                    letter-spacing: 0.03em;
                }
                td {
                    padding: 6px 8px;
                    border-bottom: 1px solid #e2e8f0;
                    vertical-align: top;
                }
                tbody tr:nth-child(even) {
                    background: #f8fafc;
                }
            </style>
        </head>
        <body>
            <div class="header">
                <div>
                    <h1>Relatório de Chamados do Grupo</h1>
                    <div class="meta"><strong>Hierarquia:</strong> ${escHtml(hierarchyText)}</div>
                    <div class="meta"><strong>Emitido em:</strong> ${escHtml(generatedAt)}</div>
                </div>
                <div class="badge-total">${tickets.length} ${tickets.length === 1 ? "chamado" : "chamados"}</div>
            </div>

            <div class="filters-bar">
                <strong>Filtros aplicados:</strong> ${escHtml(filtersSummary)}
            </div>

            ${chartImageHtml}

            <div class="section-title">Lista de Chamados (${tickets.length})</div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 65px;">ID</th>
                        <th>Título</th>
                        <th style="width: 150px;">Pessoa Requerente</th>
                        <th style="width: 130px;">Grupo Requerente</th>
                        <th style="width: 180px;">Categoria</th>
                        <th style="width: 125px;">Status</th>
                        <th style="width: 115px;">Data</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>

            <script>
                window.onload = function () {
                    setTimeout(function () {
                        window.focus();
                        window.print();
                    }, 250);
                };
            <\/script>
        </body>
        </html>
    `;

    printWindow.document.open();
    printWindow.document.write(htmlContent);
    printWindow.document.close();
}

function renderTicketsFullTable() {
    syncMasterFilterButtonLabel();

    const fullBody = document.getElementById("tickets-full-body");
    const idSortIcon = document.getElementById("idSortIcon");
    const titleSortIcon = document.getElementById("titleSortIcon");

    if (idSortIcon) {
        idSortIcon.className = ticketSortField === "id"
            ? (ticketSortOrder === "desc" ? "fas fa-sort-down ms-1" : "fas fa-sort-up ms-1")
            : "fas fa-sort ms-1";
    }

    if (titleSortIcon) {
        titleSortIcon.className = ticketSortField === "title"
            ? (ticketSortOrder === "asc" ? "fas fa-sort-alpha-down ms-1" : "fas fa-sort-alpha-up ms-1")
            : "fas fa-sort ms-1";
    }

    if (!Array.isArray(ticketsListCache) || ticketsListCache.length === 0) {
        if (fullBody) {
            fullBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 24px;">Nenhum chamado encontrado para o grupo.</td></tr>`;
        }
        renderTicketsCustomChart([]);
        return;
    }

    const query = normalizeSearchText(ticketTitleSearchTerm);
    const dateBounds = getEffectiveDateBounds();

    const filtered = ticketsListCache.filter(t => {
        if (selectedRequesterGroups.length > 0) {
            const ticketGroups = splitMultiValues(t.requester_group);
            const matchesGroup = ticketGroups.some(g => selectedRequesterGroups.includes(g));
            if (!matchesGroup) return false;
        }

        if (selectedTicketRequester) {
            const ticketRequesters = splitMultiValues(t.requester_name);
            if (!ticketRequesters.includes(selectedTicketRequester)) return false;
        }

        if (selectedTicketStatuses.length > 0) {
            const ticketStatus = String(t.table_status_text ?? "").trim();
            if (!selectedTicketStatuses.includes(ticketStatus)) return false;
        }

        if (dateBounds.start || dateBounds.end) {
            const parsedDate = parseTicketRowDate(t.date);
            if (!parsedDate) return false;
            const rowIso = toIsoDateOnly(parsedDate);
            if (dateBounds.start && rowIso < dateBounds.start) return false;
            if (dateBounds.end && rowIso > dateBounds.end) return false;
        }

        if (query) {
            const titleMatch = normalizeSearchText(t.title).includes(query);
            if (!titleMatch) return false;
        }

        return true;
    });

    if (filtered.length === 0) {
        if (fullBody) {
            fullBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 24px;">Nenhum chamado encontrado com os filtros selecionados.</td></tr>`;
        }
        renderTicketsCustomChart([]);
        return;
    }

    // Limita aos N chamados mais recentes (seletor "Chamados considerados")
    const limited = applyRecentTicketsLimit(filtered);

    const sorted = [...limited].sort((a, b) => {
        if (ticketSortField === "title") {
            const titleA = String(a.title ?? "").trim();
            const titleB = String(b.title ?? "").trim();
            const cmp = titleA.localeCompare(titleB, "pt-BR", { sensitivity: "base" });
            return ticketSortOrder === "asc" ? cmp : -cmp;
        }

        const idA = Number(a.id) || parseInt(String(a.ticket || "").replace(/\D/g, ""), 10) || 0;
        const idB = Number(b.id) || parseInt(String(b.ticket || "").replace(/\D/g, ""), 10) || 0;
        return ticketSortOrder === "desc" ? (idB - idA) : (idA - idB);
    });

    if (fullBody) {
        fullBody.innerHTML = sorted.map(t => `
            <tr>
                <td>${escHtml(t.ticket)}</td>
                <td>${escHtml(t.title)}</td>
                <td>${escHtml(t.requester_name)}</td>
                <td>${escHtml(t.requester_group || "-")}</td>
                <td>${escHtml(t.category)}</td>
                <td>${escHtml(t.table_status_text)}</td>
                <td>${escHtml(t.date)}</td>
            </tr>
        `).join("");
    }

    renderTicketsCustomChart(sorted, filtered.length);
}

function buildQuery(action) {
    const params = new URLSearchParams({
        action,
        _: Date.now()
    });
    if (selectedGroupId) {
        params.set("group_id", selectedGroupId);
    }
    return `${DASHGLPI_ROOT}/ajax/dashboard.php?${params.toString()}`;
}

function ensureCanvasReady(canvasEl) {
    if (!canvasEl) return false;
    const container = canvasEl.parentElement;
    if (container && container.clientHeight === 0) {
        container.style.minHeight = "260px";
        container.style.height = "260px";
        container.style.position = "relative";
    }
    return true;
}

/** Atualiza o gráfico existente em vez de destruir/recriar a cada ciclo */
function upsertChart(instance, canvasEl, config) {
    if (instance && instance.config.type === config.type) {
        instance.data = config.data;
        instance.options = config.options;
        instance.update("none");
        return instance;
    }
    if (instance) instance.destroy();
    return new Chart(canvasEl.getContext("2d"), config);
}

function renderCharts(charts) {
    if (typeof Chart === "undefined") {
        console.error("Chart.js não carregado.");
        return;
    }

    const trend = Array.isArray(charts.trend_line) ? charts.trend_line : [];
    const cats = Array.isArray(charts.cat_bar) ? charts.cat_bar : [];
    const opened = Array.isArray(charts.monthly_opened) ? charts.monthly_opened : [];
    const solved = Array.isArray(charts.monthly_solved) ? charts.monthly_solved : [];

    const isLight = document.body.classList.contains("light-theme");
    const tickColor = isLight ? "#334155" : "#cbd5e1";
    const gridColor = isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(255, 255, 255, 0.08)";

    const chartBaseOptions = {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
            legend: {
                labels: {
                    color: tickColor
                }
            }
        },
        scales: {
            x: {
                ticks: { color: tickColor },
                grid: { color: gridColor }
            },
            y: {
                beginAtZero: true,
                ticks: { color: tickColor },
                grid: { color: gridColor }
            }
        }
    };

    const lineCanvas = document.getElementById("lineChart");
    if (ensureCanvasReady(lineCanvas)) {
        const lineLabels = trend.length > 0 ? trend.map(i => i.dia) : ["Sem dados"];
        const lineValues = trend.length > 0 ? trend.map(i => Number(i.total) || 0) : [0];

        lineChartInstance = upsertChart(lineChartInstance, lineCanvas, {
            type: "line",
            data: {
                labels: lineLabels,
                datasets: [{
                    label: "Chamados Criados",
                    data: lineValues,
                    borderColor: "#3b82f6",
                    backgroundColor: "rgba(59, 130, 246, 0.15)",
                    fill: true,
                    tension: 0.35
                }]
            },
            options: chartBaseOptions
        });
    }

    const barCanvas = document.getElementById("barChart");
    if (ensureCanvasReady(barCanvas)) {
        const barLabels = cats.length > 0 ? cats.map(i => i.nome) : ["Sem dados"];
        const barValues = cats.length > 0 ? cats.map(i => Number(i.total) || 0) : [0];

        barChartInstance = upsertChart(barChartInstance, barCanvas, {
            type: "bar",
            data: {
                labels: barLabels,
                datasets: [{
                    label: "Quantidade",
                    data: barValues,
                    backgroundColor: "#22c55e"
                }]
            },
            options: chartBaseOptions
        });
    }

    const monthlyCanvas = document.getElementById("monthlyChart");
    if (ensureCanvasReady(monthlyCanvas)) {
        const months = Array.from(new Set([...opened.map(m => m.mes_ano), ...solved.map(m => m.mes_ano)])).sort();
        const openedMap = Object.fromEntries(opened.map(m => [m.mes_ano, Number(m.total) || 0]));
        const solvedMap = Object.fromEntries(solved.map(m => [m.mes_ano, Number(m.total) || 0]));
        const monthLabels = months.length > 0 ? months : ["Sem dados"];

        monthlyChartInstance = upsertChart(monthlyChartInstance, monthlyCanvas, {
            type: "bar",
            data: {
                labels: monthLabels,
                datasets: [
                    { label: "Abertos", data: months.length > 0 ? months.map(m => openedMap[m] || 0) : [0], backgroundColor: "#3b82f6" },
                    { label: "Solucionados", data: months.length > 0 ? months.map(m => solvedMap[m] || 0) : [0], backgroundColor: "#22c55e" }
                ]
            },
            options: chartBaseOptions
        });
    }
}

function renderOpenedByUser(list) {
    const tbody = document.getElementById("opened-by-user-body");
    if (!tbody) return;

    if (!list || list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 20px;">Nenhum chamado encontrado com grupo requerente nesta hierarquia.</td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(item => `
        <tr>
            <td><strong>${escHtml(item.pessoa)}</strong></td>
            <td>${escHtml(item.grupos_requerentes || "-")}</td>
            <td style="text-align: right;"><span class="badge bg-primary">${item.total}</span></td>
        </tr>
    `).join("");
}

function carregarDadosDashboard(forceRefresh = false) {
    if (!forceRefresh && (isRefreshing || document.hidden || isAnyFilterMenuOpen())) return;
    isRefreshing = true;
    const seq = ++dashboardReqSeq;

    fetch(buildQuery("dashboard_data"), { cache: "no-store" })
        .then(async res => {
            const text = await res.text();
            try {
                return JSON.parse(text);
            } catch (e) {
                console.error("Resposta não-JSON em dashboard_data:", text);
                throw new Error("Resposta inválida em dashboard_data");
            }
        })
        .then(data => {
            if (seq !== dashboardReqSeq) return; // resposta antiga
            if (!data || data.error) {
                console.error("Retorno inválido em dashboard_data:", data);
                return;
            }

            updateClockLabel(new Date());

            const groups = data.hierarchy?.groups || [];
            hierarchyGroupsCache = groups;
            const userHierarchy = data.hierarchy?.user_hierarchy || [];
            const activeNames = data.hierarchy?.active_names || [];
            const summaryEl = document.getElementById("hierarchy-summary");

            if (summaryEl) {
                if (userHierarchy.length > 0) {
                    summaryEl.textContent = userHierarchy.join(" | ");
                } else if (activeNames.length > 0) {
                    summaryEl.textContent = activeNames.join(" | ");
                } else {
                    summaryEl.textContent = "Sem grupo atribuído";
                }
            }

            const selectEl = document.getElementById("groupFilterSelect");
            if (selectEl) {
                const currentVal = selectedGroupId;
                selectEl.innerHTML = `<option value="">Toda a hierarquia do grupo (${groups.length})</option>` +
                    groups.map(g => {
                        const label = g.completename || g.name;
                        return `<option value="${g.id}" ${String(g.id) === String(currentVal) ? "selected" : ""}>${escHtml(label)}</option>`;
                    }).join("");
            }

            const top = data.cards_top || {};
            const bot = data.cards_bottom || {};

            const setText = (id, value) => {
                const el = document.getElementById(id);
                if (el) {
                    el.textContent = value;
                }
            };

            setText("top-total", top.total ?? 0);
            setText("top-abertos", top.abertos ?? 0);
            setText("top-andamento", top.andamento ?? 0);
            setText("top-pendentes", top.pendentes ?? 0);

            setText("bot-resolvidos", bot.resolvidos ?? 0);
            setText("bot-fechados", bot.fechados ?? 0);
            setText("top-taxa", `${bot.taxa ?? 0}%`);

            renderCharts(data.charts || {});
            renderOpenedByUser((data.charts && data.charts.opened_by_user) || []);
        })
        .catch(err => console.error("Erro ao carregar dados do dashboard:", err))
        .finally(() => {
            if (seq !== dashboardReqSeq) return;
            updateClockLabel(new Date());
            isRefreshing = false;
        });

    carregarChamados();

    if (document.getElementById("rankingSection")?.classList.contains("active")) {
        carregarRanking();
    }
}

function carregarRanking() {
    const seq = ++rankingReqSeq;
    fetch(buildQuery("get_ranking"), { cache: "no-store" })
        .then(res => res.json())
        .then(list => {
            if (seq !== rankingReqSeq) return; // resposta antiga
            const container = document.getElementById("leaderboard-container");
            const topNameEl = document.getElementById("top-tech-name");
            if (!container) return;

            if (!Array.isArray(list) || list.length === 0) {
                container.innerHTML = `<div class="text-center p-4">Nenhum registro de abertura encontrado para este grupo.</div>`;
                if (topNameEl) topNameEl.textContent = "--";
                return;
            }

            if (topNameEl) {
                topNameEl.textContent = list[0].name;
            }

            const maxTickets = Math.max(...list.map(i => i.tickets || 0), 1);

            container.innerHTML = list.map((item, idx) => {
                const count = Number(item.tickets || 0);
                const pct = Math.round((count / maxTickets) * 100);
                const labelChamados = count === 1 ? "Chamado aberto" : "Chamados abertos";
                const crownHtml = idx === 0 ? `<i class="fas fa-crown me-2" style="color: #f59e0b;"></i>` : "";

                return `
                    <div class="mb-3 p-3" style="border: 1px solid ${idx === 0 ? "rgba(245, 158, 11, 0.55)" : "rgba(255,255,255,0.08)"}; border-radius: 12px;">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <div class="d-flex align-items-center gap-3">
                                ${crownHtml}
                                <span class="badge rounded-circle d-inline-flex align-items-center justify-content-center" style="width: 38px; height: 38px; background-color: ${item.color || "#3b82f6"}; font-size: 0.9rem;">
                                    ${escHtml(item.avatar || "U")}
                                </span>
                                <div>
                                    <div><strong>${escHtml(item.name)}</strong></div>
                                    <div style="font-size: 0.85rem; opacity: 0.85;">
                                        <i class="fas fa-folder-open me-1" style="color: #22c55e;"></i>
                                        ${count} ${labelChamados}
                                    </div>
                                    <div style="font-size: 0.78rem; opacity: 0.7;">
                                        Grupo Requerente: ${escHtml(item.grupos_requerentes || "-")}
                                    </div>
                                </div>
                            </div>
                            <span class="badge bg-primary" style="font-size: 0.85rem; padding: 6px 10px;">${count} pts</span>
                        </div>
                        <div class="progress" style="height: 6px;">
                            <div class="progress-bar" style="width: ${pct}%; background-color: ${item.color || "#3b82f6"};"></div>
                        </div>
                    </div>
                `;
            }).join("");
        })
        .catch(err => console.error("Erro ao carregar ranking de abertura:", err));
}

function carregarChamados() {
    const seq = ++ticketsReqSeq;
    fetch(buildQuery("tickets_list"), { cache: "no-store" })
        .then(async res => {
            const text = await res.text();
            try {
                return JSON.parse(text);
            } catch (e) {
                console.error("Resposta não-JSON em tickets_list:", text);
                throw new Error("Resposta inválida do servidor em tickets_list");
            }
        })
        .then(list => {
            if (seq !== ticketsReqSeq) return; // resposta antiga
            const recentBody = document.getElementById("recent-tickets-body");
            const fullBody = document.getElementById("tickets-full-body");

            if (!Array.isArray(list)) {
                console.error("Retorno inesperado em tickets_list:", list);
                ticketsListCache = [];
                syncRequesterGroupsDropdown([]);
                syncTicketRequesterSelect([]);
                syncTicketStatusDropdown([]);
                syncTicketDateUI();
                syncMasterFilterButtonLabel();
                if (fullBody) {
                    fullBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 24px;">Não foi possível carregar os chamados do grupo.</td></tr>`;
                }
                renderTicketsCustomChart([]);
                return;
            }

            ticketsListCache = list;

            // Alinha o filtro "Grupos Requerentes" ao grupo escolhido na Visão Geral
            if (pendingRequesterGroupSync) {
                pendingRequesterGroupSync = false;
                const available = getAvailableRequesterGroups(ticketsListCache);
                const scopeNames = getSelectedHierarchyGroupNames();
                selectedRequesterGroups = scopeNames.filter(n => available.includes(n));
            }

            syncRequesterGroupsDropdown(ticketsListCache);
            syncTicketRequesterSelect(ticketsListCache);
            syncTicketStatusDropdown(ticketsListCache);
            syncTicketDateUI();
            syncMasterFilterButtonLabel();

            if (recentBody) {
                const recent = list.slice(0, 10);
                recentBody.innerHTML = recent.length === 0
                    ? `<tr><td colspan="6" style="text-align: center; padding: 24px;">Nenhum chamado encontrado para o grupo.</td></tr>`
                    : recent.map(t => `
                        <tr>
                            <td>${escHtml(t.table_status_text)}</td>
                            <td><strong>${escHtml(t.ticket)}</strong> - ${escHtml(t.title)}</td>
                            <td>${escHtml(t.requester_name)}</td>
                            <td>${escHtml(t.requester_group || "-")}</td>
                            <td>${escHtml(t.category)}</td>
                            <td>${escHtml(t.date)}</td>
                        </tr>
                    `).join("");
            }

            renderTicketsFullTable();
        })
        .catch(err => {
            if (seq !== ticketsReqSeq) return;
            console.error("Erro ao carregar chamados do grupo:", err);
            const fullBody = document.getElementById("tickets-full-body");
            if (fullBody) {
                fullBody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 24px;">Erro ao buscar chamados do grupo.</td></tr>`;
            }
            renderTicketsCustomChart([]);
        });
}

document.addEventListener("DOMContentLoaded", function () {
    applySavedTheme();
    updateClockLabel(new Date());
    setInterval(() => updateClockLabel(new Date()), 1000);
    carregarDadosDashboard(true);
    setInterval(() => carregarDadosDashboard(false), 10000);
});