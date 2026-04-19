/* ═══════════════════════════════════════════════════════════
   TerraShop Manager v3.0 — Frontend (Optimizado para 70+ jugadores)
   ═══════════════════════════════════════════════════════════ */

const state = { shopData: null, appConfig: null, currentView: 'products', searchTerm: '', filterCatId: '', selectedItems: new Set() };
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

// ─── URL de Imágenes (Wiki de Terraria) ────────────────────
// Carga directa desde https://terraria.wiki.gg/images/Nombre_Item.png
// El cache HTTP del navegador guarda las imágenes automáticamente
function getItemImageUrl(itemName) {
    const encoded = itemName.replace(/ /g, '_');
    return `https://terraria.wiki.gg/images/${encodeURIComponent(encoded)}.png`;
}

// ─── API ───────────────────────────────────────────────────
// ─── API & MOCK PROXY (Sin Node.js) ──────────────────────
async function loadAppConfig() {
    const defaultConf = { tshockHost: '', tshockRestPort: 7878, tshockRestToken: '', savedUsername: '', savedPassword: '', autoLogin: false };
    try {
        const stored = localStorage.getItem('terraConfig');
        state.appConfig = stored ? { ...defaultConf, ...JSON.parse(stored) } : defaultConf;
    } catch { state.appConfig = defaultConf; }
}

async function saveAppConfig(d) {
    state.appConfig = { ...state.appConfig, ...d };
    localStorage.setItem('terraConfig', JSON.stringify(state.appConfig));
    return { success: true };
}

async function tshockRequest(endpoint, params = {}) {
    const { tshockHost, tshockRestPort, tshockRestToken } = state.appConfig || {};
    if (!tshockHost || !tshockRestPort) return { error: 'Servidor no configurado. Ve a Configuración.' };
    if (!tshockRestToken && endpoint !== '/v2/token/create') return { error: 'Token no configurado. Ve a Configuración y obtén un token.' };

    const urlParams = new URLSearchParams(params);
    if (tshockRestToken) urlParams.append('token', tshockRestToken);

    let proto = (tshockHost.startsWith('http://') || tshockHost.startsWith('https://')) ? '' : 
                (window.location.protocol === 'https:' ? 'https://' : 'http://');
    let finalHost = tshockHost;
    if (finalHost.startsWith('http')) proto = '';

    const requestUrl = `${proto}${finalHost}:${tshockRestPort}${endpoint}?${urlParams.toString()}`;

    try {
        const r = await fetch(requestUrl);
        const text = await r.text();
        try { return JSON.parse(text); }
        catch { return { error: `Respuesta inválida del servidor TShock.` }; }
    } catch(e) {
        return { error: `Error de conexión: ${e.message} (Verifica CORS o Mixed Content)` };
    }
}

async function api(url, opts = {}) {
    const method = opts.method || 'GET';
    let body = {};
    if (opts.body) {
        try { body = JSON.parse(opts.body); } catch(e){}
    }

    const rawUrlObj = new URL(url, window.location.origin);
    const path = rawUrlObj.pathname;
    const searchParams = new URLSearchParams(rawUrlObj.search);
    const getParamCount = () => { const parts = path.split('/'); return parts[parts.length - 1]; };

    // TerraShop
    if (path === '/api/config' && method === 'GET') {
        const data = await tshockRequest('/terrashop/config');
        return data.status === '200' ? data : { error: data.error || 'Error del servidor' };
    }
    if (path === '/api/items' && method === 'POST') {
        const params = { itemid: String(body.itemId), price: String(body.priceCopper || 0), catid: String(body.categoryId), qty: String(body.quantity || 1) };
        if (body.displayName) params.name = body.displayName;
        const data = await tshockRequest('/terrashop/additem', params);
        return data.status === '200' ? { success: true, message: data.message, id: data.id } : { success: false, error: data.error };
    }
    if (path.startsWith('/api/items/') && !path.endsWith('/toggle') && method === 'PUT') {
        const params = { id: getParamCount() };
        if (body.itemId !== undefined) params.itemid = String(body.itemId);
        if (body.priceCopper !== undefined) params.price = String(body.priceCopper);
        if (body.categoryId !== undefined) params.catid = String(body.categoryId);
        if (body.quantity !== undefined) params.qty = String(body.quantity);
        if (body.displayName !== undefined) params.name = body.displayName;
        if (body.enabled !== undefined) params.enabled = String(body.enabled);
        const data = await tshockRequest('/terrashop/edititem', params);
        return data.status === '200' ? { success: true } : { success: false, error: data.error };
    }
    if (path.startsWith('/api/items/') && method === 'DELETE') {
        const data = await tshockRequest('/terrashop/removeitem', { id: getParamCount() });
        return data.status === '200' ? { success: true, message: data.message } : { success: false, error: data.error };
    }
    if (path.endsWith('/toggle') && method === 'POST' && path.startsWith('/api/items/')) {
        const parts = path.split('/');
        const data = await tshockRequest('/terrashop/toggleitem', { id: parts[parts.length - 2] });
        return data.status === '200' ? { success: true, enabled: data.enabled } : { success: false, error: data.error };
    }
    if (path === '/api/items/bulk-delete' && method === 'POST') {
        const data = await tshockRequest('/terrashop/bulkdelete', { ids: body.ids?.join(',') });
        return data.status === '200' ? { success: true, deleted: data.deleted, message: data.message } : { success: false, error: data.error };
    }
    if (path === '/api/items/bulk-toggle' && method === 'POST') {
        const data = await tshockRequest('/terrashop/bulktoggle', { ids: body.ids?.join(','), enabled: String(body.enabled) });
        return data.status === '200' ? { success: true, count: data.count } : { success: false, error: data.error };
    }
    // Categories
    if (path === '/api/categories' && method === 'POST') {
        const data = await tshockRequest('/terrashop/addcat', { name: body.name });
        return data.status === '200' ? { success: true, id: data.id } : { success: false, error: data.error };
    }
    if (path.startsWith('/api/categories/') && method === 'PUT') {
        const data = await tshockRequest('/terrashop/editcat', { id: getParamCount(), name: body.name });
        return data.status === '200' ? { success: true } : { success: false, error: data.error };
    }
    if (path.startsWith('/api/categories/') && method === 'DELETE') {
        const params = { id: getParamCount() };
        if (body.force) params.force = 'true';
        const data = await tshockRequest('/terrashop/delcat', params);
        return data.status === '200' ? { success: true, itemsDeleted: data.itemsDeleted } : { success: false, error: data.error };
    }
    // Settings & Token
    if (path === '/api/settings' && method === 'PUT') {
        const params = {};
        if (body.shopName) params.name = body.shopName;
        if (body.itemsPerPage) params.itemsperpage = String(body.itemsPerPage);
        const data = await tshockRequest('/terrashop/settings', params);
        return data.status === '200' ? { success: true } : { success: false, error: data.error };
    }
    if (path === '/api/get-token' && method === 'POST') {
        const { tshockHost, tshockRestPort } = state.appConfig || {};
        const paramsStr = new URLSearchParams({ username: body.username, password: body.password }).toString();
        let proto = (tshockHost && (tshockHost.startsWith('http://') || tshockHost.startsWith('https://'))) ? '' : (window.location.protocol === 'https:' ? 'https://' : 'http://');
        let finalHost = tshockHost || '';
        if (finalHost.startsWith('http')) proto = '';
        try {
            const data = await fetch(`${proto}${finalHost}:${tshockRestPort}/v2/token/create?${paramsStr}`).then(r => r.json());
            if (data.status === '200' && data.token) return { success: true, token: data.token };
            return { success: false, error: data.error || 'Error de token' };
        } catch(e) { return { success: false, error: e.message }; }
    }
    if (path === '/api/status' && method === 'GET') {
        try {
            const data = await tshockRequest('/terrashop/config');
            return { connected: data.status === '200', host: state.appConfig.tshockHost, port: state.appConfig.tshockRestPort };
        } catch (e) { return { connected: false, error: e.message }; }
    }
    // TerraTP
    if (path === '/api/tp/players' && method === 'GET') return await tshockRequest('/terratp/players');
    if (path === '/api/tp/teleport' && method === 'POST') {
        const params = {};
        if (body.players) params.players = body.players.join(',');
        if (body.group) params.group = body.group;
        if (body.destPlayer) params.destPlayer = body.destPlayer;
        if (body.warp) params.warp = body.warp;
        if (body.destX !== undefined) params.destX = String(body.destX);
        if (body.destY !== undefined) params.destY = String(body.destY);
        const data = await tshockRequest('/terratp/tp', params);
        return data.status === '200' ? { success:true, message: data.message, teleported: data.teleported, notFound: data.notFound } : { success:false, error: data.error };
    }
    if (path === '/api/tp/warps' && method === 'GET') return await tshockRequest('/terratp/warps');
    if (path === '/api/tp/warps' && method === 'POST') {
        const params = { name: body.name, x: String(body.x), y: String(body.y) };
        if (body.description) params.description = body.description;
        const data = await tshockRequest('/terratp/addwarp', params);
        return data.status === '200' ? { success:true, id: data.id } : { success:false, error: data.error };
    }
    if (path.startsWith('/api/tp/warps/') && method === 'PUT') {
        const params = { id: getParamCount() };
        if (body.name) params.name = body.name;
        if (body.x !== undefined) params.x = String(body.x);
        if (body.y !== undefined) params.y = String(body.y);
        if (body.description !== undefined) params.description = body.description;
        const data = await tshockRequest('/terratp/editwarp', params);
        return data.status === '200' ? { success:true } : { success:false, error: data.error };
    }
    if (path.startsWith('/api/tp/warps/') && method === 'DELETE') {
        const data = await tshockRequest('/terratp/delwarp', { id: getParamCount() });
        return data.status === '200' ? { success:true, message:data.message } : { success:false, error: data.error };
    }
    if (path === '/api/tp/groups' && method === 'GET') return await tshockRequest('/terratp/groups');
    if (path === '/api/tp/groups' && method === 'POST') {
        const params = { name: body.name };
        if (body.players) params.players = body.players.join(',');
        const data = await tshockRequest('/terratp/addgroup', params);
        return data.status === '200' ? { success:true, id: data.id } : { success:false, error: data.error };
    }
    if (path.startsWith('/api/tp/groups/') && method === 'PUT') {
        const params = { id: getParamCount() };
        if (body.name) params.name = body.name;
        if (body.players) params.players = body.players.join(',');
        const data = await tshockRequest('/terratp/editgroup', params);
        return data.status === '200' ? { success:true } : { success:false, error: data.error };
    }
    if (path.startsWith('/api/tp/groups/') && method === 'DELETE') {
        const data = await tshockRequest('/terratp/delgroup', { id: getParamCount() });
        return data.status === '200' ? { success:true, message:data.message } : { success:false, error: data.error };
    }
    // TerraInventory
    if (path === '/api/inv/get' && method === 'GET') return await tshockRequest('/terrainv/get', { player: searchParams.get('player') });
    if (path === '/api/inv/clear' && method === 'POST') {
        const data = await tshockRequest('/terrainv/clear', { player: body.player, section: body.section || 'inventory' });
        return data.status === '200' ? { success:true, message: data.message, cleared: data.cleared } : { success:false, error: data.error };
    }
    if (path === '/api/inv/clearslot' && method === 'POST') {
        const data = await tshockRequest('/terrainv/clearslot', { player: body.player, section: body.section || 'inventory', slot: String(body.slot) });
        return data.status === '200' ? { success:true, message: data.message } : { success:false, error: data.error };
    }
    if (path === '/api/inv/give' && method === 'POST') {
        const params = { player: body.player, itemId: String(body.itemId) };
        if (body.stack) params.stack = String(body.stack);
        if (body.prefix) params.prefix = String(body.prefix);
        const data = await tshockRequest('/terrainv/give', params);
        return data.status === '200' ? { success:true, message: data.message, itemName: data.itemName } : { success:false, error: data.error };
    }
    if (path === '/api/inv/setslot' && method === 'POST') {
        const params = { player: body.player, section: body.section || 'inventory', slot: String(body.slot), itemId: String(body.itemId) };
        if (body.stack) params.stack = String(body.stack);
        if (body.prefix) params.prefix = String(body.prefix);
        const data = await tshockRequest('/terrainv/setslot', params);
        return data.status === '200' ? { success:true, message: data.message } : { success:false, error: data.error };
    }
    // BanFull
    if (path === '/api/ban/list' && method === 'GET') return await tshockRequest('/banfull/list');
    if (path === '/api/ban/check' && method === 'GET') return await tshockRequest('/banfull/check', { player: searchParams.get('player') });
    if (path === '/api/ban/checkbulk' && method === 'GET') return await tshockRequest('/banfull/checkbulk', { players: searchParams.get('players') });
    if (path === '/api/ban/ban' && method === 'POST') {
        const params = { player: body.player };
        if (body.reason) params.reason = body.reason;
        if (body.duration) params.duration = body.duration;
        if (body.bannedBy) params.bannedBy = body.bannedBy;
        const data = await tshockRequest('/banfull/ban', params);
        return data.status === '200' ? { success:true, message: data.message, banId: data.banId, playerName: data.playerName, wasOnline: data.wasOnline } : { success:false, error: data.error };
    }
    if (path === '/api/ban/unban' && method === 'POST') {
        const params = {};
        if (body.player) params.player = body.player;
        if (body.id) params.id = String(body.id);
        if (body.unbannedBy) params.unbannedBy = body.unbannedBy;
        const data = await tshockRequest('/banfull/unban', params);
        return data.status === '200' ? { success:true, message: data.message, bansRemoved: data.bansRemoved } : { success:false, error: data.error };
    }
    // Console
    if (path === '/api/console/exec' && method === 'POST') {
        const { cmd } = body;
        if (!cmd) return { error: 'Comando requerido' };
        const data = await tshockRequest('/v3/server/rawcmd', { cmd });
        if (data.status === '200') {
            let response = data.response || [];
            if (typeof response === 'string') response = response.split('\n').filter(l => l.trim());
            if (!Array.isArray(response)) response = [String(response)];
            return { success: true, response };
        }
        return { success: false, error: data.error || 'Error al ejecutar comando' };
    }
    if (path === '/api/console/serverstatus' && method === 'GET') return await tshockRequest('/v2/server/status');

    return { error: `Ruta API local no mapeada: ${method} ${path}` };
}); if (r.success) state.appConfig = { ...state.appConfig, ...d }; return r; }
async function loadShopData() { const d = await api('/api/config'); if (d.error) { state.shopData = null; return d; } const { status, ...s } = d; state.shopData = s; return s; }
async function apiAddItem(d) { return api('/api/items', { method: 'POST', body: JSON.stringify(d) }); }
async function apiEditItem(id, d) { return api(`/api/items/${id}`, { method: 'PUT', body: JSON.stringify(d) }); }
async function apiDeleteItem(id) { return api(`/api/items/${id}`, { method: 'DELETE' }); }
async function apiToggleItem(id) { return api(`/api/items/${id}/toggle`, { method: 'POST' }); }
async function apiAddCategory(n) { return api('/api/categories', { method: 'POST', body: JSON.stringify({ name: n }) }); }
async function apiEditCategory(id, n) { return api(`/api/categories/${id}`, { method: 'PUT', body: JSON.stringify({ name: n }) }); }
async function apiDeleteCategory(id, force = false) { return api(`/api/categories/${id}`, { method: 'DELETE', body: JSON.stringify({ force }) }); }
async function apiUpdateSettings(d) { return api('/api/settings', { method: 'PUT', body: JSON.stringify(d) }); }
async function apiGetToken(u, p) { return api('/api/get-token', { method: 'POST', body: JSON.stringify({ username: u, password: p }) }); }
async function apiBulkDelete(ids) { return api('/api/items/bulk-delete', { method: 'POST', body: JSON.stringify({ ids }) }); }
async function apiBulkToggle(ids, enabled) { return api('/api/items/bulk-toggle', { method: 'POST', body: JSON.stringify({ ids, enabled }) }); }
async function checkStatus() { return api('/api/status'); }

