const express = require('express');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const app = express();
const PORT = 3000;
const DOWNLOAD_DIR = path.join(os.homedir(), 'Downloads', 'tiktok');

// Ensure download directory exists
if (!fs.existsSync(DOWNLOAD_DIR)) {
  fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── In-memory job store ────────────────────────────────────────────────────────
const jobs = new Map();

// Clean up old jobs after 10 minutes
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [id, job] of jobs) {
    if (job.updatedAt < cutoff) jobs.delete(id);
  }
}, 60_000);

// ─── Validate supported URLs ────────────────────────────────────────────────────
const SUPPORTED_HOSTS = [
  // TikTok
  'www.tiktok.com', 'tiktok.com', 'vm.tiktok.com', 'm.tiktok.com', 'vt.tiktok.com',
  // YouTube
  'www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtube-nocookie.com',
];

function isValidUrl(url) {
  try {
    const parsed = new URL(url);
    return SUPPORTED_HOSTS.includes(parsed.hostname);
  } catch {
    return false;
  }
}

function getSourceLabel(url) {
  try {
    const host = new URL(url).hostname;
    if (host.includes('tiktok')) return 'TikTok';
    if (host.includes('youtu')) return 'YouTube';
    return 'Video';
  } catch {
    return 'Video';
  }
}

// ─── POST /api/download ────────────────────────────────────────────────────────
// Starts a download job and returns the job ID immediately.
app.post('/api/download', (req, res) => {
  const { url } = req.body;

  if (!url || !isValidUrl(url)) {
    return res.status(400).json({ error: 'Please provide a valid TikTok or YouTube URL.' });
  }

  const jobId = crypto.randomUUID();
  const job = {
    id: jobId,
    url,
    status: 'starting',
    message: 'Starting download…',
    percent: 0,
    speed: '',
    eta: '',
    filename: null,
    error: null,
    updatedAt: Date.now(),
  };
  jobs.set(jobId, job);

  // Return job ID immediately
  res.json({ jobId });

  // Spawn yt-dlp in background
  const ytdlp = spawn('yt-dlp', [
    '--newline',
    '--progress-template', '%(progress._percent_str)s %(progress._speed_str)s %(progress._eta_str)s',
    '-o', path.join(DOWNLOAD_DIR, '%(title)s [%(id)s].%(ext)s'),
    '--merge-output-format', 'mp4',
    '--cookies-from-browser', 'chrome',
    '--socket-timeout', '60',
    url,
  ]);

  ytdlp.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split('\n').filter(Boolean);
    for (const line of lines) {
      console.log('[yt-dlp]', line);

      // Forward extraction status messages
      const extractMatch = line.match(/\[(\w+)\]\s+(.+)/);
      if (extractMatch) {
        const [, tag, msg] = extractMatch;
        if (tag === 'TikTok' || tag === 'youtube' || tag === 'Youtube') {
          job.status = 'resolving';
          job.message = msg.substring(0, 80);
          job.updatedAt = Date.now();
        } else if (tag === 'info') {
          job.status = 'resolving';
          job.message = msg.substring(0, 80);
          job.updatedAt = Date.now();
        }
      }

      // Extract download destination
      const destMatch = line.match(/\[download\] Destination:\s*(.+)/);
      const mergeMatch = line.match(/\[Merger\] Merging formats into "(.+)"/);
      const alreadyMatch = line.match(/\[download\] (.+\.mp4) has already been downloaded/);

      if (destMatch) {
        job.filename = path.basename(destMatch[1]);
        job.status = 'downloading';
        job.message = 'Downloading video…';
        job.updatedAt = Date.now();
      } else if (mergeMatch) {
        job.filename = path.basename(mergeMatch[1]);
        job.updatedAt = Date.now();
      } else if (alreadyMatch) {
        job.filename = path.basename(alreadyMatch[1]);
        job.percent = 100;
        job.updatedAt = Date.now();
      }

      // Parse progress percentage
      const progressMatch = line.match(/([\d.]+)%/);
      if (progressMatch) {
        const parts = line.trim().split(/\s+/);
        job.status = 'downloading';
        job.message = 'Downloading video…';
        job.percent = parseFloat(progressMatch[1]) || 0;
        job.speed = parts[1] || '';
        job.eta = parts[2] || '';
        job.updatedAt = Date.now();
      }
    }
  });

  ytdlp.stderr.on('data', (chunk) => {
    const text = chunk.toString().trim();
    if (text) {
      console.error('[yt-dlp stderr]', text);
      if (text.includes('Extracting cookies')) {
        job.status = 'resolving';
        job.message = 'Extracting browser cookies…';
        job.updatedAt = Date.now();
      } else if (text.includes('Extracted')) {
        job.status = 'resolving';
        job.message = 'Cookies loaded. Resolving video…';
        job.updatedAt = Date.now();
      }
    }
  });

  ytdlp.on('close', (code) => {
    if (code === 0) {
      job.status = 'done';
      job.percent = 100;
      job.message = 'Download complete!';
      console.log(`✅ Download complete: ${job.filename}`);
    } else {
      job.status = 'error';
      job.error = `yt-dlp exited with code ${code}. Check the console for details.`;
      console.error(`❌ yt-dlp exited with code ${code}`);
    }
    job.updatedAt = Date.now();
  });

  ytdlp.on('error', (err) => {
    job.status = 'error';
    job.error = `Failed to start yt-dlp: ${err.message}`;
    job.updatedAt = Date.now();
  });
});

// ─── GET /api/jobs/:id ─────────────────────────────────────────────────────────
// Client polls this endpoint for progress.
app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }
  res.json(job);
});

// ─── GET /api/downloads ────────────────────────────────────────────────────────
app.get('/api/downloads', (req, res) => {
  try {
    const files = fs.readdirSync(DOWNLOAD_DIR)
      .filter((f) => f.endsWith('.mp4'))
      .map((f) => {
        const stat = fs.statSync(path.join(DOWNLOAD_DIR, f));
        return {
          name: f,
          size: stat.size,
          date: stat.mtime,
        };
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    res.json(files);
  } catch {
    res.json([]);
  }
});

// ─── GET /api/downloads/:filename ──────────────────────────────────────────────
app.get('/api/downloads/:filename', (req, res) => {
  const filePath = path.join(DOWNLOAD_DIR, req.params.filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  res.sendFile(filePath);
});

// ─── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n  🎬  TikTok Video Downloader`);
  console.log(`  ──────────────────────────`);
  console.log(`  Server running at  http://localhost:${PORT}`);
  console.log(`  Downloads saved to ${DOWNLOAD_DIR}\n`);
});
