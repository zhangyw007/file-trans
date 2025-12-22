<!-- src/components/Sender.vue -->
<template>
  <div class="sender">
    <h3>投屏发送端</h3>
    <div class="connection-status">
      <span :class="['status-indicator', signalingStatus]"></span>
      <span>信令服务器: {{ signalingStatusText }}</span>
    </div>

    <div class="controls">
      <button @click="startCapture" :disabled="isCapturing || signalingStatus !== 'connected'">开始投屏</button>
      <button @click="stopCapture" :disabled="!isCapturing">停止投屏</button>
    </div>

    <div class="info" v-if="isCapturing">
      <p>正在共享屏幕...</p>
      <p>房间ID: {{ roomId }}</p>
      <p>连接状态: {{ connectionStatus }}</p>
    </div>

    <div class="info" v-else>
      <p>未投屏</p>
      <div class="room-setup">
        <label for="roomIdInput">房间ID:</label>
        <input id="roomIdInput" v-model="roomId" placeholder="输入房间ID" :disabled="isCapturing" />
        <button @click="joinRoom" :disabled="!roomId || isCapturing">加入房间</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted, onMounted } from 'vue'

const isCapturing = ref(false)
const captureStream = ref(null)
const signalingStatus = ref('disconnected') // disconnected, connecting, connected
const signalingStatusText = ref('未连接')
const connectionStatus = ref('待连接')
const roomId = ref('')
const senderId = ref(Math.random().toString(36).substring(2, 10)) // 随机生成发送者ID

let peerConnection = null
let ws = null // WebSocket 信令连接

// 更新信令状态显示
const updateSignalingStatus = (status, text) => {
  signalingStatus.value = status
  signalingStatusText.value = text
}

// 1. 连接信令服务器
const connectSignaling = () => {
  updateSignalingStatus('connecting', '连接中...')

  // 使用相对安全的本地地址和端口
  const signalingServer = localStorage.getItem('signalingServer') || `ws://${window.location.hostname}:8080`
  ws = new WebSocket(signalingServer)

  ws.onopen = () => {
    console.log('信令服务器连接成功')
    updateSignalingStatus('connected', '已连接')

    // 发送身份验证和房间信息
    if (roomId.value) {
      const joinMsg = {
        type: 'join',
        role: 'sender',
        roomId: roomId.value,
        senderId: senderId.value
      }
      ws.send(JSON.stringify(joinMsg))
    }
  }

  ws.onmessage = async (e) => {
    const data = JSON.parse(e.data)
    console.log('收到消息:', data)

    // 处理接收端的 SDP Answer 或 ICE 候选
    if (data.type === 'answer' && peerConnection) {
      try {
        await peerConnection.setRemoteDescription(new RTCSessionDescription({
          type: 'answer',
          sdp: data.sdp
        }))
        connectionStatus.value = '已连接'
      } catch (err) {
        console.error('设置远程描述失败:', err)
      }
    }

    if (data.type === 'receiver_joined' && peerConnection) {
      console.log('有接收端加入房间')
      connectionStatus.value = '接收端已连接'
      // 重新发送offer以建立连接
      createAndSendOffer()
    }

    if (data.candidate && peerConnection) {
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
  }

  ws.onerror = (err) => {
    console.error('信令连接错误：', err)
    updateSignalingStatus('disconnected', '连接错误')
  }

  ws.onclose = () => {
    console.log('信令连接已关闭')
    updateSignalingStatus('disconnected', '连接已断开')
  }
}

// 加入房间
const joinRoom = () => {
  if (!roomId.value) {
    alert('请输入房间ID')
    return
  }

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    connectSignaling()
  } else {
    // 如果已经连接，直接发送加入房间的消息
    const joinMsg = {
      type: 'join',
      role: 'sender',
      roomId: roomId.value,
      senderId: senderId.value
    }
    ws.send(JSON.stringify(joinMsg))
  }
}

// 创建并发送offer
const createAndSendOffer = async () => {
  if (!peerConnection) return

  try {
    const offer = await peerConnection.createOffer()
    await peerConnection.setLocalDescription(offer)
    if (ws && ws.readyState === WebSocket.OPEN) {
      // 修复消息格式，确保包含完整的SDP信息
      const offerMsg = {
        type: 'offer',
        sdp: offer.sdp,
        roomId: roomId.value
      }
      ws.send(JSON.stringify(offerMsg))
      connectionStatus.value = '等待接收端应答'
    }
  } catch (err) {
    console.error('创建Offer失败:', err)
  }
}

onMounted(() => {
  // 检查浏览器兼容性
  if (!navigator.mediaDevices) {
    console.log('当前浏览器不支持屏幕共享功能，请使用最新版Chrome、Edge或Firefox浏览器');
  }
});

// 2. 开始采集并建立 WebRTC 连接
const startCapture = async () => {
  if (!roomId.value) {
    alert('请先输入房间ID并加入房间')
    return
  }

  try {
    // 连接信令服务器（如果没有连接）
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connectSignaling()
    }

    if (!navigator.mediaDevices) {
      throw new Error('当前浏览器不支持媒体设备API，请使用最新版Chrome、Edge或Firefox浏览器');
    }
    // 检查是否支持 getDisplayMedia
    if (!navigator.mediaDevices.getDisplayMedia) {
      throw new Error('当前浏览器不支持屏幕共享功能，请使用最新版Chrome、Edge或Firefox浏览器');
    }

    // 采集屏幕流
    captureStream.value = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false
    })
    isCapturing.value = true
    connectionStatus.value = '已捕获屏幕'

    // 初始化 PeerConnection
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

    // 添加采集流到连接
    captureStream.value.getTracks().forEach(track => {
      peerConnection.addTrack(track, captureStream.value)
    })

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
      console.log('连接状态变化:', peerConnection.connectionState)
      if (peerConnection.connectionState === 'connected') {
        connectionStatus.value = '已连接'
      } else if (peerConnection.connectionState === 'failed') {
        connectionStatus.value = '连接失败'
      }
    }

    peerConnection.oniceconnectionstatechange = () => {
      console.log('ICE连接状态变化:', peerConnection.iceConnectionState)
    }

    // 创建 Offer 并发送到信令服务器
    await createAndSendOffer()

    // 监听流结束
    captureStream.value.getTracks().forEach(track => {
      track.onended = () => stopCapture()
    })
  } catch (err) {
    console.error('投屏失败：', err)
    alert('投屏失败，请检查权限或信令服务器！')
    isCapturing.value = false
  }
}

// 3. 停止投屏
const stopCapture = () => {
  // 停止媒体流
  if (captureStream.value) {
    captureStream.value.getTracks().forEach(track => track.stop())
    captureStream.value = null
  }
  // 关闭 PeerConnection
  if (peerConnection) {
    peerConnection.close()
    peerConnection = null
  }
  isCapturing.value = false
  connectionStatus.value = '待连接'
}

onUnmounted(() => stopCapture())
</script>

<style scoped>
.sender {
  max-width: 800px;
  margin: 20px auto;
  padding: 20px;
  border: 1px solid #ddd;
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

.controls button {
  margin: 0 10px;
  padding: 10px 20px;
  font-size: 16px;
  cursor: pointer;
}

.room-setup {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 15px;
}

.room-setup input {
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
}

.info {
  margin-top: 20px;
  padding: 15px;
  background-color: #e9ecef;
  border-radius: 4px;
}
</style>