# FoloToy AI Passport (ESP32-C3, No PSRAM) — Muse Gadget BLE Standalone Optimized Firmware

本分支基于官方 [`meta/muse-gadget-sdk`](https://github.com/meta/muse-gadget-sdk)（Apache-2.0），针对 **FoloToy AI Passport（ESP32-C3、8 MB Flash、无 PSRAM、240×320 ST7789 竖屏）** 新增 **BLE Standalone（蓝牙借网）** 构建配置与深度 SRAM 内存优化，并修复上游两处实机 Bug，使得这块无 PSRAM 的 C3 开发板能够稳定运行 **官方完整动态像素角色 + 双向蓝牙语音（2M PHY / 251B DLE / LC3 & SBC）+ 16 KB 音频播放缓冲**。

## 核心改动

1. **修复上游启动 10 秒误触发 SAFE 黑屏 Bug**（`esp32/components/muse/boards/board_ai_passport.c`）
   - `init()` 将 GPIO0 配为 ADC1_CH0 后数字输入被禁用，导致 `safe_key()` 误读持续低电平，开机 10 秒后误入 SAFE 模式灭屏；改为 ADC 初始化后直接读取按键状态。
2. **合入 Issue #800 无 PSRAM 内存修复**（`esp32/main/noise_control.cpp`, `esp32/components/muse/muse_ui.c`）
   - 保留 Wi-Fi 模式兼容的同时，跳过 AI Passport 上 `s_cells`/`s_cell_row`（9 KB）分配；`INBOUND_IN_PLACE` 仅对非 BLE 独立构建生效。
3. **新增 BLE Standalone 配置并实施 6 项内部 SRAM 回收（约回收 +45 KB 内部堆）**
   - `esp32/devices/sdkconfig.muse-ai-passport-ble`：启用 `MUSE_GADGET_BLE_AUDIO` / `BLE_STANDALONE` / `BLE_SESSION` / `BLE_LC3_FIXED` / `BLE_LC3_PLACE_FLASH`；`BLE_SESSION_MAX_MESSAGE=4096`、`BLE_PLAY_BUFFER=16384`、精简 NimBLE 池与主任务栈、关闭 `BLE_SMP`。
   - `esp32/components/muse/muse_chat_link.c`、`esp32/main/wifi_mgr.c`、`esp32/main/muse_glue.c`：在 `CONFIG_MUSE_GADGET_BLE_STANDALONE=y` 条件下裁剪不会启动的 Wi-Fi/Link Chat 静态缓冲（约释放 27.4 KB `.bss`），不影响 Wi-Fi 构建目标。
   - `esp32/main/noise_control.cpp` & `esp32/components/muse/muse_ui.c`：裁剪 `mg_vm` 任务栈至 5 KB（实测余 2.3 KB）与 LVGL 渲染条带 `STRIP_ROWS=8`。
4. **实机验证数据（ESP32-C3 rev v1.1，官方完整动态像素角色 + Noto Sans SC 中文字体）**
   - 静态 DRAM：`119,249 / 321,296 B`（37.11%）
   - BLE Device Session `link.register` 后实测空闲堆：**`73 KB free / 64 KB largest / 70 KB lowest`**
   - 固件体积（`muse-gadget.bin`）：`3.00 MB`（`ota_0` 分区余 22%）；合并 `0x0` 单文件固件 `3.13 MB`

## 快速刷机（从 Release 下载）

> **刷机前务必先备份原厂 8 MB Flash！**
> ```bash
> esptool --chip esp32c3 -p COM3 -b 460800 read-flash 0 0x800000 ai-passport-factory-backup.bin
> ```

1. **首次刷机（推荐使用单文件合并固件）**：
   - 使用 FoloToy Web Flasher、ESP Launchpad 或 `esptool` 将 `ai-passport-muse-ble-cjk-merged-0x0.bin` 刷至地址 **`0x0`**（`flash-mode: dio`、`flash-freq: 80m`、`flash-size: 8MB`）：
   ```bash
   esptool --chip esp32c3 -p COM3 -b 460800 write-flash --flash-mode dio --flash-freq 80m --flash-size 8MB 0x0 ai-passport-muse-ble-cjk-merged-0x0.bin
   ```
2. **填入你自己的 Muse SDK Token（必须由用户自行填写，固件不含任何 Token）**：
   - 保持 USB 连接，打开串口工具（115200 波特率），发送一行：
     ```text
     >sdk.token=你的Muse_SDK_Token
     ```
   - 看到设备保存并重启后即写入板载 NVS。
3. **手机 Muse App 蓝牙配对**：
   - 打开手机 Muse App → 添加 Gadget → 选择屏幕显示的设备名 → 按板子侧边 `OK` 键确认配对。
   - 屏幕变为 **`Ready`** 后，按住侧边 `OK` 键说话，松开等待回复语音播报。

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
