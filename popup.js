import { CONFIG, QUALITY_PRESETS, DEFAULT_OPTIONS } from './config.js';
import { getSystemAccount } from './lib/system.js';
import { createLecturePicker, lectureLabel } from './lib/lecture-picker.js';
import {
  listRecordings, removeRecording, needsAttention, getActiveRecorder, formatBytes, formatDuration,
} from './lib/recordings.js';
import { ICONS, renderIcons } from './lib/icons.js';

const $ = (id) => document.getElementById(id);
const SOURCES = ['screen', 'systemAudio', 'mic'];

let sourceTab = null;
let systemAccount = null;
let picker = null;
let lecture = null;
let titleEdited = false;
let tabTitle = '';
let isMeet = false;
// نوع التسجيل: 'lecture' | 'meeting' | 'free'. null = لسه مااختارش.
// اختيار المدرب هو اللي بيحكم دايمًا: البحث عن المحاضرة بيشتغل بس لما يختار "محاضرة"،
// ولو نتيجته وصلت بعد ما غيّر النوع، مش بتغيّر حاجة غير المحاضرة المحفوظة في الخلفية.
let mode = null;
let localOnly = false; // مش مربوط واختار يسجّل على الجهاز بس
let active = null;
let resolveTab;
const tabReady = new Promise((r) => { resolveTab = r; });

const MODE_HINTS = {
  lecture: 'بيترفع في فولدر المحاضرة على Drive ويتبعت للجروب.',
  meeting: 'اجتماع: من غير جروب ولا محاضرة. بيترفع في فولدر "تسجيلات عامة".',
  free: 'تسجيل حر: من غير جروب ولا محاضرة. بيترفع في فولدر "تسجيلات عامة".',
};

init();

async function init() {
  renderIcons();
  renderQualityOptions();
  $('local-hint').textContent = `في فولدر Downloads/${CONFIG.LOCAL_FOLDER_NAME}`;

  // الزراير بتتوصل قبل أي انتظار، علشان أي ضغطة بدري تتحسب
  for (const btn of document.querySelectorAll('[data-mode]')) btn.addEventListener('click', () => setMode(btn.dataset.mode));
  for (const s of SOURCES) $(`src-${s}`).addEventListener('change', syncSourceRows);
  $('btn-start').addEventListener('click', start);
  $('title').addEventListener('input', () => { titleEdited = true; });
  const link = async () => {
    // الـ popup هيتقفل لما نافذة الربط تفتح، والربط بيكمل في الخلفية
    const res = await chrome.runtime.sendMessage({ type: 'link-system' });
    if (res?.ok) window.close();
  };
  $('btn-link').addEventListener('click', link);
  $('btn-link-again').addEventListener('click', link);
  $('btn-local-only').addEventListener('click', () => {
    localOnly = true;
    showEntry();
  });

  active = await getActiveRecorder();
  if (active) await showActive(active);

  await loadOptions();
  await detectSourceTab();
  await renderSystemAccount();
  await renderRecordings(active?.recId);

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.systemAuth) renderSystemAccount();
    if (changes.recordings) renderRecordings(active?.recId);
  });
}

// أول شاشة: الربط لو مش مربوط، وبعدين "هتسجّل إيه؟" كل مرة
function showEntry() {
  if (active) return;
  const gate = !systemAccount && !localOnly;
  $('link-gate').classList.toggle('hidden', !gate);
  $('mode-view').classList.toggle('hidden', gate || !!mode);
  $('setup-view').classList.toggle('hidden', gate || !mode);
  $('setup-actions').classList.toggle('hidden', gate || !mode);
  $('local-only-note').classList.toggle('hidden', !!systemAccount || gate);
  for (const btn of document.querySelectorAll('[data-mode="lecture"]')) btn.disabled = !systemAccount;
  $('mode-hint').textContent = !mode ? '' : systemAccount ? MODE_HINTS[mode] : 'بيتحفظ على جهازك بس، من غير رفع.';
  if (!systemAccount && mode === 'lecture') setMode(null);
  if (!systemAccount) {
    // مش مربوط: الحفظ على الجهاز بس
    $('save-drive').checked = false;
    $('save-drive').disabled = true;
    $('save-local').checked = true;
  } else {
    $('save-drive').disabled = false;
  }
  chrome.storage.local.get('lastMode').then(({ lastMode }) => {
    for (const btn of document.querySelectorAll('.mode-choice')) btn.classList.toggle('last', btn.dataset.mode === lastMode);
  });
}

