<!-- NotDev Cloud Manager | Version 2.1.8 -->
<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:2563eb,50:7c3aed,100:06b6d4&height=230&section=header&text=NotDev%20Cloud%20Manager&fontSize=48&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=One%20Dashboard.%20Multiple%20Clouds.%20Full%20Control.&descAlignY=60&descSize=16" alt="NotDev Cloud Manager" />
</p>
<p align="center">
  <a href="#-english"><img src="https://img.shields.io/badge/English-2563eb?style=for-the-badge" alt="English" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge" alt="GPL-3.0 License" /></a>
</p>
<p align="center">
  <img src="https://img.shields.io/badge/Version-2.1.8-7c3aed?style=flat-square" alt="Version 2.1.8" />
  <img src="https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-22+-43853d?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 22+" />
</p>

---

<div dir="ltr" align="left">

# ☁️ NotDev Cloud Manager
**One dashboard for files, multiple cloud providers, and server-side downloads.**

NotDev Cloud Manager is a self-hosted file manager that brings multiple storage providers together in one interface. Upload, browse, move, download, and organize files without switching between separate provider dashboards.

## ✨ Key Features

<table>
<tr>
<td width="50%" valign="top">

### 🗂️ File Management
- Dedicated folders for cloud accounts
- Create, rename, move, and delete files and folders
- Grid/list views, search, and favorites
- Local storage and multiple accounts per provider
</td>
<td width="50%" valign="top">

### ☁️ Multi-Cloud Storage
- Google Drive
- Telegram (Bot API & MTProto)
- Hugging Face
- Backblaze B2
- Koofr (WebDAV)
- GitHub Releases
</td>
</tr>
<tr>
<td width="50%" valign="top">

### 📥 Download Tools
- Remote Upload from direct HTTP/HTTPS URLs
- YouTube downloads powered by yt-dlp
- Torrent downloads via Magnet links or `.torrent` files
- Select individual files from a torrent
</td>
<td width="50%" valign="top">

### 🛡️ Security & Control
- Self-hosted deployment
- Password-based login and secure sessions
- Scoped API tokens for read, write, delete, and backup
- JSON backup for permitted project files
</td>
</tr>
</table>

## 🧭 Supported Storage Providers

| Provider | Connection | Use |
|---|---|---|
| Google Drive | OAuth 2.0 | Store and manage Drive files |
| Telegram | Bot API or MTProto | Store files in the connected chat/channel |
| Hugging Face | Repository token | Store files in a Hugging Face repository |
| Backblaze B2 | S3-compatible API | Object storage |
| Koofr | WebDAV | Connect to Koofr storage |
| GitHub Releases | Personal Access Token | Store files as Release assets |

A provider shortcut appears in the home **Folders** section only after an account for that provider has been added in Settings. Multiple accounts from the same provider can be managed separately.

## 📡 Download & Transfer Tools

### 1. Remote Upload
Paste a direct file URL, optionally rename the file, and choose a destination. The server fetches the file, so it does not need to be downloaded to your computer or phone first. Transfer speed and file size depend on server resources and source/destination limits.

### 2. YouTube Downloader
Paste a video URL and fetch the available formats. Choose a video resolution or audio format and select the destination storage. Downloads are handled by **yt-dlp**; **FFmpeg** is used when separate audio and video streams need to be merged.

### 3. Torrent Downloader
The panel accepts both **Magnet links** and **`.torrent` files**. After inspecting torrent metadata, it displays the file list, sizes, and Seed/Peer information. Select only the files you need, optionally rename them, choose a destination, and start the transfer. **Zip Files Before Upload** optionally packages selected files into a ZIP archive. Transfer progress can be monitored, with pause, resume, retry, and delete controls available.

> Torrent transfers run on the server Completion depends on available seeds/peers, network connectivity, and server disk and memory resources. Only download content you are authorized to access.

> ⚠️ A UDP port is required for full torrent download functionality. Make sure to choose a hosting provider that offers at least one accessible UDP port.


## 🚀 Installation & Usage

### Requirements
- Node.js 22 or newer
- npm
- Persistent disk space for the database, local uploads, and temporary files
- For YouTube downloads, required server-side tools such as yt-dlp and FFmpeg

### Development

```bash
git clone https://github.com/NotDev83/NotDev-CFM.git
cd NotDev-CFM
npm install
npm run dev
```

### Production Build

```bash
npm ci
npm run build
npm start
```

The `npm run build` command builds the frontend and bundles the backend into `dist/server.cjs`. The `npm start` command runs that production server bundle.

### Deploying to Serv00 or another Node.js host
1. Upload or clone the project and select a compatible Node.js runtime (Node.js 22 is recommended).
2. Install dependencies and build the project. The repository's current `deploy-dist` operation transfers frontend text assets to Serv00; it does not replace the server bundle or binary assets.
3. Set the application start command to `npm start`.
4. Restart the Node.js application after deployment.
5. Keep the database and uploaded-file directories persistent, and back them up before major changes.

