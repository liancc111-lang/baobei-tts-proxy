# 宝贝学习乐园 · 极简 TTS 代理

让「宝贝学习乐园」用上**真正像人、带情绪**的中文朗读。部署一个你自己的极简代理（Render 或 Vercel 免费），由代理调用**火山引擎豆包语音**（国内情感 TTS，免费额度，真情感风格）或 **OpenAI gpt-4o-mini-tts**（指令式情感，最像人）。

> 为什么需要代理：浏览器单文件页面不能直接带密钥调用这些服务（跨域 / 请求头限制），且密钥绝不能进前端。代理把密钥放在服务端环境变量，页面只访问你自己的代理地址。

---

## 一、选后端 & 准备密钥

### 方案 A：火山引擎豆包语音（推荐，国内友好、免费额度、真情感）

#### 第 1 步：注册/登录并完成实名
1. 打开 [火山引擎控制台](https://console.volcengine.com/)。
2. 用手机号注册并登录。
3. 右上角头像 →「账号中心」→「实名认证」，完成个人实名（按页面提示上传身份证）。**未实名通常无法调用语音合成。**

#### 第 2 步：确认已开通「豆包语音」且有额度
1. 你点进的「豆包语音 → 语音合成」页面右侧若显示有免费字符（如 `20.00K 字符`），说明已开通、有额度，跳过开通。
2. 若没额度，点页面上的 **「开通」/「免费试用」** 按提示开通（个人实名一般有免费额度）。

#### 第 3 步：创建 API Key（唯一要的密钥，没有 appid）
1. 在「豆包语音」左侧菜单点 **「API Key」**（或打开 [API Key 管理页](https://console.volcengine.com/speech/new/setting/apikeys?projectName=default)）。
2. 点 **「创建 API Key」**，备注随便填（如 `baobei-tts`）。
3. **创建后立刻复制**那一长串 `ak-` 开头的密钥（只显示一次）。
4. 复制的内容就是 `VOLC_API_KEY`。

#### 第 4 步：确认音色（默认已配置，无需改）
- 代理默认使用 `zh_female_qingxinnvsheng_uranus_bigtts`（清新女声 2.0，温和自然，适合儿童），无需在控制台额外配置。
- 想换音色：进「豆包语音 → 音色库」复制一个 `zh_*` 开头的 speaker ID，填到环境变量 `VOLC_VOICE`。

> 💡 **新架构要点**：豆包语音用**账号级 API Key** 鉴权（请求头 `X-Api-Key`），**不再需要创建应用 / APP ID / Access Token**。你左侧菜单没有「应用管理」是正常的，直接走「API Key」即可。
>
> **情感实现**：新模型不支持老的 `emotion` 字段，改为用 `context_texts`（自然语言语音指令），比老接口更像人：自然→自然亲切讲故事、愉快→开心轻快逗笑、温柔→温柔缓慢哄睡、严肃→认真稳重提醒安全、亲切→温暖宠溺幼儿园老师。

### 方案 B：OpenAI gpt-4o-mini-tts（最像人，需可访问 OpenAI）
- 准备 `OPENAI_API_KEY`（填 `OPENAI_API_KEY`）。模型默认 `gpt-4o-mini-tts`，可用 `OPENAI_MODEL` / `OPENAI_VOICE` 覆盖。

> 未设置 `TTS_PROVIDER` 时：有 `OPENAI_API_KEY` 走 OpenAI，否则走火山。想固定后端就设置 `TTS_PROVIDER=volcano` 或 `openai`。

---

## 二、部署（二选一）

### 方式 1：Render（最简单）
1. 把本目录推到你的 GitHub 仓库（或 Fork 后直接用）。
2. 打开 [Render](https://render.com) → New → Web Service → 连 GitHub 仓库。
3. 配置：
   - **Build Command**：留空（无需依赖）
   - **Start Command**：`node server.js`
   - **Instance**：Free
4. 在 Environment 里添加密钥变量（见下表）。
5. 部署完成后得到地址，如 `https://baobei-tts.onrender.com`，**代理地址就是 `https://baobei-tts.onrender.com/tts`**。

### 方式 2：Vercel
1. 推到 GitHub，打开 [Vercel](https://vercel.com) 导入仓库。
2. 无需额外构建配置（`vercel.json` 已包含）。
3. 在 Settings → Environment Variables 添加密钥变量。
4. 部署完成后地址如 `https://baobei-tts.vercel.app`，**代理地址是 `https://baobei-tts.vercel.app/api/tts`**。

---

## 三、环境变量

| 变量 | 必填 | 说明 |
|---|---|---|
| `VOLC_API_KEY` | 火山方案 | 火山引擎 API Key（控制台「API Key」页创建，`ak-` 开头） |
| `VOLC_RESOURCE_ID` | 否 | 默认 `seed-tts-2.0` |
| `VOLC_VOICE` | 否 | 默认 `zh_female_qingxinnvsheng_uranus_bigtts`（清新女声 2.0） |
| `OPENAI_API_KEY` | OpenAI 方案 | OpenAI 密钥 |
| `OPENAI_MODEL` | 否 | 默认 `gpt-4o-mini-tts` |
| `OPENAI_VOICE` | 否 | 默认 `nova` |
| `TTS_PROVIDER` | 否 | `volcano` 或 `openai`，固定后端用 |

---

## 四、在「宝贝学习乐园」里启用

1. 打开 App → 设置（齿轮）→ 发音与朗读。
2. 「朗读引擎」选 **代理语音·云端（真情感·需自备服务）**。
3. 「代理地址」填入你的代理地址（`.../tts` 或 `.../api/tts`）。
4. 「朗读情感」选 自然 / 愉快 / 温柔 / 严肃 / 亲切。
5. 点一下任意单词试听。代理不通时会自动降级到免费 Edge 语音，再不行降级系统语音，朗读不会断。

---

## 五、本地自测

```bash
# 进目录
cd tts-proxy
# 设置环境变量（示例：火山）
export VOLC_API_KEY=xxx
node server.js
# 健康检查
curl http://localhost:3000/health
# 试合成
curl -X POST http://localhost:3000/tts -H 'Content-Type: application/json' \
  -d '{"text":"你好，小朋友，今天天气真好！","emotion":"cheerful","speed":0.9}' --output t.mp3
```

免费额度足够一个儿童 App 日常使用；密钥只在你自己的服务端，不进页面、不被泄露。
