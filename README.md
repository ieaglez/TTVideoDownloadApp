# 🎬 TikTok Video Downloader

A sleek local web app to download TikTok videos. Paste a link, hit download, and watch the progress in real time.

![UI Screenshot](https://img.shields.io/badge/UI-Dark%20Glassmorphism-blueviolet)

## Features

- **Paste & Download** — drop any TikTok video URL and get the `.mp4`
- **Real-time progress** — see percentage, speed, and ETA as it downloads
- **In-app playback** — click any video in your history to watch it instantly
- **Download history** — browse all previously downloaded videos
- **Premium UI** — dark glassmorphic design with animated gradient orbs

## Prerequisites

- **Node.js** (v18+)
- **yt-dlp** — install via Homebrew:
  ```bash
  brew install yt-dlp
  ```
- **Google Chrome** — must have visited TikTok at least once (cookies are used for authentication)

## Quick Start

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/TTVideoDownloadApp.git
cd TTVideoDownloadApp

# Install dependencies
npm install

# Start the server
npm start
```

Open **http://localhost:3000** and paste a TikTok video URL.

Videos are saved to `~/Downloads/tiktok/`.

## How It Works

1. **You paste** a TikTok URL in the browser UI
2. **Express server** spawns `yt-dlp` with your Chrome cookies for auth
3. **Client polls** the server every 500ms for real-time progress
4. **Video is saved** to `~/Downloads/tiktok/` as an `.mp4`

## Tech Stack

| Layer    | Tech                          |
|----------|-------------------------------|
| Backend  | Node.js, Express              |
| Frontend | Vanilla HTML/CSS/JS           |
| Engine   | yt-dlp (via CLI)              |
| Design   | Dark glassmorphism, Inter font |

## License

MIT
