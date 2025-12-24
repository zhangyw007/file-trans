<template>
  <div class="webrtc-remote">
    <!-- 角色选择 -->
    <div>
      <button @click="setRole('sender')" >作为发送方（分享屏幕）</button>
      <button @click="setRole('receiver')" >作为接收方（远程控制）</button>
    </div>

    <!-- 发送方：屏幕共享预览 -->
    <div v-if="role === 'sender'">
      <h3>发送方 - 屏幕共享中</h3>
      <video ref="localVideo" autoplay playsinline style="width: 100%; max-width: 800px;"></video>
    </div>

    <!-- 接收方：远程画面+控制层 -->
    <div v-if="role === 'receiver'">
      <h3>接收方 - 远程控制</h3>
      <div style="position: relative;">
        <video ref="remoteVideo" autoplay playsinline style="width: 100%; max-width: 800px;"></video>
        <!-- 控制层：捕获鼠标/键盘事件 -->
        <div 
          ref="controlLayer"
          style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; cursor: crosshair;"
          @mousemove="handleMouseMove"
          @mousedown="handleMouseDown"
          @mouseup="handleMouseUp"
          @click="handleClick"
          @wheel="handleWheel"
          @keydown="handleKeyDown"
          @keyup="handleKeyUp"
          tabindex="0"
        ></div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted } from 'vue';

// 核心变量
const role = ref(''); // sender/receiver
const localVideo = ref(null);
const remoteVideo = ref(null);
const controlLayer = ref(null);
const pc = ref(null); // WebRTC PeerConnection
const ws = ref(null); // WSS信令连接
const localStream = ref(null); // 本地屏幕共享流

// 1. 初始化WSS信令连接
const initWS = () => {
  ws.value = new WebSocket('wss://192.168.3.73:8555');
  ws.value.onopen = () => console.log('WSS信令连接成功');
  ws.value.onmessage = (e) => handleSignalingMessage(JSON.parse(e.data));
  ws.value.onerror = (err) => console.error('WSS错误：', err);
};

// 2. 处理WebRTC信令消息（offer/answer/candidate）
const handleSignalingMessage = (msg) => {
  if (!pc.value) initPeerConnection();

  switch (msg.type) {
    case 'offer':
      pc.value.setRemoteDescription(new RTCSessionDescription(msg.data));
      createAnswer();
      break;
    case 'answer':
      pc.value.setRemoteDescription(new RTCSessionDescription(msg.data));
      break;
    case 'candidate':
      pc.value.addIceCandidate(new RTCIceCandidate(msg.data));
      break;
    case 'control':
      // 发送方接收控制指令，触发本地事件
      if (role.value === 'sender') handleControlEvent(msg.data);
      break;
  }
};

// 3. 初始化WebRTC PeerConnection
const initPeerConnection = () => {
  pc.value = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] // 免费STUN服务器
  });

  // 发送方：添加本地屏幕共享流
  if (role.value === 'sender' && localStream.value) {
    localStream.value.getTracks().forEach(track => {
      pc.value.addTrack(track, localStream.value);
    });
  }

  // 接收方：接收远程流
  pc.value.ontrack = (e) => {
    if (role.value === 'receiver') {
      remoteVideo.value.srcObject = e.streams[0];
    }
  };

  // 交换ICE候选
  pc.value.onicecandidate = (e) => {
    if (e.candidate && ws.value.readyState === WebSocket.OPEN) {
      ws.value.send(JSON.stringify({
        type: 'candidate',
        data: e.candidate.toJSON()
      }));
    }
  };
};

// 4. 发送方：创建Offer
const createOffer = async () => {
  if (!pc.value) initPeerConnection();
  const offer = await pc.value.createOffer();
  await pc.value.setLocalDescription(offer);
  ws.value.send(JSON.stringify({
    type: 'offer',
    data: offer.toJSON()
  }));
};

// 5. 接收方：创建Answer
const createAnswer = async () => {
  const answer = await pc.value.createAnswer();
  await pc.value.setLocalDescription(answer);
  ws.value.send(JSON.stringify({
    type: 'answer',
    data: answer.toJSON()
  }));
};

