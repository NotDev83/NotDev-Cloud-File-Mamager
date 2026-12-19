import fs from "fs";
import path from "path";

export interface TorrentFileInfo {
  index: number;
  name: string;
  path: string;
  length: number;
  customFileName?: string;
}

export function resolveTorrentFileName(
  file: { name: string; customFileName?: string; path?: string },
  customFileNames?: Record<string | number, string>,
  index?: number
): string {
  if (index !== undefined && customFileNames && customFileNames[index]) {
    const trimmed = String(customFileNames[index]).trim();
    if (trimmed) return trimmed;
  }
  if (file.customFileName && file.customFileName.trim()) {
    return file.customFileName.trim();
  }
  return file.name || (file.path ? path.basename(file.path) : "file");
}

export interface TorrentMetadata {
  name: string;
  infoHash: string;
  length: number;
  files: TorrentFileInfo[];
  seeds: number;
  peers: number;
  health: "dead" | "low" | "medium" | "high";
  magnetURI?: string;
}

export function calculateTorrentHealth(seeds: number): "dead" | "low" | "medium" | "high" {
  if (seeds === 0) return "dead";
  if (seeds < 3) return "low";
  if (seeds <= 9) return "medium";
  return "high";
}

// Ensure node-datachannel native C++ binary error doesn't break pure-JS WebTorrent
function ensureNodeDatachannelSafe() {
  try {
    const p = path.resolve(process.cwd(), "node_modules/node-datachannel/dist/esm/lib/node-datachannel.mjs");
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, "utf8");
      if (content.includes('require("../../../build/Release/node_datachannel.node");') && !content.includes("try {")) {
        const patched = `// -- Shims --
import cjsUrl from 'node:url';
import cjsPath from 'node:path';
import cjsModule from 'node:module';

const __filename = cjsUrl.fileURLToPath(import.meta.url);
const __dirname = cjsPath.dirname(__filename);
const require = cjsModule.createRequire(import.meta.url);

let nodeDataChannel;
try {
  nodeDataChannel = require("../../../build/Release/node_datachannel.node");
} catch (e) {
  const Dummy = class {};
  nodeDataChannel = {
    Audio: Dummy,
    Video: Dummy,
    Track: Dummy,
    DataChannel: Dummy,
    PeerConnection: Dummy,
    IceUdpMuxListener: Dummy,
    RtpPacketizationConfig: Dummy,
    PacingHandler: Dummy,
    RtcpReceivingSession: Dummy,
    RtcpNackResponder: Dummy,
    RtcpSrReporter: Dummy,
    RtpPacketizer: Dummy,
    H264RtpPacketizer: Dummy,
    H265RtpPacketizer: Dummy,
    AV1RtpPacketizer: Dummy,
    WebSocket: Dummy,
    WebSocketServer: Dummy,
    initLogger: () => {},
    cleanup: () => {},
    preload: () => {},
    setSctpSettings: () => {},
    getLibraryVersion: () => '0.0.0'
  };
}

export { nodeDataChannel as default };
`;
        fs.writeFileSync(p, patched, "utf8");
      }
    }
  } catch (e) {
    // Ignore if not present
  }
}

// Comprehensive high-availability BitTorrent public trackers (HTTP, HTTPS, UDP, WebSocket)
export const defaultTrackers = [
  // HTTP/HTTPS fallback trackers for restrictive networks / blocked UDP
  "http://tracker.bt4g.com:2095/announce",
  "https://tracker.tamersil.com:443/announce",
  "http://tracker.opentrackr.org:1337/announce",
  "http://tracker.openbittorrent.com:80/announce",
  // Primary High-availability UDP BitTorrent trackers
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce",
  "udp://tracker.bittorrent.com:80/announce",
  "udp://public.popcorn-tracker.org:6969/announce",
  "udp://tracker.coppersurfer.tk:6969/announce",
  "udp://open.demonii.com:1337/announce",
  "udp://explodie.org:6969/announce",
  "udp://exodus.desync.com:6969/announce",
  // WebSocket WebTorrent trackers
  "wss://tracker.btorrent.xyz",
  "wss://tracker.openwebtorrent.com",
  "wss://tracker.webtorrent.dev",
];

let wtClient: any = null;
let currentTcpPort = 6950;
let currentUdpPort = 6955;

export function configureTorrentPorts(tcpPort?: number, udpPort?: number) {
  const newTcp = Number(tcpPort) || 6950;
  const newUdp = Number(udpPort) || 6955;
  if (wtClient && (newTcp !== currentTcpPort || newUdp !== currentUdpPort)) {
    try {
      wtClient.destroy();
    } catch (e) {}
    wtClient = null;
  }
  currentTcpPort = newTcp;
  currentUdpPort = newUdp;
}