function setMode(next) {
  if (next === 'lecture' && !systemAccount) return;
  mode = next;
  for (const btn of document.querySelectorAll('.mode-switch [data-mode]')) btn.setAttribute('aria-checked', String(btn.dataset.mode === mode));
  if (mode) chrome.storage.local.set({ lastMode: mode });
  $('lecture-picker').classList.toggle('hidden', mode !== 'lecture' || !picker);
  if (mode === 'lecture') ensurePicker();
  applyTitle();
  showEntry();
}

// المحاضرة بتتحمّل مرة واحدة بس، أول ما يختار "محاضرة". لو رجع لها بعد ما بدّل، اختياره بيفضل زي ما هو.
async function ensurePicker() {
  if (picker || !systemAccount) return;
  picker = createLecturePicker($('lecture-picker'), {
    onChange(value) {
      lecture = value;
      applyTitle();
    },
  });
  $('lecture-picker').classList.toggle('hidden', mode !== 'lecture');
  await tabReady;
  await picker.load({ meetUrl: sourceTab?.url || '' });
}

function applyTitle() {
  if (titleEdited || !mode) return;
  const date = new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
  const fromTab = isMeet && tabTitle ? `${tabTitle} — ${date}` : '';
  const titles = {
    lecture: lecture ? lectureLabel(lecture) : (fromTab || `محاضرة ${date}`),
    meeting: fromTab || `اجتماع — ${date}`,
    free: `تسجيل — ${date}`,
  };
  $('title').value = titles[mode];
}

function renderQualityOptions() {
  $('quality').innerHTML = Object.entries(QUALITY_PRESETS).map(([key, q]) => `
    <label>
      <input type="radio" name="quality" value="${key}">
      <span class="q-label">${q.label}</span>
      <span class="q-hint">${q.hint}</span>
    </label>`).join('');
}

async function loadOptions() {
  const { lastOptions } = await chrome.storage.local.get('lastOptions');
  const opts = {
    ...DEFAULT_OPTIONS,
    ...lastOptions,
    sources: { ...DEFAULT_OPTIONS.sources, ...lastOptions?.sources },
    save: { ...DEFAULT_OPTIONS.save, ...lastOptions?.save },
  };
  for (const s of SOURCES) $(`src-${s}`).checked = opts.sources[s];
  $('save-local').checked = opts.save.local;
  $('save-drive').checked = opts.save.drive;
  $('opt-autostop').checked = opts.autoStop !== false;
  const quality = document.querySelector(`input[name="quality"][value="${opts.quality}"]`)
    || document.querySelector(`input[name="quality"][value="${DEFAULT_OPTIONS.quality}"]`);
  quality.checked = true;
  syncSourceRows();
}

function syncSourceRows() {
  for (const row of document.querySelectorAll('.source-row')) {
    row.classList.toggle('off', !$(`src-${row.dataset.source}`).checked);
  }
}

async function detectSourceTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const notice = $('tab-notice');
  const isWeb = tab?.url && /^https?:/.test(tab.url);
  isMeet = isWeb && new URL(tab.url).hostname === 'meet.google.com' && /\/[a-z]{3}-[a-z]{4}-[a-z]{3}/.test(tab.url);

  sourceTab = isWeb ? tab : null;
  if (isMeet) {
    notice.className = 'notice notice-ok';
    notice.textContent = '✓ ميتينج Google Meet مفتوح — صوت الطلبة هيتسجّل من الميتينج نفسه.';
  } else if (isWeb) {
    notice.className = 'notice notice-info';
    notice.textContent = 'لو الميتينج في تاب تانية، افتح الإكستنشن وانت واقف على تاب الميتينج علشان صوت الطلبة يتسجّل مضمون.';
  } else {
    notice.className = 'notice notice-warn';
    notice.textContent = 'افتح الإكستنشن من تاب الميتينج علشان صوت الطلبة يتسجّل مضمون.';
  }

  const rawTitle = (tab?.title || '').replace(/^Meet\s*[-–—:]\s*/i, '').trim();
  const looksLikeCode = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(rawTitle) || /google meet/i.test(rawTitle);
  tabTitle = looksLikeCode ? '' : rawTitle;
  resolveTab();
  applyTitle();
}