// 6. 发送方：启动屏幕共享
const startScreenShare = async () => {
  try {
    localStream.value = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' },
      audio: false
    });
    localVideo.value.srcObject = localStream.value;
    // 共享流结束时清理
    localStream.value.getTracks()[0].onended = () => {
      role.value = '';
      pc.value?.close();
      ws.value?.close();
    };
    // 创建Offer，建立WebRTC连接
    createOffer();
  } catch (err) {
    console.error('屏幕共享失败：', err);
    role.value = '';
  }
};

// 7. 接收方：发送控制指令
const sendControlEvent = (data) => {
  if (ws.value.readyState === WebSocket.OPEN) {
    ws.value.send(JSON.stringify({
      type: 'control',
      data
    }));
  }
};

// 8. 发送方：处理控制指令（触发本地事件）
const handleControlEvent = (data) => {
  const { type, x, y, key, delta } = data;
  const screenX = x;
  const screenY = y;

  // 定位目标元素并触发事件
  const target = document.elementFromPoint(screenX, screenY) || document.body;
  let event;

  switch (type) {
    case 'mousemove':
      event = new MouseEvent('mousemove', {
        screenX, screenY, clientX: screenX, clientY: screenY, bubbles: true
      });
      break;
    case 'mousedown':
      event = new MouseEvent('mousedown', {
        screenX, screenY, clientX: screenX, clientY: screenY, bubbles: true
      });
      break;
    case 'mouseup':
      event = new MouseEvent('mouseup', {
        screenX, screenY, clientX: screenX, clientY: screenY, bubbles: true
      });
      break;
    case 'click':
      event = new MouseEvent('click', {
        screenX, screenY, clientX: screenX, clientY: screenY, bubbles: true
      });
      break;
    case 'wheel':
      event = new WheelEvent('wheel', {
        screenX, screenY, deltaY: delta, bubbles: true
      });
      break;
    case 'keydown':
      event = new KeyboardEvent('keydown', { key, bubbles: true });
      break;
    case 'keyup':
      event = new KeyboardEvent('keyup', { key, bubbles: true });
      break;
  }

  if (event) target.dispatchEvent(event);
};

// 9. 接收方：鼠标/键盘事件处理
const handleMouseMove = (e) => {
  const rect = remoteVideo.value.getBoundingClientRect();
  const scaleX = screen.width / rect.width;
  const scaleY = screen.height / rect.height;
  sendControlEvent({
    type: 'mousemove',
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY
  });
};

const handleMouseDown = (e) => {
  const rect = remoteVideo.value.getBoundingClientRect();
  const scaleX = screen.width / rect.width;
  const scaleY = screen.height / rect.height;
  sendControlEvent({
    type: 'mousedown',
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY
  });
};

const handleMouseUp = (e) => {
  const rect = remoteVideo.value.getBoundingClientRect();
  const scaleX = screen.width / rect.width;
  const scaleY = screen.height / rect.height;
  sendControlEvent({
    type: 'mouseup',
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY
  });
};

const handleClick = (e) => {
  const rect = remoteVideo.value.getBoundingClientRect();
  const scaleX = screen.width / rect.width;
  const scaleY = screen.height / rect.height;
  sendControlEvent({
    type: 'click',
    x: (e.clientX - rect.left) * scaleX,
    y: (e.clientY - rect.top) * scaleY
  });
};

const handleWheel = (e) => {
  sendControlEvent({ type: 'wheel', delta: e.deltaY });
};

const handleKeyDown = (e) => {
  sendControlEvent({ type: 'keydown', key: e.key });
};

const handleKeyUp = (e) => {
  sendControlEvent({ type: 'keyup', key: e.key });
};

// 10. 设置角色（sender/receiver）
const setRole = (r) => {
  role.value = r;
  initWS(); // 初始化WSS
  initPeerConnection(); // 初始化WebRTC

  if (r === 'sender') {
    // 发送方：启动屏幕共享
    startScreenShare();
  } else if (r === 'receiver') {
    // 接收方：聚焦控制层，捕获键盘事件
    controlLayer.value.focus();
  }
};

// 组件销毁时清理
onUnmounted(() => {
  pc.value?.close();
  ws.value?.close();
  localStream.value?.getTracks().forEach(t => t.stop());
});
</script>

<style scoped>
.webrtc-remote {
  padding: 20px;
}
button {
  margin: 0 8px 10px 0;
  padding: 8px 16px;
  background: #409eff;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
}
button:disabled {
  background: #ccc;
  cursor: not-allowed;
}
</style>