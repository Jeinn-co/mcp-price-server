# mcp-price-server

以 TypeScript 與官方 `@modelcontextprotocol/sdk` 建立的遠端 **Streamable HTTP MCP Server**，提供查詢主流 LLM 每百萬 token 價格的工具。

- **線上公開端點**：`https://mcp.jeinn.co/mcp`
- **健康檢查**：`https://mcp.jeinn.co/health`

## 功能

- **標準端點**：`POST /mcp`（無狀態 Streamable HTTP，不使用已棄用的舊版雙端點 HTTP+SSE）
- **健康檢查**：`GET /health`
- **工具 `get_price({ model })`**：查詢 Claude、OpenAI、Gemini 模型的每百萬 input / output / cachedInput token 價格（USD）；查不到時回報可用模型清單，不拋錯中止。

## 本機開發與驗證

需求：Node.js >= 22

```bash
npm install
npm run dev
```

預設監聽 `http://0.0.0.0:3200/mcp`（可用環境變數 `PORT`、`HOSTNAME` 調整）。

使用內附的驗證 Client（`StreamableHTTPClientTransport`）測試本機或遠端端點：

```bash
# 預設連 http://localhost:3200/mcp
npm run client

# 指定遠端 URL 與查詢模型
npx tsx src/client.ts https://mcp.jeinn.co/mcp "GPT-6.2 Sol"
```

## 部署方式（Docker + Nginx + GitHub Actions）

### 1. VPS `docker-compose.yml` 範例

將服務加入既有 Docker network（例如 `app-network`）：

```yaml
services:
  mcp-price-server:
    image: ghcr.io/<your-org>/mcp-price-server:latest
    container_name: mcp-price-server
    platform: linux/amd64
    restart: unless-stopped
    environment:
      - NODE_ENV=production
      - PORT=3200
      - HOSTNAME=0.0.0.0
    networks:
      - app-network
    healthcheck:
      test:
        - CMD-SHELL
        - wget -qO- http://127.0.0.1:3200/health >/dev/null 2>&1 || exit 1
      start_period: 10s
      interval: 30s
      timeout: 5s
      retries: 3
```

### 2. Nginx 反向代理範例

Streamable HTTP 會回傳串流回應，務必關閉 `proxy_buffering` 並使用 HTTP/1.1：

```nginx
server {
    listen 443 ssl http2;
    server_name mcp.example.com;

    location /mcp {
        proxy_pass http://mcp-price-server:3200/mcp;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
    }

    location = /health {
        proxy_pass http://mcp-price-server:3200/health;
    }
}
```

### 3. 透過 GitHub Actions 自動發佈

內建 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)：

1. **PR / push 到 `main`**：自動執行 `npm run type-check` 與 `npm run build`。
2. **推送 tag（例如 `git tag v0.1.0 && git push --tags`）或手動觸發 `workflow_dispatch`**：自動建置 `linux/amd64` Docker image 並推送至 GitHub Container Registry（`ghcr.io/<owner>/mcp-price-server`）。
3. **自動更新 VPS（選用）**：在 GitHub Repo 的 **Settings → Secrets and variables → Actions** 設定以下項目後，映像推送完成即自動 SSH 到 VPS 拉新映像並重啟容器（不影響其他容器）：
   - **Variables**：`ENABLE_VPS_DEPLOY` = `true`
   - **Secrets**：
     - `VPS_HOST`：VPS IP 或網域
     - `VPS_USER`：SSH 使用者名稱
     - `VPS_SSH_KEY`：SSH 私鑰內容
     - `VPS_APP_DIR`：VPS 上 `docker-compose.yml` 所在目錄
     - `VPS_PORT`（選填，預設 `22`）

> 若 `ghcr.io` package 設為公開，VPS 不需要額外 `docker login` 即可直接 `docker compose pull`。

## 在 AI 工具設定連線

可直接連公開端點 `https://mcp.jeinn.co/mcp`（或改成本機 `http://localhost:3200/mcp`）。

### Claude Code

使用 CLI 新增：

```bash
claude mcp add --transport http price-server https://mcp.jeinn.co/mcp
```

或在專案 `.mcp.json` / `~/.claude.json` 設定：

```json
{
  "mcpServers": {
    "price-server": {
      "type": "http",
      "url": "https://mcp.jeinn.co/mcp"
    }
  }
}
```

### Codex

在 `~/.codex/config.toml` 加入：

```toml
[mcp_servers.price-server]
url = "https://mcp.jeinn.co/mcp"
```

### Antigravity

在 `~/.gemini/antigravity/mcp_config.json`（或設定頁的 MCP Servers）加入：

```json
{
  "mcpServers": {
    "price-server": {
      "serverUrl": "https://mcp.jeinn.co/mcp"
    }
  }
}
```

## 擴充價目表來源

`src/prices.ts` 的 `PriceCatalog` 結構對齊 `ai-model-compare` 的 `public/data/prices.json`。後續要改為動態讀取遠端或本機 `prices.json` 時，只需修改 `src/prices.ts` 的 `getPriceCatalog()`，不需更動 `src/server.ts`。

## 安全與權限注意事項

- 目前公開端點 `https://mcp.jeinn.co/mcp` 未設身份驗證，僅提供唯讀、靜態價目表查詢，適合作為學習與面試展示用途。
- 後續若新增寫入類工具、存取私有資料，或改為呼叫外部付費 API，務必先補上 **OAuth / Bearer Token 授權驗證**，並在 Nginx 層加上 **rate limit（速率限制）**。
