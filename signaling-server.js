// signaling-server.js（带房间ID，需安装ws：npm install ws）
import { WebSocketServer } from 'ws';
import { createProxyMiddleware } from 'http-proxy-middleware';
import https from 'https';
import fs from 'fs';

// 加载你的HTTPS证书（路径改自己的！）
const server = https.createServer({
  key: fs.readFileSync('./cert/server.key'),   // 你的私钥路径
  cert: fs.readFileSync('./cert/server.crt')     // 你的证书路径
});

const wss = new WebSocketServer({ server });

// 房间管理：key=房间ID，value={sender: ws, receiver: ws}
const rooms = new Map();

// 消息转发：仅在同房间内的sender/receiver之间转发
const forwardMessage = (roomId, excludeWs, msg) => {
  const room = rooms.get(roomId);
  if (!room) return;

  // 转发给房间内的另一方
  if (room.sender && room.sender !== excludeWs && room.sender.readyState === WebSocket.OPEN) {
    room.sender.send(JSON.stringify(msg));
  }
  if (room.receiver && room.receiver !== excludeWs && room.receiver.readyState === WebSocket.OPEN) {
    room.receiver.send(JSON.stringify(msg));
  }
};

wss.on('connection', (ws) => {
  console.log('新客户端连接');
  let currentRoomId = null; // 记录当前客户端所属房间
  let clientRole = null;    // 记录客户端角色：sender/receiver

  // 处理客户端消息
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data);
      console.log('收到消息：', msg);

      // 1. 加入房间（sender/receiver第一步）
      if (msg.type === 'join') {
        currentRoomId = msg.roomId;
        clientRole = msg.role; // sender/receiver
        const room = rooms.get(currentRoomId) || { sender: null, receiver: null };

        // 给房间分配sender/receiver
        if (clientRole === 'sender') {
          room.sender = ws;
        } else if (clientRole === 'receiver') {
          room.receiver = ws;
        }
        rooms.set(currentRoomId, room);
        console.log(`客户端加入房间【${currentRoomId}】，角色：${clientRole}`);

        // 通知房间内的另一方：有新客户端加入
        forwardMessage(currentRoomId, ws, {
          type: 'joined',
          role: clientRole,
          roomId: currentRoomId
        });
        return;
      }

      // 2. 转发WebRTC信令（offer/answer/candidate）和控制指令（control）
      if (currentRoomId) {
        forwardMessage(currentRoomId, ws, msg);
      }
    } catch (err) {
      console.error('消息解析失败：', err);
    }
  });

  // 客户端断开连接：清理房间
  ws.on('close', () => {
    if (currentRoomId && clientRole) {
      const room = rooms.get(currentRoomId);
      if (room) {
        if (clientRole === 'sender') room.sender = null;
        if (clientRole === 'receiver') room.receiver = null;

        // 房间无客户端时删除
        if (!room.sender && !room.receiver) {
          rooms.delete(currentRoomId);
        } else {
          rooms.set(currentRoomId, room);
        }
      }
      console.log(`客户端离开房间【${currentRoomId}】，角色：${clientRole}`);
    }
  });

  // 错误处理
  ws.on('error', (err) => {
    console.error('客户端错误：', err);
  });
});

// 启动服务器（端口8555，确保未被占用）
server.listen(8555, '0.0.0.0', () => {
  console.log('WSS信令服务器启动成功：wss://192.168.3.73:8555');
  console.log('注意：证书路径要正确，否则客户端无法连接！');
});