async function doAction(promise, msg) { const r = await promise; if (r.success) { showToast(msg, 'success'); await refreshData(); return true; } showToast(r.error || 'Error', 'error'); return false; }
async function refreshData() { await loadShopData(); renderAll(); }

// ─── Precios ───────────────────────────────────────────────
function copperToCoins(c) { let r = Math.max(0, c); const p = Math.floor(r / 1e6); r %= 1e6; const g = Math.floor(r / 1e4); r %= 1e4; const s = Math.floor(r / 100); return { platinum: p, gold: g, silver: s, copper: r % 100 }; }
function coinsToCopperTotal(p, g, s, c) { return (p||0)*1e6 + (g||0)*1e4 + (s||0)*100 + (c||0); }
function formatPriceHtml(c) { if (c <= 0) return '<span class="price-free">Gratis</span>'; const n = copperToCoins(c); const p = []; if (n.platinum) p.push(`<span class="coin-p">${n.platinum}p</span>`); if (n.gold) p.push(`<span class="coin-g">${n.gold}g</span>`); if (n.silver) p.push(`<span class="coin-s">${n.silver}s</span>`); if (n.copper) p.push(`<span class="coin-c">${n.copper}c</span>`); return `<span class="price-display">${p.join(' ')}</span>`; }
function priceInputHtml(pre, copper = 0) { const c = copperToCoins(copper); return `<div class="price-input-group"><div class="coin-input"><span class="coin-label platinum">Plat</span><input type="number" min="0" value="${c.platinum}" id="${pre}-p"></div><div class="coin-input"><span class="coin-label gold">Oro</span><input type="number" min="0" value="${c.gold}" id="${pre}-g"></div><div class="coin-input"><span class="coin-label silver">Plata</span><input type="number" min="0" value="${c.silver}" id="${pre}-s"></div><div class="coin-input"><span class="coin-label copper">Cobre</span><input type="number" min="0" value="${c.copper}" id="${pre}-c"></div></div>`; }
function readPriceInputs(pre) { return coinsToCopperTotal(parseInt($(`#${pre}-p`)?.value)||0, parseInt($(`#${pre}-g`)?.value)||0, parseInt($(`#${pre}-s`)?.value)||0, parseInt($(`#${pre}-c`)?.value)||0); }

// ─── Helpers ───────────────────────────────────────────────
function getCategoryName(id) { return state.shopData?.Categories?.[id] || `Cat #${id}`; }
function getCategoryOptions(sel = '') { if (!state.shopData?.Categories) return ''; return Object.entries(state.shopData.Categories).map(([id, n]) => `<option value="${id}" ${id == sel ? 'selected' : ''}>${n}</option>`).join(''); }
function countItemsInCategory(id) { return (state.shopData?.ShopItems || []).filter(i => i.CategoryId == id).length; }
function debounce(fn, d) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), d); }; }
function escapeHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

// ─── Searchable Select Component ──────────────────────────
const ssState = {};

function initSearchableSelect(id, placeholder) {
    ssState[id] = { value: '', label: '', placeholder, options: [], open: false };
    const el = $(`#${id}`);
    if (!el) return;
    const display = el.querySelector('.ss-display');
    const search = el.querySelector('.ss-search');
    display?.addEventListener('click', (e) => { e.stopPropagation(); toggleSearchSelect(id); });
    search?.addEventListener('input', () => filterSearchSelectOptions(id, search.value));
    search?.addEventListener('click', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => e.stopPropagation());
}

function toggleSearchSelect(id) {
    const el = $(`#${id}`);
    const wasOpen = el?.classList.contains('open');
    closeAllSearchSelects();
    if (!wasOpen && el) {
        el.classList.add('open');
        ssState[id].open = true;
        const search = el.querySelector('.ss-search');
        if (search) { search.value = ''; search.focus(); }
        filterSearchSelectOptions(id, '');
    }
}

function closeAllSearchSelects() {
    $$('.searchable-select.open').forEach(s => s.classList.remove('open'));
    Object.keys(ssState).forEach(k => ssState[k].open = false);
}

function setSearchSelectOptions(id, options) {
    if (!ssState[id]) return;
    ssState[id].options = options;
    if (ssState[id].value && !options.find(o => o.value === ssState[id].value)) {
        ssState[id].value = ''; ssState[id].label = '';
        const el = $(`#${id}`);
        const val = el?.querySelector('.ss-value');
        if (val) { val.textContent = ssState[id].placeholder; val.classList.add('ss-placeholder'); }
    }
    if (ssState[id].open) filterSearchSelectOptions(id, $(`#${id}`)?.querySelector('.ss-search')?.value || '');
}

function filterSearchSelectOptions(id, term) {
    const el = $(`#${id}`);
    if (!el) return;
    const container = el.querySelector('.ss-options');
    const emptyEl = el.querySelector('.ss-empty');
    const options = ssState[id]?.options || [];
    const t = (term || '').toLowerCase();
    const filtered = t ? options.filter(o => o.label.toLowerCase().includes(t) || (o.meta || '').toLowerCase().includes(t)) : options;
    if (!filtered.length) { container.innerHTML = ''; if (emptyEl) emptyEl.style.display = ''; return; }
    if (emptyEl) emptyEl.style.display = 'none';
    container.innerHTML = filtered.map(o => `<div class="ss-option ${ssState[id].value === o.value ? 'selected' : ''}" data-value="${escapeHtml(o.value)}"><span>${escapeHtml(o.label)}</span>${o.meta ? `<span class="ss-option-meta">${escapeHtml(o.meta)}</span>` : ''}</div>`).join('');
    container.onclick = (e) => { const opt = e.target.closest('.ss-option'); if (opt) selectSearchSelectOption(id, opt.dataset.value); };
}

function selectSearchSelectOption(id, value) {
    const option = (ssState[id]?.options || []).find(o => o.value === value);
    ssState[id].value = value;
    ssState[id].label = option ? option.label : '';
    const el = $(`#${id}`);
    const val = el?.querySelector('.ss-value');
    if (val) { val.textContent = option ? `${option.label} ${option.meta || ''}`.trim() : ssState[id].placeholder; val.classList.toggle('ss-placeholder', !option); }
    closeAllSearchSelects();
}

function getSearchSelectValue(id) { return ssState[id]?.value || ''; }