async function renderSystemAccount() {
  const el = $('system-account');
  systemAccount = await getSystemAccount();
  if (!systemAccount) {
    picker = null;
    lecture = null;
    $('lecture-picker').classList.add('hidden');
    el.classList.add('hidden');
    el.innerHTML = '';
    showEntry();
    return;
  }

  localOnly = false;
  // أثناء التسجيل مفيش "فصل": فصل الحساب في النص يوقف الرفع على Drive
  el.classList.toggle('hidden', !!active);
  el.innerHTML = `<span class="pill pill-ok">✓</span>
    <span class="grow">${escapeHtml(systemAccount.name || systemAccount.email)} <span class="muted ltr">${escapeHtml(systemAccount.email)}</span></span>
    <button class="btn btn-link" id="btn-unlink" type="button">فصل</button>`;
  $('btn-unlink').addEventListener('click', async () => {
    if (!confirm('هتفصل الإكستنشن عن حسابك على السيستم؟ التسجيلات هتتحفظ على الجهاز بس لحد ما تربطها تاني.')) return;
    await chrome.runtime.sendMessage({ type: 'unlink-system' });
  });
  showEntry();
}

function readOptions() {
  return {
    title: $('title').value.trim() || $('title').placeholder,
    sources: Object.fromEntries(SOURCES.map((s) => [s, $(`src-${s}`).checked])),
    save: { local: $('save-local').checked, drive: $('save-drive').checked },
    quality: document.querySelector('input[name="quality"]:checked').value,
    autoStop: $('opt-autostop').checked,
    // السيستم يعرف نوعين بس: المحاضرة، والتسجيل العام (اجتماع أو حر) اللي بيروح "تسجيلات عامة"
    kind: mode === 'lecture' ? 'lecture' : 'meeting',
    mode,
    lecture: mode === 'lecture' ? lecture : null,
  };
}

async function start() {
  const options = readOptions();
  const error = validate(options);
  $('start-error').classList.toggle('hidden', !error);
  $('start-error').textContent = error || '';
  if (error) return;

  const { lastOptions } = await chrome.storage.local.get('lastOptions');
  // أماكن الحفظ اتفرضت لأنه مش مربوط، فمنحفظهاش كاختيار المرة الجاية
  const save = systemAccount ? options.save : (lastOptions?.save || DEFAULT_OPTIONS.save);
  await chrome.storage.local.set({ lastOptions: { ...lastOptions, ...options, save, title: '', lecture: null, kind: 'lecture', mode: null } });

  const res = await chrome.runtime.sendMessage({ type: 'open-recorder', options, sourceTabId: sourceTab?.id ?? null });
  if (!res?.ok) {
    $('start-error').classList.remove('hidden');
    $('start-error').textContent = res?.error || 'حصل خطأ';
    return;
  }
  window.close();
}

function validate(options) {
  if (!mode) return 'اختار هتسجّل إيه: محاضرة ولا اجتماع ولا تسجيل حر.';
  if (!options.sources.screen && !options.sources.systemAudio && !options.sources.mic) {
    return 'لازم تختار حاجة واحدة على الأقل تتسجّل.';
  }
  if (!options.save.local && !options.save.drive) {
    return 'اختار مكان الحفظ: على الجهاز أو Drive الأكاديمية أو الاتنين.';
  }
  if (options.save.drive && !systemAccount) {
    return 'اربط الإكستنشن بحسابك على السيستم الأول، أو شيل علامة الرفع على Drive.';
  }
  if (options.save.drive && options.kind !== 'meeting' && !options.lecture) {
    return 'اختار الجروب والمحاضرة علشان التسجيل يترفع في مكانه الصح.';
  }
  return '';
}

