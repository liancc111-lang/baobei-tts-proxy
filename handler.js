// 宝贝学习乐园 · 极简 TTS 代理（共享逻辑）
// 支持两种后端：
//   1) 火山引擎 豆包语音（VOLC_* 环境变量）— 国内情感 TTS，真情感风格
//   2) OpenAI gpt-4o-mini-tts（OPENAI_API_KEY）— 指令式情感，最像人
// 通过 TTS_PROVIDER 选择；未设置时：有 OPENAI_API_KEY 走 OpenAI，否则走火山。
//
// 安全：所有密钥只存在于本服务端环境变量，绝不出现在前端 HTML，也不经浏览器。

const https = require('https');
const http = require('http');
const crypto = require('crypto');

function postJSON(urlStr, headers, bodyObj, timeoutMs) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(bodyObj);
    const u = new URL(urlStr);
    const lib = u.protocol === 'http:' ? http : https;
    const opts = {
      method: 'POST',
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      headers: Object.assign(
        { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
        headers
      ),
    };
    const req = lib.request(opts, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      });
    });
    req.on('error', reject);
    if (timeoutMs) {
      req.setTimeout(timeoutMs, () => req.destroy(new Error('upstream timeout')));
    }
    req.write(data);
    req.end();
  });
}

// ===== 火山引擎 豆包语音（大模型语音合成 v1）=====
// 新架构（seed-tts-2.0）不支持老的 emotion 字段，改用 context_texts 自然语言语音指令，更自然
const VOLC_CONTEXT_TEXTS = {
  natural: '用自然、清晰、亲切的语气朗读，像给小朋友讲绘本故事。',
  cheerful: '用开心、轻快、充满活力的语气朗读，像在逗小朋友笑。',
  gentle: '用温柔、缓慢、温暖的语气朗读，像妈妈在轻声哄睡。',
  serious: '用认真、稳重、清晰的语气朗读，像在提醒小朋友注意安全。',
  affectionate: '用亲切、温暖、宠溺的语气朗读，像宝贝最喜欢的幼儿园老师。',
};

async function volcanoTTS({ text, emotion, speed }) {
  const apiKey = process.env.VOLC_API_KEY;
  if (!apiKey) throw new Error('缺少 VOLC_API_KEY');

  const speaker = process.env.VOLC_VOICE || 'zh_female_qingxinnvsheng_uranus_bigtts'; // 清新女声 2.0
  const resourceId = process.env.VOLC_RESOURCE_ID || 'seed-tts-2.0';
  const ctxText = VOLC_CONTEXT_TEXTS[emotion] || VOLC_CONTEXT_TEXTS.natural;
  // 语速映射：前端传倍速(如 0.9) → speech_rate(-50~100，-50=0.5x,100=2x)
  let speechRate = 0;
  if (speed && Number(speed) !== 1) {
    speechRate = Math.round((Number(speed) - 1) * 100);
    if (speechRate < -50) speechRate = -50;
    if (speechRate > 100) speechRate = 100;
  }

  const payload = {
    req_params: {
      text,
      model: 'seed-tts-2.0-standard',
      speaker,
      audio_params: {
        format: 'mp3',
        sample_rate: 24000,
        speech_rate: speechRate,
        loudness_rate: 0,
      },
    },
    context_texts: [ctxText], // 自然语言情感指令，比老的 emotion 字段更自然
    post_process: { pitch: 0 },
  };

  const headers = {
    'X-Api-Key': apiKey,
    'X-Api-Resource-Id': resourceId,
    'X-Api-Request-Id': crypto.randomUUID(),
  };

  const resp = await postJSON(
    'https://openspeech.bytedance.com/api/v3/tts/unidirectional',
    headers,
    payload,
    20000
  );
  if (resp.status !== 200) {
    throw new Error('volcano http ' + resp.status + ' ' + resp.body.toString('utf8').slice(0, 300));
  }
  // 火山新接口返回流式拼接的多个 JSON 对象（NDJSON）：
  //   {"code":0,"message":"","data":"<base64片段1>"}{"code":0,...,"data":"<base64片段2>"}...
  // 需拆开逐个解析，再拼接所有 data 的 base64 才得到完整 mp3。
  const raw = resp.body.toString('utf8');
  // 流式返回可能是换行分隔(NDJSON)或紧挨拼接，用 }\s*{ 统一切分
  const parts = raw.split(/}\s*{/);
  let audioB64 = '';
  let errCode = 0, errMsg = '';
  for (let i = 0; i < parts.length; i++) {
    let s = parts[i].trim();
    if (i > 0) s = '{' + s;
    if (i < parts.length - 1) s = s + '}';
    let obj;
    try { obj = JSON.parse(s); } catch (e) { continue; }
    if (obj.data) audioB64 += obj.data; // 累计所有音频片段
    // 记录真正的错误（排除 0/1000 成功 与 20000000 结束标记）
    if (obj.code && obj.code !== 0 && obj.code !== 1000 && obj.code !== 20000000) {
      errCode = obj.code; errMsg = obj.message || '';
    }
  }
  if (!audioB64) {
    throw new Error(errCode ? ('volcano err ' + errCode + ' ' + errMsg) : 'volcano empty audio');
  }
  return { contentType: 'audio/mpeg', buffer: Buffer.from(audioB64, 'base64') };
}

