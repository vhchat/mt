(function () {
  'use strict';

  const STORAGE_KEY = 'microstock_canva_tracker_v3';
  const STATUS_META = {
    BELUM: { label: 'Belum Upload', badge: 'bg-slate-100 text-slate-600 border-slate-200' },
    UPLOADED: { label: 'Uploaded', badge: 'bg-sky-100 text-sky-800 border-sky-300' },
    APPROVED: { label: 'Approved ✓', badge: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
    REJECTED: { label: 'Rejected ✗', badge: 'bg-rose-100 text-rose-800 border-rose-300' }
  };

  const DEFAULT_RISKY_KEYWORDS = [
    'iphone', 'ipad', 'apple', 'macbook', 'android', 'samsung', 'xiaomi',
    'whatsapp', 'instagram', 'tiktok', 'facebook', 'youtube', 'twitter', 'google',
    'nike', 'adidas', 'puma', 'gucci', 'lego', 'disney', 'marvel', 'pokemon',
    'canva', 'photoshop', 'illustrator', 'netflix', 'spotify', 'starbucks', 'coca cola'
  ];

  const DEFAULT_PRESETS = [
    { id: 'p-lineart', name: 'Line Art', tags: ['line art', 'minimalist', 'monoline', 'outline', 'clean vector', 'editable stroke'] },
    { id: 'p-isolated', name: 'Isolated', tags: ['isolated', 'white background', 'cutout', 'simple', 'vector illustration'] }
  ];

  const REJECT_CHIPS = ['Similar content', 'Open path', 'Trademark', 'Low resolution', 'Raster detected'];

  const DEFAULT_AGENCIES = [
    { id: 'canva', name: 'Canva Elements', tipe: 'EL', maxTitle: 50, maxKw: 20, sep: ', ' },
    { id: 'shutterstock', name: 'Shutterstock', tipe: 'IL', maxTitle: 200, maxKw: 50, sep: ', ' },
    { id: 'freepik', name: 'Freepik', tipe: 'IL', maxTitle: 100, maxKw: 50, sep: ', ' },
    { id: 'vecteezy', name: 'Vecteezy', tipe: 'IL', maxTitle: 200, maxKw: 50, sep: ', ' },
    { id: 'dreamstime', name: 'Dreamstime', tipe: 'IL', maxTitle: 150, maxKw: 50, sep: ', ' },
    { id: 'adobe', name: 'Adobe Stock', tipe: 'IL', maxTitle: 200, maxKw: 50, sep: ', ' }
  ];

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const $ = id => document.getElementById(id);
  let db = loadDB();
  let activeMainTab = 'editor';
  let isLocked = true;
  let toastTimer = null;
  let lastExportedTargets = [];

  let form = {
    editingId: null,
    tipe: 'IL',
    oldCode: '',
    plainName: '',
    ext: '.eps',
    kwRaw: '',
    appliedKeywords: [],
    kwApplied: true,
    selectedAgencyId: 'shutterstock',
    titlesByAgency: {},
    statuses: {}
  };

  function loadDB() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        agencies: Array.isArray(parsed.agencies) && parsed.agencies.length ? parsed.agencies : JSON.parse(JSON.stringify(DEFAULT_AGENCIES)),
        assets: Array.isArray(parsed.assets) ? parsed.assets : [],
        settings: {
          sheetsUrl: parsed.settings?.sheetsUrl || '',
          autoBackupSheets: Boolean(parsed.settings?.autoBackupSheets),
          pinEnabled: Boolean(parsed.settings?.pinEnabled),
          pinCode: parsed.settings?.pinCode || '',
          theme: parsed.settings?.theme || 'auto',
          csvOnlyBelum: parsed.settings?.csvOnlyBelum !== undefined ? Boolean(parsed.settings?.csvOnlyBelum) : true,
          canvaArtist: parsed.settings?.canvaArtist || '',
          canvaLocale: parsed.settings?.canvaLocale || 'en',
          riskyKeywords: Array.isArray(parsed.settings?.riskyKeywords) ? parsed.settings.riskyKeywords : [...DEFAULT_RISKY_KEYWORDS],
          keywordPresets: Array.isArray(parsed.settings?.keywordPresets) ? parsed.settings.keywordPresets : JSON.parse(JSON.stringify(DEFAULT_PRESETS))
        }
      };
    } catch {
      return {
        agencies: JSON.parse(JSON.stringify(DEFAULT_AGENCIES)),
        assets: [],
        settings: {
          sheetsUrl: '', autoBackupSheets: false, pinEnabled: false, pinCode: '',
          theme: 'auto', csvOnlyBelum: true, canvaArtist: '', canvaLocale: 'en',
          riskyKeywords: [...DEFAULT_RISKY_KEYWORDS],
          keywordPresets: JSON.parse(JSON.stringify(DEFAULT_PRESETS))
        }
      };
    }
  }

  function saveDB(triggerSheets) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      $('localBackupStatus').textContent = `Auto-backup: ${new Date().toLocaleTimeString('id-ID', { hour12: false })}`;
    } catch {}
    renderStats();
    if (triggerSheets && db.settings.autoBackupSheets && db.settings.sheetsUrl) {
      sendBackupToSheets(true);
    }
  }

  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }

  function slugify(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '') || 'nama-file';
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function parseKeywords(raw) {
    return String(raw || '').split(/[\n,]+/).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  }

  function findRiskyKeywords(kwList) {
    const risky = (db.settings.riskyKeywords || []).map(k => k.toLowerCase().trim()).filter(Boolean);
    const found = [];
    kwList.forEach(kw => {
      const low = kw.toLowerCase();
      if (risky.some(r => low === r || low.includes(r))) found.push(kw);
    });
    return [...new Set(found)];
  }

  function copyText(text, label) {
    if (!text) return showToast(`${label} kosong.`);
    navigator.clipboard?.writeText(text).then(() => showToast(`${label} disalin!`)).catch(() => showToast('Gagal menyalin.'));
  }

  function getAgenciesForType(tipe) {
    return db.agencies.filter(ag => ag.tipe === 'KEDUANYA' || ag.tipe === String(tipe || 'IL').toUpperCase());
  }

  function getStatusObj(map, agId) {
    const r = map && map[agId];
    return r ? { status: STATUS_META[r.status] ? r.status : 'BELUM', uploadDate: r.uploadDate || '', note: r.note || '' } : { status: 'BELUM', uploadDate: '', note: '' };
  }

  function getNextCode(tipe) {
    const p = tipe === 'EL' ? 'el' : 'il';
    let max = 0;
    const rx = new RegExp(`^${p}(\\d+)$`, 'i');
    db.assets.forEach(a => {
      const m = String(a.oldCode || '').match(rx);
      if (m && parseInt(m[1], 10) > max) max = parseInt(m[1], 10);
    });
    return `${p}${max + 1}`;
  }

  // ---- LAYAR KUNCI AWAL ----
  function checkAppLock() {
    if (db.settings.pinEnabled && /^\d{4}$/.test(db.settings.pinCode || '')) {
      $('appLockScreen').classList.remove('hidden');
      $('appLockScreen').classList.add('flex');
      setTimeout(() => $('appLockInput').focus(), 50);
    } else {
      $('appLockScreen').classList.add('hidden');
      $('appLockScreen').classList.remove('flex');
    }
  }

  $('appLockForm').addEventListener('submit', e => {
    e.preventDefault();
    if ($('appLockInput').value === db.settings.pinCode) {
      $('appLockScreen').classList.add('hidden');
      $('appLockScreen').classList.remove('flex');
      showToast('Dashboard dibuka.');
    } else {
      $('appLockError').classList.remove('hidden');
    }
  });

  // ---- THEME ----
  function applyTheme() {
    const mode = db.settings.theme || 'auto';
    const useDark = mode === 'dark' || (mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', useDark);
    $('btnToggleTheme').textContent = mode === 'dark' ? '🌙 Gelap' : mode === 'light' ? '☀️ Terang' : '🌓 Auto';
  }

  // ---- RENDER STATS & TABS ----
  function renderStats() {
    let il = 0, el = 0, up = 0, ap = 0, rj = 0;
    db.assets.forEach(a => {
      if (a.tipe === 'EL') el++; else il++;
      getAgenciesForType(a.tipe).forEach(ag => {
        const st = getStatusObj(a.statuses, ag.id).status;
        if (st === 'UPLOADED') up++;
        if (st === 'APPROVED') ap++;
        if (st === 'REJECTED') rj++;
      });
    });
    $('statTotalAssets').textContent = db.assets.length;
    $('statAssetSplit').textContent = `${il} IL • ${el} EL`;
    $('statUploaded').textContent = up;
    $('statApproved').textContent = ap;
    $('statRejected').textContent = rj;
    $('assetCountTab').textContent = db.assets.length;
  }

  function renderMainTabs() {
    ['editor', 'assets', 'rules', 'agencies', 'backup'].forEach(t => {
      $(`tab-${t}`).classList.toggle('hidden', t !== activeMainTab);
    });
    document.querySelectorAll('.main-tab-btn').forEach(btn => {
      const active = btn.dataset.mainTab === activeMainTab;
      btn.className = active
        ? 'main-tab-btn rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-sm sm:text-sm'
        : 'main-tab-btn rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm';
    });
  }

  function renderLockButtons() {
    document.querySelectorAll('.lock-toggle-btn').forEach(btn => {
      btn.textContent = isLocked ? '🔒 Terkunci (Aman)' : '🔓 Mode Edit';
      btn.className = isLocked
        ? 'lock-toggle-btn rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 shadow-sm hover:bg-amber-100'
        : 'lock-toggle-btn rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-sm hover:bg-emerald-100';
    });
  }

  // ---- RENDER EDITOR ----
  function renderEditor() {
    $('editingBadge').classList.toggle('hidden', !form.editingId);
    $('assetTypeSelect').value = form.tipe;
    const baseSlug = slugify([form.oldCode.trim(), form.plainName.trim()].filter(Boolean).join(' '));
    $('autoFilenameOutput').textContent = `${baseSlug}${form.ext}`;

    $('quickPresetsBar').innerHTML = (db.settings.keywordPresets || []).map(p =>
      `<button type="button" data-use-preset="${escapeHtml(p.id)}" class="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100">+ ${escapeHtml(p.name)}</button>`
    ).join('') || '<span class="text-[11px] text-slate-400">Belum ada preset.</span>';

    const allCheckKw = parseKeywords(form.kwRaw).concat(form.appliedKeywords);
    const riskyHits = findRiskyKeywords(allCheckKw);
    if (riskyHits.length) {
      $('riskyKwList').textContent = riskyHits.join(', ');
      $('riskyKwAlert').classList.remove('hidden');
      $('riskyKwAlert').classList.add('flex');
    } else {
      $('riskyKwAlert').classList.add('hidden');
      $('riskyKwAlert').classList.remove('flex');
    }

    $('kwCountBadge').textContent = `${form.appliedKeywords.length} keyword`;
    $('kwStatusBadge').textContent = form.kwApplied ? 'Sudah di-Apply ✓' : 'Belum di-Apply';
    $('kwStatusBadge').className = form.kwApplied
      ? 'rounded-full border border-emerald-300 bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800'
      : 'rounded-full border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800';

    const riskySet = new Set(riskyHits.map(x => x.toLowerCase()));
    $('kwChipsContainer').innerHTML = form.appliedKeywords.length
      ? form.appliedKeywords.map((kw, idx) => {
          const isBad = riskySet.has(kw.toLowerCase());
          return `<span class="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${isBad ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-indigo-200 bg-white text-slate-800'}">
            <span>${escapeHtml(kw)}</span>
            <button type="button" data-rm-kw="${idx}" class="font-bold text-slate-400 hover:text-rose-600">×</button>
          </span>`;
        }).join('')
      : '<span class="text-xs text-slate-400">Belum ada keyword aktif.</span>';

    const allowed = getAgenciesForType(form.tipe);
    $('filteredAgencyHint').textContent = `Tipe ${form.tipe}: menampilkan ${allowed.length} agensi.`;
    let ag = allowed.find(a => a.id === form.selectedAgencyId) || allowed[0];
    if (!ag) return;
    form.selectedAgencyId = ag.id;

    $('agencyTabsContainer').innerHTML = allowed.map(a =>
      `<button type="button" data-select-agency="${escapeHtml(a.id)}" class="rounded-xl px-3 py-1.5 text-xs font-bold ${a.id === ag.id ? 'bg-indigo-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}">${escapeHtml(a.name)}</button>`
    ).join('');

    $('selectedAgencyTitle').textContent = ag.name;
    $('selectedAgencyTypeBadge').textContent = ag.tipe;
    $('selectedAgencyLimits').textContent = `Batas judul: ${ag.maxTitle} • Batas keyword: ${ag.maxKw}`;
    const curTitle = form.titlesByAgency[ag.id] ?? '';
    $('agencyTitleLabel').textContent = ag.name;
    $('agencyTitleInput').value = curTitle;
    $('agencyTitleCount').textContent = curTitle.length;
    $('agencyTitleMax').textContent = ag.maxTitle;

    $('agencyKwOutput').value = form.appliedKeywords.slice(0, ag.maxKw).join(ag.sep);
    $('agencyKwUsed').textContent = Math.min(form.appliedKeywords.length, ag.maxKw);
    $('agencyKwMax').textContent = ag.maxKw;

    $('uploadStatusListContainer').innerHTML = allowed.map(a => {
      const st = getStatusObj(form.statuses, a.id);
      const meta = STATUS_META[st.status];
      return `
        <div class="rounded-xl border border-slate-200 bg-white p-2.5 grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
          <div class="sm:col-span-3 text-xs font-bold text-slate-900">${escapeHtml(a.name)}</div>
          <div class="sm:col-span-3">
            <select data-form-status="${escapeHtml(a.id)}" ${isLocked ? 'disabled' : ''} class="w-full rounded-lg border px-2 py-1.5 text-xs font-semibold ${meta.badge}">
              <option value="BELUM" ${st.status === 'BELUM' ? 'selected' : ''}>Belum Upload</option>
              <option value="UPLOADED" ${st.status === 'UPLOADED' ? 'selected' : ''}>Uploaded</option>
              <option value="APPROVED" ${st.status === 'APPROVED' ? 'selected' : ''}>Approved ✓</option>
              <option value="REJECTED" ${st.status === 'REJECTED' ? 'selected' : ''}>Rejected ✗</option>
            </select>
          </div>
          <div class="sm:col-span-3">
            <input type="date" data-form-date="${escapeHtml(a.id)}" value="${escapeHtml(st.uploadDate)}" ${isLocked ? 'disabled' : ''} class="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs" />
          </div>
          <div class="sm:col-span-3">
            <input type="text" data-form-note="${escapeHtml(a.id)}" value="${escapeHtml(st.note)}" placeholder="Catatan..." class="w-full rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs" />
          </div>
        </div>`;
    }).join('');
  }

  // ---- RENDER ASSETS ----
  function renderAssetsCards() {
    const q = ($('assetSearchInput').value || '').toLowerCase().trim();
    const tf = $('assetTypeFilter').value;
    const sf = $('assetStatusFilter').value;

    const filtered = db.assets.filter(a => {
      if (tf !== 'ALL' && a.tipe !== tf) return false;
      if (sf !== 'ALL') {
        const hasStatus = getAgenciesForType(a.tipe).some(ag => getStatusObj(a.statuses, ag.id).status === sf);
        if (!hasStatus) return false;
      }
      if (!q) return true;
      return `${a.oldCode} ${a.tipe} ${a.plainName} ${a.filename} ${(a.keywords || []).join(' ')}`.toLowerCase().includes(q);
    });

    $('assetsTotalLabel').textContent = filtered.length;
    $('assetsCardsContainer').innerHTML = filtered.length ? filtered.map(a => {
      const baseNoExt = String(a.filename || '').replace(/\.[^.]+$/, '');
      const rows = getAgenciesForType(a.tipe).map(ag => {
        const st = getStatusObj(a.statuses, ag.id);
        const meta = STATUS_META[st.status];
        const rejectBtns = REJECT_CHIPS.map(c =>
          `<button type="button" data-chip-note="${escapeHtml(c)}" data-chip-asset="${escapeHtml(a.id)}" data-chip-agency="${escapeHtml(ag.id)}" class="rounded border border-rose-200 bg-white/80 px-1.5 py-0.5 text-[9px] font-semibold text-rose-700 hover:bg-rose-50">${escapeHtml(c)}</button>`
        ).join('');
        return `
          <div class="rounded-xl border p-2 ${meta.badge}">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] font-bold">${escapeHtml(ag.name)}:</span>
              <select data-inline-asset="${escapeHtml(a.id)}" data-inline-agency="${escapeHtml(ag.id)}" data-inline-field="status" ${isLocked ? 'disabled' : ''} class="rounded border border-black/10 bg-white/80 px-1.5 py-0.5 text-[11px] font-bold text-slate-900">
                <option value="BELUM" ${st.status === 'BELUM' ? 'selected' : ''}>Belum</option>
                <option value="UPLOADED" ${st.status === 'UPLOADED' ? 'selected' : ''}>Uploaded</option>
                <option value="APPROVED" ${st.status === 'APPROVED' ? 'selected' : ''}>Approved ✓</option>
                <option value="REJECTED" ${st.status === 'REJECTED' ? 'selected' : ''}>Rejected ✗</option>
              </select>
              <input type="date" data-inline-asset="${escapeHtml(a.id)}" data-inline-agency="${escapeHtml(ag.id)}" data-inline-field="uploadDate" value="${escapeHtml(st.uploadDate)}" ${isLocked ? 'disabled' : ''} class="rounded border border-black/10 bg-white/80 px-1.5 py-0.5 text-[11px] text-slate-900" />
              <input type="text" data-inline-asset="${escapeHtml(a.id)}" data-inline-agency="${escapeHtml(ag.id)}" data-inline-field="note" value="${escapeHtml(st.note)}" placeholder="Catatan..." class="min-w-[110px] flex-1 rounded border border-black/10 bg-white/80 px-2 py-0.5 text-[11px] text-slate-900" />
            </div>
            ${st.status === 'REJECTED' ? `<div class="mt-1.5 flex flex-wrap gap-1">${rejectBtns}</div>` : ''}
          </div>`;
      }).join('');

      return `
        <article class="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${a.tipe === 'EL' ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-900 text-white'}">${escapeHtml(a.tipe)}</span>
                ${a.oldCode ? `<span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">${escapeHtml(a.oldCode)}</span>` : ''}
              </div>
              <h3 class="mt-1 text-sm font-bold text-slate-900">${escapeHtml(a.plainName || a.filename)}</h3>
              <div class="mt-1 flex flex-wrap items-center gap-1.5">
                <code class="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-indigo-700">${escapeHtml(a.filename)}</code>
                <button type="button" data-copy-text="${escapeHtml(baseNoExt)}" data-copy-label="Nama dasar" class="rounded border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700">Copy Tanpa Ext</button>
              </div>
            </div>
            <div class="flex gap-1.5">
              <button type="button" data-edit-asset="${escapeHtml(a.id)}" class="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">Edit</button>
              <button type="button" data-del-asset="${escapeHtml(a.id)}" ${isLocked ? 'disabled' : ''} class="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-40">Hapus</button>
            </div>
          </div>
          <div class="mt-3 space-y-2">${rows}</div>
        </article>`;
    }).join('') : '<div class="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-400">Tidak ada aset yang cocok.</div>';
  }

  // ---- RENDER RULES ----
  function renderRulesPanel() {
    $('riskyKwManageContainer').innerHTML = (db.settings.riskyKeywords || []).map((kw, i) =>
      `<span class="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
        ${escapeHtml(kw)}
        <button type="button" data-del-risky="${i}" class="font-bold text-rose-500 hover:text-rose-800">×</button>
      </span>`
    ).join('');

    $('presetsManageContainer').innerHTML = (db.settings.keywordPresets || []).map((p, i) =>
      `<div class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
        <div>
          <div class="font-bold text-slate-900">${escapeHtml(p.name)}</div>
          <div class="text-slate-600">${escapeHtml((p.tags || []).join(', '))}</div>
        </div>
        <button type="button" data-del-preset="${i}" class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-bold text-rose-700">Hapus</button>
      </div>`
    ).join('');
  }

  function renderAgenciesTable() {
    $('agenciesTableBody').innerHTML = db.agencies.map(a => `
      <tr>
        <td class="px-3 py-2.5 font-semibold text-slate-900">${escapeHtml(a.name)}</td>
        <td class="px-3 py-2.5"><span class="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800">${escapeHtml(a.tipe)}</span></td>
        <td class="px-3 py-2.5">${a.maxTitle}</td>
        <td class="px-3 py-2.5">${a.maxKw}</td>
        <td class="px-3 py-2.5 text-right">
          <button type="button" data-edit-agency="${escapeHtml(a.id)}" class="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700">Edit</button>
        </td>
      </tr>`).join('');
  }

  function renderBackupPanel() {
    $('pinEnabledToggle').checked = Boolean(db.settings.pinEnabled);
    $('pinStatusText').textContent = db.settings.pinEnabled && /^\d{4}$/.test(db.settings.pinCode || '') ? 'Status: PIN Aktif 🔒' : 'Status: Nonaktif';
    $('sheetsUrlInput').value = db.settings.sheetsUrl || '';
    $('autoBackupSheetsToggle').checked = Boolean(db.settings.autoBackupSheets);
    $('csvOnlyBelumToggle').checked = Boolean(db.settings.csvOnlyBelum);
    const sel = $('csvAgencyFilter');
    sel.innerHTML = '<option value="all">Semua Agensi</option>' + db.agencies.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join('');
  }

  async function sendBackupToSheets(silent) {
    const url = (db.settings.sheetsUrl || '').trim();
    if (!url) return !silent && showToast('Isi URL Web App dulu.');
    const rows = [];
    db.assets.forEach(a => getAgenciesForType(a.tipe).forEach(ag => {
      const st = getStatusObj(a.statuses, ag.id);
      rows.push({
        kode: a.oldCode || '', namaFile: a.filename || '', tipe: a.tipe || 'IL', agensi: ag.name,
        status: st.status, tanggalUpload: st.uploadDate, catatan: st.note,
        judul: (a.titlesByAgency && a.titlesByAgency[ag.id]) || a.plainName || '',
        keyword: (a.keywords || []).slice(0, ag.maxKw).join(ag.sep)
      });
    }));
    try {
      await fetch(url, { method: 'POST', mode: 'no-cors', body: JSON.stringify({ rows }) });
      $('sheetsSyncLog').textContent = `Terkirim ${rows.length} baris ke Sheets.`;
      if (!silent) showToast('Backup Sheets terkirim!');
    } catch {
      if (!silent) showToast('Gagal kirim ke Sheets.');
    }
  }

  async function pullFromSheets() {
    const url = (db.settings.sheetsUrl || '').trim();
    if (!url) return showToast('Isi URL Web App Apps Script dulu.');
    const btn = $('btnPullSheetsNow');
    const prevText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Mengambil...';
    $('sheetsSyncLog').textContent = 'Menghubungi Google Sheets...';

    try {
      const sep = url.includes('?') ? '&' : '?';
      const res = await fetch(`${url}${sep}t=${Date.now()}`, { method: 'GET' });
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.rows)) {
        throw new Error('Format respons Sheets tidak sesuai.');
      }

      const byFile = new Map();
      data.rows.forEach(r => {
        const fname = String(r.namaFile || '').trim();
        if (!fname) return;
        const key = fname.toLowerCase();
        if (!byFile.has(key)) {
          const extMatch = fname.match(/(\.[^.]+)$/);
          byFile.set(key, {
            id: 'asset-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            oldCode: String(r.kode || '').trim(),
            tipe: String(r.tipe || 'IL').toUpperCase() === 'EL' ? 'EL' : 'IL',
            plainName: String(r.judul || fname.replace(/\.[^.]+$/, '')).trim(),
            ext: extMatch ? extMatch[1].toLowerCase() : '.eps',
            filename: fname,
            keywords: parseKeywords(r.keyword || ''),
            titlesByAgency: {},
            statuses: {},
            updatedAt: new Date().toLocaleString('id-ID')
          });
        }
        const item = byFile.get(key);
        const ag = db.agencies.find(a => a.name.toLowerCase() === String(r.agensi || '').trim().toLowerCase());
        if (ag) {
          if (r.judul) item.titlesByAgency[ag.id] = String(r.judul).trim();
          item.statuses[ag.id] = {
            status: STATUS_META[String(r.status || 'BELUM').toUpperCase()] ? String(r.status).toUpperCase() : 'BELUM',
            uploadDate: String(r.tanggalUpload || '').trim(),
            note: String(r.catatan || '').trim()
          };
        }
        const rowKws = parseKeywords(r.keyword || '');
        if (rowKws.length > item.keywords.length) item.keywords = rowKws;
      });

      let mergedCount = 0;
      byFile.forEach((incoming, key) => {
        const idx = db.assets.findIndex(a => String(a.filename || '').toLowerCase() === key);
        if (idx >= 0) {
          const existing = db.assets[idx];
          existing.oldCode = incoming.oldCode || existing.oldCode;
          existing.tipe = incoming.tipe || existing.tipe;
          existing.plainName = existing.plainName || incoming.plainName;
          existing.titlesByAgency = { ...(existing.titlesByAgency || {}), ...incoming.titlesByAgency };
          existing.statuses = { ...(existing.statuses || {}), ...incoming.statuses };
          if (incoming.keywords.length > (existing.keywords || []).length) existing.keywords = incoming.keywords;
          existing.updatedAt = incoming.updatedAt;
        } else {
          db.assets.unshift(incoming);
        }
        mergedCount++;
      });

      saveDB(false);
      renderAssetsCards();
      $('sheetsSyncLog').textContent = `Berhasil mengambil ${data.rows.length} baris (${mergedCount} aset) dari Sheets.`;
      showToast(`Sinkron selesai: ${mergedCount} aset diperbarui!`);
    } catch (err) {
      $('sheetsSyncLog').textContent = `Gagal mengambil data: ${err.message || 'Cek URL & izin Web App.'}`;
      showToast('Gagal mengambil data dari Sheets.');
    } finally {
      btn.disabled = false;
      btn.textContent = prevText;
    }
  }

  function exportCsv(filterId) {
    const onlyBelum = Boolean(db.settings.csvOnlyBelum);
    const rows = [];
    lastExportedTargets = [];
    db.assets.forEach(a => getAgenciesForType(a.tipe).filter(ag => filterId === 'all' || ag.id === filterId).forEach(ag => {
      const st = getStatusObj(a.statuses, ag.id);
      if (onlyBelum && st.status !== 'BELUM') return;
      lastExportedTargets.push({ assetId: a.id, agencyId: ag.id });
      rows.push([
        a.filename,
        (a.titlesByAgency && a.titlesByAgency[ag.id]) || a.plainName || '',
        (a.keywords || []).slice(0, ag.maxKw).join(ag.sep)
      ]);
    }));
    if (!rows.length) return showToast('Tidak ada data untuk di-export.');
    const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = ['Filename,Title,Keywords', ...rows.map(r => r.map(csvCell).join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mikrostok-${filterId}-${todayISO()}.csv`;
    a.click();
    $('btnBulkMarkUploaded').classList.remove('hidden');
    showToast(`CSV diunduh (${rows.length} baris).`);
  }

  // ---- EVENT LISTENERS ----
  document.querySelectorAll('.main-tab-btn').forEach(btn => btn.addEventListener('click', () => {
    activeMainTab = btn.dataset.mainTab;
    renderMainTabs();
    if (activeMainTab === 'assets') renderAssetsCards();
    if (activeMainTab === 'rules') renderRulesPanel();
    if (activeMainTab === 'agencies') renderAgenciesTable();
    if (activeMainTab === 'backup') renderBackupPanel();
  }));

  $('btnToggleTheme').addEventListener('click', () => {
    const order = ['auto', 'dark', 'light'];
    db.settings.theme = order[(order.indexOf(db.settings.theme || 'auto') + 1) % 3];
    saveDB(false); applyTheme();
  });

  document.querySelectorAll('[data-toggle-lock]').forEach(btn => btn.addEventListener('click', () => {
    if (!isLocked) { isLocked = true; renderLockButtons(); renderEditor(); renderAssetsCards(); return; }
    if (db.settings.pinEnabled && /^\d{4}$/.test(db.settings.pinCode || '')) {
      $('pinVerifyInput').value = ''; $('pinVerifyError').classList.add('hidden');
      $('pinModal').classList.remove('hidden'); $('pinModal').classList.add('flex');
    } else { isLocked = false; renderLockButtons(); renderEditor(); renderAssetsCards(); }
  }));

  $('btnClosePinModal').addEventListener('click', () => $('pinModal').classList.add('hidden'));
  $('btnCancelPinModal').addEventListener('click', () => $('pinModal').classList.add('hidden'));
  $('pinVerifyForm').addEventListener('submit', e => {
    e.preventDefault();
    if ($('pinVerifyInput').value === db.settings.pinCode) {
      $('pinModal').classList.add('hidden'); isLocked = false;
      renderLockButtons(); renderEditor(); renderAssetsCards(); showToast('Mode Edit aktif.');
    } else { $('pinVerifyError').classList.remove('hidden'); }
  });

  $('assetTypeSelect').addEventListener('change', e => {
    form.tipe = e.target.value; form.ext = form.tipe === 'EL' ? '.svg' : '.eps';
    $('extSelect').value = form.ext;
    if (!form.editingId) { form.oldCode = getNextCode(form.tipe); $('oldCodeInput').value = form.oldCode; }
    renderEditor();
  });
  $('oldCodeInput').addEventListener('input', e => { form.oldCode = e.target.value; renderEditor(); });
  $('plainNameInput').addEventListener('input', e => { form.plainName = e.target.value; renderEditor(); });
  $('extSelect').addEventListener('change', e => { form.ext = e.target.value; renderEditor(); });
  $('btnCopyFilename').addEventListener('click', () => copyText($('autoFilenameOutput').textContent, 'Nama file'));
  $('btnCopyBaseName').addEventListener('click', () => copyText($('autoFilenameOutput').textContent.replace(/\.[^.]+$/, ''), 'Nama tanpa ekstensi'));

  $('kwRawInput').addEventListener('input', e => { form.kwRaw = e.target.value; form.kwApplied = false; renderEditor(); });
  $('btnApplyKw').addEventListener('click', () => { form.appliedKeywords = parseKeywords(form.kwRaw); form.kwApplied = true; renderEditor(); showToast('Keyword diterapkan.'); });
  $('btnApplyKwDedupe').addEventListener('click', () => {
    const uniq = [...new Set(parseKeywords(form.kwRaw).map(k => k.toLowerCase()))];
    form.appliedKeywords = uniq; form.kwRaw = uniq.join(', '); $('kwRawInput').value = form.kwRaw; form.kwApplied = true; renderEditor();
  });
  $('btnClearKwChips').addEventListener('click', () => { form.appliedKeywords = []; renderEditor(); });
  $('btnRemoveRiskyKw').addEventListener('click', () => {
    const bad = new Set(findRiskyKeywords(parseKeywords(form.kwRaw).concat(form.appliedKeywords)).map(x => x.toLowerCase()));
    form.appliedKeywords = form.appliedKeywords.filter(k => !bad.has(k.toLowerCase()));
    form.kwRaw = parseKeywords(form.kwRaw).filter(k => !bad.has(k.toLowerCase())).join(', ');
    $('kwRawInput').value = form.kwRaw;
    renderEditor();
    showToast('Keyword rawan dihapus!');
  });

  $('quickPresetsBar').addEventListener('click', e => {
    const btn = e.target.closest('[data-use-preset]');
    if (!btn) return;
    const p = (db.settings.keywordPresets || []).find(x => x.id === btn.dataset.usePreset);
    if (!p) return;
    const merged = [...new Set([...form.appliedKeywords, ...p.tags])];
    form.appliedKeywords = merged; form.kwRaw = merged.join(', '); $('kwRawInput').value = form.kwRaw; form.kwApplied = true;
    renderEditor(); showToast(`Preset "${p.name}" ditambahkan.`);
  });

  $('kwChipsContainer').addEventListener('click', e => {
    const btn = e.target.closest('[data-rm-kw]');
    if (!btn) return;
    form.appliedKeywords.splice(Number(btn.dataset.rmKw), 1);
    form.kwRaw = form.appliedKeywords.join(', '); $('kwRawInput').value = form.kwRaw; renderEditor();
  });

  $('agencyTabsContainer').addEventListener('click', e => {
    const btn = e.target.closest('[data-select-agency]');
    if (btn) { form.selectedAgencyId = btn.dataset.selectAgency; renderEditor(); }
  });
  $('agencyTitleInput').addEventListener('input', e => { form.titlesByAgency[form.selectedAgencyId] = e.target.value; renderEditor(); });
  $('btnUsePlainNameTitle').addEventListener('click', () => { form.titlesByAgency[form.selectedAgencyId] = form.plainName; renderEditor(); });
  $('btnCopyTitle').addEventListener('click', () => copyText($('agencyTitleInput').value, 'Title'));
  $('btnCopyKw').addEventListener('click', () => copyText($('agencyKwOutput').value, 'Keywords'));

  $('btnSaveAsset').addEventListener('click', () => {
    const src = [form.oldCode.trim(), form.plainName.trim()].filter(Boolean).join(' ');
    if (!src) return showToast('Isi nama atau kode dulu.');
    const item = {
      id: form.editingId || 'asset-' + Date.now().toString(36),
      oldCode: form.oldCode.trim(), tipe: form.tipe, plainName: form.plainName.trim(),
      ext: form.ext, filename: `${slugify(src)}${form.ext}`,
      keywords: [...form.appliedKeywords], titlesByAgency: { ...form.titlesByAgency },
      statuses: JSON.parse(JSON.stringify(form.statuses)), updatedAt: new Date().toLocaleString('id-ID')
    };
    const idx = db.assets.findIndex(a => a.id === item.id);
    if (idx >= 0) db.assets[idx] = item; else db.assets.unshift(item);
    saveDB(true); showToast('Aset disimpan!');
  });

  $('btnResetForm').addEventListener('click', () => {
    form = { editingId: null, tipe: 'IL', oldCode: getNextCode('IL'), plainName: '', ext: '.eps', kwRaw: '', appliedKeywords: [], kwApplied: true, selectedAgencyId: 'shutterstock', titlesByAgency: {}, statuses: {} };
    $('oldCodeInput').value = form.oldCode; $('plainNameInput').value = ''; $('kwRawInput').value = ''; renderEditor();
  });

  $('btnAddRiskyKw').addEventListener('click', () => {
    const vals = parseKeywords($('newRiskyKwInput').value).map(v => v.toLowerCase());
    if (!vals.length) return;
    db.settings.riskyKeywords = [...new Set([...db.settings.riskyKeywords, ...vals])];
    $('newRiskyKwInput').value = ''; saveDB(false); renderRulesPanel(); renderEditor(); showToast('Keyword rawan ditambahkan.');
  });
  $('riskyKwManageContainer').addEventListener('click', e => {
    const btn = e.target.closest('[data-del-risky]');
    if (!btn) return;
    db.settings.riskyKeywords.splice(Number(btn.dataset.delRisky), 1);
    saveDB(false); renderRulesPanel(); renderEditor();
  });
  $('btnAddPreset').addEventListener('click', () => {
    const name = $('newPresetName').value.trim();
    const tags = parseKeywords($('newPresetTags').value);
    if (!name || !tags.length) return showToast('Isi nama dan keyword preset.');
    db.settings.keywordPresets.push({ id: 'p-' + Date.now().toString(36), name, tags });
    $('newPresetName').value = ''; $('newPresetTags').value = '';
    saveDB(false); renderRulesPanel(); renderEditor(); showToast('Preset disimpan.');
  });
  $('presetsManageContainer').addEventListener('click', e => {
    const btn = e.target.closest('[data-del-preset]');
    if (!btn) return;
    db.settings.keywordPresets.splice(Number(btn.dataset.delPreset), 1);
    saveDB(false); renderRulesPanel(); renderEditor();
  });

  $('assetSearchInput').addEventListener('input', renderAssetsCards);
  $('assetTypeFilter').addEventListener('change', renderAssetsCards);
  $('assetStatusFilter').addEventListener('change', renderAssetsCards);
  $('assetsCardsContainer').addEventListener('click', e => {
    const copyBtn = e.target.closest('[data-copy-text]');
    if (copyBtn) return copyText(copyBtn.dataset.copyText, copyBtn.dataset.copyLabel);
    const chipBtn = e.target.closest('[data-chip-note]');
    if (chipBtn) {
      const a = db.assets.find(x => x.id === chipBtn.dataset.chipAsset);
      if (!a) return;
      if (!a.statuses) a.statuses = {};
      const prev = getStatusObj(a.statuses, chipBtn.dataset.chipAgency);
      prev.note = prev.note ? `${prev.note}, ${chipBtn.dataset.chipNote}` : chipBtn.dataset.chipNote;
      a.statuses[chipBtn.dataset.chipAgency] = prev;
      saveDB(true); renderAssetsCards(); return;
    }
    const editBtn = e.target.closest('[data-edit-asset]');
    if (editBtn) {
      const item = db.assets.find(a => a.id === editBtn.dataset.editAsset);
      if (!item) return;
      form = {
        editingId: item.id, tipe: item.tipe, oldCode: item.oldCode || '', plainName: item.plainName || '',
        ext: item.ext || '.eps', kwRaw: (item.keywords || []).join(', '), appliedKeywords: [...(item.keywords || [])],
        kwApplied: true, selectedAgencyId: getAgenciesForType(item.tipe)[0]?.id || '',
        titlesByAgency: { ...(item.titlesByAgency || {}) }, statuses: JSON.parse(JSON.stringify(item.statuses || {}))
      };
      $('oldCodeInput').value = form.oldCode; $('plainNameInput').value = form.plainName; $('kwRawInput').value = form.kwRaw;
      activeMainTab = 'editor'; renderMainTabs(); renderEditor();
    }
  });

  $('btnSavePin').addEventListener('click', () => {
    const val = $('pinCodeInput').value.trim();
    if (!/^\d{4}$/.test(val)) return showToast('PIN harus 4 angka.');
    db.settings.pinCode = val; db.settings.pinEnabled = true; saveDB(false); renderBackupPanel(); showToast('PIN disimpan!');
  });
  $('pinEnabledToggle').addEventListener('change', e => { db.settings.pinEnabled = e.target.checked; saveDB(false); renderBackupPanel(); });
  $('sheetsUrlInput').addEventListener('input', e => { db.settings.sheetsUrl = e.target.value.trim(); saveDB(false); });
  $('autoBackupSheetsToggle').addEventListener('change', e => { db.settings.autoBackupSheets = e.target.checked; saveDB(false); });
  $('btnPullSheetsNow').addEventListener('click', () => pullFromSheets());
  $('btnBackupSheetsNow').addEventListener('click', () => sendBackupToSheets(false));
  $('csvOnlyBelumToggle').addEventListener('change', e => { db.settings.csvOnlyBelum = e.target.checked; saveDB(false); });
  $('btnExportCsv').addEventListener('click', () => exportCsv($('csvAgencyFilter').value || 'all'));
  $('btnBulkMarkUploaded').addEventListener('click', () => {
    if (!lastExportedTargets.length) return;
    const today = todayISO();
    lastExportedTargets.forEach(({ assetId, agencyId }) => {
      const a = db.assets.find(x => x.id === assetId);
      if (!a) return;
      if (!a.statuses) a.statuses = {};
      a.statuses[agencyId] = { ...getStatusObj(a.statuses, agencyId), status: 'UPLOADED', uploadDate: today };
    });
    saveDB(true);
    $('btnBulkMarkUploaded').classList.add('hidden');
    showToast(`${lastExportedTargets.length} aset ditandai Uploaded!`);
  });

  $('footerYear').textContent = new Date().getFullYear();
  applyTheme();
  checkAppLock();
  form.oldCode = getNextCode('IL');
  $('oldCodeInput').value = form.oldCode;
  renderStats();
  renderLockButtons();
  renderMainTabs();
  renderEditor();
})();