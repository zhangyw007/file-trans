<template>
  <div class="receiver">
    <h3>投屏接收端</h3>
    
    <div class="connection-status">
      <span :class="['status-indicator', signalingStatus]"></span>
      <span>信令服务器: {{ signalingStatusText }}</span>
    </div>
    
    <div class="room-controls" v-if="!isConnected">
      <div class="room-setup">
        <label for="roomIdInput">房间ID:</label>
        <input 
          id="roomIdInput" 
          v-model="roomId" 
          placeholder="输入要加入的房间ID" 
          :disabled="signalingStatus !== 'connected'" 
        />
        <button 
          @click="joinRoom" 
          :disabled="!roomId || signalingStatus !== 'connected'"
        >
          加入房间
        </button>
      </div>
      
      <div class="create-room" v-if="!roomId">
        <p>或者</p>
        <button @click="createNewRoom">创建新房间</button>
      </div>
    </div>
    
    <div class="connection-info" v-if="isConnected">
      <p>已连接到房间: {{ roomId }}</p>
      <p>发送端ID: {{ senderId || '等待发送端...' }}</p>
      <button @click="disconnect">断开连接</button>
    </div>
    
    <video 
      ref="videoRef" 
      autoplay 
      playsinline 
      muted 
      width="100%" 
      height="600"
      style="border: 1px solid #ccc; margin-top: 10px;"
    ></video>
    
    <p v-if="!stream && isConnected" class="waiting-message">等待发送端开始投屏...</p>
    <p v-if="!isConnected" class="waiting-message">请输入房间ID并加入房间以开始接收屏幕共享</p>
  </div>
</template>

<script setup>
import { ref, onUnmounted, onMounted } from 'vue'

const videoRef = ref(null)
const stream = ref(null)
const signalingStatus = ref('disconnected') // disconnected, connecting, connected
const signalingStatusText = ref('未连接')
const isConnected = ref(false)
const roomId = ref('')
const senderId = ref('')

let peerConnection = null
let ws = null

// 更新信令状态显示
const updateSignalingStatus = (status, text) => {
  signalingStatus.value = status
  signalingStatusText.value = text
}

// 1. 连接信令服务器并监听消息
const connectSignaling = () => {
  updateSignalingStatus('connecting', '连接中...')
  
  // 使用相对安全的本地地址和端口
  ws = new WebSocket(`ws://192.168.3.73:8080`)
  
  ws.onopen = () => {
    console.log('接收端：信令服务器连接成功')
    updateSignalingStatus('connected', '已连接')
  }
  
  ws.onmessage = async (e) => {
    const data = JSON.parse(e.data)
    console.log('接收端收到消息:', data)
    
    // 处理房间创建响应
    if (data.type === 'room_created') {
      roomId.value = data.roomId
      joinRoom()
      return
    }
    
    // 处理发送端的 Offer
    if (data.type === 'offer') {
      try {
        await initPeerConnection(data)
      } catch (err) {
        console.error('初始化连接失败:', err)
      }
    }
    
    // 处理发送端的 ICE 候选
    if (data.type === 'candidate' && peerConnection) {
      try {
        // 确保候选消息格式正确
        await peerConnection.addIceCandidate(new RTCIceCandidate({
          candidate: data.candidate.candidate,
          sdpMid: data.candidate.sdpMid,
          sdpMLineIndex: data.candidate.sdpMLineIndex
        }))
      } catch (err) {
        console.error('添加ICE候选失败:', err, '候选消息:', data.candidate)
      }
    }
    
    // 处理发送端信息
    if (data.senderId) {
      senderId.value = data.senderId
    }
  }
  
  ws.onerror = (err) => {
    console.error('接收端信令连接错误：', err)
    updateSignalingStatus('disconnected', '连接错误')
  }
  
  ws.onclose = () => {
    console.log('接收端信令连接已关闭')
    updateSignalingStatus('disconnected', '连接已断开')
    isConnected.value = false
  }
}

// 创建新房间
const createNewRoom = () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    connectSignaling()
  }
  
  // 等待连接建立后发送创建房间请求
  const checkAndCreate = () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'create_room' }))
    } else {
      setTimeout(checkAndCreate, 100)
    }
  }
  
  checkAndCreate()
}

// 加入房间
const joinRoom = () => {
  if (!roomId.value) {
    alert('请输入房间ID')
    return
  }
  
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    connectSignaling()
    
    // 等待连接建立后发送加入房间请求
    const checkAndJoin = () => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ 
          type: 'join', 
          role: 'receiver', 
          roomId: roomId.value 
        }))
        isConnected.value = true
      } else {
        setTimeout(checkAndJoin, 100)
      }
    }
    
    setTimeout(checkAndJoin, 500)
  } else {
    ws.send(JSON.stringify({ 
      type: 'join', 
      role: 'receiver', 
      roomId: roomId.value 
    }))
    isConnected.value = true
  }
}