async function showActive(active) {
  $('active-view').classList.remove('hidden');
  $('setup-view').classList.add('hidden');
  $('setup-actions').classList.add('hidden');
  $('btn-focus').addEventListener('click', async () => {
    await chrome.windows.update(active.windowId, { focused: true, state: 'normal' });
    window.close();
  });
  $('btn-stop').addEventListener('click', async () => {
    $('btn-stop').disabled = true;
    await chrome.runtime.sendMessage({ type: 'recorder-stop' });
  });
  $('btn-pause').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'recorder-toggle-pause' });
    refresh();
  });

  const refresh = async () => {
    const status = await chrome.runtime.sendMessage({ type: 'recorder-status' }).catch(() => null);
    if (!status) return;
    $('active-timer').textContent = formatDuration(status.elapsedMs || 0);
    $('active-title').textContent = status.title || '';
    const labels = { ready: 'مستني تختار الشاشة', recording: 'جاري التسجيل', paused: 'متوقف مؤقتًا', finishing: 'بيحفظ ويرفع', done: 'خلص' };
    $('active-label').textContent = labels[status.state] || '';
    $('active-pill').className = `pill ${status.state === 'recording' ? 'pill-rec' : 'pill-warn'}`;
    const live = ['recording', 'paused'].includes(status.state);
    $('btn-stop').classList.toggle('hidden', !live);
    $('btn-pause').classList.toggle('hidden', !live);
    $('btn-pause').innerHTML = status.state === 'paused'
      ? `${ICONS.play} <span>استكمال التسجيل</span>`
      : `${ICONS.pause} <span>إيقاف مؤقت</span>`;
  };
  await refresh();
  setInterval(refresh, 1000);
}

async function renderRecordings(activeRecId) {
  const all = await listRecordings();
  const attention = all.filter((r) => needsAttention(r, activeRecId));
  const recent = all.filter((r) => r.status === 'done').slice(0, 3);

  $('attention').classList.toggle('hidden', !attention.length);
  $('attention-list').innerHTML = attention.map((r) => `
    <div class="list-item">
      <div class="grow">
        <div class="bold">${escapeHtml(r.title)}</div>
        <div class="muted">${statusText(r)} • ${formatBytes(r.bytes)}</div>
      </div>
      <div class="list-actions">
        <button class="btn btn-link" data-resume="${r.id}">استكمال</button>
        <button class="btn btn-link" data-delete="${r.id}" style="color:var(--danger)">حذف</button>
      </div>
    </div>`).join('');

  $('recent').classList.toggle('hidden', !recent.length);
  $('recent-list').innerHTML = recent.map((r) => `
    <div class="list-item">
      <div class="grow">
        <div class="bold">${escapeHtml(r.title)}</div>
        <div class="muted">${new Date(r.createdAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })} • ${formatDuration(r.durationMs)} • ${formatBytes(r.bytes)}</div>
      </div>
      ${r.drive?.webViewLink ? `<a class="btn btn-link" href="${escapeHtml(r.drive.webViewLink)}" target="_blank">Drive</a>` : ''}
    </div>`).join('');

  for (const btn of document.querySelectorAll('[data-resume]')) {
    btn.addEventListener('click', async () => {
      await chrome.runtime.sendMessage({ type: 'open-recorder', recId: btn.dataset.resume });
      window.close();
    });
  }
  for (const btn of document.querySelectorAll('[data-delete]')) {
    btn.addEventListener('click', async () => {
      if (!confirm('هيتمسح التسجيل ده من الجهاز نهائيًا (النسخة اللي على Drive لو موجودة مش هتتمسح). متأكد؟')) return;
      await removeRecording(btn.dataset.delete);
    });
  }
}

function statusText(rec) {
  if (rec.status === 'failed') return rec.error || 'حصل خطأ';
  if (rec.status === 'finishing') return 'لسه ماخلصش حفظ أو رفع';
  return 'اتقطع أثناء التسجيل — اللي اتسجّل محفوظ';
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
