// Render / 本地运行入口（纯 Node http，无需框架）
const http = require('http');
const { handleTTS } = require('./handler');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  if (req.url === '/tts' || req.url.startsWith('/tts')) {
    handleTTS(req, res);
    return;
  }
  if (req.url === '/health' || req.url === '/') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      ok: true,
      provider: process.env.TTS_PROVIDER || (process.env.OPENAI_API_KEY ? 'openai' : 'volcano'),
    }));
    return;
  }
  res.statusCode = 404;
  res.end('not found');
});

server.listen(PORT, () => console.log('baobei-tts-proxy listening on ' + PORT));