// ===== OpenAI gpt-4o-mini-tts（指令式情感）=====
const OPENAI_INSTR = {
  natural: '用自然、清晰、亲切的语气朗读，像给小朋友讲故事。',
  cheerful: '用开心、轻快、充满活力的语气朗读，像在逗小朋友笑。',
  gentle: '用温柔、缓慢、温暖的语气朗读，像妈妈在轻声哄睡。',
  serious: '用认真、稳重、清晰的语气朗读，语气端正。',
  affectionate: '用亲切、温暖、宠溺的语气朗读，像宝贝最喜欢的幼儿园老师。',
};

async function openaiTTS({ text, emotion, speed }) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('缺少 OPENAI_API_KEY');
  const payload = {
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini-tts',
    input: text,
    voice: process.env.OPENAI_VOICE || 'nova',
    response_format: 'mp3',
    instructions: OPENAI_INSTR[emotion] || OPENAI_INSTR.natural,
  };
  if (speed && Number(speed) !== 1) {
    payload.speed = Math.max(0.25, Math.min(4, Number(speed)));
  }
  const resp = await postJSON(
    'https://api.openai.com/v1/audio/speech',
    { Authorization: 'Bearer ' + key },
    payload,
    25000
  );
  if (resp.status !== 200) {
    throw new Error('openai http ' + resp.status + ' ' + resp.body.toString('utf8').slice(0, 200));
  }
  return { contentType: 'audio/mpeg', buffer: resp.body };
}

async function handleTTS(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  if (req.method !== 'POST') { res.statusCode = 405; res.end('Method Not Allowed'); return; }

  let body = '';
  try {
    for await (const c of req) body += c;
    const p = JSON.parse(body || '{}');
    const text = (p.text || '').toString().slice(0, 1000);
    if (!text.trim()) { res.statusCode = 400; res.end('missing text'); return; }

    const params = {
      text,
      emotion: p.emotion || 'natural',
      speed: p.speed,
      lang: p.lang || 'zh-CN',
    };
    const provider = (
      process.env.TTS_PROVIDER ||
      (process.env.OPENAI_API_KEY ? 'openai' : 'volcano')
    ).toLowerCase();

    const result = provider === 'openai' ? await openaiTTS(params) : await volcanoTTS(params);

    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.statusCode = 200;
    res.end(result.buffer);
  } catch (e) {
    console.error('[tts-proxy] error:', e && e.message);
    res.statusCode = 502;
    res.end('TTS error: ' + (e && e.message ? e.message : 'unknown'));
  }
}

module.exports = { handleTTS };