// ─── Toasts ────────────────────────────────────────────────
function showToast(msg, type = 'info') { const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' }; const c = $('#toast-container'); const t = document.createElement('div'); t.className = `toast ${type}`; t.innerHTML = `<span class="toast-icon">${icons[type]}</span><span>${msg}</span>`; c.appendChild(t); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 3500); }

// ─── Modal ─────────────────────────────────────────────────
let modalConfirmCb = null;
function showModal(title, body, onConfirm, opts = {}) { $('#modal-title').textContent = title; $('#modal-body').innerHTML = body; $('#modal-overlay').classList.add('active'); modalConfirmCb = onConfirm; const b = $('#modal-confirm'); b.textContent = opts.confirmText || 'Confirmar'; b.className = `btn ${opts.confirmClass || 'btn-primary'}`; $('#modal-cancel').style.display = opts.hideCancel ? 'none' : ''; setTimeout(() => { const first = $('#modal-body input, #modal-body select'); if (first) first.focus(); }, 100); }
function hideModal() { $('#modal-overlay').classList.remove('active'); modalConfirmCb = null; }

// ─── Selection (Products) ──────────────────────────────────
// NOTA: Ahora la multi-selección es por defecto SIN Ctrl. Solo click.
function clearSelection() { state.selectedItems.clear(); updateSelectionUI(); }

function toggleItemSelection(index) {
    // Toggle: si ya está, quitar; si no, agregar
    state.selectedItems.has(index) ? state.selectedItems.delete(index) : state.selectedItems.add(index);
    updateSelectionUI();
}

function selectAll(checked) {
    const rows = $$('#products-tbody tr[data-idx]');
    state.selectedItems.clear();
    if (checked) rows.forEach(r => state.selectedItems.add(parseInt(r.dataset.idx)));
    updateSelectionUI();
}

function updateSelectionUI() {
    const n = state.selectedItems.size;
    $$('#products-tbody tr').forEach(r => { if (r.dataset.idx !== undefined) r.classList.toggle('selected', state.selectedItems.has(parseInt(r.dataset.idx))); });
    $$('#products-tbody .item-check').forEach(cb => { cb.checked = state.selectedItems.has(parseInt(cb.dataset.idx)); });
    const tb = $('#bulk-toolbar'); if (tb) { tb.style.display = n > 0 ? 'flex' : 'none'; const bc = $('#bulk-count'); if (bc) bc.textContent = n; }
    const sa = $('#select-all'); if (sa) { const total = $$('#products-tbody tr[data-idx]').length; sa.checked = n > 0 && n === total; sa.indeterminate = n > 0 && n < total; }
}

// ─── Bulk Actions ──────────────────────────────────────────
async function bulkDeleteSelected() {
    const n = state.selectedItems.size; if (!n) return;
    const ids = Array.from(state.selectedItems).map(i => i + 1);
    const names = ids.map(id => { const item = state.shopData.ShopItems[id - 1]; return item ? (item.DisplayName || `Item #${item.ItemId}`) : '?'; });
    showModal('Eliminar Seleccionados',
        `<p>¿Eliminar <strong>${n}</strong> producto(s)?</p><ul class="delete-list">${names.map(n => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`,
        async () => { if (await doAction(apiBulkDelete(ids), `${n} producto(s) eliminados`)) { clearSelection(); hideModal(); } },
        { confirmText: `Eliminar (${n})`, confirmClass: 'btn btn-danger' });
}

async function bulkDisableSelected() {
    const n = state.selectedItems.size; if (!n) return;
    const ids = Array.from(state.selectedItems).map(i => i + 1);
    if (await doAction(apiBulkToggle(ids, false), `${n} desactivados`)) clearSelection();
}

async function bulkEnableSelected() {
    const n = state.selectedItems.size; if (!n) return;
    const ids = Array.from(state.selectedItems).map(i => i + 1);
    if (await doAction(apiBulkToggle(ids, true), `${n} activados`)) clearSelection();
}

// ─── Render: Products ──────────────────────────────────────
function renderProducts() {
    if (!state.shopData) return;
    const items = state.shopData.ShopItems || [];
    const tbody = $('#products-tbody'), empty = $('#empty-products'), wrap = $('#products-table-wrapper');
    let filtered = items.map((item, idx) => ({ item, index: idx }));
    if (state.searchTerm) { const t = state.searchTerm.toLowerCase(); filtered = filtered.filter(({ item }) => (item.DisplayName || `Item #${item.ItemId}`).toLowerCase().includes(t) || String(item.ItemId).includes(t)); }
    if (state.filterCatId !== '') filtered = filtered.filter(({ item }) => item.CategoryId == state.filterCatId);
    filtered.sort((a, b) => a.item.CategoryId - b.item.CategoryId);
    $('#products-count').textContent = items.length;
    if (!filtered.length) { wrap.style.display = 'none'; empty.style.display = ''; return; }
    wrap.style.display = ''; empty.style.display = 'none';
    tbody.innerHTML = filtered.map(({ item, index }) => {
        const sel = state.selectedItems.has(index);
        return `<tr data-idx="${index}" class="${sel ? 'selected' : ''}">
            <td class="col-select"><label class="check-wrap"><input type="checkbox" class="item-check" data-idx="${index}" ${sel ? 'checked' : ''}><span class="check-box"></span></label></td>
            <td class="col-id">${index + 1}</td>
            <td class="col-name"><strong>${escapeHtml(item.DisplayName || `Item #${item.ItemId}`)}</strong></td>
            <td class="col-itemid">${item.ItemId}</td><td class="col-qty">x${item.Quantity}</td>
            <td class="col-price">${formatPriceHtml(item.PriceCopper)}</td>
            <td class="col-cat"><span class="cat-tag">${escapeHtml(getCategoryName(item.CategoryId))}</span></td>
            <td class="col-status"><label class="toggle"><input type="checkbox" ${item.Enabled ? 'checked' : ''} data-action="toggle" data-index="${index}"><span class="toggle-slider"></span></label></td>
            <td class="col-actions"><div class="cell-actions"><button class="btn-icon edit" data-action="edit" data-index="${index}">✏️</button><button class="btn-icon delete" data-action="delete" data-index="${index}">🗑️</button></div></td>
        </tr>`;
    }).join('');
    tbody.onclick = (e) => {
        const btn = e.target.closest('[data-action]');
        if (btn) { const i = parseInt(btn.dataset.index); if (btn.dataset.action === 'edit') showEditProductModal(i); if (btn.dataset.action === 'delete') showDeleteProductModal(i); return; }
        const cb = e.target.closest('.item-check');
        if (cb) { const i = parseInt(cb.dataset.idx); state.selectedItems.has(i) ? state.selectedItems.delete(i) : state.selectedItems.add(i); updateSelectionUI(); return; }
        const tr = e.target.closest('tr[data-idx]');
        // Multi-selección SIN ctrl — click normal = toggle
        if (tr && !e.target.closest('.toggle') && !e.target.closest('.cell-actions')) { toggleItemSelection(parseInt(tr.dataset.idx)); }
    };
    tbody.onchange = (e) => { const t = e.target.closest('[data-action="toggle"]'); if (t) toggleProduct(parseInt(t.dataset.index)); };
}

// ─── Render: Categories ────────────────────────────────────
function renderCategories() {
    if (!state.shopData) return;
    const cats = state.shopData.Categories || {}, entries = Object.entries(cats), grid = $('#categories-grid'), empty = $('#empty-categories');
    $('#categories-count').textContent = entries.length;
    if (!entries.length) { grid.style.display = 'none'; empty.style.display = ''; return; }
    grid.style.display = ''; empty.style.display = 'none';
    grid.innerHTML = entries.map(([id, name]) => {
        const c = countItemsInCategory(id);
        return `<div class="category-card"><div class="category-card-header"><h4>${escapeHtml(name)}</h4><span class="category-card-id">ID: ${id}</span></div><div class="category-card-stats">${c} producto${c !== 1 ? 's' : ''}</div><div class="category-card-actions"><button class="btn btn-ghost btn-sm" data-action="edit-cat" data-cat-id="${id}">✏️ Editar</button><button class="btn btn-danger btn-sm" data-action="delete-cat" data-cat-id="${id}">🗑️ Eliminar</button></div></div>`;
    }).join('');
    grid.onclick = (e) => { const b = e.target.closest('[data-action]'); if (!b) return; if (b.dataset.action === 'edit-cat') showEditCategoryModal(b.dataset.catId); if (b.dataset.action === 'delete-cat') showDeleteCategoryModal(b.dataset.catId); };
}

function renderSettings() {
    if (state.shopData) { $('#cfg-shop-name').value = state.shopData.ShopName || 'TerraShop'; $('#cfg-items-page').value = state.shopData.ItemsPerPage || 8; }
    if (state.appConfig) {
        $('#cfg-host').value = state.appConfig.tshockHost || '';
        $('#cfg-port').value = state.appConfig.tshockRestPort || 7878;
        $('#cfg-token').value = state.appConfig.tshockRestToken || '';
        // Cargar credenciales guardadas
        const uInput = $('#cfg-username');
        const pInput = $('#cfg-password');
        const alCheck = $('#cfg-autologin');
        if (uInput && state.appConfig.savedUsername) uInput.value = state.appConfig.savedUsername;
        if (pInput && state.appConfig.savedPassword) pInput.value = state.appConfig.savedPassword;
        if (alCheck) alCheck.checked = !!state.appConfig.autoLogin;
    }
}
function renderCategoryFilter() { const s = $('#filter-cat'), v = s.value; s.innerHTML = '<option value="">Todas las categorías</option>' + getCategoryOptions(); s.value = v; }
async function renderConnectionStatus() { const s = await checkStatus(); $('#status-dot').className = `status-dot ${s.connected ? 'connected' : 'disconnected'}`; $('#status-label').textContent = s.connected ? 'Conectado' : 'Sin conexión'; }
function renderAll() { renderProducts(); renderCategories(); renderCategoryFilter(); renderSettings(); }

// ─── Actions: Products ─────────────────────────────────────
function showAddProductModal() {
    const co = getCategoryOptions(); if (!co) { showToast('Crea una categoría primero', 'warning'); return; }
    showModal('Agregar Producto', `<div class="form-group"><label>Item ID</label><input type="number" min="1" id="modal-item-id" class="input-styled" placeholder="Ej: 29"></div><div class="form-group"><label>Nombre (opcional)</label><input type="text" id="modal-item-name" class="input-styled"></div><div class="form-group"><label>Cantidad</label><input type="number" min="1" value="1" id="modal-item-qty" class="input-styled"></div><div class="form-group"><label>Precio</label>${priceInputHtml('mp', 0)}</div><div class="form-group"><label>Categoría</label><select id="modal-item-cat" class="input-styled select-styled">${co}</select></div>`,
    async () => { const id = parseInt($('#modal-item-id')?.value); if (!id || id <= 0) { showToast('Item ID inválido', 'error'); return; } if (await doAction(apiAddItem({ itemId: id, displayName: $('#modal-item-name')?.value.trim() || null, quantity: parseInt($('#modal-item-qty')?.value) || 1, priceCopper: readPriceInputs('mp'), categoryId: parseInt($('#modal-item-cat')?.value) }), 'Producto agregado')) hideModal(); });
}

function showEditProductModal(idx) {
    const item = state.shopData.ShopItems[idx]; if (!item) return;
    showModal('Editar Producto', `<div class="form-group"><label>Item ID</label><input type="number" min="1" id="modal-item-id" class="input-styled" value="${item.ItemId}"></div><div class="form-group"><label>Nombre</label><input type="text" id="modal-item-name" class="input-styled" value="${escapeHtml(item.DisplayName || '')}"></div><div class="form-group"><label>Cantidad</label><input type="number" min="1" id="modal-item-qty" class="input-styled" value="${item.Quantity}"></div><div class="form-group"><label>Precio</label>${priceInputHtml('mp', item.PriceCopper)}</div><div class="form-group"><label>Categoría</label><select id="modal-item-cat" class="input-styled select-styled">${getCategoryOptions(item.CategoryId)}</select></div>`,
    async () => { const id = parseInt($('#modal-item-id')?.value); if (!id || id <= 0) { showToast('ID inválido', 'error'); return; } if (await doAction(apiEditItem(idx + 1, { itemId: id, displayName: $('#modal-item-name')?.value.trim() || '', quantity: parseInt($('#modal-item-qty')?.value) || 1, priceCopper: readPriceInputs('mp'), categoryId: parseInt($('#modal-item-cat')?.value) }), 'Producto actualizado')) hideModal(); });
}

function showDeleteProductModal(idx) {
    const item = state.shopData.ShopItems[idx]; if (!item) return;
    const name = item.DisplayName || `Item #${item.ItemId}`;
    showModal('Eliminar Producto', `<p>¿Eliminar <strong>${escapeHtml(name)}</strong>?</p>`,
    async () => { if (await doAction(apiDeleteItem(idx + 1), 'Eliminado')) hideModal(); }, { confirmText: 'Eliminar', confirmClass: 'btn btn-danger' });
}

async function toggleProduct(idx) { await doAction(apiToggleItem(idx + 1), 'Estado actualizado'); }

// ─── Actions: Categories ───────────────────────────────────
function showAddCategoryModal() {
    showModal('Nueva Categoría', '<div class="form-group"><label>Nombre</label><input type="text" id="modal-cat-name" class="input-styled" placeholder="Ej: Armas"></div>',
    async () => { const n = $('#modal-cat-name')?.value.trim(); if (!n) { showToast('Nombre vacío', 'error'); return; } if (await doAction(apiAddCategory(n), 'Categoría creada')) hideModal(); });
}

function showEditCategoryModal(catId) {
    showModal('Editar Categoría', `<div class="form-group"><label>Nombre</label><input type="text" id="modal-cat-name" class="input-styled" value="${escapeHtml(state.shopData.Categories[catId] || '')}"></div>`,
    async () => { const n = $('#modal-cat-name')?.value.trim(); if (!n) { showToast('Nombre vacío', 'error'); return; } if (await doAction(apiEditCategory(catId, n), 'Categoría actualizada')) hideModal(); });
}

function showDeleteCategoryModal(catId) {
    const name = state.shopData.Categories[catId] || `Cat #${catId}`;
    const count = countItemsInCategory(catId);
    const items = (state.shopData.ShopItems || []).filter(i => i.CategoryId == catId).map(i => i.DisplayName || `Item #${i.ItemId}`);
    let body = `<p>¿Eliminar la categoría <strong>${escapeHtml(name)}</strong>?</p>`;
    if (count > 0) body += `<p class="text-error mt-8">⚠️ Se eliminarán también <strong>${count}</strong> producto(s):</p><ul class="delete-list">${items.map(n => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`;
    showModal('Eliminar Categoría', body,
    async () => { if (await doAction(apiDeleteCategory(catId, true), count > 0 ? `Categoría y ${count} producto(s) eliminados` : 'Categoría eliminada')) hideModal(); },
    { confirmText: count > 0 ? `Eliminar Todo (${count + 1})` : 'Eliminar', confirmClass: 'btn btn-danger' });
}

// ─── Navigation ────────────────────────────────────────────
function switchView(v) { state.currentView = v; $$('.view').forEach(el => el.classList.remove('active')); $$('.nav-item').forEach(el => el.classList.remove('active')); $(`#view-${v}`)?.classList.add('active'); $(`[data-view="${v}"]`)?.classList.add('active'); clearSelection();
    // Cargar data de TP si se navega a una vista TP
    if (v.startsWith('tp-')) refreshTpData().then(() => updateInvPlayerSelect());
    // Actualizar jugadores + bans al abrir User Manager
    if (v === 'inv-editor') {
        refreshTpData().then(async () => {
            await refreshBanCache();
            updateInvPlayerSelect();
        });
    }
    // Iniciar refresh de la consola
    if (v === 'console') startConsoleRefresh();
}

// ═══════════════════════════════════════════════════════════
//  TERRATP — Sistema de Teleport (Grid Compacto)
// ═══════════════════════════════════════════════════════════

const tpState = {
    players: [],
    warps: [],
    groups: [],
    selectedPlayers: new Set(),
    destMode: 'player', // 'player' | 'warp' | 'coords'
    refreshInterval: null,
    filterMode: 'all', // 'all' | 'online' | 'offline'
    searchTerm: '',
};

// ─── TP API ────────────────────────────────────────────────
async function tpLoadPlayers() { const d = await api('/api/tp/players'); if (d.players) tpState.players = d.players; return d; }
async function tpLoadWarps() { const d = await api('/api/tp/warps'); if (d.warps) tpState.warps = d.warps; return d; }
async function tpLoadGroups() { const d = await api('/api/tp/groups'); if (d.groups) tpState.groups = d.groups; return d; }
async function tpTeleport(data) { return api('/api/tp/teleport', { method: 'POST', body: JSON.stringify(data) }); }
async function tpAddWarp(d) { return api('/api/tp/warps', { method: 'POST', body: JSON.stringify(d) }); }
async function tpEditWarp(id, d) { return api(`/api/tp/warps/${id}`, { method: 'PUT', body: JSON.stringify(d) }); }
async function tpDeleteWarp(id) { return api(`/api/tp/warps/${id}`, { method: 'DELETE' }); }
async function tpAddGroup(d) { return api('/api/tp/groups', { method: 'POST', body: JSON.stringify(d) }); }
async function tpEditGroup(id, d) { return api(`/api/tp/groups/${id}`, { method: 'PUT', body: JSON.stringify(d) }); }
async function tpDeleteGroup(id) { return api(`/api/tp/groups/${id}`, { method: 'DELETE' }); }

async function refreshTpData() {
    await Promise.all([tpLoadPlayers(), tpLoadWarps(), tpLoadGroups()]);
    renderTpPlayers();
    renderTpWarps();
    renderTpGroups();
    updateTpCommandBar();
}

// ─── TP Selection (multi-selección sin Ctrl) ───────────────
function tpClearSelection() { tpState.selectedPlayers.clear(); updateTpSelectionUI(); }

function tpTogglePlayer(name) {
    // Toggle simple: click = agregar/quitar de la selección
    tpState.selectedPlayers.has(name) ? tpState.selectedPlayers.delete(name) : tpState.selectedPlayers.add(name);
    updateTpSelectionUI();
}

function tpSelectAll(checked) {
    tpState.selectedPlayers.clear();
    if (checked) {
        // Seleccionar según filtro activo
        const filtered = getFilteredTpPlayers();
        filtered.forEach(p => tpState.selectedPlayers.add(p.name));
    }
    updateTpSelectionUI();
}

function getFilteredTpPlayers() {
    let players = tpState.players;
    // Filtro online/offline
    if (tpState.filterMode === 'online') players = players.filter(p => p.online);
    else if (tpState.filterMode === 'offline') players = players.filter(p => !p.online);
    // Filtro búsqueda
    if (tpState.searchTerm) {
        const term = tpState.searchTerm.toLowerCase();
        players = players.filter(p => p.name.toLowerCase().includes(term) || (p.group || '').toLowerCase().includes(term));
    }
    return players;
}

function updateTpSelectionUI() {
    const n = tpState.selectedPlayers.size;
    // Actualizar cards
    $$('.tp-player-card').forEach(card => {
        const name = card.dataset.name;
        card.classList.toggle('selected', tpState.selectedPlayers.has(name));
        const cb = card.querySelector('.tp-card-cb');
        if (cb) cb.checked = tpState.selectedPlayers.has(name);
    });
    // Select all
    const sa = $('#tp-select-all');
    if (sa) {
        const filtered = getFilteredTpPlayers();
        const allSelected = filtered.length > 0 && filtered.every(p => tpState.selectedPlayers.has(p.name));
        const someSelected = filtered.some(p => tpState.selectedPlayers.has(p.name));
        sa.checked = allSelected;
        sa.indeterminate = someSelected && !allSelected;
    }
    // Command bar
    updateTpCommandBar();
}

function updateTpCommandBar() {
    const n = tpState.selectedPlayers.size;
    const el = $('#tp-cmd-selected');
    if (el) el.textContent = n > 0 ? `${n} seleccionado${n > 1 ? 's' : ''}` : '0 seleccionados';
}

// ─── TP Team Colors ────────────────────────────────────────
function getTeamClass(team) {
    const teams = ['team-none', 'team-red', 'team-green', 'team-blue', 'team-yellow', 'team-pink'];
    return teams[team] || 'team-none';
}

// ─── Render: Players (Grid compacto) ───────────────────────
function renderTpPlayers() {
    const grid = $('#tp-players-grid'), empty = $('#tp-empty-players');
    const players = tpState.players;

    const onlinePlayers = players.filter(p => p.online);
    const offlinePlayers = players.filter(p => !p.online);

    // Actualizar contadores
    const countAll = $('#tp-count-all');
    const countOnline = $('#tp-count-online');
    const countOffline = $('#tp-count-offline');
    if (countAll) countAll.textContent = players.length;
    if (countOnline) countOnline.textContent = onlinePlayers.length;
    if (countOffline) countOffline.textContent = offlinePlayers.length;

    const badge = $('#tp-players-count');
    if (badge) badge.textContent = `${onlinePlayers.length}/${players.length}`;

    // Obtener jugadores filtrados
    const filtered = getFilteredTpPlayers();
    const filteredOnline = filtered.filter(p => p.online);
    const filteredOffline = filtered.filter(p => !p.online);

    if (!players.length) { grid.style.display = 'none'; empty.style.display = ''; return; }
    grid.style.display = ''; empty.style.display = 'none';

    let html = '';

    // Sección ONLINE
    if (filteredOnline.length > 0) {
        html += `<div class="tp-section-separator">🟢 Online (${filteredOnline.length})</div>`;
        html += filteredOnline.map(p => renderPlayerCard(p)).join('');
    }

    // Sección OFFLINE
    if (filteredOffline.length > 0 && tpState.filterMode !== 'online') {
        html += `<div class="tp-section-separator">⚫ Offline (${filteredOffline.length})</div>`;
        html += filteredOffline.map(p => renderPlayerCard(p)).join('');
    }

    if (!html) {
        html = '<div class="tp-section-separator">Sin resultados</div>';
    }

    grid.innerHTML = html;

    // Eventos de click en cards
    grid.onclick = (e) => {
        const card = e.target.closest('.tp-player-card');
        if (!card) return;

        // Si es el botón de traer, interceptar
        const quickBtn = e.target.closest('.tp-quick-btn');
        if (quickBtn) {
            e.stopPropagation();
            const name = quickBtn.dataset.name;
            if (quickBtn.disabled) return;
            showTpQuickModal(name);
            return;
        }

        // Toggle selección
        const name = card.dataset.name;
        tpTogglePlayer(name);
    };

    // Actualizar selects de destino (solo jugadores online)
    updateTpDestSelects();
}

function renderPlayerCard(p) {
    const sel = tpState.selectedPlayers.has(p.name);
    const isOnline = !!p.online;
    const hpPct = p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 0;
    const hpClass = hpPct > 60 ? 'full' : hpPct > 30 ? 'mid' : 'low';
    const teamClass = getTeamClass(p.team);

    return `<div class="tp-player-card ${sel ? 'selected' : ''} ${!isOnline ? 'offline' : ''}" data-name="${escapeHtml(p.name)}">
        <div class="tp-mini-avatar ${teamClass}">👤<span class="tp-mini-status ${isOnline ? 'online' : 'offline'}"></span></div>
        <div class="tp-card-info">
            <div class="tp-card-name">${escapeHtml(p.name)}</div>
            <div class="tp-card-meta">
                <span class="tp-card-group">${escapeHtml(p.group || 'default')}</span>
                ${isOnline ? `<span>${p.x},${p.y}</span>` : '<span class="tp-card-offline-label">offline</span>'}
            </div>
        </div>
        ${isOnline ? `<div class="tp-card-hp"><div class="tp-card-hp-fill ${hpClass}" style="width:${hpPct}%"></div></div>` : ''}
        ${isOnline ? `<button class="tp-quick-btn btn-tp-quick" data-name="${escapeHtml(p.name)}" style="padding:3px 8px;font-size:0.68rem;">📍</button>` : ''}
    </div>`;
}

function showTpQuickModal(name) {
    showModal('Traer Jugador', `<div class="form-group"><label>Traer a <strong>${escapeHtml(name)}</strong> a:</label><select id="modal-tp-dest" class="input-styled select-styled"><option value="">Selecciona warp...</option>${tpState.warps.map(w => `<option value="${w.Name}">${escapeHtml(w.Name)} (${w.X}, ${w.Y})</option>`).join('')}</select></div><div class="form-group"><label>O coordenadas manuales:</label><div class="tp-coords-inputs"><div class="tp-coord-field"><label>X</label><input type="number" id="modal-tp-x" class="input-styled"></div><div class="tp-coord-field"><label>Y</label><input type="number" id="modal-tp-y" class="input-styled"></div></div></div>`,
    async () => {
        const warp = $('#modal-tp-dest')?.value;
        const x = parseInt($('#modal-tp-x')?.value);
        const y = parseInt($('#modal-tp-y')?.value);
        let req;
        if (warp) req = { players: [name], warp };
        else if (!isNaN(x) && !isNaN(y)) req = { players: [name], destX: x, destY: y };
        else { showToast('Selecciona un destino', 'error'); return; }
        const r = await tpTeleport(req);
        if (r.success) { showToast(r.message, 'success'); hideModal(); }
        else showToast(r.error || 'Error', 'error');
    });
}

function updateTpDestSelects() {
    // Actualizar opciones de los searchable selects
    const onlinePlayers = tpState.players.filter(p => p.online);
    setSearchSelectOptions('ss-tp-player', onlinePlayers.map(p => ({
        value: p.name, label: p.name, meta: `(${p.x}, ${p.y})`
    })));
    setSearchSelectOptions('ss-tp-warp', tpState.warps.map(w => ({
        value: w.Name, label: w.Name, meta: `(${w.X}, ${w.Y})`
    })));
}

// ─── TP Filter ─────────────────────────────────────────────
function setTpFilter(mode) {
    tpState.filterMode = mode;
    $$('.tp-filter-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === mode));
    renderTpPlayers();
}

// ─── Render: Warps ─────────────────────────────────────────
function renderTpWarps() {
    const grid = $('#tp-warps-grid'), empty = $('#tp-empty-warps');
    const warps = tpState.warps;

    $('#tp-warps-count').textContent = warps.length;

    if (!warps.length) { grid.style.display = 'none'; empty.style.display = ''; return; }
    grid.style.display = ''; empty.style.display = 'none';

    grid.innerHTML = warps.map(w => `
        <div class="warp-card">
            <div class="warp-card-header"><h4>${escapeHtml(w.Name)}</h4><span class="warp-card-id">ID: ${w.Id}</span></div>
            <div class="warp-coords">
                <span class="warp-coord">X: <span>${w.X}</span></span>
                <span class="warp-coord">Y: <span>${w.Y}</span></span>
            </div>
            ${w.Description ? `<div class="warp-desc">${escapeHtml(w.Description)}</div>` : ''}
            <div class="warp-card-actions">
                <button class="btn btn-ghost btn-sm" data-action="edit-warp" data-id="${w.Id}">✏️ Editar</button>
                <button class="btn btn-danger btn-sm" data-action="delete-warp" data-id="${w.Id}">🗑️ Eliminar</button>
            </div>
        </div>
    `).join('');

    grid.onclick = (e) => {
        const b = e.target.closest('[data-action]');
        if (!b) return;
        if (b.dataset.action === 'edit-warp') showEditWarpModal(parseInt(b.dataset.id));
        if (b.dataset.action === 'delete-warp') showDeleteWarpModal(parseInt(b.dataset.id));
    };
}

// ─── Render: Groups ────────────────────────────────────────
function renderTpGroups() {
    const grid = $('#tp-groups-grid'), empty = $('#tp-empty-groups');
    const groups = tpState.groups;

    $('#tp-groups-count').textContent = groups.length;

    if (!groups.length) { grid.style.display = 'none'; empty.style.display = ''; return; }
    grid.style.display = ''; empty.style.display = 'none';

    grid.innerHTML = groups.map(g => `
        <div class="group-card">
            <div class="group-card-header"><h4>${escapeHtml(g.Name)}</h4><span class="warp-card-id">${g.Players.length} jugador${g.Players.length !== 1 ? 'es' : ''}</span></div>
            ${g.Players.length > 0
                ? `<div class="group-card-members">${g.Players.map(p => `<span class="group-member-tag">${escapeHtml(p)}</span>`).join('')}</div>`
                : '<div class="group-card-empty">Sin jugadores</div>'}
            <div class="group-card-actions">
                <button class="btn btn-ghost btn-sm" data-action="edit-group" data-id="${g.Id}">✏️ Editar</button>
                <button class="btn btn-danger btn-sm" data-action="delete-group" data-id="${g.Id}">🗑️ Eliminar</button>
                <button class="btn btn-ghost btn-sm" data-action="tp-group" data-id="${g.Id}" data-name="${escapeHtml(g.Name)}">⚡ TP Grupo</button>
            </div>
        </div>
    `).join('');

    grid.onclick = (e) => {
        const b = e.target.closest('[data-action]');
        if (!b) return;
        if (b.dataset.action === 'edit-group') showEditGroupModal(parseInt(b.dataset.id));
        if (b.dataset.action === 'delete-group') showDeleteGroupModal(parseInt(b.dataset.id));
        if (b.dataset.action === 'tp-group') showTpGroupModal(b.dataset.name);
    };
}

// ─── TP Actions: Warps ─────────────────────────────────────
function showAddWarpModal() {
    showModal('Nuevo Warp', `<div class="form-group"><label>Nombre</label><input type="text" id="modal-warp-name" class="input-styled" placeholder="Ej: Spawn"></div><div class="form-group"><label>Coordenadas (tiles)</label><div class="tp-coords-inputs"><div class="tp-coord-field"><label>X</label><input type="number" id="modal-warp-x" class="input-styled" placeholder="0"></div><div class="tp-coord-field"><label>Y</label><input type="number" id="modal-warp-y" class="input-styled" placeholder="0"></div></div></div><div class="form-group"><label>Descripción (opcional)</label><input type="text" id="modal-warp-desc" class="input-styled" placeholder="Descripción del lugar"></div>`,
    async () => {
        const name = $('#modal-warp-name')?.value.trim();
        const x = parseFloat($('#modal-warp-x')?.value);
        const y = parseFloat($('#modal-warp-y')?.value);
        if (!name) { showToast('Nombre vacío', 'error'); return; }
        if (isNaN(x) || isNaN(y)) { showToast('Coordenadas inválidas', 'error'); return; }
        const desc = $('#modal-warp-desc')?.value.trim();
        const r = await tpAddWarp({ name, x, y, description: desc || undefined });
        if (r.success) { showToast('Warp creado', 'success'); await refreshTpData(); hideModal(); }
        else showToast(r.error || 'Error', 'error');
    });
}

function showEditWarpModal(id) {
    const w = tpState.warps.find(w => w.Id === id);
    if (!w) return;
    showModal('Editar Warp', `<div class="form-group"><label>Nombre</label><input type="text" id="modal-warp-name" class="input-styled" value="${escapeHtml(w.Name)}"></div><div class="form-group"><label>Coordenadas (tiles)</label><div class="tp-coords-inputs"><div class="tp-coord-field"><label>X</label><input type="number" id="modal-warp-x" class="input-styled" value="${w.X}"></div><div class="tp-coord-field"><label>Y</label><input type="number" id="modal-warp-y" class="input-styled" value="${w.Y}"></div></div></div><div class="form-group"><label>Descripción</label><input type="text" id="modal-warp-desc" class="input-styled" value="${escapeHtml(w.Description || '')}"></div>`,
    async () => {
        const name = $('#modal-warp-name')?.value.trim();
        const x = parseFloat($('#modal-warp-x')?.value);
        const y = parseFloat($('#modal-warp-y')?.value);
        if (!name) { showToast('Nombre vacío', 'error'); return; }
        if (isNaN(x) || isNaN(y)) { showToast('Coordenadas inválidas', 'error'); return; }
        const r = await tpEditWarp(id, { name, x, y, description: $('#modal-warp-desc')?.value.trim() || '' });
        if (r.success) { showToast('Warp actualizado', 'success'); await refreshTpData(); hideModal(); }
        else showToast(r.error || 'Error', 'error');
    });
}

function showDeleteWarpModal(id) {
    const w = tpState.warps.find(w => w.Id === id);
    if (!w) return;
    showModal('Eliminar Warp', `<p>¿Eliminar el warp <strong>${escapeHtml(w.Name)}</strong> (${w.X}, ${w.Y})?</p>`,
    async () => { const r = await tpDeleteWarp(id); if (r.success) { showToast('Warp eliminado', 'success'); await refreshTpData(); hideModal(); } else showToast(r.error || 'Error', 'error'); },
    { confirmText: 'Eliminar', confirmClass: 'btn btn-danger' });
}

// ─── TP Actions: Groups ────────────────────────────────────
function showAddGroupModal() {
    const playersHtml = tpState.players.map(p =>
        `<label class="check-wrap" style="gap:8px;padding:4px 0;"><input type="checkbox" class="modal-group-player" value="${escapeHtml(p.name)}"><span class="check-box"></span> ${escapeHtml(p.name)}</label>`
    ).join('');
    showModal('Nuevo Grupo', `<div class="form-group"><label>Nombre del grupo</label><input type="text" id="modal-group-name" class="input-styled" placeholder="Ej: Equipo A"></div><div class="form-group"><label>Jugadores</label>${tpState.players.length > 0 ? `<div style="max-height:200px;overflow-y:auto;padding:8px;background:var(--bg-primary);border-radius:var(--radius-sm);display:flex;flex-direction:column;gap:4px;">${playersHtml}</div>` : '<p style="color:var(--text-dim)">No hay jugadores conectados. Puedes escribir nombres manualmente.</p>'}<input type="text" id="modal-group-manual" class="input-styled" placeholder="O escribe nombres separados por coma" style="margin-top:8px;"></div>`,
    async () => {
        const name = $('#modal-group-name')?.value.trim();
        if (!name) { showToast('Nombre vacío', 'error'); return; }
        const checked = [...$$('.modal-group-player:checked')].map(c => c.value);
        const manual = ($('#modal-group-manual')?.value || '').split(',').map(s => s.trim()).filter(s => s);
        const players = [...new Set([...checked, ...manual])];
        const r = await tpAddGroup({ name, players });
        if (r.success) { showToast('Grupo creado', 'success'); await refreshTpData(); hideModal(); }
        else showToast(r.error || 'Error', 'error');
    });
}

function showEditGroupModal(id) {
    const g = tpState.groups.find(g => g.Id === id);
    if (!g) return;
    const playersHtml = tpState.players.map(p =>
        `<label class="check-wrap" style="gap:8px;padding:4px 0;"><input type="checkbox" class="modal-group-player" value="${escapeHtml(p.name)}" ${g.Players.includes(p.name) ? 'checked' : ''}><span class="check-box"></span> ${escapeHtml(p.name)}</label>`
    ).join('');
    showModal('Editar Grupo', `<div class="form-group"><label>Nombre del grupo</label><input type="text" id="modal-group-name" class="input-styled" value="${escapeHtml(g.Name)}"></div><div class="form-group"><label>Jugadores</label>${tpState.players.length > 0 ? `<div style="max-height:200px;overflow-y:auto;padding:8px;background:var(--bg-primary);border-radius:var(--radius-sm);display:flex;flex-direction:column;gap:4px;">${playersHtml}</div>` : ''}<input type="text" id="modal-group-manual" class="input-styled" placeholder="Nombres adicionales (separados por coma)" style="margin-top:8px;" value="${g.Players.filter(p => !tpState.players.find(pl => pl.name === p)).join(', ')}"></div>`,
    async () => {
        const name = $('#modal-group-name')?.value.trim();
        if (!name) { showToast('Nombre vacío', 'error'); return; }
        const checked = [...$$('.modal-group-player:checked')].map(c => c.value);
        const manual = ($('#modal-group-manual')?.value || '').split(',').map(s => s.trim()).filter(s => s);
        const players = [...new Set([...checked, ...manual])];
        const r = await tpEditGroup(id, { name, players });
        if (r.success) { showToast('Grupo actualizado', 'success'); await refreshTpData(); hideModal(); }
        else showToast(r.error || 'Error', 'error');
    });
}

function showDeleteGroupModal(id) {
    const g = tpState.groups.find(g => g.Id === id);
    if (!g) return;
    showModal('Eliminar Grupo', `<p>¿Eliminar el grupo <strong>${escapeHtml(g.Name)}</strong> (${g.Players.length} jugadores)?</p>`,
    async () => { const r = await tpDeleteGroup(id); if (r.success) { showToast('Grupo eliminado', 'success'); await refreshTpData(); hideModal(); } else showToast(r.error || 'Error', 'error'); },
    { confirmText: 'Eliminar', confirmClass: 'btn btn-danger' });
}

function showTpGroupModal(groupName) {
    showModal('TP de Grupo', `<p>Teleportar grupo <strong>${escapeHtml(groupName)}</strong> a:</p><div class="form-group"><label>Warp</label><select id="modal-tpg-warp" class="input-styled select-styled"><option value="">Selecciona warp...</option>${tpState.warps.map(w => `<option value="${escapeHtml(w.Name)}">${escapeHtml(w.Name)} (${w.X}, ${w.Y})</option>`).join('')}</select></div><div class="form-group"><label>Jugador destino</label><select id="modal-tpg-player" class="input-styled select-styled"><option value="">Selecciona jugador...</option>${tpState.players.filter(p => p.online).map(p => `<option value="${escapeHtml(p.name)}">${escapeHtml(p.name)}</option>`).join('')}</select></div><div class="form-group"><label>O coordenadas</label><div class="tp-coords-inputs"><div class="tp-coord-field"><label>X</label><input type="number" id="modal-tpg-x" class="input-styled"></div><div class="tp-coord-field"><label>Y</label><input type="number" id="modal-tpg-y" class="input-styled"></div></div></div>`,
    async () => {
        const warp = $('#modal-tpg-warp')?.value;
        const destPlayer = $('#modal-tpg-player')?.value;
        const x = parseInt($('#modal-tpg-x')?.value);
        const y = parseInt($('#modal-tpg-y')?.value);
        let req = { group: groupName };
        if (warp) req.warp = warp;
        else if (destPlayer) req.destPlayer = destPlayer;
        else if (!isNaN(x) && !isNaN(y)) { req.destX = x; req.destY = y; }
        else { showToast('Selecciona un destino', 'error'); return; }
        const r = await tpTeleport(req);
        if (r.success) { showToast(r.message, 'success'); hideModal(); }
        else showToast(r.error || 'Error', 'error');
    }, { confirmText: '⚡ Teleportar' });
}

// ─── TP: Ejecutar Teleport desde Command Bar ───────────────
async function executeTpFromCommandBar() {
    const selected = Array.from(tpState.selectedPlayers);
    if (!selected.length) { showToast('Selecciona jugadores primero', 'warning'); return; }

    const req = { players: selected };

    if (tpState.destMode === 'player') {
        const dest = getSearchSelectValue('ss-tp-player');
        if (!dest) { showToast('Selecciona jugador destino', 'warning'); return; }
        req.destPlayer = dest;
    } else if (tpState.destMode === 'warp') {
        const warp = getSearchSelectValue('ss-tp-warp');
        if (!warp) { showToast('Selecciona un warp', 'warning'); return; }
        req.warp = warp;
    } else if (tpState.destMode === 'coords') {
        const x = parseInt($('#tp-coord-x')?.value);
        const y = parseInt($('#tp-coord-y')?.value);
        if (isNaN(x) || isNaN(y)) { showToast('Coordenadas inválidas', 'warning'); return; }
        req.destX = x;
        req.destY = y;
    }

    const r = await tpTeleport(req);
    if (r.success) {
        showToast(r.message, 'success');
        if (r.notFound?.length) showToast(`No encontrados: ${r.notFound.join(', ')}`, 'warning');
        tpClearSelection();
        await tpLoadPlayers();
        renderTpPlayers();
    } else {
        showToast(r.error || 'Error al teleportar', 'error');
    }
}

// ─── TP Tabs ───────────────────────────────────────────────
function switchTpDestTab(mode) {
    tpState.destMode = mode;
    $$('.tp-tab').forEach(t => t.classList.toggle('active', t.dataset.dest === mode));
    $$('.tp-dest-panel').forEach(p => p.classList.remove('active'));
    $(`#tp-dest-${mode}`)?.classList.add('active');
}

// ─── TP Auto-refresh ───────────────────────────────────────
function startTpAutoRefresh() {
    if (tpState.refreshInterval) return;
    tpState.refreshInterval = setInterval(async () => {
        // Refrescar jugadores siempre que estemos en TP o User Manager
        if (state.currentView.startsWith('tp-') || state.currentView === 'inv-editor') {
            await tpLoadPlayers();
            if (state.currentView.startsWith('tp-')) renderTpPlayers();
            if (state.currentView === 'inv-editor') {
                if (!invState.currentPlayer) {
                    await refreshBanCache();
                    renderInvPlayersGrid();
                }
                // Actualizar contadores siempre
                updateInvCounters();
            }
        }
        // Actualizar status de conexión global
        renderConnectionStatus();
    }, 2000); // 2 segundos para todo el refresh global
}

function stopTpAutoRefresh() {
    if (tpState.refreshInterval) { clearInterval(tpState.refreshInterval); tpState.refreshInterval = null; }
}

// ─── Actualizar contadores sin re-renderizar todo ──────
function updateInvCounters() {
    const players = tpState.players;
    const onlinePlayers = players.filter(p => p.online);
    const offlinePlayers = players.filter(p => !p.online);
    const bannedPlayers = players.filter(p => isPlayerBanned(p.name));
    const countAll = $('#inv-count-all');
    const countOnline = $('#inv-count-online');
    const countOffline = $('#inv-count-offline');
    const countBanned = $('#inv-count-banned');
    if (countAll) countAll.textContent = players.length;
    if (countOnline) countOnline.textContent = onlinePlayers.length;
    if (countOffline) countOffline.textContent = offlinePlayers.length;
    if (countBanned) countBanned.textContent = bannedPlayers.length;
}

// ═══════════════════════════════════════════════════════════
//  USER MANAGER — Gestión de Jugadores + Inventarios + Bans
// ═══════════════════════════════════════════════════════════

const invState = {
    currentPlayer: '',
    currentSection: 'inventory',
    data: null,
    filterMode: 'all', // 'all' | 'online' | 'offline' | 'banned'
    searchTerm: '',
    selectedSlots: new Set(),
    banCache: {}, // { playerName: { banned, banId, reason, ... } }
    banCacheTime: 0,
    invRefreshInterval: null
};

// ─── INV API ───────────────────────────────────────────────
async function invGetInventory(player) { return api(`/api/inv/get?player=${encodeURIComponent(player)}`); }
async function invClearSection(player, section) { return api('/api/inv/clear', { method: 'POST', body: JSON.stringify({ player, section }) }); }
async function invClearSlot(player, section, slot) { return api('/api/inv/clearslot', { method: 'POST', body: JSON.stringify({ player, section, slot }) }); }
async function invGiveItem(player, itemId, stack, prefix) { return api('/api/inv/give', { method: 'POST', body: JSON.stringify({ player, itemId, stack, prefix }) }); }
async function invSetSlot(player, section, slot, itemId, stack, prefix) { return api('/api/inv/setslot', { method: 'POST', body: JSON.stringify({ player, section, slot, itemId, stack, prefix }) }); }

// ─── BAN API ───────────────────────────────────────────────
async function banList() { return api('/api/ban/list'); }
async function banCheck(player) { return api(`/api/ban/check?player=${encodeURIComponent(player)}`); }
async function banCheckBulk(players) { return api(`/api/ban/checkbulk?players=${encodeURIComponent(players.join(','))}`); }
async function banPlayer(player, reason, duration) { return api('/api/ban/ban', { method: 'POST', body: JSON.stringify({ player, reason, duration }) }); }
async function unbanPlayer(player, id) { return api('/api/ban/unban', { method: 'POST', body: JSON.stringify({ player, id }) }); }

// ─── BAN: Cargar cache de bans ─────────────────────────────
async function refreshBanCache() {
    const players = tpState.players.map(p => p.name);
    if (players.length === 0) return;
    try {
        const d = await banCheckBulk(players);
        if (d.players) {
            invState.banCache = d.players;
            invState.banCacheTime = Date.now();
        }
    } catch (e) { /* silencioso */ }
}

function isPlayerBanned(name) {
    const c = invState.banCache[name];
    return c && c.banned;
}

function getPlayerBanInfo(name) {
    return invState.banCache[name] || { banned: false };
}

// ─── INV: Cargar inventario ────────────────────────────────
async function invLoadPlayer(name) {
    if (!name) { invState.currentPlayer = ''; invState.data = null; invState.selectedSlots.clear(); stopInvAutoRefresh(); invShowSelector(true); return; }
    invState.currentPlayer = name;
    invState.selectedSlots.clear();
    showToast(`Cargando datos de ${name}...`, 'info');
    const [d, banInfo] = await Promise.all([
        invGetInventory(name),
        banCheck(name)
    ]);
    if (d.error) { showToast(d.error, 'error'); invState.data = null; invShowSelector(true); return; }
    invState.data = d;
    // Actualizar cache de ban para este jugador
    if (banInfo && !banInfo.error) {
        invState.banCache[name] = banInfo;
    }
    invShowSelector(false);
    renderInvPlayerInfo();
    renderInvSlots();
    renderBanStatus();
    startInvAutoRefresh();
}

// ─── INV: Auto-refresh del inventario del jugador activo ───
function startInvAutoRefresh() {
    stopInvAutoRefresh();
    invState.invRefreshInterval = setInterval(async () => {
        if (!invState.currentPlayer || state.currentView !== 'inv-editor') return;
        // No refrescar si hay un modal abierto (evitar conflictos)
        if ($('#modal-overlay')?.classList.contains('active')) return;
        try {
            const d = await invGetInventory(invState.currentPlayer);
            if (d.error) return;
            invState.data = d;
            renderInvPlayerInfo();
            renderInvSlots();
        } catch (e) { /* silencioso */ }
    }, 1500); // Refresh cada 1.5 segundos
}

function stopInvAutoRefresh() {
    if (invState.invRefreshInterval) {
        clearInterval(invState.invRefreshInterval);
        invState.invRefreshInterval = null;
    }
}

// ─── UM: Render ban status ─────────────────────────────────
function renderBanStatus() {
    const banBadge = $('#um-ban-badge');
    const banInfo = $('#um-ban-info');
    const btnBan = $('#btn-um-ban');
    const btnUnban = $('#btn-um-unban');
    const panel = $('#inv-panel-content');
    
    if (!invState.currentPlayer) return;
    const info = getPlayerBanInfo(invState.currentPlayer);
    
    if (info.banned) {
        if (banBadge) banBadge.style.display = '';
        if (btnBan) btnBan.style.display = 'none';
        if (btnUnban) btnUnban.style.display = '';
        if (panel) panel.classList.add('um-player-banned');
        if (banInfo) {
            banInfo.style.display = '';
            banInfo.innerHTML = `
                <div class="um-ban-detail">
                    <span class="um-ban-icon">🚫</span>
                    <div class="um-ban-text">
                        <strong>Jugador Baneado</strong>
                        <span>Razón: ${escapeHtml(info.reason || 'Sin razón')}</span>
                        <span>Por: ${escapeHtml(info.bannedBy || 'Desconocido')} · ${info.isPermanent ? 'Permanente' : info.duration}</span>
                        ${info.banId ? `<span>Ban #${info.banId}</span>` : ''}
                    </div>
                </div>`;
        }
    } else {
        if (banBadge) banBadge.style.display = 'none';
        if (btnBan) btnBan.style.display = '';
        if (btnUnban) btnUnban.style.display = 'none';
        if (panel) panel.classList.remove('um-player-banned');
        if (banInfo) banInfo.style.display = 'none';
    }
}

function invShowSelector(show) {
    const empty = $('#inv-panel-empty'), content = $('#inv-panel-content');
    if (empty) empty.style.display = show ? '' : 'none';
    if (content) content.style.display = show ? 'none' : '';
}

// ─── INV: Volver al selector de jugadores ──────────────────
function invBackToSelector() {
    invState.currentPlayer = '';
    invState.data = null;
    stopInvAutoRefresh();
    $('#inv-current-player-name').textContent = 'Ninguno';
    const panel = $('#inv-panel-content');
    if (panel) panel.classList.remove('um-player-banned');
    const banBadge = $('#um-ban-badge');
    if (banBadge) banBadge.style.display = 'none';
    const banInfo = $('#um-ban-info');
    if (banInfo) banInfo.style.display = 'none';
    invShowSelector(true);
    renderInvPlayersGrid();
}

// ─── INV: Filtrar jugadores ────────────────────────────────
function getFilteredInvPlayers() {
    let players = tpState.players;
    if (invState.filterMode === 'online') players = players.filter(p => p.online);
    else if (invState.filterMode === 'offline') players = players.filter(p => !p.online);
    else if (invState.filterMode === 'banned') players = players.filter(p => isPlayerBanned(p.name));
    if (invState.searchTerm) {
        const term = invState.searchTerm.toLowerCase();
        players = players.filter(p => p.name.toLowerCase().includes(term) || (p.group || '').toLowerCase().includes(term));
    }
    return players;
}

function setInvFilter(mode) {
    invState.filterMode = mode;
    $$('[data-invfilter]').forEach(b => b.classList.toggle('active', b.dataset.invfilter === mode));
    renderInvPlayersGrid();
}

// ─── INV: Render grid de jugadores ─────────────────────────
function renderInvPlayersGrid() {
    const grid = $('#inv-players-grid'), empty = $('#inv-empty-players');
    const players = tpState.players;
    const onlinePlayers = players.filter(p => p.online);
    const offlinePlayers = players.filter(p => !p.online);
    const bannedPlayers = players.filter(p => isPlayerBanned(p.name));

    // Contadores
    const countAll = $('#inv-count-all');
    const countOnline = $('#inv-count-online');
    const countOffline = $('#inv-count-offline');
    const countBanned = $('#inv-count-banned');
    if (countAll) countAll.textContent = players.length;
    if (countOnline) countOnline.textContent = onlinePlayers.length;
    if (countOffline) countOffline.textContent = offlinePlayers.length;
    if (countBanned) countBanned.textContent = bannedPlayers.length;

    const filtered = getFilteredInvPlayers();
    const filteredOnline = filtered.filter(p => p.online);
    const filteredOffline = filtered.filter(p => !p.online);

    if (!players.length) { if (grid) grid.style.display = 'none'; if (empty) empty.style.display = ''; return; }
    if (grid) grid.style.display = ''; if (empty) empty.style.display = 'none';

    let html = '';
    if (invState.filterMode === 'banned') {
        html += `<div class="tp-section-separator">🚫 Baneados (${filtered.length})</div>`;
        html += filtered.map(p => renderInvPlayerCard(p)).join('');
    } else {
        if (filteredOnline.length > 0) {
            html += `<div class="tp-section-separator">🟢 Online (${filteredOnline.length})</div>`;
            html += filteredOnline.map(p => renderInvPlayerCard(p)).join('');
        }
        if (filteredOffline.length > 0 && invState.filterMode !== 'online') {
            html += `<div class="tp-section-separator">⚫ Offline (${filteredOffline.length})</div>`;
            html += filteredOffline.map(p => renderInvPlayerCard(p)).join('');
        }
    }
    if (!html) html = '<div class="tp-section-separator">Sin resultados</div>';

    grid.innerHTML = html;

    // Click para seleccionar jugador
    grid.onclick = (e) => {
        const card = e.target.closest('.tp-player-card');
        if (!card) return;
        const name = card.dataset.name;
        const isOnline = card.dataset.online === 'true';
        
        // Marcar visualmente la selección
        $$('#inv-players-grid .tp-player-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');

        if (!isOnline) {
            showToast('Mostrando datos en caché (Offline)', 'info');
        }

        invLoadPlayer(name);
    };
}

function renderInvPlayerCard(p) {
    const isOnline = !!p.online;
    const sel = invState.currentPlayer === p.name;
    const banned = isPlayerBanned(p.name);
    const hpPct = p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 0;
    const hpClass = hpPct > 60 ? 'full' : hpPct > 30 ? 'mid' : 'low';
    const teamClass = getTeamClass(p.team);

    return `<div class="tp-player-card ${sel ? 'selected' : ''} ${!isOnline ? 'offline' : ''} ${banned ? 'um-banned' : ''}" data-name="${escapeHtml(p.name)}" data-online="${isOnline}">
        <div class="tp-mini-avatar ${teamClass}">👤<span class="tp-mini-status ${isOnline ? 'online' : 'offline'}"></span></div>
        <div class="tp-card-info">
            <div class="tp-card-name">${escapeHtml(p.name)} ${banned ? '<span class="um-banned-tag">🚫</span>' : ''}</div>
            <div class="tp-card-meta">
                <span class="tp-card-group">${escapeHtml(p.group || 'default')}</span>
                ${isOnline ? `<span>${p.x},${p.y}</span>` : '<span class="tp-card-offline-label">offline</span>'}
            </div>
        </div>
        ${isOnline ? `<div class="tp-card-hp"><div class="tp-card-hp-fill ${hpClass}" style="width:${hpPct}%"></div></div>` : ''}
        ${banned ? '<span class="um-card-ban-icon">🔨</span>' : (isOnline ? '<span style="font-size:0.75rem;color:var(--accent);flex-shrink:0;margin-left:4px;">👤</span>' : '')}
    </div>`;
}

// ─── INV: Actualizar todo el panel de jugadores ────────────
function updateInvPlayerSelect() {
    renderInvPlayersGrid();
}

// ─── INV: Render Player Info ───────────────────────────────
function renderInvPlayerInfo() {
    const statsRow = $('#inv-player-stats');
    const nameLabel = $('#inv-current-player-name');
    if (!invState.data) return;
    const d = invState.data;

    if (nameLabel) nameLabel.textContent = d.player;
    
    if (statsRow) {
        statsRow.innerHTML = `
            <div class="inv-player-stat inv-stat-hp" title="Vida">❤️ ${d.hp}/${d.maxHp}</div>
            <div class="inv-player-stat inv-stat-mana" title="Maná">💧 ${d.mana}/${d.maxMana}</div>
        `;
    }
}

// ─── UM: Modal Banear ──────────────────────────────────────
function showBanModal() {
    if (!invState.currentPlayer) { showToast('Selecciona un jugador', 'warning'); return; }
    showModal('🔨 Banear Jugador', `
        <div class="form-group"><label>Jugador: <strong>${escapeHtml(invState.currentPlayer)}</strong></label></div>
        <div class="form-group"><label>Razón</label><input type="text" id="modal-ban-reason" class="input-styled" placeholder="Motivo del ban"></div>
        <div class="form-group"><label>Duración (vacío = permanente)</label><input type="text" id="modal-ban-duration" class="input-styled" placeholder="Ej: 1h, 30m, 7d, 1d12h"><small style="color:var(--text-dim)">Dejar vacío para ban permanente</small></div>`,
    async () => {
        const reason = $('#modal-ban-reason')?.value.trim() || 'Baneado desde TerraManager';
        const duration = $('#modal-ban-duration')?.value.trim() || undefined;
        const r = await banPlayer(invState.currentPlayer, reason, duration);
        if (r.success) {
            showToast(`🔨 ${r.playerName || invState.currentPlayer} baneado`, 'success');
            hideModal();
            // Actualizar cache de ban
            invState.banCache[invState.currentPlayer] = { banned: true, reason, banId: r.banId };
            await refreshBanCache();
            renderBanStatus();
            renderInvPlayersGrid();
        } else {
            showToast(r.error || 'Error al banear', 'error');
        }
    }, { confirmText: '🔨 Banear', confirmClass: 'btn btn-danger' });
}

function showUnbanModal() {
    if (!invState.currentPlayer) { showToast('Selecciona un jugador', 'warning'); return; }
    const info = getPlayerBanInfo(invState.currentPlayer);
    showModal('✅ Desbanear Jugador', `
        <div class="form-group"><p>¿Desbanear a <strong>${escapeHtml(invState.currentPlayer)}</strong>?</p>
        ${info.reason ? `<p style="color:var(--text-dim);font-size:0.85rem;">Razón del ban: ${escapeHtml(info.reason)}</p>` : ''}
        ${info.banId ? `<p style="color:var(--text-dim);font-size:0.85rem;">Ban #${info.banId}</p>` : ''}
        </div>`,
    async () => {
        const r = await unbanPlayer(invState.currentPlayer, info.banId);
        if (r.success) {
            showToast(`✅ ${invState.currentPlayer} desbaneado`, 'success');
            hideModal();
            invState.banCache[invState.currentPlayer] = { banned: false };
            await refreshBanCache();
            renderBanStatus();
            renderInvPlayersGrid();
        } else {
            showToast(r.error || 'Error al desbanear', 'error');
        }
    }, { confirmText: '✅ Desbanear', confirmClass: 'btn btn-primary' });
}

// ─── INV: Render Slots ─────────────────────────────────────
function renderInvSlots() {
    const grid = $('#inv-slots-grid');
    if (!grid || !invState.data) return;
    const sec = invState.currentSection;
    const d = invState.data;

    // Sección equipo: layout especial con 3 loadouts simultáneos
    if (sec === 'armor') {
        const loadouts = d.loadouts || [];
        const activeIdx = d.currentLoadout ?? 0;
        const loadoutNames = ['Carga 1', 'Carga 2', 'Carga 3'];
        const loadoutIcons = ['⚔️', '🏹', '🔮'];

        let html = '<div class="inv-equip-layout">';
        html += '<div class="inv-loadouts-row">';

        // Renderizar los 3 loadouts en fila horizontal
        for (let i = 0; i < 3; i++) {
            const lo = loadouts[i];
            const isActive = i === activeIdx;
            const activeClass = isActive ? 'inv-loadout-active' : 'inv-loadout-inactive';

            if (lo) {
                html += `<div class="inv-equip-loadout ${activeClass}">
                    <div class="inv-loadout-header">
                        <span class="inv-loadout-icon">${loadoutIcons[i]}</span>
                        ${loadoutNames[i]}
                        ${isActive ? '<span class="inv-loadout-active-badge">● ACTIVO</span>' : '<span class="inv-loadout-inactive-badge">Inactivo</span>'}
                    </div>
                    <div class="inv-equip-section"><h4>🛡️ Armadura</h4><div class="inv-equip-grid">${renderSlotArray(lo.armor || [], `loadout${i}_armor`)}</div></div>
                    <div class="inv-equip-section"><h4>💍 Accesorios</h4><div class="inv-equip-grid">${renderSlotArray(lo.accessories || [], `loadout${i}_accessories`)}</div></div>
                    <div class="inv-equip-section"><h4>👗 Vanity Arm.</h4><div class="inv-equip-grid">${renderSlotArray(lo.vanityArmor || [], `loadout${i}_vanityArmor`)}</div></div>
                    <div class="inv-equip-section"><h4>✨ Vanity Acc.</h4><div class="inv-equip-grid">${renderSlotArray(lo.vanityAccessories || [], `loadout${i}_vanityAccessories`)}</div></div>
                    <div class="inv-equip-section"><h4>🎨 Tintes</h4><div class="inv-equip-grid">${renderSlotArray(lo.dyes || [], `loadout${i}_dyes`)}</div></div>
                </div>`;
            } else {
                // Fallback: usar datos del loadout activo legacy
                html += `<div class="inv-equip-loadout ${activeClass}">
                    <div class="inv-loadout-header">
                        <span class="inv-loadout-icon">${loadoutIcons[i]}</span>
                        ${loadoutNames[i]}
                        ${isActive ? '<span class="inv-loadout-active-badge">● ACTIVO</span>' : '<span class="inv-loadout-inactive-badge">Sin datos</span>'}
                    </div>
                    ${isActive ? `
                    <div class="inv-equip-section"><h4>🛡️ Armadura</h4><div class="inv-equip-grid">${renderSlotArray(d.armor || [], 'armor')}</div></div>
                    <div class="inv-equip-section"><h4>💍 Accesorios</h4><div class="inv-equip-grid">${renderSlotArray(d.accessories || [], 'accessories')}</div></div>
                    <div class="inv-equip-section"><h4>👗 Vanity Arm.</h4><div class="inv-equip-grid">${renderSlotArray(d.vanityArmor || [], 'vanityArmor')}</div></div>
                    <div class="inv-equip-section"><h4>✨ Vanity Acc.</h4><div class="inv-equip-grid">${renderSlotArray(d.vanityAccessories || [], 'vanityAccessories')}</div></div>
                    <div class="inv-equip-section"><h4>🎨 Tintes</h4><div class="inv-equip-grid">${renderSlotArray(d.dyes || [], 'dyes')}</div></div>
                    ` : '<div class="inv-loadout-empty">Disponible cuando se actualice el plugin</div>'}
                </div>`;
            }
        }

        html += '</div>'; // cierra .inv-loadouts-row

        // Sección Misc (compartida, ancho completo abajo)
        html += `<div class="inv-equip-loadout inv-loadout-misc">
            <div class="inv-loadout-header"><span class="inv-loadout-icon">🐾</span> Misc (Compartido)</div>
            <div class="inv-equip-row">
                <div class="inv-equip-section"><h4>🐾 Mascota, Luz, Carro, Gancho, Montura</h4><div class="inv-equip-grid">${renderSlotArray(d.misc || [], 'misc')}</div></div>
                <div class="inv-equip-section"><h4>🎨 Tintes Misc</h4><div class="inv-equip-grid">${renderSlotArray(d.miscDyes || [], 'miscDyes')}</div></div>
            </div>
        </div>`;

        html += '</div>';
        grid.innerHTML = html;
        setupSlotEvents(grid);
        return;
    }

    // Secciones normales con grid
    if (sec === 'inventory') {
        // Inventario principal + monedas y municiones a la derecha
        let html = '<div class="inv-main-layout">';
        html += '<div class="inv-main-slots">';
        html += renderSlotArray(d.inventory || [], 'inventory');
        html += '</div>';
        html += '<div class="inv-side-slots">';
        html += '<div class="inv-side-section"><h4>💰 Monedas</h4><div class="inv-side-grid">' + renderSlotArray(d.coins || [], 'coins') + '</div></div>';
        html += '<div class="inv-side-section"><h4>🔫 Munición</h4><div class="inv-side-grid">' + renderSlotArray(d.ammo || [], 'ammo') + '</div></div>';
        html += '</div>';
        html += '</div>';
        grid.innerHTML = html;
        setupSlotEvents(grid);
        return;
    }

    let items;
    switch (sec) {
        case 'piggy': items = d.piggy || []; break;
        case 'safe': items = d.safe || []; break;
        case 'void': items = d.voidVault || []; break;
        case 'forge': items = d.forge || []; break;
        default: items = []; break;
    }

    grid.innerHTML = renderSlotArray(items, sec);
    setupSlotEvents(grid);
}

function renderSlotArray(items, section) {
    return items.map(item => {
        const hasItem = item.id > 0;
        const rareCls = hasItem ? `rare-${item.rare || 0}` : '';
        const key = `${section}-${item.slot}`;
        
        // URL directo a la wiki — el navegador cachea automáticamente
        const imgUrl = hasItem ? getItemImageUrl(item.name) : '';
        
        return `
        <div class="inv-slot ${hasItem ? 'has-item' : 'empty-slot'} ${rareCls} ${invState.selectedSlots.has(key) ? 'selected' : ''}" 
             data-section="${section}" data-slot="${item.slot}" data-id="${item.id}" 
             data-stack="${item.stack || 0}" data-prefix="${item.prefix || 0}"
             title="${hasItem ? `${item.name} (ID:${item.id})` : `Slot ${item.slot}`}">
            
            <span class="slot-num">${item.slot}</span>
            <div class="item-visual">
                ${hasItem ? `<img src="${imgUrl}" class="item-image" loading="lazy" onerror="this.style.display='none'">` : ''}
            </div>
            ${hasItem ? `<div class="item-name">${item.name}</div>` : ''}
            ${hasItem && item.stack > 1 ? `<span class="item-stack">${item.stack}</span>` : ''}
        </div>`;
    }).join('');
}

function setupSlotEvents(grid) {
    grid.onclick = (e) => {
        const slot = e.target.closest('.inv-slot');
        if (!slot) return;
        const sec = slot.dataset.section;
        const slotNum = parseInt(slot.dataset.slot);
        const itemId = parseInt(slot.dataset.id);
        const key = `${sec}-${slotNum}`;

        // Las secciones de loadouts no activos son solo lectura
        if (sec.startsWith('loadout') && !sec.startsWith(`loadout${invState.data?.currentLoadout ?? 0}_`)) {
            showToast('Los loadouts inactivos son de solo lectura', 'warning');
            return;
        }

        // Mapear sección de loadout activo a la sección real del API
        const activeIdx = invState.data?.currentLoadout ?? 0;
        let realSection = sec;
        if (sec === `loadout${activeIdx}_armor`) realSection = 'armor';
        else if (sec === `loadout${activeIdx}_accessories`) realSection = 'accessories';
        else if (sec === `loadout${activeIdx}_vanityArmor`) realSection = 'vanityArmor';
        else if (sec === `loadout${activeIdx}_vanityAccessories`) realSection = 'vanityAccessories';
        else if (sec === `loadout${activeIdx}_dyes`) realSection = 'dyes';

        if (e.ctrlKey) {
            invState.selectedSlots.has(key) ? invState.selectedSlots.delete(key) : invState.selectedSlots.add(key);
            renderInvSlots();
            return;
        }

        // Selección simple
        invState.selectedSlots.clear();
        invState.selectedSlots.add(key);
        renderInvSlots();

        // Obtener info del item actual para el slot
        const currentItemName = slot.title || '';
        const currentStack = parseInt(slot.dataset.stack) || 1;
        const currentPrefix = parseInt(slot.dataset.prefix) || 0;

        if (itemId > 0) {
            // ═══ MODAL PROFESIONAL: Editar item existente ═══
            showModal('✏️ Editar Slot', `
                <div class="slot-edit-current">
                    <div class="slot-edit-preview">
                        <img src="${getItemImageUrl(currentItemName.split(' (ID:')[0])}" class="slot-edit-img" onerror="this.style.display='none'">
                        <div class="slot-edit-info">
                            <span class="slot-edit-name">${escapeHtml(currentItemName.split(' (ID:')[0])}</span>
                            <span class="slot-edit-meta">ID: ${itemId} · ${realSection} · Slot ${slotNum}</span>
                        </div>
                    </div>
                </div>
                <div class="slot-edit-separator">Modificar propiedades</div>
                <div class="form-group"><label>Item ID <small style="color:var(--text-dim);font-weight:400">(cambiar para reemplazar item)</small></label><input type="number" id="modal-slot-itemid" class="input-styled" value="${itemId}" min="0" placeholder="0 = vaciar slot"></div>
                <div class="form-group"><label>Cantidad</label><input type="number" id="modal-slot-stack" class="input-styled" value="${currentStack}" min="1"></div>
                <div class="form-group"><label>Prefijo <small style="color:var(--text-dim);font-weight:400">(0 = ninguno)</small></label><input type="number" id="modal-slot-prefix" class="input-styled" value="${currentPrefix}" min="0"></div>
                <div style="display:flex;gap:8px;margin-top:12px;">
                    <button class="btn btn-danger btn-sm" id="modal-slot-clear" type="button">🗑️ Vaciar Slot</button>
                </div>`,
            async () => {
                const newId = parseInt($('#modal-slot-itemid')?.value);
                const stack = parseInt($('#modal-slot-stack')?.value) || 1;
                const prefix = parseInt($('#modal-slot-prefix')?.value) || 0;
                // Si el ID es NaN, usar el ID actual (no borrar)
                const finalId = isNaN(newId) ? itemId : newId;
                const r = await invSetSlot(invState.currentPlayer, realSection, slotNum, finalId, stack, prefix);
                if (r.success) { showToast('Actualizado ✓', 'success'); hideModal(); await invLoadPlayer(invState.currentPlayer); }
                else showToast(r.error || 'Error', 'error');
            }, { confirmText: '💾 Guardar Cambios' });

            // Agregar evento al botón de vaciar
            setTimeout(() => {
                $('#modal-slot-clear')?.addEventListener('click', async () => {
                    const r = await invClearSlot(invState.currentPlayer, realSection, slotNum);
                    if (r.success) { showToast('Slot vaciado ✓', 'success'); hideModal(); await invLoadPlayer(invState.currentPlayer); }
                    else showToast(r.error || 'Error', 'error');
                });
            }, 50);
        } else {
            // ═══ MODAL: Slot vacío ═══
            showModal('📦 Colocar Item', `
                <div class="slot-edit-current">
                    <div class="slot-edit-preview">
                        <span class="slot-edit-empty-icon">📦</span>
                        <div class="slot-edit-info">
                            <span class="slot-edit-name" style="color:var(--text-dim)">Slot Vacío</span>
                            <span class="slot-edit-meta">${realSection} · Slot ${slotNum}</span>
                        </div>
                    </div>
                </div>
                <div class="slot-edit-separator">Nuevo item</div>
                <div class="form-group"><label>Item ID</label><input type="number" id="modal-slot-itemid" class="input-styled" placeholder="ID del item de Terraria" min="1"></div>
                <div class="form-group"><label>Cantidad</label><input type="number" id="modal-slot-stack" class="input-styled" value="1" min="1"></div>
                <div class="form-group"><label>Prefijo <small style="color:var(--text-dim);font-weight:400">(0 = ninguno)</small></label><input type="number" id="modal-slot-prefix" class="input-styled" value="0" min="0"></div>`,
            async () => {
                const newId = parseInt($('#modal-slot-itemid')?.value);
                const stack = parseInt($('#modal-slot-stack')?.value) || 1;
                const prefix = parseInt($('#modal-slot-prefix')?.value) || 0;
                if (isNaN(newId) || newId <= 0) { showToast('Ingresa un Item ID válido', 'error'); return; }
                const r = await invSetSlot(invState.currentPlayer, realSection, slotNum, newId, stack, prefix);
                if (r.success) { showToast('Colocado ✓', 'success'); hideModal(); await invLoadPlayer(invState.currentPlayer); }
                else showToast(r.error || 'Error', 'error');
            }, { confirmText: '📦 Colocar Item' });
        }
    };
}

async function bulkDeleteInventorySlots() {
    if (invState.selectedSlots.size === 0) return;
    showModal('⚠️ Borrar Selección', `<p>¿Borrar los <strong>${invState.selectedSlots.size}</strong> slots seleccionados?</p>`,
    async () => {
        const slots = Array.from(invState.selectedSlots);
        hideModal();
        showToast('Borrando...', 'info');
        for (const k of slots) {
            const [s, n] = k.split('-');
            await invClearSlot(invState.currentPlayer, s, parseInt(n));
        }
        invState.selectedSlots.clear();
        showToast('Borrados ✓', 'success');
        await invLoadPlayer(invState.currentPlayer);
    }, { confirmText: 'Sí, borrar', confirmClass: 'btn btn-danger' });
}

// ─── INV: Switch tab ───────────────────────────────────────
function switchInvTab(section) {
    invState.currentSection = section;
    $$('.inv-tab-btn').forEach(t => t.classList.toggle('active', t.dataset.section === section));
    renderInvSlots();
}

// ─── INV: Modal Dar Item ───────────────────────────────────
function showInvGiveModal() {
    if (!invState.currentPlayer) { showToast('Selecciona un jugador', 'warning'); return; }
    showModal('Dar Item', `
        <div class="form-group"><label>Jugador: <strong>${escapeHtml(invState.currentPlayer)}</strong></label></div>
        <div class="form-group"><label>Item ID</label><input type="number" id="modal-give-itemid" class="input-styled" placeholder="ID del item de Terraria"></div>
        <div class="form-group"><label>Cantidad</label><input type="number" id="modal-give-stack" class="input-styled" value="1" min="1"></div>
        <div class="form-group"><label>Prefijo (0 = ninguno)</label><input type="number" id="modal-give-prefix" class="input-styled" value="0" min="0"></div>`,
    async () => {
        const itemId = parseInt($('#modal-give-itemid')?.value);
        const stack = parseInt($('#modal-give-stack')?.value) || 1;
        const prefix = parseInt($('#modal-give-prefix')?.value) || 0;
        if (isNaN(itemId) || itemId <= 0) { showToast('ID de item inválido', 'error'); return; }
        const r = await invGiveItem(invState.currentPlayer, itemId, stack, prefix);
        if (r.success) { showToast(r.message, 'success'); hideModal(); await invLoadPlayer(invState.currentPlayer); }
        else showToast(r.error || 'Error', 'error');
    }, { confirmText: '➕ Dar' });
}

// ─── INV: Limpiar sección ──────────────────────────────────
function showInvClearSectionModal() {
    if (!invState.currentPlayer) { showToast('Selecciona un jugador', 'warning'); return; }
    const secNames = { inventory: 'Inventario Principal', piggy: 'Hucha', safe: 'Caja Fuerte', void: 'Saco del Vacío', forge: 'Forja Shimmer', armor: 'Equipo' };
    const secName = secNames[invState.currentSection] || invState.currentSection;
    showModal('Limpiar Sección', `<p>¿Limpiar <strong>${secName}</strong> de <strong>${escapeHtml(invState.currentPlayer)}</strong>?</p><p style="color:var(--text-dim);font-size:0.85rem;">Esta acción eliminará todos los items de esta sección.</p>`,
    async () => {
        const r = await invClearSection(invState.currentPlayer, invState.currentSection);
        if (r.success) { showToast(r.message, 'success'); hideModal(); await invLoadPlayer(invState.currentPlayer); }
        else showToast(r.error || 'Error', 'error');
    }, { confirmText: '🧹 Limpiar', confirmClass: 'btn btn-danger' });
}

function showInvClearAllModal() {
    if (!invState.currentPlayer) { showToast('Selecciona un jugador', 'warning'); return; }
    showModal('⚠️ Limpiar TODO', `<p>¿Eliminar <strong>TODOS</strong> los items de <strong>${escapeHtml(invState.currentPlayer)}</strong>?</p><p style="color:var(--error);font-size:0.85rem;">Esto incluye inventario, hucha, caja fuerte, saco del vacío y forja shimmer. ¡No se puede deshacer!</p>`,
    async () => {
        const r = await invClearSection(invState.currentPlayer, 'all');
        if (r.success) { showToast(r.message, 'success'); hideModal(); await invLoadPlayer(invState.currentPlayer); }
        else showToast(r.error || 'Error', 'error');
    }, { confirmText: '⚠️ Limpiar Todo', confirmClass: 'btn btn-danger' });
}

// ═══════════════════════════════════════════════════════════
//  CONSOLA — Terminal del Servidor
// ═══════════════════════════════════════════════════════════

const consoleState = {
    commandHistory: [],
    historyIndex: -1,
    statusInterval: null,
};

async function consoleExec(cmd) {
    if (!cmd.trim()) return;
    consoleState.commandHistory.unshift(cmd);
    if (consoleState.commandHistory.length > 100) consoleState.commandHistory.pop();
    consoleState.historyIndex = -1;
    const input = $('#console-input');
    if (input) input.value = '';
    
    // Asegurar que el comando empiece con / (TShock rawcmd lo requiere)
    let finalCmd = cmd.trim();
    if (!finalCmd.startsWith('/')) finalCmd = '/' + finalCmd;
    
    consoleAddLine(cmd, 'cmd');
    consoleAddLine(new Date().toLocaleTimeString(), 'timestamp');
    try {
        const r = await api('/api/console/exec', { method: 'POST', body: JSON.stringify({ cmd: finalCmd }) });
        if (r.success && r.response) {
            if (r.response.length === 0) consoleAddLine('(sin respuesta)', 'info');
            else r.response.forEach(line => consoleAddLine(line, 'response'));
        } else if (r.error) {
            consoleAddLine(`Error: ${r.error}`, 'error');
        }
    } catch (e) {
        consoleAddLine(`Error: ${e.message}`, 'error');
    }
}

function consoleAddLine(text, type = 'response') {
    const output = $('#console-output');
    if (!output) return;
    const line = document.createElement('div');
    line.className = `console-line ${type}`;
    line.textContent = text;
    output.appendChild(line);
    while (output.children.length > 500) output.removeChild(output.firstChild);
    output.scrollTop = output.scrollHeight;
}

async function consoleLoadStatus() {
    try {
        const r = await api('/api/console/serverstatus');
        if (r.name) {
            const n = $('#console-server-name');
            const c = $('#console-player-count');
            const w = $('#console-world-name');
            if (n) n.textContent = `🖥️ ${r.name}`;
            if (c) c.textContent = `👥 ${r.playercount || 0}/${r.maxplayers || 0}`;
            if (w) w.textContent = `🌎 ${r.world || '—'}`;
        }
    } catch (e) { /* silencioso */ }
}

function startConsoleRefresh() {
    if (consoleState.statusInterval) return;
    consoleLoadStatus();
    consoleState.statusInterval = setInterval(() => {
        if (state.currentView === 'console') consoleLoadStatus();
    }, 5000);
}

// ─── Events ────────────────────────────────────────────────
function setupEvents() {
    $$('.nav-item').forEach(b => b.addEventListener('click', () => b.dataset.view && switchView(b.dataset.view)));
    $('#module-terrashop')?.addEventListener('click', () => switchView('products'));
    $('#module-terratp')?.addEventListener('click', () => switchView('tp-players'));
    $('#module-terrainv')?.addEventListener('click', () => switchView('inv-editor'));
    $('#module-banfull')?.addEventListener('click', () => switchView('inv-editor'));
    $('#module-console')?.addEventListener('click', () => switchView('console'));
    $('#search-input')?.addEventListener('input', debounce(e => { state.searchTerm = e.target.value; renderProducts(); }, 150));
    $('#filter-cat')?.addEventListener('change', e => { state.filterCatId = e.target.value; renderProducts(); });
    $('#select-all')?.addEventListener('change', e => selectAll(e.target.checked));
    $('#btn-add-product')?.addEventListener('click', showAddProductModal);
    $('#btn-add-product-empty')?.addEventListener('click', showAddProductModal);
    $('#btn-add-category')?.addEventListener('click', showAddCategoryModal);
    $('#btn-add-category-empty')?.addEventListener('click', showAddCategoryModal);
    $('#modal-close')?.addEventListener('click', hideModal);
    $('#modal-cancel')?.addEventListener('click', hideModal);
    $('#modal-confirm')?.addEventListener('click', () => modalConfirmCb?.());
    $('#modal-overlay')?.addEventListener('click', e => { if (e.target === e.currentTarget) hideModal(); });
    $('#btn-bulk-delete')?.addEventListener('click', bulkDeleteSelected);
    $('#btn-bulk-disable')?.addEventListener('click', bulkDisableSelected);
    $('#btn-bulk-enable')?.addEventListener('click', bulkEnableSelected);
    $('#btn-bulk-clear')?.addEventListener('click', clearSelection);
    $('#btn-reload')?.addEventListener('click', async () => { showToast('Recargando...', 'info'); await refreshData(); if (state.currentView.startsWith('tp-')) await refreshTpData(); await renderConnectionStatus(); showToast('Actualizado', 'success'); });
    $('#btn-save-shop-config')?.addEventListener('click', async () => { if (!state.shopData) return; await doAction(apiUpdateSettings({ shopName: $('#cfg-shop-name').value.trim() || 'TerraShop', itemsPerPage: Math.min(20, Math.max(3, parseInt($('#cfg-items-page').value) || 8)) }), 'Guardado'); });
    $('#btn-save-connection')?.addEventListener('click', async () => { const h = $('#cfg-host').value.trim(); if (!h) { showToast('Ingresa el host', 'error'); return; } const r = await saveAppConfig({ tshockHost: h, tshockRestPort: parseInt($('#cfg-port').value) || 7878, tshockRestToken: $('#cfg-token').value.trim() }); if (r.success) { showToast('Reconectando...', 'success'); await initConnection(); } });
    $('#btn-get-token')?.addEventListener('click', async () => { const u = $('#cfg-username').value.trim(), p = $('#cfg-password').value.trim(); if (!u || !p) { showToast('Usuario y contraseña', 'error'); return; } const h = $('#cfg-host').value.trim(), port = parseInt($('#cfg-port').value) || 7878; if (h) await saveAppConfig({ tshockHost: h, tshockRestPort: port }); showToast('Obteniendo token...', 'info'); const r = await apiGetToken(u, p); if (r.success) { $('#cfg-token').value = r.token; state.appConfig.tshockRestToken = r.token; showToast('Token obtenido ✓', 'success'); await initConnection(); } else showToast(r.error || 'Error', 'error'); });
    // ─── Auto-Login: guardar credenciales ────────────────
    $('#btn-save-autologin')?.addEventListener('click', async () => {
        const u = $('#cfg-username').value.trim();
        const p = $('#cfg-password').value.trim();
        const autoLogin = $('#cfg-autologin')?.checked || false;
        if (autoLogin && (!u || !p)) { showToast('Ingresa usuario y contraseña para activar auto-login', 'error'); return; }
        const r = await saveAppConfig({ savedUsername: u, savedPassword: p, autoLogin });
        if (r.success) { showToast(autoLogin ? 'Auto-login activado ✓' : 'Auto-login desactivado', 'success'); }
        else showToast('Error al guardar', 'error');
    });
    $('#btn-setup-connect')?.addEventListener('click', async () => { const h = $('#setup-host').value.trim(), u = $('#setup-username').value.trim(), p = $('#setup-password').value.trim(); if (!h) { showToast('Ingresa host', 'error'); return; } if (!u || !p) { showToast('Usuario y contraseña', 'error'); return; } await saveAppConfig({ tshockHost: h, tshockRestPort: parseInt($('#setup-port').value) || 7878 }); showToast('Conectando...', 'info'); const r = await apiGetToken(u, p); if (r.success) { showToast('¡Conectado! ✓', 'success'); await initConnection(); } else showToast(r.error || 'Error', 'error'); });

    // ─── TerraTP Events ────────────────────────────────────
    $('#tp-select-all')?.addEventListener('change', e => tpSelectAll(e.target.checked));
    $('#btn-tp-refresh')?.addEventListener('click', async () => { showToast('Actualizando jugadores...', 'info'); await refreshTpData(); showToast('Actualizado', 'success'); });
    $('#btn-tp-execute')?.addEventListener('click', executeTpFromCommandBar);
    $$('.tp-tab').forEach(t => t.addEventListener('click', () => switchTpDestTab(t.dataset.dest)));
    $('#btn-add-warp')?.addEventListener('click', showAddWarpModal);
    $('#btn-add-warp-empty')?.addEventListener('click', showAddWarpModal);
    $('#btn-add-group')?.addEventListener('click', showAddGroupModal);
    $('#btn-add-group-empty')?.addEventListener('click', showAddGroupModal);

    // ─── TP Filter Buttons ─────────────────────────────────
    $$('.tp-filter-btn[data-filter]').forEach(b => b.addEventListener('click', () => setTpFilter(b.dataset.filter)));

    // ─── TP Search ─────────────────────────────────────────
    $('#tp-search-input')?.addEventListener('input', debounce(e => {
        tpState.searchTerm = e.target.value;
        renderTpPlayers();
    }, 200));

    // ─── TerraInventory Events ─────────────────────────────
    $$('[data-invfilter]').forEach(b => b.addEventListener('click', () => setInvFilter(b.dataset.invfilter)));
    $('#inv-search-input')?.addEventListener('input', debounce(e => { invState.searchTerm = e.target.value; renderInvPlayersGrid(); }, 200));
    $('#btn-inv-refresh')?.addEventListener('click', async () => {
        if (invState.currentPlayer) { showToast('Actualizando...', 'info'); await invLoadPlayer(invState.currentPlayer); showToast('Actualizado', 'success'); }
        else { showToast('Actualizando jugadores...', 'info'); await refreshTpData(); renderInvPlayersGrid(); showToast('Actualizado', 'success'); }
    });
    $$('.inv-tab-btn').forEach(t => t.addEventListener('click', () => switchInvTab(t.dataset.section)));
    $('#btn-inv-give')?.addEventListener('click', showInvGiveModal);
    $('#btn-inv-clear-section')?.addEventListener('click', showInvClearSectionModal);
    $('#btn-inv-clear-all')?.addEventListener('click', showInvClearAllModal);

    // ─── Ban/Unban Events ──────────────────────────────────
    $('#btn-um-ban')?.addEventListener('click', showBanModal);
    $('#btn-um-unban')?.addEventListener('click', showUnbanModal);

    // ─── Console Events ────────────────────────────────────
    $('#btn-console-send')?.addEventListener('click', () => { const i = $('#console-input'); if (i?.value.trim()) consoleExec(i.value.trim()); });
    $('#console-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); const i = $('#console-input'); if (i?.value.trim()) consoleExec(i.value.trim()); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); if (consoleState.commandHistory.length > 0) { consoleState.historyIndex = Math.min(consoleState.historyIndex + 1, consoleState.commandHistory.length - 1); const i = $('#console-input'); if (i) i.value = consoleState.commandHistory[consoleState.historyIndex]; } }
        else if (e.key === 'ArrowDown') { e.preventDefault(); if (consoleState.historyIndex > 0) { consoleState.historyIndex--; const i = $('#console-input'); if (i) i.value = consoleState.commandHistory[consoleState.historyIndex]; } else { consoleState.historyIndex = -1; const i = $('#console-input'); if (i) i.value = ''; } }
    });

    // ─── Searchable Selects Init ───────────────────────────
    initSearchableSelect('ss-tp-player', 'Selecciona destino...');
    initSearchableSelect('ss-tp-warp', 'Selecciona warp...');
    document.addEventListener('click', closeAllSearchSelects);

    // ─── HOTKEYS ────────────────────────────────────────────
    document.addEventListener('keydown', e => {
        const modalOpen = $('#modal-overlay')?.classList.contains('active');
        if (e.key === 'Escape') { 
            if (modalOpen) hideModal(); 
            else if (invState.selectedSlots.size > 0) { invState.selectedSlots.clear(); renderInvSlots(); }
            else if (state.selectedItems.size > 0) clearSelection(); 
            else if (tpState.selectedPlayers.size > 0) tpClearSelection();
            else if (state.currentView === 'inv-editor' && invState.currentPlayer) invBackToSelector();
        }
        if (e.key === 'Backspace' && state.currentView === 'inv-editor' && !modalOpen) {
            if (e.target.tagName !== 'INPUT' && invState.selectedSlots.size > 0) {
                e.preventDefault();
                bulkDeleteInventorySlots();
            }
        }
        if (e.key === 'Enter' && modalOpen && modalConfirmCb) { e.preventDefault(); modalConfirmCb(); }
        if (!modalOpen && state.currentView === 'tp-players' && e.key === 'Enter' && tpState.selectedPlayers.size > 0) { e.preventDefault(); executeTpFromCommandBar(); }
        if (!modalOpen && state.selectedItems.size > 0 && state.currentView === 'products') {
            if (e.key === 'Backspace') { e.preventDefault(); bulkDeleteSelected(); }
            if (e.key === 'Delete') { e.preventDefault(); bulkDisableSelected(); }
        }
    });
}

// ─── Init ──────────────────────────────────────────────────
async function initConnection() {
    const d = await loadShopData();
    if (d.error) { $$('.view').forEach(v => v.classList.remove('active')); $$('.nav-item').forEach(n => n.classList.remove('active')); $('#view-setup').classList.add('active'); if (state.appConfig) { const h = $('#setup-host'); if (h) h.value = state.appConfig.tshockHost || ''; const p = $('#setup-port'); if (p) p.value = state.appConfig.tshockRestPort || 7878; } renderConnectionStatus(); return false; }
    renderAll(); renderConnectionStatus(); switchView(state.currentView);
    // Cargar datos TP + INV + Ban status
    refreshTpData().then(async () => {
        await refreshBanCache();
        updateInvPlayerSelect();
    });
    startTpAutoRefresh();
    startConsoleRefresh();
    return true;
}
async function init() {
    await loadAppConfig();
    setupEvents();
    const c = await initConnection();
    if (c) showToast('Conectado', 'success');
    // El auto-refresh global ya se maneja dentro de startTpAutoRefresh
}
window.addEventListener('DOMContentLoaded', init);
