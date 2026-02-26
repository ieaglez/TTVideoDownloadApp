// ─── DOM Elements ───────────────────────────────────────────────────────────────
const form = document.getElementById('downloadForm');
const urlInput = document.getElementById('urlInput');
const downloadBtn = document.getElementById('downloadBtn');
const progressSection = document.getElementById('progressSection');
const progressBarFill = document.getElementById('progressBarFill');
const progressPercent = document.getElementById('progressPercent');
const progressMeta = document.getElementById('progressMeta');
const progressMessage = document.getElementById('progressMessage');
const resultSection = document.getElementById('resultSection');
const resultSuccess = document.getElementById('resultSuccess');
const resultError = document.getElementById('resultError');
const resultFilename = document.getElementById('resultFilename');
const errorMessage = document.getElementById('errorMessage');
const historyList = document.getElementById('historyList');
const refreshBtn = document.getElementById('refreshBtn');
const videoModal = document.getElementById('videoModal');
const modalBackdrop = document.getElementById('modalBackdrop');
const modalClose = document.getElementById('modalClose');
const videoPlayer = document.getElementById('videoPlayer');
const modalFilename = document.getElementById('modalFilename');

// ─── Helpers ────────────────────────────────────────────────────────────────────
function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function timeAgo(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
}

function setLoading(loading) {
    downloadBtn.disabled = loading;
    if (loading) {
        downloadBtn.innerHTML = '<div class="spinner"></div><span>Downloading…</span>';
    } else {
        downloadBtn.innerHTML = `
      <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      <span>Download</span>`;
    }
}

function resetUI() {
    progressSection.classList.add('hidden');
    resultSection.classList.add('hidden');
    resultSuccess.classList.add('hidden');
    resultError.classList.add('hidden');
    progressBarFill.style.width = '0%';
    progressPercent.textContent = '0%';
    progressMeta.textContent = '';
    progressMessage.textContent = 'Preparing download…';
}

// ─── Download Handler ───────────────────────────────────────────────────────────
form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    if (!url) return;

    resetUI();
    setLoading(true);
    progressSection.classList.remove('hidden');

    try {
        // 1. Start the download job
        const res = await fetch('/api/download', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url }),
        });

        const data = await res.json();

        if (data.error) {
            showError(data.error);
            setLoading(false);
            return;
        }

        // 2. Poll for progress
        const jobId = data.jobId;
        await pollJob(jobId);
    } catch (err) {
        showError('Network error. Is the server running?');
    }

    setLoading(false);
});

async function pollJob(jobId) {
    while (true) {
        try {
            const res = await fetch(`/api/jobs/${jobId}`);
            const job = await res.json();

            // Update progress UI
            const pct = Math.min(job.percent || 0, 100);
            progressBarFill.style.width = `${pct}%`;
            progressPercent.textContent = `${Math.round(pct)}%`;

            const meta = [job.speed, job.eta].filter(Boolean).join(' · ');
            progressMeta.textContent = meta;
            progressMessage.textContent = job.message || 'Working…';

            // Check terminal states
            if (job.status === 'done') {
                progressSection.classList.add('hidden');
                resultSection.classList.remove('hidden');
                resultSuccess.classList.remove('hidden');
                resultError.classList.add('hidden');
                resultFilename.textContent = job.filename || 'Video downloaded';
                loadHistory();
                return;
            }

            if (job.status === 'error') {
                showError(job.error || 'Download failed.');
                return;
            }
        } catch {
            // Transient network error, keep polling
        }

        // Wait 500ms before next poll
        await new Promise((r) => setTimeout(r, 500));
    }
}

function showError(msg) {
    progressSection.classList.add('hidden');
    resultSection.classList.remove('hidden');
    resultSuccess.classList.add('hidden');
    resultError.classList.remove('hidden');
    errorMessage.textContent = msg;
}

// ─── History ────────────────────────────────────────────────────────────────────
async function loadHistory() {
    try {
        const res = await fetch('/api/downloads');
        const files = await res.json();

        if (!files.length) {
            historyList.innerHTML =
                '<p class="history-empty">No downloads yet. Paste a TikTok link above to get started!</p>';
            return;
        }

        historyList.innerHTML = files
            .map(
                (f) => `
        <div class="history-item" data-filename="${encodeURIComponent(f.name)}" title="Click to play">
          <div class="history-item-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          </div>
          <div class="history-item-info">
            <div class="history-item-name" title="${f.name}">${f.name}</div>
            <div class="history-item-meta">${formatBytes(f.size)} · ${timeAgo(f.date)}</div>
          </div>
        </div>`
            )
            .join('');
    } catch {
        // silently fail
    }
}

// Event delegation for history item clicks
historyList.addEventListener('click', (e) => {
    const item = e.target.closest('.history-item');
    if (!item) return;
    const filename = decodeURIComponent(item.dataset.filename);
    openVideo(filename);
});

refreshBtn.addEventListener('click', loadHistory);

// ─── Video Player Modal ─────────────────────────────────────────────────────────
function openVideo(filename) {
    videoPlayer.src = `/api/downloads/${encodeURIComponent(filename)}`;
    modalFilename.textContent = filename;
    videoModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    videoPlayer.play();
}

function closeVideo() {
    videoPlayer.pause();
    videoPlayer.src = '';
    videoModal.classList.add('hidden');
    document.body.style.overflow = '';
}

modalClose.addEventListener('click', closeVideo);
modalBackdrop.addEventListener('click', closeVideo);
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !videoModal.classList.contains('hidden')) {
        closeVideo();
    }
});

// Load history on page load
loadHistory();
