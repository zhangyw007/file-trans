import { WebSocketServer } from 'ws';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import https from 'https';
import fs from 'fs';

// 读取SSL证书和密钥
let httpsOptions = {};
try {
  httpsOptions = {
    cert: fs.readFileSync('./cert/server.crt'),  // 证书文件路径
    key: fs.readFileSync('./cert/server.key')     // 私钥文件路径
  };
} catch (e) {
  process.exit(1);
}

// 创建HTTPS服务器
const app = express();
const server = https.createServer(httpsOptions, app);

// 创建WebSocket服务器
const wss = new WebSocketServer({ server });

// 配置代理中间件
const proxy = createProxyMiddleware({
  target: 'https://example.com', // 替换为实际的目标地址
  changeOrigin: true,
  pathRewrite: {
    '^/proxy': '', // 移除 /proxy 前缀
  },
});

// 应用代理中间件
app.use('/proxy', proxy);

// 存储房间信息
const rooms = new Map();

// 处理新的WebSocket连接
wss.on('connection', (ws) => {
  console.log('新的客户端连接');
  
  // 存储连接信息
  ws.roomId = undefined;
  ws.role = undefined;
  ws.senderId = undefined;
  
  // 处理收到的消息
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      handleSignalingMessage(ws, data);
    } catch (err) {
      console.error('解析消息错误:', err);
    }
  });
  
  // 处理连接关闭
  ws.on('close', () => {
    handleClientDisconnect(ws);
  });
});

// 处理信令消息
function handleSignalingMessage(ws, data) {
  switch (data.type) {
    case 'create_room':
      createRoom(ws, data);
      break;
      
    case 'join':
      joinRoom(ws, data);
      break;
      
    case 'offer':
    case 'answer':
      forwardSDP(ws, data);
      break;
      
    case 'candidate':
      forwardICECandidate(ws, data);
      break;
      
    // 添加远程控制相关的消息类型
    case 'remote_control':
      forwardRemoteControl(ws, data);
      break;
      
    // 添加文件传输相关的消息类型
    case 'file_metadata':
      forwardFileMetadata(ws, data);
      break;
      
    case 'file_chunk':
      forwardFileChunk(ws, data);
      break;
      
    case 'file_complete':
      forwardFileComplete(ws, data);
      break;
      
    default:
      console.log('未知消息类型:', data.type);
  }
}

// 创建房间
function createRoom(ws, data) {
  // 生成随机房间ID
  const roomId = Math.random().toString(36).substring(2, 10);
  
  // 创建房间，保持原有结构以支持屏幕共享
  rooms.set(roomId, {
    sender: null,
    receivers: new Set()
  });
  
  console.log(`创建房间: ${roomId}`);
  
  if(data.role === 'participant'){
    // 自动将创建者加入房间作为participant
    const room = rooms.get(roomId);
    room.receivers.add(ws);
    ws.roomId = roomId;
    ws.role = 'participant';
  }
  
  // 发送房间创建成功的消息
  ws.send(JSON.stringify({
    type: 'room_created',
    roomId: roomId
  }));
}

// 加入房间
function joinRoom(ws, data) {
  const { roomId, role, senderId } = data;
  
  console.log(`客户端尝试以角色 "${role}" 加入房间 "${roomId}"`);
  
  // 检查房间是否存在
  if (!rooms.has(roomId)) {
    console.log(`房间不存在: ${roomId}`);
    return;
  }
  
  const room = rooms.get(roomId);
  console.log(`房间信息 - sender: ${room.sender ? '存在' : '不存在'}, receivers数量: ${room.receivers.size}`);
  
  // 根据角色处理
  if (role === 'sender') {
    // 发送端加入（屏幕共享场景）
    room.sender = ws;
    ws.roomId = roomId;
    ws.role = 'sender';
    ws.senderId = senderId;
    
    console.log(`发送端加入房间: ${roomId}`);
  } else if (role === 'receiver') {
    // 接收端加入（屏幕共享场景）
    room.receivers.add(ws);
    ws.roomId = roomId;
    ws.role = 'receiver';
    
    console.log(`接收端加入房间: ${roomId}`);
    
    // 通知发送端有新的接收端加入
    if (room.sender) {
      room.sender.send(JSON.stringify({
        type: 'receiver_joined'
      }));
    }
  } else if (role === 'participant') {
    // 文件传输参与者加入（可以发送和接收文件）
    room.receivers.add(ws);
    ws.roomId = roomId;
    ws.role = 'participant';
    
    console.log(`文件传输参与者加入房间: ${roomId}，当前房间共有 ${room.receivers.size} 个参与者`);
  }
  
  // 向客户端发送确认消息
  ws.send(JSON.stringify({
    type: 'joined',
    roomId: roomId
  }));
}