export async function getWebTorrentClient(config?: { torrentTcpPort?: number; torrentUdpPort?: number }) {
  const tcpPort = Number(config?.torrentTcpPort || currentTcpPort) || 6950;
  const udpPort = Number(config?.torrentUdpPort || currentUdpPort) || 6955;

  if (wtClient && !wtClient.destroyed) return wtClient;

  ensureNodeDatachannelSafe();

  let WebTorrentMod: any;
  try {
    WebTorrentMod = await import("webtorrent");
  } catch (err: any) {
    console.error("[WebTorrent] Failed to load webtorrent:", err?.message);
    throw err;
  }

  const WebTorrent = WebTorrentMod.default || WebTorrentMod;
  // غیرفعالسازی کامل ماژول‌های NAT، پورتهای محلی و نیتیو جهت جلوگیری از خطای bind EPERM 0.0.0.0:5350 روی FreeBSD/Serv00
  wtClient = new WebTorrent({
    torrentPort: Number(config?.torrentTcpPort || currentTcpPort) || 6950,
    dhtPort: Number(config?.torrentUdpPort || currentUdpPort) || 6955,
    dht: true,
    webSeeds: true,
    // غیرفعالسازی کامل NAT و پورتهای محلی:
    lsd: false,      // Disable Local Service Discovery (prevents binding to multicast port 6771)
    natPmp: false,   // Disable NAT-PMP (prevents @silentbot1/nat-api from binding to CLIENT_PORT 5350)
    natUpnp: false,  // Disable UPnP SSDP (prevents multicast port 1900 binding)
    utp: false,      // Disable uTP (prevents utp-native missing binary error on FreeBSD)
    maxConns: 55
  });

  wtClient.on("error", (err: any) => {
    console.error("[WebTorrent Client Error]:", err?.message);
  });

  if (wtClient.dht) {
    wtClient.dht.on("error", (err: any) => {
      console.error("[WebTorrent DHT Error]:", err?.message);
    });
  }

  return wtClient;
}

// In-memory cache for parsed torrents so download can immediately start
const torrentCache = new Map<string, { buffer?: Buffer; magnet?: string; metadata: TorrentMetadata }>();

