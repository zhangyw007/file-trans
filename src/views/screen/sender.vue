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

    <div class="remote-control" v-if="isCapturing && connectionStatus === '已连接'">
      <h4>远程控制</h4>
      <div class="control-status">状态: <span :class="controlEnabled ? 'enabled' : 'disabled'">{{ controlEnabled ? '已启用' :
        '已禁用' }}</span></div>
      <button @click="toggleControl" class="control-btn">{{ controlEnabled ? '禁用' : '启用' }}远程控制</button>
      <p>注意：启用远程控制后，接收端可以控制您的屏幕（仅在当前浏览器窗口内）</p>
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
    <!-- <iframe ref="targetIframe" :src="targetUrl" width="100%" height="600" @load="onIframeLoad"></iframe> -->
  </div>
</template>

<script setup>
import { ref, onUnmounted, onMounted } from 'vue'
import { throttle } from 'lodash';

const isCapturing = ref(false)
const captureStream = ref(null)
const signalingStatus = ref('disconnected') // disconnected, connecting, connected
const signalingStatusText = ref('未连接')
const connectionStatus = ref('待连接')
const roomId = ref('')
const senderId = ref(Math.random().toString(36).substring(2, 10)) // 随机生成发送者ID
const controlEnabled = ref(false) // 远程控制是否启用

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

  // 使用相对安全的本地地址和端口，根据当前协议自动选择ws或wss
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const signalingServer = localStorage.getItem('signalingServer') || `${protocol}//${window.location.hostname}:8555`  // 更改为正确的端口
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

    // 处理远程控制事件
    if (controlEnabled.value && data.type === 'remote_control' && data.eventType) {
      if (data.eventType === 'mousemove') {
        // 定义并立即执行节流函数
        const throttledHandle = throttle(() => {
          handleRemoteControlEvent(data);
        }, 50);
        throttledHandle(); // 执行节流函数
      } else {
        // 非鼠标移动事件直接处理
        handleRemoteControlEvent(data);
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
    const offer = await peerConnection.createOffer({
      offerToReceiveAudio: false,
      offerToReceiveVideo: false
    })
    await peerConnection.setLocalDescription(offer)
    if (ws && ws.readyState === WebSocket.OPEN) {
      // 修复消息格式，确保包含完整的SDP信息
      const offerMsg = {
        type: 'offer',
        sdp: offer.sdp,
        roomId: roomId.value,
        senderId: senderId.value
      }
      ws.send(JSON.stringify(offerMsg))
      connectionStatus.value = '等待接收端应答'
    }
  } catch (err) {
    console.error('创建Offer失败:', err)
  }
}

