// signaling-server.js（基于Node.js+ws，需先安装：npm install ws）

import { WebSocketServer } from 'ws';
import fs from 'fs';
import https from 'https';

// 加载你的HTTPS证书（和Vue项目的cert.pem/key.pem一致）
const server = https.createServer({
  key: fs.readFileSync('./cert/server.key'),
  cert: fs.readFileSync('./cert/server.crt')
});

const wss = new WebSocketServer({ server });

// 存储连接的客户端（sender/receiver）
const clients = new Map();
let clientId = 0;

wss.on('connection', (ws) => {
  const id = ++clientId;
  clients.set(id, ws);
  console.log(`客户端${id}已连接，当前在线：${clients.size}`);

  // 转发信令消息
  ws.on('message', (data) => {
    const msg = JSON.parse(data);
    // 广播消息给所有客户端（简化版，生产可加房间逻辑）
    clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ ...msg, from: id }));
      }
    });
  });

  // 断开连接
  ws.on('close', () => {
    clients.delete(id);
    console.log(`客户端${id}断开连接，当前在线：${clients.size}`);
  });
});

// 启动WSS信令服务器（端口8555，和你之前的一致）
server.listen(8555, '0.0.0.0', () => {
  console.log('WSS信令服务器启动：wss://192.168.3.73:8555');
});