// 转发SDP (Offer/Answer)
function forwardSDP(ws, data) {
  const roomId = data.roomId;
  
  if (!roomId || !rooms.has(roomId)) {
    console.log(`房间不存在: ${roomId}`);
    return;
  }
  
  const room = rooms.get(roomId);
  
  // 从发送端转发到所有接收端
  if (ws.role === 'sender') {
    // 添加发送端信息
    data.senderId = ws.senderId;
    
    for (const receiver of room.receivers) {
      if (receiver.readyState === WebSocket.OPEN) {
        receiver.send(JSON.stringify(data));
      }
    }
  }
  // 从接收端转发到发送端
  else if (ws.role === 'receiver' && room.sender) {
    if (room.sender.readyState === WebSocket.OPEN) {
      room.sender.send(JSON.stringify(data));
    }
  }
}

// 转发ICE候选
function forwardICECandidate(ws, data) {
  const roomId = data.roomId;
  
  if (!roomId || !rooms.has(roomId)) {
    return;
  }
  
  const room = rooms.get(roomId);
  
  // 从发送端转发到所有接收端
  if (ws.role === 'sender') {
    for (const receiver of room.receivers) {
      if (receiver.readyState === WebSocket.OPEN) {
        // 确保消息格式正确
        const candidateMsg = {
          type: 'candidate',
          candidate: data.candidate,
          roomId: data.roomId
        };
        receiver.send(JSON.stringify(candidateMsg));
      }
    }
  }
  // 从接收端转发到发送端
  else if (ws.role === 'receiver' && room.sender) {
    if (room.sender.readyState === WebSocket.OPEN) {
      // 确保消息格式正确
      const candidateMsg = {
        type: 'candidate',
        candidate: data.candidate,
        roomId: data.roomId
      };
      room.sender.send(JSON.stringify(candidateMsg));
    }
  }
}

// 转发远程控制事件
function forwardRemoteControl(ws, data) {
  const roomId = data.roomId;
  
  if (!roomId || !rooms.has(roomId)) {
    console.log(`房间不存在: ${roomId}`);
    return;
  }
  
  const room = rooms.get(roomId);
  console.log(`转发远程控制事件，发送者角色: ${ws.role}，房间ID: ${roomId}`);
  
  // 从接收端转发到发送端（屏幕共享场景）
  if (ws.role === 'receiver' && room.sender) {
    if (room.sender.readyState === WebSocket.OPEN) {
      room.sender.send(JSON.stringify(data));
    }
  }
  // 从参与者转发到其他参与者（文件传输场景）
  else if (ws.role === 'participant') {
    // 广播给房间内所有其他参与者（包括sender，如果存在）
    if (room.sender && room.sender !== ws && room.sender.readyState === WebSocket.OPEN) {
      room.sender.send(JSON.stringify(data));
    }
    
    // 广播给所有receivers中的参与者
    for (const receiver of room.receivers) {
      if (receiver !== ws && receiver.readyState === WebSocket.OPEN) {
        receiver.send(JSON.stringify(data));
      }
    }
  }
}

