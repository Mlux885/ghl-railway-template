import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);

const server = http.createServer((req, res) => {
  if (req.url === '/healthz' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      service: 'voice-bridge',
      paths: {
        '/twilio': 'ConversationRelay (Claude + TTS)',
        '/twilio-realtime': 'Realtime API (GPT Realtime + audio)',
      },
    }));
    return;
  }
  res.writeHead(404);
  res.end('not found');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = req.url || '';

  if (url === '/twilio') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      console.log(`[bridge] ConversationRelay connection`);
      // TODO: Import and call createCallSession(ws)
      // Handles: Twilio audio → Claude → TTS → Twilio
    });
  } else if (url === '/twilio-realtime') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      console.log(`[bridge] Realtime API connection`);
      // TODO: Import and call createRealtimeCallSession(ws)
      // Handles: Twilio audio → GPT Realtime → Twilio
    });
  } else {
    socket.destroy();
  }
});

server.listen(PORT, () => {
  console.log(`[voice-bridge] listening on :${PORT}`);
  console.log(`[voice-bridge] paths: /twilio (ConvRelay), /twilio-realtime (Audio)`);
});
