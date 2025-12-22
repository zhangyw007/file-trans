// signaling-server.js
const WebSocket = import('ws')
// import WebSocket from 'ws'
const wss = new WebSocket.Server({ port: 8080 })

// 存储连接的客户端（发送端/接收端）
const clients = new Set()

wss.on('connection', (ws) => {
  console.log('新客户端连接')
  clients.add(ws)

  // 转发消息给所有其他客户端
  ws.on('message', (data) => {
    clients.forEach(client => {
      if (client !== ws && client.readyState === WebSocket.OPEN) {
        client.send(data)
      }
    })
  })

  // 断开连接时移除
  ws.on('close', () => {
    console.log('客户端断开连接')
    clients.delete(ws)
  })
})

console.log('信令服务器启动：ws://localhost:8080')