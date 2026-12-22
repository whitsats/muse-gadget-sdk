# FoloToy AI Passport (ESP32-C3, No PSRAM) — Muse Gadget BLE Standalone Optimized Firmware

> **⚠️ 已知兼容性问题（2026-12-22）：暂缓推广 / 社区版已临时下架**
>
> 实测在 **Muse 手机 App 更新到新版本后**，BLE 语音回合可能在松手（`stop_mic`）后 **28–41 ms** 被手机端直接本地拒绝（返回 `assistant_state error`，屏幕显示 `Something went wrong`），并伴随会话持续上报 `state 3 (no_network)`（手机 App 本身聊天正常，偶尔也能听到板子回复）。
>
> - 该现象与官方上游已知问题 [`meta/muse-gadget-sdk#649`](https://github.com/meta/muse-gadget-sdk/issues/649) 高度吻合（板端实测 `0 frames dropped`、内存 `98K/80K` 正常、开关蓝牙未恢复）。
> - 如遇到此问题，可关注上游 `#649` 进展或等待 Muse App 后续修复更新；本仓库暂保留源码与历史 Release 供查阅与测试（尚未做 `v1.0.0` 与 `v1.0.2` 的回退对照验证）。

本分支基于官方 [`meta/muse-gadget-sdk`](https://github.com/meta/muse-gadget-sdk)（Apache-2.0），针对 **FoloToy AI Passport（ESP32-C3、8 MB Flash、无 PSRAM、240×320 ST7789 竖屏）** 新增 **BLE Standalone（蓝牙借网）** 构建配置与深度 SRAM 内存优化，修复上游两处实机 Bug（开机 10 秒误入 SAFE 黑屏 & CW2017 电量恒显 0%），并深度优化了 BLE 下行语音抗抖动缓冲，使得这块无 PSRAM 的 C3 开发板能够流畅运行 **官方完整动态像素角色 + 双向蓝牙语音（2M PHY / 251B DLE / LC3 & SBC）+ 24 KB 整环播放缓冲**。

- **一键网页配置工具（无需装串口软件，支持写 Token / 查电量 / 调亮度与音量）**：
  - 中文界面：https://whitsats.github.io/muse-gadget-sdk/?lang=zh
  - English UI：https://whitsats.github.io/muse-gadget-sdk/?lang=en
  - 纯静态托管于本仓库 [`docs/`](docs/)，启用严格 CSP（`connect-src 'none'`），Token 仅经浏览器直写 USB 串口，绝不上传任何服务器。

## 核心改动

1. **修复上游启动 10 秒误触发 SAFE 黑屏 Bug**（`esp32/components/muse/boards/board_ai_passport.c`）
   - `init()` 将 GPIO0 配为 ADC1_CH0 后数字输入被禁用，导致 `safe_key()` 误读持续低电平，开机 10 秒后误入 SAFE 模式灭屏；改为 ADC 初始化后直接读取按键状态。
2. **修复上游 CW2017 电量计恒显 0% Bug**（`esp32/components/muse/boards/board_ai_passport.c`）
   - 上游未对 CW2017 写入 80 字节万力 500 mAh 电池曲线且未执行 `0x30 → 0x00` 唤醒流程，导致芯片上电停留在睡眠态读数恒为 `0%`；移植官方 `FoloToy/ai-passport` 的 CW2017 唤醒与曲线初始化后，实机电量恢复正常上报。
3. **合入 Issue #800 无 PSRAM 内存修复**（`esp32/main/noise_control.cpp`, `esp32/components/muse/muse_ui.c`）
   - 保留 Wi-Fi 模式兼容的同时，跳过 AI Passport 上 `s_cells`/`s_cell_row`（9 KB）分配；`INBOUND_IN_PLACE` 仅对非 BLE 独立构建生效。
4. **新增 BLE Standalone 配置并实施 6 项内部 SRAM 回收（约回收 +45 KB 内部堆）**
   - `esp32/devices/sdkconfig.muse-ai-passport-ble`：启用 `MUSE_GADGET_BLE_AUDIO` / `BLE_STANDALONE` / `BLE_SESSION` / `BLE_LC3_FIXED` / `BLE_LC3_PLACE_FLASH`；`BLE_SESSION_MAX_MESSAGE=4096`、`BLE_PLAY_BUFFER=24576`（24 KB 动态播放环，可存 ~6.1 秒 LC3 / ~3.1 秒 SBC）、NimBLE 收发池 `20/20/20/24`、精简主任务栈、关闭 `BLE_SMP` 与 `BLE_LIVE_CALL`。
   - `esp32/components/muse/muse_chat_link.c`、`esp32/main/wifi_mgr.c`、`esp32/main/muse_glue.c`：在 `CONFIG_MUSE_GADGET_BLE_STANDALONE=y` 条件下裁剪不会启动的 Wi-Fi/Link Chat 静态缓冲（约释放 27.4 KB `.bss`），不影响 Wi-Fi 构建目标。
   - `esp32/main/noise_control.cpp` & `esp32/components/muse/muse_ui.c`：裁剪 `mg_vm` 任务栈至 5 KB（实测余 2.3 KB）与 LVGL 渲染条带 `STRIP_ROWS=8`。
5. **BLE 语音流畅度专项调优（消除 100 ms Live 限流导致的卡顿）**
   - `esp32/components/muse_gadget_ble/mg_config.h`、`mg_proto.c`、`mg_play.h`、`mg_play.c`、`mg_ble.c`：在 AI Passport 非 Live Call 模式下取消 `live_depth` 100 ms 流控限速，放开 24 KB 整环授信并关闭 `mg_trim` 变速抽样；起播预缓冲调至 `900 ms`，极端云端停顿播空后自动平滑续缓 `350 ms`。
   - `esp32/components/muse/boards/board_ai_passport.c`：BLE 独立模式下将 I2S 硬件 DMA 由 `4 × 160`（40 ms）扩至 `6 × 200`（75 ms），增强硬件抗抖动能力。
6. **实机验证数据（ESP32-C3 rev v1.1，官方完整动态像素角色 + Noto Sans SC 中文字体）**
   - 静态 DRAM 占用约 38%；BLE 语音播放期间（24 KB 动态缓冲开启）实测仍有充足空闲堆余量，零丢包（`dropped=0`）
   - 固件体积（`muse-gadget.bin`）：约 `3.00 MB`（`ota_0` 分区余 22%）；合并 `0x0` 单文件固件约 `3.13 MB`
   - **进阶流畅度提示**：官方动态像素角色每帧重绘会占用额外约 13 KB SRAM 与 CPU 渲染开销；若希望获得更高内存余量与更丝滑的界面帧率，自行编译时可将 `esp32/components/muse/avatar/muse_pixel.c` 替换为精简静态/低开销角色（播放中实测空闲堆可达 `59 KB / 播完 83 KB`）。

## 快速上手（从 Release 或 FoloToy 社区刷入）

> **刷机前务必先备份原厂 8 MB Flash！**
> ```bash
> esptool --chip esp32c3 -p COM3 -b 460800 read-flash 0 0x800000 ai-passport-factory-backup.bin
> ```

1. **刷入固件（首次刷机推荐使用单文件合并固件）**：
   - 在 FoloToy AI Passport 社区一键刷入，或使用 `esptool` 将 `ai-passport-muse-ble-cjk-merged-0x0.bin` 刷至地址 **`0x0`**（`flash-mode: dio`、`flash-freq: 80m`、`flash-size: 8MB`）：
   ```bash
   esptool --chip esp32c3 -p COM3 -b 460800 write-flash --flash-mode dio --flash-freq 80m --flash-size 8MB 0x0 ai-passport-muse-ble-cjk-merged-0x0.bin
   ```
2. **写入你自己的 Muse SDK Token（推荐用网页一键写入，固件不含任何 Token）**：
   - 先到 [gadgets.muse.ai/settings/sdk-tokens](https://gadgets.muse.ai/settings/sdk-tokens) 创建并复制你自己的 48 位 Token（`mgst_` 开头）。
   - **推荐方式（傻瓜式一键写入）**：用桌面版 Chrome / Edge 打开 **[AI Passport · Muse 配置助手](https://whitsats.github.io/muse-gadget-sdk/?lang=zh)**，粘贴 Token → 点击「连接设备并写入 Token」→ 选中串口，等待板子回复 `@sdk_token ok` 并自动重启即可（页面同时支持在线查看电量、蓝牙名与调节亮度/音量）。
   - **备用方式（手动串口工具）**：打开任意串口工具（波特率 `115200`、8N1、换行符 LF），发送一行（注意中间为下划线 `_`）：
     ```text
     >sdk_token=你的Muse_SDK_Token
     ```
     板子返回 `@sdk_token ok` 并自动重启即写入板载 NVS（后续升级 App 分区不会丢失）。
3. **手机 Muse App 蓝牙配对**：
   - **关键前提**：在手机 Muse App 中进入 **设置（Settings）→ 设备（Devices）→ 开发者模式（Developer mode）**，务必开启 **「允许社区设备（Allow community devices）」**（不开则搜不到设备）。
   - 返回设备列表添加设备，搜索并连接 `MuseGadget-XXXXXX`（蓝牙借网直连，无需给板子配 Wi-Fi），按手机提示完成配对。
   - 配对在线后，按住顶部中间主按键说话，松手等待语音回复即可；短按左右键可呼出菜单调节设置。

## 自行编译（需 ESP-IDF v6.0.3）

```bash
cd esp32
idf.py -B build-muse-ai-passport-ble-community -DIDF_TARGET=esp32c3 \
  -DSDKCONFIG=build-muse-ai-passport-ble-community/sdkconfig \
  -DSDKCONFIG_DEFAULTS="sdkconfig.defaults;devices/sdkconfig.muse;devices/sdkconfig.muse-ai-passport;devices/sdkconfig.muse-ai-passport-ble;devices/sdkconfig.muse-cjk-noto" \
  build
```

## 隐私与开源许可

- 遵循上游仓库 **Apache-2.0** 开源协议。
- 仓库与预编译 Release 固件均**不包含任何个人 SDK Token、Wi-Fi 密码或 NVS 分区数据**（合并镜像的 `0x9000..0xFFFF` NVS 区已校验为全 `0xFF` 空字节）。