export async function fetchTorrentMetadata(input: { magnet?: string; buffer?: Buffer }): Promise<TorrentMetadata> {
  const parseTorrentMod = await import("parse-torrent");
  const parseTorrent = (parseTorrentMod.default || parseTorrentMod) as any;
  const client = await getWebTorrentClient();

  const torrentInput = input.buffer || input.magnet?.trim();
  if (!torrentInput) {
    throw new Error("No magnet link or .torrent file provided");
  }

  // Pre-parse for quick fallback name, infoHash & files (especially instant for .torrent buffers)
  let preParsed: any = null;
  try {
    preParsed = await parseTorrent(torrentInput);
  } catch (e) {}

  const tempPath = path.join("/tmp", "webtorrent_info_" + Date.now().toString(36));
  try {
    if (!fs.existsSync(tempPath)) {
      fs.mkdirSync(tempPath, { recursive: true });
    }
  } catch (e) {}

  return new Promise<TorrentMetadata>((resolve, reject) => {
    let settled = false;

    // Safety timeout (25s) so server doesn't hang if magnet has zero active peers
    const timeoutTimer = setTimeout(() => {
      if (settled) return;
      settled = true;

      // Clean up torrent if it was added
      if (torrent && torrent.infoHash) {
        try {
          client.remove(torrent.infoHash, () => {});
        } catch (e) {}
      }

      // If preParsed has file/name details (e.g. from buffer or dn parameter)
      if (preParsed && (preParsed.name || (preParsed.files && preParsed.files.length > 0))) {
        const files: TorrentFileInfo[] = (preParsed.files || []).map((f: any, idx: number) => ({
          index: idx,
          name: f.name || path.basename(f.path || `file_${idx}`),
          path: f.path || f.name || `file_${idx}`,
          length: f.length || 0,
        }));
        if (files.length === 0 && preParsed.name) {
          files.push({
            index: 0,
            name: preParsed.name,
            path: preParsed.name,
            length: preParsed.length || 0,
          });
        }
        const meta: TorrentMetadata = {
          name: preParsed.name || "Torrent Package",
          infoHash: preParsed.infoHash || "",
          length: preParsed.length || files.reduce((acc, f) => acc + f.length, 0),
          files,
          seeds: 0,
          peers: 0,
          health: "dead",
          magnetURI: preParsed.magnetURI || (typeof torrentInput === "string" ? torrentInput : undefined),
        };
        torrentCache.set(meta.infoHash || "tmp", {
          buffer: input.buffer,
          magnet: input.magnet,
          metadata: meta,
        });
        return resolve(meta);
      }

      reject(new Error("Timeout: Could not fetch torrent metadata within 25 seconds. Please check if seeds/peers are active or upload a .torrent file directly."));
    }, 25000);

    let torrent: any;

    try {
      // 1. Correct standard pattern: callback on client.add with announce trackers and DHT
      torrent = client.add(
        torrentInput,
        {
          path: tempPath,
          deselect: true,
          announce: defaultTrackers, // اضافه کردن لیست ترکرها به مگنت
          maxConns: 55,
        },
        (t: any) => {
          let wiresCount = 0;
          let seederCount = 0;

          const scanSwarm = () => {
            const currentPeers = Math.max(
              t.numPeers || 0,
              t.wires ? t.wires.length : 0,
              t._peers ? t._peers.size : 0
            );
            const currentSeeds = t.wires ? t.wires.filter((w: any) => w.isSeeder).length : 0;
            wiresCount = Math.max(wiresCount, currentPeers);
            seederCount = Math.max(seederCount, currentSeeds);
          };

          t.on("wire", () => scanSwarm());
          t.on("peer", () => scanSwarm());

          const onReady = () => {
            if (settled) return;
            scanSwarm();

            const finish = () => {
              if (settled) return;
              settled = true;
              clearTimeout(timeoutTimer);
              scanSwarm();

              const files: TorrentFileInfo[] = (t.files || []).map((f: any, idx: number) => ({
                index: idx,
                name: f.name || path.basename(f.path || `file_${idx}`),
                path: f.path || f.name || `file_${idx}`,
                length: f.length || 0,
              }));

              const finalPeers = Math.max(wiresCount, t.numPeers || 0, t.wires ? t.wires.length : 0);
              let finalSeeds = seederCount;
              if (finalSeeds === 0 && finalPeers > 0) {
                finalSeeds = finalPeers;
              }

              const totalLength = t.length || files.reduce((acc, f) => acc + f.length, 0);

              const metadata: TorrentMetadata = {
                name: t.name || preParsed?.name || "Torrent Package",
                infoHash: t.infoHash,
                length: totalLength,
                files,
                seeds: finalSeeds,
                peers: finalPeers,
                health: calculateTorrentHealth(finalSeeds),
                magnetURI: t.magnetURI || (typeof torrentInput === "string" ? torrentInput : undefined),
              };

              // Cache metadata & input source so download can start immediately
              torrentCache.set(t.infoHash, {
                buffer: input.buffer,
                magnet: input.magnet || t.magnetURI,
                metadata,
              });

              // اگر فقط دریافت INFO بوده و دانلود شروع نشده، تورنت از کلاینت destroy/remove شود
              try {
                client.remove(t.infoHash, () => {
                  try {
                    if (fs.existsSync(tempPath)) {
                      fs.rmSync(tempPath, { recursive: true, force: true });
                    }
                  } catch (e) {}
                });
              } catch (e) {}

              resolve(metadata);
            };

            // If we already detected wires or peers from BitTorrent swarm, finish immediately
            if (wiresCount > 0 || (t.wires && t.wires.length > 0)) {
              finish();
            } else {
              // Give DHT & UDP trackers a short window (up to 2500ms) to report peers
              const graceTimer = setTimeout(finish, 2500);
              const onFirstWire = () => {
                clearTimeout(graceTimer);
                t.removeListener("wire", onFirstWire);
                setTimeout(finish, 350);
              };
              t.once("wire", onFirstWire);
            }
          };

          if (t.ready) {
            onReady();
          } else if (typeof t.once === "function") {
            t.once("ready", onReady);
          } else {
            onReady();
          }
        }
      );

      // 2. Error Handling: add error listener so server doesn't crash on invalid/unreachable magnet
      if (torrent && typeof torrent.on === "function") {
        torrent.on("error", (err: any) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutTimer);
          try {
            if (torrent.infoHash) client.remove(torrent.infoHash, () => {});
          } catch (e) {}
          reject(new Error(err?.message || "Invalid or unreachable torrent"));
        });
      }
    } catch (err: any) {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutTimer);
      return reject(err);
    }
  });
}

export function getCachedTorrent(infoHash: string) {
  return torrentCache.get(infoHash);
}
