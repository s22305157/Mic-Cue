# MC-REMOTE-01｜手機簡報遙控器

日期 2026-12-25。功能修訂為獨立模組首版。使用者驗收 PENDING。

## 目標與改動

- Windows Chrome 限定一份 Google Slides 投影。iPhone Safari 走私人區網，掃 QR Code 配對。提供上一頁、下一頁、音檔播放及暫停、狀態與自動重連，直橫向皆有大按鈕。
- [遙控器模組與操作說明](README.md) 獨立於既有 Vite／Swift 建置。選擇分頁定向控制，避免使用 Windows 全域方向鍵。配對服務使用 WebSocket，可信 HTTPS 為常亮與加密連線的選用設定。
- 既有工作樹已有語音與舞台相關改動。本輪只新增遙控模組、對應測試及主 README 的入口。

## 驗證

| 案例 | 環境與步驟 | 預期與結果 |
| --- | --- | --- |
| MC-REMOTE-01-A | Windows Chrome，指定演出簡報投影第 51 頁。實際按 → 再按 ←。展開內嵌音訊播放器並操作播放。 | 第 51 → 52 → 51 頁，播放器有原生播放／暫停狀態；**通過實際 Google Slides 操作**。 |
| MC-REMOTE-01-B | Windows Chrome，開電腦控制台，按「切斷手機並更新配對碼」。 | 配對 QR Code 顯示且按下換碼後影像更新；**通過實際控制台操作**。 |
| MC-REMOTE-01-C | Node.js 22，`node --test Tests/slides-remote.mjs`。 | 驗證錯碼、來源限制、單一連線、同一編號重複與 650 ms 節流、舊碼撤銷、連線回接及投影模擬；**通過**。 |
| MC-REMOTE-01-D | Chromium Headless Shell 161，`node Tests/slides-remote-browser.mjs`。 | 四種手機視窗尺寸、四個按鈕都可送命令、雙擊只送一次、模擬中斷後回接且無補送；**通過，電腦端模擬回覆**。 |
| MC-REMOTE-01-E | Windows Node.js 22／Chromium，`npm run build`、`node --test Tests/audio-recovery.cjs`、`Tests/audio-recovery-browser.cjs`、`Tests/stage-layout.cjs`。 | 既有 PWA 可編譯，11 個音訊恢復案例及 Chromium 的音訊、舞台版面皆**通過**。 |
| MC-REMOTE-01-F | Windows Chrome 擴充功能管理頁載入模組，指定演出投影分頁。iPhone Safari 掃碼後逐一按四個按鈕。 | 由手機看到實際翻頁、聽見音檔播放並確認暫停。**未執行**，自動瀏覽器操作無法開啟 Chrome 擴充功能管理頁，且本輪沒有 iPhone 實機。 |
| MC-REMOTE-01-G | iPhone 信任的區網 HTTPS，測 Safari 常亮、直橫向及 Wi-Fi 中斷恢復。 | **未執行**，需可信憑證與 iPhone 實機。 |

瀏覽器重連測試曾在模擬網路轉接方法下逾時。改成由 Chromium 直接關閉它和測試服務之間的 WebSocket 後通過。測試用控制台服務已結束，沒有部署。

## 本機版本

依使用者指示，將遙控模組與測試另存至本機 Git 分支 `feature/slides-remote`。已提交的原始基準為 `986cdce`，回退標記使用 `mic-cue-before-slides-remote`。既有語音改動保留於工作目錄，獨立於這次提交。
