# Mic Cue PWA

Mic Cue 是離線優先的文字轉語音提示卡，資料只保留在目前裝置的瀏覽器 `localStorage`，不需要帳號、後端或 App Store。

## 本機開發（Windows）

1. 安裝 Node.js LTS：<https://nodejs.org/>
2. 在專案資料夾執行：

```powershell
npm install
npm run dev
```

Vite 會顯示本機網址。若要以同一個 Wi-Fi 的 iPhone 測試，執行：

```powershell
npm run dev -- --host
```

> iPhone 的語音與 PWA 安裝最好以 HTTPS 網址測試；本機 HTTP 僅適合檢查版面與基本操作。

## 手機簡報遙控器（Windows Chrome ＋ iPhone Safari）

使用同一個區域網路，從 iPhone 操作 Windows 上指定的 Google Slides 投影分頁。這個模組獨立啟動，安裝、連線和測試方式見 [手機簡報遙控器說明](remote/README.md)。

## 生產建置

```powershell
npm run build
npm run preview
```

輸出位於 `dist/`。其中包含 manifest、Service Worker 及離線快取檔案。

## GitHub Pages 部署

1. 在 GitHub 建立新 repository，例如 `mic-cue`。
2. 將本資料夾的 PWA 檔案（`src/`、`public/`、`package.json`、`vite.config.ts` 等）推送到 `main` 分支。
3. 在 GitHub repository 新增 `.github/workflows/deploy.yml`，內容如下：

```yaml
name: Deploy PWA to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: false
jobs:
  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
```

4. 在 repository 的 **Settings → Pages → Build and deployment** 將 Source 設為 **GitHub Actions**。
5. 推送到 `main` 後，Actions 完成會提供 HTTPS 網址，例如 `https://<帳號>.github.io/mic-cue/`。

## iPhone Safari 安裝測試

舞台模式限制雙擊與雙指的頁面縮放手勢，保留單指捲動；控制按鈕以版面分配空間放大，不放大整個網頁。手機表單字體至少 16px，並固定瀏覽器自動文字調整比例。裝置或瀏覽器的強制縮放設定仍可能優先生效。實機驗證時請檢查連點播放／下一句、滑動長台詞、點選標記選單，以及直向／橫向切換。

1. 用 Safari 開啟 GitHub Pages 的 HTTPS 網址。
2. 確認能新增腳本、播放台詞；首次語音播放需由使用者點擊按鈕啟動。
3. 點 Safari 底部或上方的「分享」按鈕。
4. 選擇「加入主畫面」，確認名稱為 Mic Cue，然後按「加入」。
5. 從主畫面啟動，開啟一次後關閉網路，再重新開啟以檢查離線快取。

## iOS Safari SpeechSynthesis 已知限制

### 預先產生離線男聲音檔

在腳本的語音設定按「產生本腳本離線男聲音檔包」，會依當下語速與音調，連網產生整份台詞和救援句，並儲存於此瀏覽器。完成後按「下載 MP3 ZIP 音檔包」保留備份；ZIP 包含依序編號的 MP3、救援句、台詞對照表與 manifest.json，可解壓後用一般播放器離線播放。

在 Mic Cue 選擇「離線雲哲」即可從本機播放，不會向語音服務發出請求。請先連網開啟 PWA 讓應用程式完成離線快取，再於飛航模式試播。文字、語速或音調變更後需要重新產生；缺少音檔會顯示提示。失敗重試會沿用已儲存的音檔。「載入最新版」保留音檔，但清除網站資料或瀏覽器儲存空間回收仍可能移除音檔。JSON 備份不含音檔，ZIP 目前供外部播放器使用，不支援匯回 Mic Cue。

### 線上服務

「男聲音量增強」適用於 Mic Cue 內播放的線上與離線雲哲，預設增益 2×、可調 1–3×，偏好儲存在目前瀏覽器。播放時使用 Web Audio 增益與動態壓縮降低過大尖峰，1× 恢復原始增益與不壓縮；增益倍數不代表聽感音量倍數。既有離線音檔不用重建。ZIP 的原始 MP3 與系統裝置語音不受此設定影響。瀏覽器不支援／未允許 Web Audio，或線上服務無法提供可讀取的音檔時，回退一般播放，狀態會顯示「原始音量」。實際與影片的音量差距仍需以同一裝置試聽。

語音選單中的「台灣 AI 男聲 — 雲哲」使用公開的 `tts.kina.ink` HTTP TTS 服務與 Microsoft Edge 線上語音 `zh-TW-YunJheNeural`。它不依賴 iPhone 的系統語音，但需要網路；選用時會在背景預載目前句與下一句以縮短播放等待，因此台詞會在按下播放前傳送到第三方服務。該服務沒有可用性保證，若暫時中斷，請改用裝置語音。

- 語音播放必須由使用者手勢（按鈕、鍵盤操作）啟動；頁面載入後不能自動朗讀。
- 進入舞台模式時會啟用螢幕喚醒鎖定，防止手機螢幕變暗或自動鎖定；切換 App 後返回 Mic Cue 時會自動重新啟用。若瀏覽器不支援，請將裝置的自動鎖定設為「永不」。
- 可用語音會依 iPhone 安裝的系統語音、語言與版本而異；語音清單可能在頁面載入後才出現。
- iOS 可能在鎖定螢幕、切換 App、靜音模式或音訊中斷時停止或延遲播放。
- 長文字可能被 Safari 中斷；Mic Cue 設計為逐句播放，可降低這個影響。
- `localStorage` 與離線快取都在單一裝置／單一瀏覽器中，清除 Safari 網站資料會刪除腳本。請定期使用 JSON 匯出備份。
