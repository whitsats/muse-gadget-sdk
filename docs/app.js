// AI Passport · Muse BLE Setup Helper
// Pure client-side Web Serial utility (zero network calls, strict CSP connect-src 'none').
// Protocol matches esp32/main/sdk_token_console.c & esp32/components/muse/muse_input.c.

const SDK_TOKEN_RE = /^mgst_[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const ANSI_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const RECOVERABLE_READ_ERRORS = new Set([
  "FramingError",
  "ParityError",
  "BufferOverrunError",
  "BreakError",
]);
const AI_PASSPORT_USB_FILTERS = [{ usbVendorId: 0x303a, usbProductId: 0x1001 }];

const SETTINGS = Object.freeze({
  brightness: { min: 10, max: 100, boolean: false },
  sleep: { min: 0, max: 3600, boolean: false },
  volume: { min: 0, max: 100, boolean: false },
  speaker: { boolean: true },
  mic_gain: { min: 0, max: 36, boolean: false },
});
const SETTING_KEYS = Object.keys(SETTINGS);

const STRINGS = {
  zh: {
    pageTitle: "AI Passport · Muse 配置助手",
    title: "AI Passport · Muse 配置助手",
    subtitle: "FoloToy AI Passport（BLE 独立借网版）网页串口写 Token 与参数调节工具 · 无需安装串口软件",
    trust: "本地纯静态运行 · CSP 物理断网（connect-src 'none'）· Token 仅经浏览器直写 USB 串口，绝不上传任何服务器，也不会覆盖你的社区固件。",
    "compat.noSerial": "当前浏览器不支持 Web Serial（仅桌面版 Chrome / Edge / Arc / Brave 支持）。请换用桌面 Chrome 或 Edge 打开本页，或使用页面底部的手动串口命令。",
    "compat.insecure": "Web Serial 需要 HTTPS 安全连接。请通过 https:// 地址打开本页面。",
    "step1.title": "获取并粘贴 Muse SDK Token",
    "step1.descBefore": "前往官方控制台 ",
    "step1.descAfter": "（Account > SDK tokens）创建并复制你自己的 48 位 Token（以 mgst_ 开头）。",
    "step1.show": "显示",
    "step1.hide": "隐藏",
    "step1.clear": "清空",
    "step1.privacy": "Token 仅保存在当前标签页内存中，关闭页面即销毁；写入后保存在设备板载 NVS 中，后续升级固件无需重复填写。",
    "token.empty": "请输入以 mgst_ 开头的 48 位 Muse SDK Token。",
    "token.stripped": "已自动去除多余前缀/空格。",
    "token.needPrefix": "格式不正确：Muse SDK Token 必须以 mgst_ 开头（不要包含其他说明文字）。",
    "token.badLength": "长度不正确：当前为 {len} 位，有效 Muse SDK Token 固定为 48 位。",
    "token.badChars": "包含非法字符或校验位不匹配，请重新完整复制 48 位 Token。",
    "token.valid": "格式正确（48 位有效 Muse SDK Token），可以进行第 2 步写入。",
    "step2.title": "插上 Type-C，一键写入 Token",
    "step2.desc": "保持 AI Passport 开机并用数据线连接电脑（若刚刷完机，直接插着就行），点击下方按钮在浏览器弹窗中选中设备即可自动写入并重启。",
    "step2.allPorts": "显示全部串口（默认自动过滤 ESP32-C3 USB 端口 303A:1001；若弹窗里看不到设备再勾选此项）",
    "step2.button": "连接设备并写入 Token",
    "step2.writing": "正在写入 Token…",
    "step2.holdsHint": "下方的「设备体检与参数调节」正在占用串口，请先点击「断开连接」后再写入 Token。",
    "write.connecting": "正在打开串口并等待设备响应…",
    "write.sending": "已连接串口，正在发送 SDK Token（若板子刚重启会自动重试）…",
    "write.ok": "写入成功！设备已回复 @sdk_token ok 并正在自动重启（约 3 秒），重启后即可打开手机 Muse App 配对。",
    "write.invalid": "设备拒绝了该 Token（@sdk_token error invalid），请核对是否复制完整。",
    "write.storage": "设备写入 NVS 失败（@sdk_token error storage），请重启板子后重试。",
    "write.timeout": "等待设备回复超时：请确认板子已开机、已刷入 Muse BLE 固件、数据线支持传输，且未被其他串口软件占用。",
    "write.busy": "无法打开串口（可能被其他程序或网页标签占用）。请关闭串口助手、Arduino IDE 或刷机页面后重试。",
    "write.failed": "写入失败：{error}",
    "step3.title": "打开手机 Muse App 完成蓝牙配对",
    "step3.item1Before": "在手机 Muse App 中进入 ",
    "step3.item1Path": "设置（Settings）→ 设备（Devices）→ 开发者模式（Developer mode）",
    "step3.item1Mid": "，务必先开启 ",
    "step3.item1Flag": "允许社区设备 / Allow community devices",
    "step3.item1After": "（不开此开关手机将搜不到设备）。",
    "step3.item2Before": "返回设备列表添加新设备，搜索并连接蓝牙名称 ",
    "step3.item2After": "，按手机提示完成配对（蓝牙借网直连，无需为板子配 Wi-Fi）。",
    "step3.item3": "配对成功并显示在线后，按住 AI Passport 顶部中间主按键说话，松手等待语音回复即可；也可短按左右键呼出菜单调节设置。",
    "diag.summary": "设备体检 & 在线调参（查看电量 / 蓝牙名 / 亮度 / 音量）",
    "diag.desc": "通过 USB 串口实时读取设备蓝牙名、CW2017 电池电量与固件版本，并可直接调整屏幕亮度、息屏时间、音量与麦克风增益（不改 Token 与配对信息）。",
    "diag.connect": "连接设备读取状态",
    "diag.disconnect": "断开连接",
    "diag.refresh": "刷新状态",
    "diag.reading": "正在连接并读取设备状态…",
    "diag.connected": "已读取最新设备状态。",
    "diag.disconnected": "已断开串口连接。",
    "diag.unplugged": "设备已断开连接（可能已拔线或重启）。",
    "diag.timeout": "读取设备状态超时：请确认板子处于正常开机界面且运行 Muse 固件。",
    "diag.failed": "通信失败：{error}",
    "diag.statName": "蓝牙设备名",
    "diag.statBattery": "电池电量",
    "diag.statLink": "配对 / 链路状态",
    "diag.statMode": "运行模式",
    "diag.statFw": "固件版本",
    "diag.modeBle": "BLE 独立借网",
    "diag.modeHybrid": "Wi-Fi / 混合",
    "diag.paired": "已配对",
    "diag.unpaired": "未配对",
    "set.brightness": "屏幕亮度",
    "set.sleep": "息屏时间",
    "set.sleepUnit": "秒（0 表示常亮）",
    "set.volume": "扬声器音量",
    "set.speaker": "扬声器开关",
    "set.speakerOn": "开启语音播报",
    "set.micGain": "麦克风增益",
    "set.save": "保存修改到板子",
    "set.saving": "正在保存设置…",
    "set.saved": "设置已保存并回读确认！",
    "set.dirty": "有 {count} 项未保存修改",
    "set.invalid": "请检查输入范围是否有效（息屏时间 0–3600）。",
    "manual.summary": "备用方案：手动串口命令 & 常见问题",
    "manual.desc": "如果你使用的是 Safari / Firefox 等不支持 Web Serial 的浏览器，可用任意串口工具（波特率 115200、8N1、换行符 LF）发送下面这一行命令（注意中间是下划线，不是点号）：",
    "manual.cmd": ">sdk_token=mgst_你的43位Token",
    "manual.reply": "板子返回 @sdk_token ok 并自动重启即代表写入成功。",
    "faq.q1": "1. 弹窗里看不到串口设备怎么办？",
    "faq.a1": "请确认使用的是带数据传输功能的 Type-C 线（部分充电线无数据芯），且板子处于开机状态；勾选上方「显示全部串口」再试。",
    "faq.q2": "2. 提示「无法打开串口」或串口被占用？",
    "faq.a2": "同一个串口不能同时被两个程序占用。请先关闭 Arduino IDE、VS Code 串口监视器、SSCOM 或刚刷完机的网页标签页后重试。",
    "faq.q3": "3. 写入成功但手机 Muse App 搜不到设备？",
    "faq.a3": "请检查 Muse App 的「设置 → 设备 → 开发者模式 → 允许社区设备」是否已打开，并确保手机蓝牙已开启且板子重启后已回到待机界面。",
    "footer.repo": "开源仓库（可审计本页源码）",
    "footer.release": "固件发布页（Release）",
    "footer.terms": "Muse SDK 条款",
    "linkState.Starting": "启动中",
    "linkState.Ready to pair": "等待配对",
    "linkState.Pairing": "配对中",
    "linkState.Connecting": "连接中",
    "linkState.Connected": "已在线",
    "linkState.Reconnecting": "重连中",
    "linkState.Not paired": "未配对",
    "linkState.Pair again": "需重新配对",
    "linkState.Error": "异常",
  },
  en: {
    pageTitle: "AI Passport · Muse Setup Helper",
    title: "AI Passport · Muse Setup Helper",
    subtitle: "Browser Web Serial tool for FoloToy AI Passport (BLE Standalone) — write your SDK token & tune device settings with no serial app needed",
    trust: "100% static & local · Strict CSP (connect-src 'none') · Your token goes straight from browser to USB serial, never uploaded anywhere, and never overwrites your firmware.",
    "compat.noSerial": "This browser does not support Web Serial. Please open this page in desktop Chrome, Edge, Arc, or Brave, or use the manual serial command below.",
    "compat.insecure": "Web Serial requires a secure HTTPS connection. Please open this page over https://.",
    "step1.title": "Get & paste your Muse SDK token",
    "step1.descBefore": "Open the official portal ",
    "step1.descAfter": " (Account > SDK tokens), create and copy your 48-character token (starts with mgst_).",
    "step1.show": "Show",
    "step1.hide": "Hide",
    "step1.clear": "Clear",
    "step1.privacy": "Kept in memory for this tab only (never stored in browser storage). Saved in the board's NVS so future firmware updates keep it.",
    "token.empty": "Paste your 48-character Muse SDK token starting with mgst_.",
    "token.stripped": "Extra prefix/whitespace was trimmed automatically.",
    "token.needPrefix": "Invalid format: a Muse SDK token must start with mgst_.",
    "token.badLength": "Invalid length: got {len} characters, expected exactly 48.",
    "token.badChars": "Invalid characters or checksum bit — please copy the full 48-character token again.",
    "token.valid": "Valid 48-character Muse SDK token. Ready for Step 2.",
    "step2.title": "Plug in USB-C & write token",
    "step2.desc": "Keep AI Passport powered on and connected via a USB-C data cable, then click below and pick the board in the browser prompt to write and reboot automatically.",
    "step2.allPorts": "Show all serial ports (default filters for ESP32-C3 USB 303A:1001; tick if your device doesn't appear)",
    "step2.button": "Connect & write SDK token",
    "step2.writing": "Writing token…",
    "step2.holdsHint": "Device Diagnostics below is currently holding the serial port. Click Disconnect there first.",
    "write.connecting": "Opening serial port and waiting for board…",
    "write.sending": "Connected — sending SDK token (auto-retrying if the board rebooted)…",
    "write.ok": "Token saved! The board replied @sdk_token ok and is rebooting (~3s). Once back up, pair it in the Muse app.",
    "write.invalid": "Board rejected the token (@sdk_token error invalid). Double-check your copy.",
    "write.storage": "Board failed to store token in NVS (@sdk_token error storage). Reboot the board and retry.",
    "write.timeout": "No response from board. Verify it is powered on, flashed with Muse BLE firmware, using a data cable, and not open in another serial app.",
    "write.busy": "Could not open the serial port (likely held by another app or flasher tab). Close serial monitors / flasher tabs and retry.",
    "write.failed": "Write failed: {error}",
    "step3.title": "Pair in the Muse mobile app",
    "step3.item1Before": "In the Muse app, go to ",
    "step3.item1Path": "Settings → Devices → Developer mode",
    "step3.item1Mid": " and turn on ",
    "step3.item1Flag": "Allow community devices",
    "step3.item1After": " (required — otherwise the app will not discover the board).",
    "step3.item2Before": "Go back to Devices, tap Add device, and select ",
    "step3.item2After": " to finish Bluetooth pairing (BLE internet sharing — no Wi-Fi setup needed on the board).",
    "step3.item3": "Once paired and online, hold the center main button on top of AI Passport to talk and release to hear Muse reply.",
    "diag.summary": "Device Diagnostics & Settings (Battery / Name / Brightness / Volume)",
    "diag.desc": "Read Bluetooth device name, CW2017 battery percentage, and firmware version over USB, and adjust screen brightness, sleep timeout, speaker volume, and mic gain.",
    "diag.connect": "Connect & read status",
    "diag.disconnect": "Disconnect",
    "diag.refresh": "Refresh",
    "diag.reading": "Connecting and reading device status…",
    "diag.connected": "Device status loaded.",
    "diag.disconnected": "Serial port disconnected.",
    "diag.unplugged": "Device disconnected (unplugged or rebooted).",
    "diag.timeout": "Timed out waiting for @status. Make sure the board is booted into Muse firmware.",
    "diag.failed": "Communication failed: {error}",
    "diag.statName": "Bluetooth Name",
    "diag.statBattery": "Battery",
    "diag.statLink": "Pairing / Link",
    "diag.statMode": "Mode",
    "diag.statFw": "Firmware",
    "diag.modeBle": "BLE Standalone",
    "diag.modeHybrid": "Wi-Fi / Hybrid",
    "diag.paired": "Paired",
    "diag.unpaired": "Not paired",
    "set.brightness": "Brightness",
    "set.sleep": "Screen sleep",
    "set.sleepUnit": "sec (0 = always on)",
    "set.volume": "Speaker volume",
    "set.speaker": "Speaker",
    "set.speakerOn": "Enable voice playback",
    "set.micGain": "Mic gain",
    "set.save": "Save changes to board",
    "set.saving": "Saving settings…",
    "set.saved": "Settings saved and verified!",
    "set.dirty": "{count} unsaved change(s)",
    "set.invalid": "Check field ranges (screen sleep: 0–3600).",
    "manual.summary": "Fallback: Manual Serial Command & FAQ",
    "manual.desc": "If your browser does not support Web Serial (e.g. Safari/Firefox), open any serial terminal (115200 baud, 8N1, LF newline) and send this exact line (underscore, not dot):",
    "manual.cmd": ">sdk_token=mgst_YOUR_43_CHAR_TOKEN",
    "manual.reply": "The board replies @sdk_token ok and automatically reboots.",
    "faq.q1": "1. My device doesn't show up in the port picker",
    "faq.a1": "Make sure you're using a USB-C data cable (not charge-only) and the board is powered on. Try ticking 'Show all serial ports' above.",
    "faq.q2": "2. 'Could not open serial port' error",
    "faq.a2": "Only one app can open a serial port at a time. Close Arduino IDE, VS Code Serial Monitor, or any open web flasher tab first.",
    "faq.q3": "3. Token saved, but Muse app can't find the board",
    "faq.a3": "Ensure Settings → Devices → Developer mode → Allow community devices is enabled in the Muse mobile app, and wait ~3s for the board to finish rebooting.",
    "footer.repo": "Source Repository (Audit This Page)",
    "footer.release": "Firmware Releases",
    "footer.terms": "Muse SDK Terms",
    "linkState.Starting": "Starting",
    "linkState.Ready to pair": "Ready to pair",
    "linkState.Pairing": "Pairing",
    "linkState.Connecting": "Connecting",
    "linkState.Connected": "Connected",
    "linkState.Reconnecting": "Reconnecting",
    "linkState.Not paired": "Not paired",
    "linkState.Pair again": "Pair again",
    "linkState.Error": "Error",
  },
};

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let lang = "zh";
const liveStatuses = new Map(); // element -> { key, params, kind }

function detectInitialLanguage() {
  const q = new URLSearchParams(window.location.search).get("lang");
  if (q === "zh" || q === "en") return q;
  try {
    const saved = window.localStorage.getItem("ai-passport-helper:lang");
    if (saved === "zh" || saved === "en") return saved;
  } catch {
    // storage blocked
  }
  const nav = (navigator.language || "zh").toLowerCase();
  return nav.startsWith("zh") ? "zh" : "en";
}

function t(key, params = {}) {
  const dict = STRINGS[lang] || STRINGS.zh;
  const fallback = STRINGS.en[key] ?? key;
  let text = dict[key] ?? fallback;
  for (const [k, v] of Object.entries(params)) {
    text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}

function setStatus(el, key, kind = "", params = {}) {
  if (!key) {
    liveStatuses.delete(el);
    el.textContent = "";
    el.className = "status-line";
    return;
  }
  liveStatuses.set(el, { key, kind, params });
  el.textContent = t(key, params);
  el.className = kind ? `status-line ${kind}` : "status-line";
}

function applyLanguage(nextLang, persist = false) {
  lang = nextLang === "en" ? "en" : "zh";
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = t("pageTitle");
  if (persist) {
    try {
      window.localStorage.setItem("ai-passport-helper:lang", lang);
    } catch {
      // ignore
    }
  }
  for (const btn of document.querySelectorAll("[data-lang]")) {
    btn.classList.toggle("active", btn.dataset.lang === lang);
  }
  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const [el, info] of liveStatuses) {
    el.textContent = t(info.key, info.params);
    el.className = info.kind ? `status-line ${info.kind}` : "status-line";
  }
  updateCompatBanner();
  updateTokenUI();
  updateControlStates();
  renderConfirmedStatus();
}

// --- Feature detection ---
const hasWebSerial = typeof navigator !== "undefined" && "serial" in navigator;
const isSecure = typeof window === "undefined" ? true : window.isSecureContext !== false;
const serialReady = hasWebSerial && isSecure;

function updateCompatBanner() {
  const banner = $("compat-banner");
  if (!isSecure) {
    banner.textContent = t("compat.insecure");
    banner.hidden = false;
  } else if (!hasWebSerial) {
    banner.textContent = t("compat.noSerial");
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

// --- Token input & validation ---
const tokenInput = $("token-input");
const toggleTokenBtn = $("toggle-token");
const clearTokenBtn = $("clear-token");
const tokenCheck = $("token-check");
const badge1 = $("badge-1");
const badge2 = $("badge-2");
const allPortsCheckbox = $("all-ports");
const writeBtn = $("write-btn");
const writeStatus = $("write-status");
const writeHoldsHint = $("write-holds-hint");

let tokenValid = false;
let tokenWriting = false;
let lastStrippedNote = false;

function normalizeRawToken(raw) {
  let cleaned = String(raw || "").trim().replace(/^["'`]+|["'`]+$/g, "");
  cleaned = cleaned.replace(/^>?\s*sdk[_.]token\s*=\s*/i, "");
  cleaned = cleaned.replace(/\s+/g, "");
  return cleaned;
}

function updateTokenUI() {
  const val = tokenInput.value;
  toggleTokenBtn.textContent = t(tokenInput.type === "password" ? "step1.show" : "step1.hide");

  tokenInput.classList.remove("valid", "invalid");
  badge1.classList.remove("done");
  tokenValid = false;

  if (!val) {
    setStatus(tokenCheck, "token.empty", "");
    return;
  }
  if (!val.startsWith("mgst_")) {
    tokenInput.classList.add("invalid");
    setStatus(tokenCheck, "token.needPrefix", "err");
    return;
  }
  if (val.length !== 48) {
    tokenInput.classList.add("invalid");
    setStatus(tokenCheck, "token.badLength", "warn", { len: val.length });
    return;
  }
  if (!SDK_TOKEN_RE.test(val)) {
    tokenInput.classList.add("invalid");
    setStatus(tokenCheck, "token.badChars", "err");
    return;
  }

  tokenValid = true;
  tokenInput.classList.add("valid");
  badge1.classList.add("done");
  if (lastStrippedNote) {
    tokenCheck.textContent = `${t("token.valid")} (${t("token.stripped")})`;
    tokenCheck.className = "status-line ok";
    liveStatuses.delete(tokenCheck);
  } else {
    setStatus(tokenCheck, "token.valid", "ok");
  }
}

tokenInput.addEventListener("input", () => {
  const raw = tokenInput.value;
  const cleaned = normalizeRawToken(raw);
  if (cleaned !== raw) {
    tokenInput.value = cleaned;
    lastStrippedNote = true;
  } else {
    lastStrippedNote = false;
  }
  updateTokenUI();
  updateControlStates();
});

toggleTokenBtn.addEventListener("click", () => {
  tokenInput.type = tokenInput.type === "password" ? "text" : "password";
  toggleTokenBtn.textContent = t(tokenInput.type === "password" ? "step1.show" : "step1.hide");
});

clearTokenBtn.addEventListener("click", () => {
  tokenInput.value = "";
  tokenInput.type = "password";
  lastStrippedNote = false;
  badge2.classList.remove("done");
  setStatus(writeStatus, "");
  updateTokenUI();
  updateControlStates();
  tokenInput.focus();
});

// --- Serial port picker helper ---
async function requestBoardPort() {
  const opts = allPortsCheckbox.checked ? {} : { filters: AI_PASSPORT_USB_FILTERS };
  return navigator.serial.requestPort(opts);
}

async function openPortWithRetry(port, openTimeoutMs = 4000) {
  const deadline = Date.now() + openTimeoutMs;
  for (;;) {
    try {
      await port.open({ baudRate: 115200 });
      break;
    } catch (e) {
      if (e?.name === "InvalidStateError" && !port.readable && !port.writable && Date.now() < deadline) {
        await sleep(250);
        continue;
      }
      throw e;
    }
  }
  // Keep ESP32-C3 EN/BOOT untouched
  await port.setSignals?.({ dataTerminalReady: false, requestToSend: false }).catch(() => {});
}

// --- Robust SDK Token Writer (aligned with web-flasher/sdk-token.js) ---
async function sendSdkTokenOverSerial(port, token, onStage) {
  if (!SDK_TOKEN_RE.test(token)) {
    throw Object.assign(new Error("invalid"), { code: "INVALID_FORMAT" });
  }
  onStage("write.connecting");
  await openPortWithRetry(port);

  const timeoutMs = 18000;
  const retryMs = 3000;
  const deadline = Date.now() + timeoutMs;

  let stream = port.readable;
  let reader = stream?.getReader();
  if (!reader) {
    await port.close().catch(() => {});
    throw Object.assign(new Error("No readable stream"), { code: "DISCONNECTED" });
  }

  let answer = null;
  let readErr = null;
  let ending = false;
  let sentCount = 0;

  let resolveAnswer;
  const answerPromise = new Promise((r) => { resolveAnswer = r; });

  const readTask = (async () => {
    let decoder = new TextDecoder();
    let buf = "";
    let lineStartedAfterSend = 0;

    while (!ending) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch (e) {
        if (ending) return;
        if (!RECOVERABLE_READ_ERRORS.has(e?.name)) {
          readErr = e;
          resolveAnswer();
          return;
        }
        try { reader.releaseLock(); } catch {}
        if (Date.now() >= deadline) return;
        const fresh = port.readable;
        if (!fresh || fresh === stream) {
          readErr = e;
          resolveAnswer();
          return;
        }
        stream = fresh;
        reader = fresh.getReader();
        decoder = new TextDecoder();
        buf = "";
        await sleep(0);
        continue;
      }
      if (chunk.done) return;
      if (!buf) lineStartedAfterSend = sentCount;
      buf += decoder.decode(chunk.value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).replace(ANSI_RE, "").replace(/\r$/, "");
        buf = buf.slice(nl + 1);
        const began = lineStartedAfterSend;
        lineStartedAfterSend = sentCount;
        const m = line.match(/@sdk_token (ok|error \S+)/);
        if (!m || !began) continue;
        answer = m[1];
        resolveAnswer();
        return;
      }
      if (buf.length > 16384) buf = "";
    }
  })();

  const writeText = async (text) => {
    const writer = port.writable.getWriter();
    try {
      await writer.write(new TextEncoder().encode(text));
    } finally {
      writer.releaseLock();
    }
  };

  try {
    onStage("write.sending");
    // Give board a brief moment if opening USB-JTAG woke or reset it
    await Promise.race([sleep(600), answerPromise]);
    if (!readErr && Date.now() < deadline) {
      await writeText("\n");
      await Promise.race([sleep(150), answerPromise]);
    }
    while (!answer && !readErr && Date.now() < deadline) {
      sentCount += 1;
      await writeText(`\n>sdk_token=${token}\n`);
      const waitUntil = Math.min(deadline, Date.now() + retryMs);
      while (!answer && !readErr && Date.now() < waitUntil) {
        await sleep(Math.min(100, waitUntil - Date.now()));
      }
    }
  } finally {
    ending = true;
    await reader.cancel().catch(() => {});
    await readTask.catch(() => {});
    try { reader.releaseLock(); } catch {}
    await port.close().catch(() => {});
  }

  if (answer === "ok") return;
  if (answer === "error invalid") throw Object.assign(new Error(answer), { code: "REJECTED_INVALID" });
  if (answer === "error storage") throw Object.assign(new Error(answer), { code: "REJECTED_STORAGE" });
  if (answer) throw Object.assign(new Error(answer), { code: "REJECTED_OTHER" });
  if (readErr) throw readErr;
  throw Object.assign(new Error("timeout"), { code: "TIMEOUT" });
}

writeBtn.addEventListener("click", async () => {
  if (!serialReady || !tokenValid || tokenWriting || diagSession || diagBusy) return;
  const token = tokenInput.value;
  let port;
  try {
    port = await requestBoardPort();
  } catch (e) {
    if (e?.name !== "NotFoundError") {
      setStatus(writeStatus, "write.failed", "err", { error: e?.message || String(e) });
    }
    return;
  }

  tokenWriting = true;
  badge2.classList.remove("done");
  updateControlStates();

  try {
    await sendSdkTokenOverSerial(port, token, (stageKey) => {
      setStatus(writeStatus, stageKey, "info");
    });
    badge2.classList.add("done");
    tokenInput.type = "password";
    toggleTokenBtn.textContent = t("step1.show");
    setStatus(writeStatus, "write.ok", "ok");
  } catch (e) {
    if (e?.code === "REJECTED_INVALID") {
      setStatus(writeStatus, "write.invalid", "err");
    } else if (e?.code === "REJECTED_STORAGE") {
      setStatus(writeStatus, "write.storage", "err");
    } else if (e?.code === "TIMEOUT") {
      setStatus(writeStatus, "write.timeout", "err");
    } else if (e?.name === "NetworkError" || /failed to open/i.test(e?.message || "")) {
      setStatus(writeStatus, "write.busy", "err");
    } else {
      setStatus(writeStatus, "write.failed", "err", { error: e?.message || e?.name || String(e) });
    }
  } finally {
    tokenWriting = false;
    updateControlStates();
  }
});

// --- Device Diagnostics & Settings Session (aligned with web-flasher/device-settings.js) ---
function parseStatusLine(line) {
  const idx = line.indexOf("@status ");
  if (idx < 0) return null;
  let parsed;
  try {
    parsed = JSON.parse(line.slice(idx + 8));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed.board !== "string" || !parsed.device || typeof parsed.device !== "object") {
    return null;
  }
  return parsed;
}

class BoardSession {
  constructor(port, { onDisconnect }) {
    this.port = port;
    this.onDisconnect = onDisconnect;
    this.online = false;
    this.closing = false;
    this.waiters = new Set();
    this.queue = Promise.resolve();
    this.buf = "";
    this.decoder = new TextDecoder();
    this.reader = null;
    this.writer = null;
    this.readLoopPromise = null;
  }

  async connect(readyTimeoutMs = 15000) {
    try {
      await openPortWithRetry(this.port);
      if (this.closing) throw new Error("Closed");
      this.reader = this.port.readable.getReader();
      this.writer = this.port.writable.getWriter();
      this.online = true;
      this.readLoopPromise = this._readLoop();

      // Clear any partial input line
      await this.writer.write(new TextEncoder().encode("\n"));
      await sleep(120);

      const deadline = Date.now() + readyTimeoutMs;
      const attempts = Math.max(1, Math.ceil(readyTimeoutMs / 2500));
      for (let i = 0; i < attempts; i++) {
        const remaining = Math.max(500, Math.min(2500, deadline - Date.now()));
        try {
          return await this.queryStatus(remaining);
        } catch (e) {
          if (e?.code !== "TIMEOUT" || !this.online || Date.now() >= deadline) throw e;
        }
      }
      throw Object.assign(new Error("timeout"), { code: "TIMEOUT" });
    } catch (e) {
      await this.close().catch(() => {});
      throw e;
    }
  }

  async _readLoop() {
    try {
      while (this.online) {
        const { value, done } = await this.reader.read();
        if (done) break;
        this._feed(value);
      }
      if (this.online) this._fail(new Error("Disconnected"));
    } catch (e) {
      if (this.online) this._fail(e);
    } finally {
      try { this.reader?.releaseLock(); } catch {}
    }
  }

  _feed(bytes) {
    this.buf += this.decoder.decode(bytes, { stream: true });
    let nl;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl).replace(ANSI_RE, "").replace(/\r$/, "");
      this.buf = this.buf.slice(nl + 1);
      for (const w of [...this.waiters]) {
        try {
          const hit = w.match(line);
          if (hit !== null) w.resolve(hit);
        } catch (err) {
          w.reject(err);
        }
      }
    }
    if (this.buf.length > 65536) this.buf = "";
  }

  _fail(err) {
    this.online = false;
    for (const w of [...this.waiters]) w.reject(err);
    this.onDisconnect?.(err);
  }

  _enqueue(fn) {
    const task = this.queue.then(() => {
      if (!this.online) throw new Error("Not connected");
      return fn();
    });
    this.queue = task.catch(() => {});
    return task;
  }

  _request(command, match, timeoutMs = 4000) {
    let waiter;
    const p = new Promise((resolve, reject) => {
      const finish = (cb, val) => {
        clearTimeout(waiter.timer);
        this.waiters.delete(waiter);
        cb(val);
      };
      waiter = {
        match,
        resolve: (v) => finish(resolve, v),
        reject: (e) => finish(reject, e),
      };
      waiter.timer = setTimeout(
        () => waiter.reject(Object.assign(new Error("timeout"), { code: "TIMEOUT" })),
        timeoutMs,
      );
      this.waiters.add(waiter);
    });
    this.writer.write(new TextEncoder().encode(`\n>${command}\n`)).catch((e) => waiter.reject(e));
    return p;
  }

  queryStatus(timeoutMs = 3500) {
    return this._enqueue(() => this._request("status", parseStatusLine, timeoutMs));
  }

  setSetting(key, value) {
    const rule = SETTINGS[key];
    const wire = rule.boolean ? (value ? 1 : 0) : Number(value);
    const cmd = `${key}=${wire}`;
    const expectedPrefix = `cmd ${cmd} -> `;
    return this._enqueue(async () => {
      await this._request(cmd, (line) => {
        const idx = line.indexOf(expectedPrefix);
        if (idx < 0) return null;
        const result = line.slice(idx + expectedPrefix.length).trim();
        if (result !== "ok") throw new Error(`Device replied: ${result}`);
        return true;
      });
      const updated = await this._request("status", parseStatusLine, 3500);
      return updated;
    });
  }

  async close() {
    if (this.closing) return;
    this.closing = true;
    this.online = false;
    for (const w of [...this.waiters]) w.reject(new Error("Closed"));
    await this.reader?.cancel().catch(() => {});
    if (this.readLoopPromise) {
      await this.readLoopPromise.catch(() => {});
    } else {
      try { this.reader?.releaseLock(); } catch {}
    }
    try { this.writer?.releaseLock(); } catch {}
    await this.port.close().catch(() => {});
  }
}

const diagConnectBtn = $("diag-connect");
const diagRefreshBtn = $("diag-refresh");
const diagStatusEl = $("diag-status");
const diagPanel = $("diag-panel");
const settingsForm = $("settings-form");
const settingsSaveBtn = $("settings-save");
const settingsDirtyEl = $("settings-dirty");
const pairNamePill = $("pair-name-pill");

let diagSession = null;
let diagBusy = false;
let confirmedStatus = null;

function fieldEl(key) {
  return $(`set-${key}`);
}

function brightnessFloor(status) {
  const m = status?.device?.brightness_min;
  return Number.isInteger(m) && m >= 1 && m <= 100 ? m : 10;
}

function getDraftValues() {
  const out = {};
  for (const key of SETTING_KEYS) {
    const el = fieldEl(key);
    out[key] = SETTINGS[key].boolean ? el.checked : (el.value === "" ? NaN : Number(el.value));
  }
  return out;
}

function getChangedKeys() {
  if (!confirmedStatus) return [];
  const draft = getDraftValues();
  return SETTING_KEYS.filter((key) => {
    const cur = confirmedStatus.device?.[key];
    return cur !== undefined && draft[key] !== cur;
  });
}

function loadSettingsIntoForm(status) {
  confirmedStatus = status;
  if (!status) return;
  fieldEl("brightness").min = String(brightnessFloor(status));
  for (const key of SETTING_KEYS) {
    const val = status.device?.[key];
    const shown = val !== undefined;
    const el = fieldEl(key);
    el.disabled = !shown;
    $(`lbl-${key}`).hidden = !shown;
    $(`ctl-${key}`).hidden = !shown;
    if (!shown) continue;
    if (SETTINGS[key].boolean) {
      el.checked = Boolean(val);
    } else {
      el.value = String(val);
    }
  }
  renderConfirmedStatus();
}

function renderConfirmedStatus() {
  if (!confirmedStatus) {
    diagPanel.hidden = true;
    return;
  }
  diagPanel.hidden = false;
  const d = confirmedStatus.device || {};
  const devName = d.name || "MuseGadget-XXXXXX";
  $("stat-name").textContent = devName;
  pairNamePill.textContent = devName;
  $("stat-battery").textContent = typeof d.battery === "number" ? `${d.battery}%` : "—";

  const linkObj = d.link || {};
  const rawState = linkObj.state || "";
  const translatedState = STRINGS[lang]?.[`linkState.${rawState}`] || rawState || "—";
  const pairLabel = linkObj.paired ? t("diag.paired") : t("diag.unpaired");
  $("stat-link").textContent = `${pairLabel} · ${translatedState}`;

  $("stat-mode").textContent = confirmedStatus.ble_only ? t("diag.modeBle") : t("diag.modeHybrid");
  $("stat-fw").textContent = d.fw || "—";

  $("out-brightness").textContent = `${fieldEl("brightness").value}%`;
  $("out-volume").textContent = `${fieldEl("volume").value}%`;
  $("out-mic_gain").textContent = `${fieldEl("mic_gain").value} dB`;

  const changed = getChangedKeys();
  const valid = settingsForm.checkValidity();
  settingsSaveBtn.disabled = diagBusy || !diagSession?.online || changed.length === 0 || !valid;
  settingsDirtyEl.textContent = changed.length > 0 ? t("set.dirty", { count: changed.length }) : "";
}

function updateControlStates() {
  const diagHolding = Boolean(diagSession);
  writeBtn.disabled = !serialReady || !tokenValid || tokenWriting || diagHolding || diagBusy;
  writeBtn.textContent = t(tokenWriting ? "step2.writing" : "step2.button");
  writeHoldsHint.hidden = !diagHolding;

  diagConnectBtn.disabled = !serialReady || tokenWriting || diagBusy;
  diagConnectBtn.textContent = t(diagHolding ? "diag.disconnect" : "diag.connect");
  diagRefreshBtn.hidden = !diagHolding;
  diagRefreshBtn.disabled = diagBusy || !diagSession?.online;
}

async function disconnectDiag(statusKey = "diag.disconnected", kind = "") {
  const s = diagSession;
  diagSession = null;
  confirmedStatus = null;
  diagPanel.hidden = true;
  if (s) {
    await s.close().catch(() => {});
  }
  if (statusKey) setStatus(diagStatusEl, statusKey, kind);
  updateControlStates();
}

diagConnectBtn.addEventListener("click", async () => {
  if (diagBusy || tokenWriting || !serialReady) return;
  if (diagSession) {
    diagBusy = true;
    updateControlStates();
    await disconnectDiag("diag.disconnected", "");
    diagBusy = false;
    updateControlStates();
    return;
  }

  let port;
  try {
    port = await requestBoardPort();
  } catch (e) {
    if (e?.name !== "NotFoundError") {
      setStatus(diagStatusEl, "diag.failed", "err", { error: e?.message || String(e) });
    }
    return;
  }

  diagBusy = true;
  setStatus(diagStatusEl, "diag.reading", "info");
  const session = new BoardSession(port, {
    onDisconnect: () => {
      if (diagSession !== session) return;
      diagSession = null;
      confirmedStatus = null;
      diagPanel.hidden = true;
      session.close().catch(() => {});
      setStatus(diagStatusEl, "diag.unplugged", "warn");
      updateControlStates();
    },
  });
  diagSession = session;
  updateControlStates();

  try {
    const status = await session.connect();
    if (diagSession !== session) return;
    loadSettingsIntoForm(status);
    setStatus(diagStatusEl, "diag.connected", "ok");
  } catch (e) {
    if (diagSession === session) {
      diagSession = null;
      confirmedStatus = null;
      diagPanel.hidden = true;
    }
    if (e?.code === "TIMEOUT") {
      setStatus(diagStatusEl, "diag.timeout", "err");
    } else if (e?.name === "NetworkError" || /failed to open/i.test(e?.message || "")) {
      setStatus(diagStatusEl, "write.busy", "err");
    } else {
      setStatus(diagStatusEl, "diag.failed", "err", { error: e?.message || String(e) });
    }
  } finally {
    diagBusy = false;
    updateControlStates();
    renderConfirmedStatus();
  }
});

diagRefreshBtn.addEventListener("click", async () => {
  if (diagBusy || !diagSession?.online) return;
  diagBusy = true;
  updateControlStates();
  setStatus(diagStatusEl, "diag.reading", "info");
  try {
    const status = await diagSession.queryStatus();
    loadSettingsIntoForm(status);
    setStatus(diagStatusEl, "diag.connected", "ok");
  } catch (e) {
    setStatus(diagStatusEl, "diag.failed", "err", { error: e?.message || String(e) });
  } finally {
    diagBusy = false;
    updateControlStates();
    renderConfirmedStatus();
  }
});

for (const key of SETTING_KEYS) {
  fieldEl(key).addEventListener("input", renderConfirmedStatus);
  fieldEl(key).addEventListener("change", renderConfirmedStatus);
}

async function saveSettings() {
  if (diagBusy || !diagSession?.online) return;
  if (!settingsForm.checkValidity()) {
    setStatus(diagStatusEl, "set.invalid", "err");
    return;
  }
  const changed = getChangedKeys();
  if (changed.length === 0) return;

  const draft = getDraftValues();
  diagBusy = true;
  updateControlStates();
  renderConfirmedStatus();
  setStatus(diagStatusEl, "set.saving", "info");

  try {
    let latest = confirmedStatus;
    for (const key of changed) {
      latest = await diagSession.setSetting(key, draft[key]);
    }
    loadSettingsIntoForm(latest);
    setStatus(diagStatusEl, "set.saved", "ok");
  } catch (e) {
    setStatus(diagStatusEl, "diag.failed", "err", { error: e?.message || String(e) });
    try {
      if (diagSession?.online) {
        loadSettingsIntoForm(await diagSession.queryStatus());
      }
    } catch {
      // ignore readback error
    }
  } finally {
    diagBusy = false;
    updateControlStates();
    renderConfirmedStatus();
  }
}

settingsSaveBtn.addEventListener("click", saveSettings);
settingsForm.addEventListener("submit", (ev) => {
  ev.preventDefault();
  saveSettings();
});

window.addEventListener("pagehide", () => {
  diagSession?.close().catch(() => {});
});

// --- Language buttons & init ---
for (const btn of document.querySelectorAll("[data-lang]")) {
  btn.addEventListener("click", () => applyLanguage(btn.dataset.lang, true));
}

applyLanguage(detectInitialLanguage(), false);