// 处理远程控制事件
const handleRemoteControlEvent = (data) => {
  console.log('处理远程控制事件:', data);

  // 创建并触发对应的事件
  let event;
  const { eventType, clientX, clientY, button, buttons, ctrlKey, shiftKey, altKey, metaKey, key, code, keyCode, char, deltaX, deltaY, deltaZ, deltaMode } = data;

  // 验证坐标值是否为有限数值
  const validX = typeof clientX === 'number' && Number.isFinite(clientX) ? clientX : 0;
  const validY = typeof clientY === 'number' && Number.isFinite(clientY) ? clientY : 0;

  // 获取目标元素 - 根据接收端传入的坐标信息，精确获取发送端页面上对应位置的实际DOM元素
  let targetElement;
  try {
    // 使用 elementFromPoint 获取坐标位置的元素，这是关键改进
    targetElement = document.elementFromPoint(validX, validY);
    console.log('获取到的目标元素:', targetElement);

    // 如果无法获取元素，则使用当前焦点元素，如果还是空则使用body
    if (!targetElement) {
      targetElement = document.activeElement || document.body;
    }
  } catch (error) {
    console.error('获取目标元素失败:', error);
    targetElement = document.activeElement || document.body;
  }

  // console.log('事件目标元素:', targetElement, '坐标:', validX, validY, '元素标签:', targetElement.tagName);

  switch (eventType) {
    case 'mousemove':
      event = new MouseEvent('mousemove', {
        clientX: validX,
        clientY: validY,
        buttons: buttons,
        ctrlKey: ctrlKey,
        shiftKey: shiftKey,
        altKey: altKey,
        metaKey: metaKey,
        bubbles: true,
        cancelable: true
      });

      // 添加调试信息
      console.log('准备触发鼠标移动事件，目标:', targetElement, '坐标:', validX, validY);

      try {
        const result = targetElement.dispatchEvent(event);
        console.log('鼠标移动事件派发结果:', result);
      } catch (err) {
        console.error('触发鼠标移动事件失败:', err);
      }

      console.log('已触发鼠标移动事件');
      break;
    case 'mousedown':
      event = new MouseEvent('mousedown', {
        clientX: validX,
        clientY: validY,
        button: button,
        buttons: buttons,
        ctrlKey: ctrlKey,
        shiftKey: shiftKey,
        altKey: altKey,
        metaKey: metaKey,
        bubbles: true,
        cancelable: true
      });

      // 添加调试信息
      console.log('准备触发鼠标按下事件，目标:', targetElement, '坐标:', validX, validY);

      try {
        const result = targetElement.dispatchEvent(event);
        console.log('鼠标按下事件派发结果:', result);
      } catch (err) {
        console.error('触发鼠标按下事件失败:', err);
      }

      console.log('已触发鼠标按下事件');
      break;
    case 'mouseup':
      event = new MouseEvent('mouseup', {
        clientX: validX,
        clientY: validY,
        button: button,
        buttons: buttons,
        ctrlKey: ctrlKey,
        shiftKey: shiftKey,
        altKey: altKey,
        metaKey: metaKey,
        bubbles: true,
        cancelable: true
      });

      // 添加调试信息
      console.log('准备触发鼠标释放事件，目标:', targetElement, '坐标:', validX, validY);

      try {
        const result = targetElement.dispatchEvent(event);
        console.log('鼠标释放事件派发结果:', result);
      } catch (err) {
        console.error('触发鼠标释放事件失败:', err);
      }

      console.log('已触发鼠标释放事件');
      break;
    case 'click':
      event = new MouseEvent('click', {
        clientX: validX,
        clientY: validY,
        button: button,
        buttons: buttons,
        ctrlKey: ctrlKey,
        shiftKey: shiftKey,
        altKey: altKey,
        metaKey: metaKey,
        bubbles: true,
        cancelable: true
      });

      // 添加调试信息
      console.log('准备触发点击事件，目标:', targetElement, '坐标:', validX, validY);

      try {
        const result = targetElement.dispatchEvent(event);
        console.log('点击事件派发结果:', result);
      } catch (err) {
        console.error('触发点击事件失败:', err);
      }

      console.log('已触发点击事件');
      break;
    case 'keydown':
      // 对于键盘事件，尝试在当前焦点元素上触发
      const keyTarget = document.activeElement || document.body;
      event = new KeyboardEvent('keydown', {
        key: key,
        code: code,
        keyCode: keyCode,
        ctrlKey: ctrlKey,
        shiftKey: shiftKey,
        altKey: altKey,
        metaKey: metaKey,
        bubbles: true,
        cancelable: true
      });

      // 添加调试信息
      console.log('准备触发键盘按下事件，目标:', keyTarget, '键:', key);

      try {
        const result = keyTarget.dispatchEvent(event);
        console.log('键盘按下事件派发结果:', result);
      } catch (err) {
        console.error('触发键盘按下事件失败:', err);
      }

      console.log('已触发键盘按下事件');
      break;
    case 'keyup':
      // 对于键盘事件，尝试在当前焦点元素上触发
      const keyUpTarget = document.activeElement || document.body;
      event = new KeyboardEvent('keyup', {
        key: key,
        code: code,
        keyCode: keyCode,
        ctrlKey: ctrlKey,
        shiftKey: shiftKey,
        altKey: altKey,
        metaKey: metaKey,
        bubbles: true,
        cancelable: true
      });

      // 添加调试信息
      console.log('准备触发键盘释放事件，目标:', keyUpTarget, '键:', key);

      try {
        const result = keyUpTarget.dispatchEvent(event);
        console.log('键盘释放事件派发结果:', result);
      } catch (err) {
        console.error('触发键盘释放事件失败:', err);
      }

      console.log('已触发键盘释放事件');
      break;
    case 'wheel':
      event = new WheelEvent('wheel', {
        deltaX: deltaX || 0,
        deltaY: deltaY || 0,
        deltaZ: deltaZ || 0,
        deltaMode: deltaMode || 0,
        clientX: validX,
        clientY: validY,
        ctrlKey: ctrlKey,
        shiftKey: shiftKey,
        altKey: altKey,
        metaKey: metaKey,
        bubbles: true,
        cancelable: true
      });

      // 添加调试信息
      console.log('准备触发滚轮事件，目标:', targetElement, '坐标:', validX, validY, 'deltaY:', deltaY);

      try {
        const result = targetElement.dispatchEvent(event);
        console.log('滚轮事件派发结果:', result);
      } catch (err) {
        console.error('触发滚轮事件失败:', err);
      }

      console.log('已触发滚轮事件');
      break;
    default:
      console.log('未知的事件类型:', eventType);
  }
}

// 切换远程控制状态
const toggleControl = () => {
  controlEnabled.value = !controlEnabled.value;
  console.log(`远程控制状态: ${controlEnabled.value ? '已启用' : '已禁用'}`);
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
  controlEnabled.value = false
}

onUnmounted(() => stopCapture())

const targetIframe = ref(null)
const targetUrl = ref('https://example.com') // 目标网页URL

const onIframeLoad = () => {
  if (targetIframe.value) {
    // 发送消息给 iframe 内容
    targetIframe.value.contentWindow.postMessage({
      type: 'remote_control',
      eventType: 'mousemove',
      clientX: 100,
      clientY: 100
    }, '*')
  }
}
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

.remote-control {
  margin: 20px 0;
  padding: 15px;
  background-color: #e7f3ff;
  border-radius: 4px;
  border: 1px solid #b3d9ff;
}

.remote-control .control-status {
  margin-bottom: 10px;
}

.remote-control .enabled {
  color: #28a745;
  font-weight: bold;
}

.remote-control .disabled {
  color: #dc3545;
  font-weight: bold;
}

.remote-control .control-btn {
  padding: 8px 15px;
  margin-right: 10px;
  background-color: #007bff;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

.remote-control .control-btn:hover {
  background-color: #0056b3;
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