**Important:** `dist` is generated build output. The current `deploy-dist` operation only transfers frontend text assets. If backend code (`server.ts` or `dist/server.cjs`) changes, deploy the server bundle separately and restart the application. Do not delete the application's data directories when replacing application files.

## ⚙️ Connecting Cloud Providers

Add accounts from **Settings → Cloud Storages**. Enter credentials only in the panel; never commit secrets to the Git repository.

<details>
<summary><strong>✈️ Telegram — Bot API</strong></summary>

1. Open [@BotFather](https://t.me/BotFather) and run `/newbot`.
2. Copy the bot token.
3. Add the bot to the target chat or channel and grant the required permissions.
4. Obtain the chat ID.
5. Select Bot API in the panel, enter the token and chat ID, and test the connection.
</details>

<details>
<summary><strong>📱 Telegram — MTProto</strong></summary>

1. Visit [my.telegram.org](https://my.telegram.org) and sign in.
2. Open **API development tools** and obtain `api_id` and `api_hash`.
3. Select MTProto in the panel's Telegram settings and enter the requested credentials.
4. Complete phone verification and sign-in to create the account session.
</details>

<details>
<summary><strong>🔺 Google Drive</strong></summary>

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **Google Drive API** under **APIs & Services → Library**.
3. Configure the OAuth consent screen and create an OAuth Client ID of type **Web application**.
4. Add this Authorized redirect URI: `https://developers.google.com/oauthplayground`.
5. Enter the Client ID and Client Secret in [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/).
6. Authorize the scope `https://www.googleapis.com/auth/drive` and obtain a Refresh Token.
7. Enter the Client ID, Client Secret, and Refresh Token in the panel.
</details>

<details>
<summary><strong>🤗 Hugging Face</strong></summary>

1. Sign in at [Hugging Face](https://huggingface.co/) and create a repository.
2. Note the repository name in `username/repository` format.
3. Create an access token with write permission under **Settings → Access Tokens**.
4. Enter the repository and token details in the panel.
</details>

<details>
<summary><strong>🟠 Backblaze B2</strong></summary>

1. Sign up for [Backblaze B2](https://www.backblaze.com/b2/cloud-storage.html).
2. Create a bucket and note its name and endpoint.
3. Create an application key under **Application Keys**.
4. Copy the Key ID and Application Key. The Application Key is generally displayed only once.
5. Enter the bucket, endpoint, and key details in the panel.
</details>

<details>
<summary><strong>☁️ Koofr (WebDAV)</strong></summary>

1. Sign in to [Koofr](https://koofr.net/).
2. Open account settings and create an **App Password**.
3. Enter your username/email, App Password, and WebDAV endpoint. The usual endpoint is `https://app.koofr.net/dav/Koofr`.
</details>

<details>
<summary><strong>🐙 GitHub Releases</strong></summary>

1. Create a repository on [GitHub](https://github.com/).
2. Create a Personal Access Token from **Settings → Developer settings → Personal access tokens**.
3. Grant the token the repository permissions required to manage Releases.
4. Enter your GitHub username, repository, and token in the panel.
5. Files are stored as Release assets; keep GitHub asset-size limits and policies in mind.
</details>

## 🔐 Security & Maintenance
- Use a strong password for panel access.
- Never share bot tokens, OAuth refresh tokens, app passwords, API keys, or session files.
- Grant API tokens only the scopes they need. Revoke and replace exposed tokens immediately.
- Back up the database and important files regularly.
- This is a self-hosted application. Server security, Node.js updates, HTTPS, and access restrictions remain the server administrator's responsibility.

## 🖼️ Screenshots
<p align="center">
  <img src="images/Main.jpg" width="48%" alt="Main dashboard" />
  <img src="images/Remote.jpg" width="48%" alt="Cloud storage" />
  <img src="images/Youtube.jpg" width="48%" alt="Remote upload" />
  <img src="images/Torrent.jpg" width="48%" alt="YouTube downloader" />
  <img src="images/Settings.jpg" width="48%" alt="YouTube download" />
  <img src="images/About.jpg" width="48%" alt="GitHub storage" />
</p>

</div>

---

---

<p align="center">
  <strong>☁️ Made for a simpler, more organized personal cloud.</strong>
</p>

---

## 📜 License

**NotDev-CFM** is open-source software licensed under the  
**GNU General Public License v3.0 (GPL-3.0).**

© 2026 NotDev-CFM Contributors

### ⚖️ Your Rights

- 🆓 **Use:** Use the software freely.
- 🛠️ **Modify:** Study and modify the source code.
- 🔄 **Share:** Redistribute original or modified versions.
- 🌍 **Open Source:** Distributed under the same GPL-3.0 terms.

📖 **Full License:** [GNU GPL v3.0](https://www.gnu.org/licenses/gpl-3.0.html)

---

<p align="center">
  <sub>Built with ❤️ for a better cloud experience.</sub>
</p>