// 2. 初始化 PeerConnection 并响应 Offer
const initPeerConnection = async (offer) => {
  // 如果已有连接，先关闭
  if (peerConnection) {
    peerConnection.close()
  }
  
  peerConnection = new RTCPeerConnection({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.stunprotocol.org:3478' },
      { urls: 'stun:stun.voiparound.com' },
      { urls: 'stun:stun.voipbuster.com' },
      { urls: 'stun:stun.xten.com' }
    ]
  })

  // 监听流并播放
  peerConnection.ontrack = (e) => {
    console.log('收到媒体流:', e)
    stream.value = e.streams[0]
    if (videoRef.value) {
      videoRef.value.srcObject = stream.value
      console.log('已设置视频源:', stream.value)
    }
  }

  // 监听 ICE 候选，发送到信令服务器
  peerConnection.onicecandidate = (e) => {
    if (e.candidate && ws && ws.readyState === WebSocket.OPEN) {
      // 修复消息格式，确保包含 type 字段
      const candidateMsg = {
        type: 'candidate',
        candidate: e.candidate,
        roomId: roomId.value
      }
      ws.send(JSON.stringify(candidateMsg))
    }
  }

  // 监听连接状态变化
  peerConnection.onconnectionstatechange = () => {
    console.log('接收端连接状态变化:', peerConnection.connectionState)
  }
  
  peerConnection.oniceconnectionstatechange = () => {
    console.log('接收端ICE连接状态变化:', peerConnection.iceConnectionState)
  }

  try {
    // 设置远端 Offer 并创建 Answer
    await peerConnection.setRemoteDescription(new RTCSessionDescription({
      type: 'offer',
      sdp: offer.sdp
    }))
    const answer = await peerConnection.createAnswer()
    await peerConnection.setLocalDescription(answer)
    
    // 发送 Answer 到信令服务器，确保包含完整的SDP信息
    if (ws && ws.readyState === WebSocket.OPEN) {
      const answerMsg = {
        type: 'answer',
        sdp: answer.sdp,
        roomId: roomId.value
      }
      ws.send(JSON.stringify(answerMsg))
      console.log('接收端已发送Answer:', answerMsg)
    }
  } catch (err) {
    console.error('处理Offer失败:', err)
  }
}

// 断开连接
const disconnect = () => {
  if (peerConnection) {
    peerConnection.close()
    peerConnection = null
  }
  
  if (ws) {
    ws.close()
    ws = null
  }
  
  if (videoRef.value) {
    videoRef.value.srcObject = null
  }
  
  stream.value = null
  isConnected.value = false
  senderId.value = ''
  updateSignalingStatus('disconnected', '未连接')
}

onMounted(() => { 
  // 组件挂载时连接信令服务器
  connectSignaling()
})

// 卸载时清理
onUnmounted(() => {
  if (peerConnection) peerConnection.close()
  if (ws) ws.close()
  if (videoRef.value) videoRef.value.srcObject = null
})
</script>

<style scoped>
.receiver {
  max-width: 1200px;
  margin: 20px auto;
  padding: 20px;
  border: 1px solid #eee;
  border-radius: 8px;
}

.connection-status {
  display: flex;
  align-items: center;
  margin-bottom: 20px;
  padding: 10px;
  background-color: #f8f9fa;
  border-radius: 4px;
}

.status-indicator {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  margin-right: 10px;
}

.status-indicator.disconnected {
  background-color: #dc3545;
}

.status-indicator.connecting {
  background-color: #ffc107;
}

.status-indicator.connected {
  background-color: #28a745;
}

.room-controls {
  margin-bottom: 20px;
}

.room-setup {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 15px;
}

.room-setup input {
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
  flex-grow: 1;
  max-width: 300px;
}

.room-setup button {
  padding: 8px 16px;
  cursor: pointer;
}

.create-room {
  text-align: center;
  margin-top: 20px;
}

.create-room button {
  padding: 10px 20px;
  font-size: 16px;
  cursor: pointer;
}

.connection-info {
  margin: 20px 0;
  padding: 15px;
  background-color: #d4edda;
  border: 1px solid #c3e6cb;
  border-radius: 4px;
}

.connection-info button {
  margin-top: 10px;
  padding: 5px 15px;
  cursor: pointer;
}

.waiting-message {
  text-align: center;
  color: #6c757d;
  font-style: italic;
  margin: 20px 0;
}
</style>