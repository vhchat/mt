(function () {
  'use strict';

  const PIN_KEY = 'vector_checker_pin_cfg_v4';
  const $ = id => document.getElementById(id);
  let currentReports = [];
  let toastTimer = null;

  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }

  // ---- LAYAR KUNCI SANDI / PIN ----
  function loadPinCfg() {
    try {
      const raw = localStorage.getItem(PIN_KEY);
      if (!raw) return { enabled: false, pin: '' };
      const p = JSON.parse(raw);
      return { enabled: Boolean(p.enabled), pin: String(p.pin || '') };
    } catch {
      return { enabled: false, pin: '' };
    }
  }

  function savePinCfg(cfg) {
    localStorage.setItem(PIN_KEY, JSON.stringify(cfg));
  }

  function showLockScreen() {
    const cfg = loadPinCfg();
    if (!cfg.enabled || !cfg.pin) {
      $('lockScreen').classList.add('hidden');
      return;
    }
    $('lockPinInput').value = '';
    $('lockError').classList.add('hidden');
    $('lockScreen').classList.remove('hidden');
    setTimeout(() => $('lockPinInput').focus(), 50);
  }

  $('lockForm').addEventListener('submit', e => {
    e.preventDefault();
    const cfg = loadPinCfg();
    if ($('lockPinInput').value === cfg.pin) {
      $('lockScreen').classList.add('hidden');
      showToast('Berhasil dibuka.');
    } else {
      $('lockError').classList.remove('hidden');
    }
  });

  $('btnLockNow').addEventListener('click', () => {
    const cfg = loadPinCfg();
    if (!cfg.enabled || !cfg.pin) {
      $('pinSettingsModal').classList.remove('hidden');
      $('pinSettingsModal').classList.add('flex');
      showToast('Aktifkan sandi terlebih dahulu.');
      return;
    }
    showLockScreen();
  });

  $('btnOpenPinSettings').addEventListener('click', () => {
    const cfg = loadPinCfg();
    $('enablePinToggle').checked = cfg.enabled;
    $('newPinInput').value = cfg.pin;
    $('pinSettingsModal').classList.remove('hidden');
    $('pinSettingsModal').classList.add('flex');
  });

  $('btnClosePinSettings').addEventListener('click', () => {
    $('pinSettingsModal').classList.add('hidden');
    $('pinSettingsModal').classList.remove('flex');
  });

  $('btnSavePinSettings').addEventListener('click', () => {
    const enabled = $('enablePinToggle').checked;
    const pin = $('newPinInput').value.trim();
    if (enabled && !pin) {
      showToast('Masukkan sandi/PIN minimal 1 karakter.');
      return;
    }
    savePinCfg({ enabled, pin });
    $('pinSettingsModal').classList.add('hidden');
    $('pinSettingsModal').classList.remove('flex');
    showToast(enabled ? 'Kunci sandi diaktifkan.' : 'Kunci sandi dimatikan.');
  });

  // ---- UTILITAS FILE ----
  function formatSize(bytes) {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    return (bytes / 1024).toFixed(0) + ' KB';
  }

  function getBaseName(filename) {
    return filename.replace(/\.[^.]+$/, '');
  }

  function getExt(filename) {
    const m = filename.match(/\.([^.]+)$/);
    return m ? m[1].toLowerCase() : '';
  }

  function slugify(str) {
    return String(str || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'asset';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function readImageDimensions(file) {
    return new Promise(resolve => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const res = { width: img.naturalWidth, height: img.naturalHeight, ok: true };
        URL.revokeObjectURL(url);
        resolve(res);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ width: 0, height: 0, ok: false });
      };
      img.src = url;
    });
  }

  // ---- ANALISIS EPS ----
  function analyzeEpsText(text) {
    const head = text.slice(0, 8000);
    const epsfMatch = head.match(/%!PS-Adobe-([0-9.]+)\s+EPSF-([0-9.]+)/i);
    const creatorMatch = head.match(/%%Creator:\s*([^\r\n]+)/i);
    const bboxMatch = head.match(/%%(?:HiRes)?BoundingBox:\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)/i);

    let widthPt = 0, heightPt = 0;
    if (bboxMatch) {
      widthPt = Math.round(Math.abs(parseFloat(bboxMatch[3]) - parseFloat(bboxMatch[1])));
      heightPt = Math.round(Math.abs(parseFloat(bboxMatch[4]) - parseFloat(bboxMatch[2])));
    }

    const rasterIndicators = [];
    if (/\/DCTDecode/i.test(text)) rasterIndicators.push('JPEG/DCTDecode');
    if (/\/FlateDecode/i.test(text) && /\bimage\b|\bcolorimage\b/i.test(text)) rasterIndicators.push('Bitmap FlateDecode');
    if (/%%BeginBinary:|%%BeginData:.*Binary/i.test(text)) rasterIndicators.push('Data biner/raster');
    if (/\bcolorimage\b/i.test(text)) rasterIndicators.push('colorimage');
    if (/^[^%]*\bimage\b\s*$/im.test(text)) rasterIndicators.push('perintah image');

    const curvetoCount = (text.match(/\b(?:curveto|c|C|v|V|y|Y)\b/g) || []).length;
    const linetoCount = (text.match(/\b(?:lineto|l|L)\b/g) || []).length;

    return {
      isEpsHeader: Boolean(epsfMatch),
      psVersion: epsfMatch ? `PS ${epsfMatch[1]} / EPSF ${epsfMatch[2]}` : 'Tidak standar',
      creator: creatorMatch ? creatorMatch[1].trim() : 'Tidak terdeteksi',
      widthPt,
      heightPt,
      hasRaster: rasterIndicators.length > 0,
      rasterIndicators,
      totalNodes: curvetoCount + linetoCount
    };
  }

  // ---- ANALISIS SVG (CANVA ELEMENTS) ----
  function analyzeSvgText(text) {
    const hasSvgTag = /<svg[\s>]/i.test(text);
    const viewBoxMatch = text.match(/viewBox=["']([^"']+)["']/i);
    const hasTextTag = /<text[\s>]|<tspan[\s>]/i.test(text);
    const hasImageTag = /<image[\s>]|data:image\//i.test(text);
    const hasFilterTag = /<filter[\s>]|feGaussianBlur|feDropShadow/i.test(text);
    const hasStyleBlend = /mix-blend-mode/i.test(text);
    const pathCount = (text.match(/<path[\s>]/gi) || []).length;

    return {
      hasSvgTag,
      viewBox: viewBoxMatch ? viewBoxMatch[1] : null,
      hasTextTag,
      hasImageTag,
      hasFilterTag,
      hasStyleBlend,
      pathCount
    };
  }

  // ---- PROSES FILE ----
  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const vectorFiles = [];
    const jpgMap = new Map();

    for (const f of files) {
      const ext = getExt(f.name);
      if (ext === 'eps' || ext === 'svg') {
        vectorFiles.push(f);
      } else if (ext === 'jpg' || ext === 'jpeg') {
        jpgMap.set(getBaseName(f.name).toLowerCase(), f);
      }
    }

    if (!vectorFiles.length) {
      showToast('Pilih minimal 1 file .eps atau .svg.');
      return;
    }

    $('resultsContainer').innerHTML = '<div class="rounded-2xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-500">Sedang memeriksa file...</div>';

    const reports = [];
    const minMagnific = 0.5 * 1024 * 1024;
    const maxMagnific = 80 * 1024 * 1024;

    for (const vf of vectorFiles) {
      const ext = getExt(vf.name);
      const base = getBaseName(vf.name);
      const checks = [];
      let status = 'OK';

      if (ext === 'eps') {
        const jpg = jpgMap.get(base.toLowerCase()) || null;
        const sliceBlob = vf.size > 12 * 1024 * 1024 ? vf.slice(0, 12 * 1024 * 1024) : vf;
        const text = await sliceBlob.text();
        const info = analyzeEpsText(text);

        if (!info.isEpsHeader) {
          checks.push({ level: 'FAIL', text: `Header EPS tidak standar (${info.psVersion}).` });
          status = 'FAIL';
        } else {
          checks.push({ level: 'OK', text: `Header valid: ${info.psVersion} • Creator: ${info.creator}` });
        }

        if (vf.size > maxMagnific) {
          checks.push({ level: 'FAIL', text: `Ukuran EPS melebihi 80 MB (${formatSize(vf.size)}).` });
          status = 'FAIL';
        } else if (vf.size < minMagnific) {
          checks.push({ level: 'WARN', text: `Ukuran EPS kecil (${formatSize(vf.size)}): di bawah 0,5 MB Magnific/Freepik. Klik tombol Perbesar (≥ 550 KB).` });
          if (status === 'OK') status = 'WARN';
        } else {
          checks.push({ level: 'OK', text: `Ukuran EPS aman: ${formatSize(vf.size)}.` });
        }

        if (info.widthPt > 0 && info.heightPt > 0) {
          const mp = (info.widthPt * info.heightPt) / 1_000_000;
          if (mp < 4) {
            checks.push({ level: 'WARN', text: `BoundingBox ${info.widthPt} × ${info.heightPt} pt (${mp.toFixed(1)} MP) — di bawah standar 4 MP Shutterstock.` });
            if (status === 'OK') status = 'WARN';
          } else {
            checks.push({ level: 'OK', text: `BoundingBox aman: ${info.widthPt} × ${info.heightPt} pt (${mp.toFixed(1)} MP).` });
          }
        }

        if (info.hasRaster) {
          checks.push({ level: 'FAIL', text: `Terdeteksi RASTER tertanam (${info.rasterIndicators.join(', ')}). Rawan reject / dikira AI!` });
          status = 'FAIL';
        } else {
          checks.push({ level: 'OK', text: 'Vektor murni: tidak ditemukan raster/bitmap tertanam.' });
        }

        if (info.totalNodes > 25000) {
          checks.push({ level: 'WARN', text: `Node sangat padat (~${info.totalNodes.toLocaleString('id-ID')} segmen). Rawan dikira auto-trace AI.` });
          if (status === 'OK') status = 'WARN';
        } else {
          checks.push({ level: 'OK', text: `Kepadatan node normal (~${info.totalNodes.toLocaleString('id-ID')} segmen).` });
        }

        if (jpg) {
          const dim = await readImageDimensions(jpg);
          if (!dim.ok) {
            checks.push({ level: 'FAIL', text: `Pasangan JPG (${jpg.name}) gagal dibaca.` });
            status = 'FAIL';
          } else {
            const sideOk = dim.width >= 2000 && dim.width <= 10000 && dim.height >= 2000 && dim.height <= 10000;
            const sizeOk = jpg.size >= minMagnific && jpg.size <= maxMagnific;
            if (sideOk && sizeOk) {
              checks.push({ level: 'OK', text: `Pasangan JPG cocok: ${dim.width} × ${dim.height} px (${formatSize(jpg.size)}).` });
            } else {
              checks.push({ level: 'WARN', text: `JPG (${dim.width} × ${dim.height} px, ${formatSize(jpg.size)}): cek syarat Magnific (2.000–10.000 px, 0,5–80 MB).` });
              if (status === 'OK') status = 'WARN';
            }
          }
        } else {
          checks.push({ level: 'WARN', text: 'Belum ada file .jpg pasangan (wajib untuk Magnific / Freepik).' });
          if (status === 'OK') status = 'WARN';
        }

        reports.push({
          type: 'EPS',
          file: vf,
          jpgFile: jpg,
          baseName: base,
          size: vf.size,
          status,
          checks,
          needsPad: vf.size < minMagnific
        });

      } else if (ext === 'svg') {
        const text = await vf.text();
        const info = analyzeSvgText(text);

        if (!info.hasSvgTag) {
          checks.push({ level: 'FAIL', text: 'Tag <svg> tidak ditemukan. File SVG rusak atau tidak valid.' });
          status = 'FAIL';
        } else {
          checks.push({ level: 'OK', text: `SVG valid • Jumlah <path>: ${info.pathCount}` });
        }

        if (info.viewBox) {
          checks.push({ level: 'OK', text: `viewBox terdeteksi: ${info.viewBox}` });
        } else {
          checks.push({ level: 'WARN', text: 'viewBox tidak ditemukan (tambahkan/pastikan aktif saat ekspor dari Affinity).' });
          if (status === 'OK') status = 'WARN';
        }

        if (info.hasTextTag) {
          checks.push({ level: 'FAIL', text: 'Ditemukan tag <text> / teks aktif! Wajib Convert to Curves di Affinity sebelum upload ke Canva.' });
          status = 'FAIL';
        } else {
          checks.push({ level: 'OK', text: 'Aman: tidak ada teks hidup (<text>).' });
        }

        if (info.hasImageTag) {
          checks.push({ level: 'FAIL', text: 'Ditemukan gambar raster/bitmap (<image>) tertanam di dalam SVG!' });
          status = 'FAIL';
        } else {
          checks.push({ level: 'OK', text: 'Vektor murni: tidak ada bitmap tertanam.' });
        }

        if (info.hasFilterTag || info.hasStyleBlend) {
          checks.push({ level: 'WARN', text: 'Ditemukan <filter> (blur/drop shadow) atau blend mode. Rawan tidak tampil benar di Canva.' });
          if (status === 'OK') status = 'WARN';
        } else {
          checks.push({ level: 'OK', text: 'Bebas filter blur/shadow berisiko.' });
        }

        reports.push({
          type: 'SVG',
          file: vf,
          jpgFile: null,
          baseName: base,
          size: vf.size,
          status,
          checks,
          needsPad: false
        });
      }
    }

    currentReports = reports;
    renderReports();
  }

  // ---- RENDER HASIL ----
  function renderReports() {
    let ok = 0, warn = 0, fail = 0;
    currentReports.forEach(r => {
      if (r.status === 'OK') ok++;
      else if (r.status === 'WARN') warn++;
      else fail++;
    });

    $('statTotal').textContent = String(currentReports.length);
    $('statOk').textContent = String(ok);
    $('statWarn').textContent = String(warn);
    $('statFail').textContent = String(fail);

    $('summaryBar').classList.remove('hidden');
    $('summaryBar').classList.add('grid');
    $('renameZipBar').classList.remove('hidden');

    $('resultsContainer').innerHTML = currentReports.map((r, idx) => {
      const typeBadge = r.type === 'SVG'
        ? '<span class="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">SVG • Canva</span>'
        : '<span class="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">EPS</span>';

      const statusBadge =
        r.status === 'OK'
          ? '<span class="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">Aman ✓</span>'
          : r.status === 'WARN'
            ? '<span class="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">Perlu Cek !</span>'
            : '<span class="rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800">Berisiko Reject ✗</span>';

      const ext = r.type === 'SVG' ? '.svg' : '.eps';

      const listHtml = r.checks.map(c => {
        const cls = c.level === 'OK' ? 'text-emerald-600' : c.level === 'WARN' ? 'text-amber-600' : 'text-rose-600';
        const icon = c.level === 'OK' ? '✓' : c.level === 'WARN' ? '!' : '✗';
        return `<li class="flex items-start gap-2 text-xs text-slate-700"><span class="mt-0.5 font-bold ${cls}">${icon}</span><span>${escapeHtml(c.text)}</span></li>`;
      }).join('');

      return `
        <article class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div class="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                ${typeBadge}
                <span class="text-[11px] text-slate-500">${formatSize(r.size)}${r.jpgFile ? ' + JPG ✓' : ''}</span>
              </div>
              <div class="mt-2 flex items-center gap-2">
                <input type="text" data-rename-idx="${idx}" value="${escapeHtml(r.baseName)}" class="w-full max-w-md rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-mono text-xs font-bold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none" />
                <span class="font-mono text-xs font-semibold text-slate-500">${ext}${r.jpgFile ? ' & .jpg' : ''}</span>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              ${statusBadge}
            </div>
          </div>
          <ul class="space-y-1.5 border-t border-slate-100 pt-3">${listHtml}</ul>
          <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            ${r.needsPad ? `<button type="button" data-pad-idx="${idx}" class="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700">Perbesar EPS &amp; Download (≥ 550 KB)</button>` : ''}
            ${r.type === 'EPS' ? `<button type="button" data-zip-idx="${idx}" class="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700">Zip (${r.jpgFile ? '.eps + .jpg' : '.eps'})</button>` : ''}
            <button type="button" data-dl-renamed="${idx}" class="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50">Download Rename</button>
          </div>
        </article>`;
    }).join('');

    $('resultsContainer').querySelectorAll('[data-rename-idx]').forEach(inp => {
      inp.addEventListener('input', e => {
        const i = Number(inp.dataset.renameIdx);
        if (currentReports[i]) currentReports[i].baseName = e.target.value;
      });
    });

    $('resultsContainer').querySelectorAll('[data-pad-idx]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = currentReports[Number(btn.dataset.padIdx)];
        if (!r) return;
        const blob = await buildPaddedEpsBlob(r.file, 560 * 1024);
        triggerDownload(blob, `${slugify(r.baseName)}.eps`);
        showToast('EPS ≥ 560 KB diunduh!');
      });
    });

    $('resultsContainer').querySelectorAll('[data-zip-idx]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = currentReports[Number(btn.dataset.zipIdx)];
        if (!r) return;
        if (typeof JSZip === 'undefined') {
          showToast('Library ZIP gagal dimuat. Cek koneksi internet.');
          return;
        }
        const cleanBase = slugify(r.baseName);
        const zip = new JSZip();
        const epsBlob = r.needsPad ? await buildPaddedEpsBlob(r.file, 560 * 1024) : r.file;
        zip.file(`${cleanBase}.eps`, epsBlob);
        if (r.jpgFile) zip.file(`${cleanBase}.jpg`, r.jpgFile);
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        triggerDownload(zipBlob, `${cleanBase}.zip`);
        showToast(`Berhasil zip ${cleanBase}.zip!`);
      });
    });

    $('resultsContainer').querySelectorAll('[data-dl-renamed]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = currentReports[Number(btn.dataset.dlRenamed)];
        if (!r) return;
        const cleanBase = slugify(r.baseName);
        const ext = r.type === 'SVG' ? '.svg' : '.eps';
        triggerDownload(r.file, `${cleanBase}${ext}`);
        if (r.jpgFile) {
          setTimeout(() => triggerDownload(r.jpgFile, `${cleanBase}.jpg`), 300);
        }
        showToast('File rename diunduh!');
      });
    });
  }

  async function buildPaddedEpsBlob(file, targetBytes) {
    const originalText = await file.text();
    const currentBytes = new TextEncoder().encode(originalText).length;
    const needed = targetBytes - currentBytes;
    if (needed <= 0) return file;

    const commentLine = '% PostScript vector document comment — clean vector paths preserved.\n';
    const repeatCount = Math.ceil(needed / commentLine.length);
    const paddingBlock = '\n' + commentLine.repeat(repeatCount);

    let updatedText = originalText;
    const eofIdx = originalText.lastIndexOf('%%EOF');
    if (eofIdx !== -1) {
      updatedText = originalText.slice(0, eofIdx) + paddingBlock + originalText.slice(eofIdx);
    } else {
      updatedText = originalText + paddingBlock + '%%EOF\n';
    }
    return new Blob([updatedText], { type: 'application/postscript' });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---- EVENT LISTENERS ----
  $('fileInput').addEventListener('change', e => handleFiles(e.target.files));

  ['dragenter', 'dragover'].forEach(evt => {
    $('dropzone').addEventListener(evt, e => {
      e.preventDefault();
      $('dropzone').classList.add('border-indigo-600', 'bg-indigo-100/60');
    });
  });

  ['dragleave', 'drop'].forEach(evt => {
    $('dropzone').addEventListener(evt, e => {
      e.preventDefault();
      $('dropzone').classList.remove('border-indigo-600', 'bg-indigo-100/60');
    });
  });

  $('dropzone').addEventListener('drop', e => {
    if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
  });

  $('btnApplyBatchName').addEventListener('click', () => {
    const raw = $('batchBaseNameInput').value.trim();
    if (!raw) return showToast('Isi nama dasar dulu.');
    const clean = slugify(raw);
    currentReports.forEach((r, idx) => {
      r.baseName = currentReports.length === 1 ? clean : `${clean}-${idx + 1}`;
    });
    renderReports();
    showToast('Nama file diterapkan ke semua.');
  });

  $('btnClearAll').addEventListener('click', () => {
    currentReports = [];
    $('fileInput').value = '';
    $('resultsContainer').innerHTML = '';
    $('summaryBar').classList.add('hidden');
    $('summaryBar').classList.remove('grid');
    $('renameZipBar').classList.add('hidden');
  });

  showLockScreen();
})();
