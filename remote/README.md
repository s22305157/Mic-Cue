# Mic Cue 手機簡報遙控器

Windows 版以獨立的本機 Node.js 服務、手機網頁和 Chrome 擴充功能組成。Mic Cue PWA 仍由 Vite 建置，Swift 版仍獨立運作。這個模組沒有付費 API 或遙控雲端服務。

## 第一次設定

1. 使用 Windows 的 Chrome 和 Node.js 22 以上版本。在 Mic Cue 專案資料夾執行：

   ```powershell
   npm ci --prefix remote
   node remote/start.mjs
   ```

2. 若電腦有多張網路卡，程式會列出位址。選擇與 iPhone 同一路由器的 Windows IPv4，再加上 `--host`。例如 `node remote/start.mjs --host 192.168.1.109`。手機端預設使用 4178；需要時可用 `--port` 指定手機端連接埠。
3. 在 Chrome 開啟 `chrome://extensions`，啟用「開發人員模式」，按「載入未封裝項目」，選擇專案的 `remote/extension` 資料夾。從 Chrome 工具列的擴充功能選單釘選「Mic Cue 簡報遙控」。程式更新後可在擴充功能管理頁按重新載入。
4. 在 Chrome 開啟 [電腦控制台](http://127.0.0.1:4178/)。演出期間保留分頁。Windows 防火牆若詢問 Node.js 的網路存取權限，請依現場網路管理規則只允許要使用的私人網路。

## 每次演出

1. 在 Chrome 切到要投影的 Google Slides，按工具列的「Mic Cue 簡報遙控」。圖示顯示 `ON` 後，從同一分頁開始投影。一般投影會在原分頁內開啟；若另開了投影分頁，請在該分頁重新指定。
2. 讓 iPhone 加入同一個區域網路。相機掃描電腦控制台上的 QR Code，用 Safari 開啟。看到「已連線 · 簡報就緒」即可操作。連線中斷時手機會重試，已中斷或逾時的按鍵不會由遙控介面補送。
3. 先從含音效的頁面試按「播放音檔」及「暫停音檔」。若手機提示開啟播放器，請在電腦按一次當頁音訊圖示，或用鍵盤選到圖示按 Enter。若 Chrome 阻擋播放，在電腦先手動按一次播放。準備上台前，請從節目實際起始頁開始彩排。
4. 需要換手機或撤銷配對時，在控制台按「切斷手機並更新配對碼」。演出結束後回到執行程式的視窗按 Ctrl+C。

## 技術選擇與限制

- WebSocket 傳送固定的四種操作。控制台只對本機開放，手機入口只綁定指定的私人 IPv4。QR Code 內含每次啟動產生的隨機配對碼，一次接受一條手機連線。手機端及服務端都會過濾短時間內的重複操作。
- Windows 全域方向鍵可能送到臨時跳出的視窗。擴充功能因此直接操作指定分頁、指定簡報內的投影控制，並在每次操作前確認目標。簡報動畫可能先進一步才換頁，這依 Google Slides 自身的投影行為。
- Google Slides 的投影畫面確實提供內嵌音訊播放器。遙控器以目前可見、唯一的音訊播放器為準。未展開時會嘗試從目前頁唯一的音訊物件開啟播放器。Google 若更改投影介面、存在多個可見播放器、檔案無權限，或 Chrome 政策阻擋自動播放，仍需以電腦上的播放器操作。使用此模組前請實測演出用簡報。
- 區域網路功能只涵蓋控制指令。Google Slides 和 Google Drive 音檔仍照原本方式載入。場地方的訪客 Wi-Fi 若隔離裝置，手機會無法連到電腦。
- 預設 HTTP 適合信任的私人區網，配對及操作內容在傳輸時未加密。若已有 iPhone 信任、且涵蓋 Windows 區網 IP 的憑證，可在 Windows 啟動時加上 `--cert 憑證路徑 --key 私鑰路徑`。手機會改用 HTTPS 和加密 WebSocket，電腦控制台網址不變。
- iPhone Safari 的螢幕常亮需要安全連線及瀏覽器支援。一般區網 HTTP 會提示無法常亮。支援時，回到頁面會重新請求，仍受低耗電模式與 Safari 限制。沒有可信 HTTPS 時，可在演出前暫時延長 iPhone 的「自動鎖定」時間。
- [Google Slides 的音訊插入方式](https://support.google.com/docs/answer/97447)　[Google Slides 投影快捷鍵](https://support.google.com/docs/answer/1696717)　[瀏覽器螢幕常亮條件](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)

## 重新驗證

從專案根目錄執行 `node --test Tests/slides-remote.mjs`，涵蓋配對與撤銷、連線來源、指令節流、目標校驗、重連和投影控制轉接的模擬。

如需執行 Chromium 觸控測試：

```powershell
npm install --prefix remote --no-save --package-lock=false playwright-core@1.66.1
node remote/node_modules/playwright-core/cli.js install chromium --only-shell
node Tests/slides-remote-browser.mjs
```

Chromium 測試模擬電腦端回覆。正式使用前，請在實際 iPhone Safari 掃碼，測直向／橫向、連點、Wi-Fi 回接、投影分頁切換與現場音響的播放和暫停。