// 转发文件元数据
function forwardFileMetadata(ws, data) {
  const roomId = data.roomId;
  
  if (!roomId || !rooms.has(roomId)) {
    console.log(`房间不存在: ${roomId}`);
    return;
  }
  
  const room = rooms.get(roomId);
  console.log(`转发文件元数据，发送者角色: ${ws.role}，房间ID: ${roomId}`);
  
  // 如果是参与者角色（文件传输），广播给其他所有参与者
  if (ws.role === 'participant') {
    console.log(`从participant转发给所有其他参与者`);
    // 广播给房间内所有其他参与者（包括sender，如果存在）
    if (room.sender && room.sender !== ws && room.sender.readyState === WebSocket.OPEN) {
      console.log(`转发文件元数据给sender`);
      room.sender.send(JSON.stringify(data));
    }
    
    // 广播给所有receivers中的参与者
    console.log(`房间中有${room.receivers.size}个参与者`);
    for (const receiver of room.receivers) {
      if (receiver !== ws && receiver.readyState === WebSocket.OPEN) {
        console.log(`转发文件元数据给参与者`);
        receiver.send(JSON.stringify(data));
      }
    }
  }
}

// 转发文件数据块
function forwardFileChunk(ws, data) {
  const roomId = data.roomId;
  
  if (!roomId || !rooms.has(roomId)) {
    return;
  }
  
  const room = rooms.get(roomId);
  // console.log(`转发文件数据块，发送者角色: ${ws.role}，房间ID: ${roomId}，块索引: ${data.index}`);
  
  // 如果是参与者角色（文件传输），广播给其他所有参与者
  if (ws.role === 'participant') {
    // 广播给房间内所有其他参与者（包括sender，如果存在）
    if (room.sender && room.sender !== ws && room.sender.readyState === WebSocket.OPEN) {
      room.sender.send(JSON.stringify(data));
    }
    
    // 广播给所有receivers中的参与者
    for (const receiver of room.receivers) {
      if (receiver !== ws && receiver.readyState === WebSocket.OPEN) {
        receiver.send(JSON.stringify(data));
      }
    }
  }
}

// 转发文件完成消息
function forwardFileComplete(ws, data) {
  const roomId = data.roomId;
  
  if (!roomId || !rooms.has(roomId)) {
    return;
  }
  
  const room = rooms.get(roomId);
  console.log(`转发文件完成消息，发送者角色: ${ws.role}，房间ID: ${roomId}`);
  
  // 如果是参与者角色（文件传输），广播给其他所有参与者
  if (ws.role === 'participant') {
    // 广播给房间内所有其他参与者（包括sender，如果存在）
    if (room.sender && room.sender !== ws && room.sender.readyState === WebSocket.OPEN) {
      room.sender.send(JSON.stringify(data));
    }
    
    // 广播给所有receivers中的参与者
    for (const receiver of room.receivers) {
      if (receiver !== ws && receiver.readyState === WebSocket.OPEN) {
        receiver.send(JSON.stringify(data));
      }
    }
  }
}

// 处理客户端断开连接
function handleClientDisconnect(ws) {
  console.log('客户端断开连接');
  
  if (!ws.roomId || !rooms.has(ws.roomId)) {
    return;
  }
  
  const room = rooms.get(ws.roomId);
  
  // 移除发送端
  if (ws.role === 'sender') {
    room.sender = null;
    console.log(`发送端离开房间: ${ws.roomId}`);
  }
  // 移除接收端
  else if (ws.role === 'receiver') {
    room.receivers.delete(ws);
    console.log(`接收端离开房间: ${ws.roomId}`);
  }
  // 移除参与者
  else if (ws.role === 'participant') {
    room.receivers.delete(ws);
    console.log(`参与者离开房间: ${ws.roomId}`);
  }
  
  // 如果房间为空，删除房间
  if (!room.sender && room.receivers.size === 0) {
    rooms.delete(ws.roomId);
    console.log(`房间已删除: ${ws.roomId}`);
  }
}

// 启动服务器
const PORT = 8555;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`HTTPS 服务器运行在端口 ${PORT}`);
  console.log(`WSS 信令服务器运行在端口 ${PORT}`);
});

