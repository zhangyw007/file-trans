<template>
  <div class="webrtc-remote" style="padding: 20px; max-width: 1000px; margin: 0 auto;">
    <!-- 1. 房间ID输入 + 角色选择 -->
    <div style="margin-bottom: 20px; padding: 10px; border: 1px solid #eee; border-radius: 8px;">
      <h3>步骤1：输入房间ID（发送方和接收方填相同ID）</h3>
      <input v-model="roomId" placeholder="例如：123456" style="padding: 8px; width: 200px; margin-right: 10px;" />
      <button @click="joinAsSender" :disabled="!roomId || isJoined"
        style="padding: 8px 16px; margin-right: 10px; background: #409eff; color: white; border: none; border-radius: 4px; cursor: pointer;">
        作为发送方（分享屏幕）
      </button>
      <button @click="joinAsReceiver" :disabled="!roomId || isJoined"
        style="padding: 8px 16px; background: #67c23a; color: white; border: none; border-radius: 4px; cursor: pointer;">
        作为接收方（远程控制）
      </button>
      <p style="color: #666; margin-top: 10px;">状态：{{ statusText }}</p>
    </div>

    <!-- 2. 发送方：屏幕共享预览 -->
    <div v-if="role === 'sender' && isJoined" style="margin-top: 20px;">
      <h3>发送方 - 房间ID：{{ roomId }}（屏幕共享中）</h3>
      <video ref="localVideo" autoplay playsinline
        style="width: 100%; max-width: 800px; border: 1px solid #eee;"></video>
      <button @click="leaveRoom"
        style="margin-top: 10px; padding: 8px 16px; background: #f56c6c; color: white; border: none; border-radius: 4px; cursor: pointer;">
        停止分享并离开房间
      </button>
    </div>

    <!-- 3. 接收方：远程画面 + 控制层 -->
    <div v-if="role === 'receiver' && isJoined" style="margin-top: 20px;">
      <h3>接收方 - 房间ID：{{ roomId }}（可远程控制）</h3>
      <div style="position: relative; width: 100%; max-width: 800px;">
        <video ref="remoteVideo" autoplay playsinline style="width: 100%; border: 1px solid #eee;"></video>
        <!-- 控制层：捕获鼠标/键盘事件 -->
        <div ref="controlLayer"
          style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; cursor: crosshair; z-index: 10;"
          @mousemove="handleMouseMove" @mousedown="handleMouseDown" @mouseup="handleMouseUp" @click="handleClick"
          @wheel="handleWheel" @keydown="handleKeyDown" @keyup="handleKeyUp" tabindex="0"></div>
      </div>
      <button @click="leaveRoom"
        style="margin-top: 10px; padding: 8px 16px; background: #f56c6c; color: white; border: none; border-radius: 4px; cursor: pointer;">
        离开房间
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, onUnmounted, watch } from 'vue';

// 核心配置
const roomId = ref('');        // 房间ID（发送方和接收方填相同值）
const role = ref('');          // 当前角色：sender/receiver
const isJoined = ref(false);   // 是否已加入房间
const statusText = ref('未连接，请输入房间ID并选择角色');

// 视频/控制层引用
const localVideo = ref(null);
const remoteVideo = ref(null);
const controlLayer = ref(null);

// WebRTC + WSS 核心对象
const ws = ref(null);                  // WSS连接
const pc = ref(new RTCPeerConnection({
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] // 免费STUN服务器（无需自己部署）
}));
const localStream = ref(null);      

// 监听remoteVideo是否加载完成，确保视频渲染后再处理控制事件
watch(() => remoteVideo.value, (video) => {
  if (video) {
    // 视频元数据加载完成（宽高/编码等信息就绪）
    video.onloadedmetadata = () => {
      console.log('远程视频加载完成，可进行控制');
      statusText.value = '远程视频加载完成，可开始控制';
    };
    // 视频尺寸变化时重新计算坐标（避免缩放导致控制错位）
    video.onresize = () => {
      console.log('远程视频尺寸变化：', video.getBoundingClientRect());
    };
    // 视频播放出错时提示
    video.onerror = (err) => {
      console.error('远程视频播放错误：', err);
      statusText.value = '视频播放错误，请重新连接';
    };
  }
}, { immediate: true }); // immediate: true → 组件挂载时立即执行一次监听
// 发送方的屏幕共享流

// -------------------------- 1. WSS连接 + 房间管理 --------------------------
// 初始化WSS连接
const initWS = () => {
  // 关闭旧连接
  if (ws.value) {
    ws.value.close();
  }

  // 连接WSS信令服务器（改自己的IP！）
  ws.value = new WebSocket(`wss://192.168.3.73:8555`);

  // WSS连接成功
  ws.value.onopen = () => {
    statusText.value = 'WSS信令服务器连接成功';
  };

  // 接收WSS消息
  ws.value.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    handleSignalingMessage(msg);
  };

  // WSS错误
  ws.value.onerror = (err) => {
    statusText.value = `WSS连接失败：${err.message}`;
    console.error('WSS错误：', err);
  };

  // WSS断开
  ws.value.onclose = () => {
    statusText.value = 'WSS连接已断开';
    isJoined.value = false;
    role.value = '';
  };
};

// 加入房间（发送方）
const joinAsSender = () => {
  role.value = 'sender';
  initWS(); // 先连WSS

  // 等待WSS连接成功后，发送加入房间消息
  const checkWSReady = setInterval(() => {
    if (ws.value && ws.value.readyState === WebSocket.OPEN) {
      clearInterval(checkWSReady);
      ws.value.send(JSON.stringify({
        type: 'join',
        roomId: roomId.value,
        role: 'sender'
      }));
      statusText.value = '正在加入房间，准备分享屏幕...';
      // 启动屏幕共享
      startScreenShare();
      isJoined.value = true;
    }
  }, 100);
};

// 加入房间（接收方）
const joinAsReceiver = () => {
  role.value = 'receiver';
  initWS(); // 先连WSS

  // 等待WSS连接成功后，发送加入房间消息
  const checkWSReady = setInterval(() => {
    if (ws.value && ws.value.readyState === WebSocket.OPEN) {
      clearInterval(checkWSReady);
      ws.value.send(JSON.stringify({
        type: 'join',
        roomId: roomId.value,
        role: 'receiver'
      }));
      statusText.value = '已加入房间，等待发送方连接...';
      isJoined.value = true;
      // 聚焦控制层，捕获键盘事件
      controlLayer.value?.focus();
    }
  }, 100);
};

// 离开房间
const leaveRoom = () => {
  // 停止屏幕共享
  if (localStream.value) {
    localStream.value.getTracks().forEach(track => track.stop());
    localStream.value = null;
  }
  // 关闭WebRTC连接
  if (pc.value) {
    pc.value.close();
    pc.value = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
  }
  // 关闭WSS连接
  if (ws.value) {
    ws.value.close();
  }
  // 重置状态
  isJoined.value = false;
  role.value = '';
  statusText.value = '已离开房间';
};

// -------------------------- 2. WebRTC核心逻辑 --------------------------
// 处理WebRTC信令消息
const handleSignalingMessage = (msg) => {
  switch (msg.type) {
    // 对方加入房间
    case 'joined':
      statusText.value = `房间${msg.roomId}已配对：${msg.role}已加入`;
      break;

    // 发送方的Offer
    case 'offer':
      statusText.value = '收到发送方Offer，准备建立连接...';
      pc.value.setRemoteDescription(new RTCSessionDescription(msg.data))
        .then(() => createAnswer()); // 接收方创建Answer
      break;

    // 接收方的Answer
    case 'answer':
      statusText.value = '收到接收方Answer，连接建立中...';
      pc.value.setRemoteDescription(new RTCSessionDescription(msg.data));
      break;

    // ICE候选（网络协商）
    case 'candidate':
      pc.value.addIceCandidate(new RTCIceCandidate(msg.data))
        .catch(err => console.error('ICE候选添加失败：', err));
      break;

    // 接收方的控制指令
    case 'control':
      if (role.value === 'sender') {
        handleControlEvent(msg.data); // 发送方执行控制指令
      }
      break;
  }
};

// 发送方：启动屏幕共享
const startScreenShare = async () => {
  try {
    // 检查是否在安全上下文（HTTPS/localhost）
    if (!window.isSecureContext) {
      statusText.value = '错误：必须在HTTPS环境下使用屏幕共享！';
      return;
    }

    // 获取屏幕共享流（仅分享屏幕/窗口/标签页）
    localStream.value = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' }, // 显示鼠标
      audio: false
    });

    // 绑定到本地预览视频
    localVideo.value.srcObject = localStream.value;
    statusText.value = '屏幕共享已启动，正在发送Offer...';

    // 将共享流添加到WebRTC连接
    localStream.value.getTracks().forEach(track => {
      pc.value.addTrack(track, localStream.value);
    });

    // 共享流停止时，自动离开房间
    localStream.value.getVideoTracks()[0].onended = () => {
      statusText.value = '屏幕共享已停止';
      leaveRoom();
    };

    // 发送方创建Offer（发起WebRTC连接）
    createOffer();
  } catch (err) {
    statusText.value = `屏幕共享失败：${err.message}`;
    console.error('屏幕共享失败：', err);
    leaveRoom();
  }
};

// 3. 初始化WebRTC连接
const initPeerConnection = () => {
  pc.value = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
  });

  // 接收方：监听远程流（显示发送方的屏幕）
  pc.value.ontrack = (e) => {
    if (role.value === 'receiver') {
      remoteVideo.value.srcObject = e.streams[0];
      statusText.value = 'WebRTC连接成功，已接收屏幕共享流！';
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
    data: {
      type: offer.type,
      sdp: offer.sdp
    },
    roomId: roomId.value
  }));
};

// 5. 接收方：创建Answer
const createAnswer = async () => {
  const answer = await pc.value.createAnswer();
  await pc.value.setLocalDescription(answer);
  ws.value.send(JSON.stringify({
    type: 'answer',
    data: {
      type: answer.type,
      sdp: answer.sdp
    },
    roomId: roomId.value
  }));
};

// -------------------------- 3. 远程控制逻辑 --------------------------
// 接收方：发送控制指令（鼠标/键盘）
const sendControlEvent = (data) => {
  if (ws.value && ws.value.readyState === WebSocket.OPEN && isJoined.value) {
    ws.value.send(JSON.stringify({
      type: 'control',
      data: data,
      roomId: roomId.value
    }));
  }
};

// 发送方：执行控制指令（触发本地事件）
const handleControlEvent = (data) => {
  const { type, x, y, key, delta } = data;
  // 1. 校验x/y是否为有限数值（排除NaN/Infinity）
  let screenX = Number.isFinite(x) ? x : 0;
  let screenY = Number.isFinite(y) ? y : 0;

  // 2. 限制坐标在屏幕可视区域内（避免超出范围报错）
  screenX = Math.max(0, Math.min(screenX, window.screen.width - 1));
  screenY = Math.max(0, Math.min(screenY, window.screen.height - 1));

  // 定位目标元素（即使是外部网页，也能触发）
  const target = document.elementFromPoint(screenX, screenY) || document.body;
  let event;

  // 根据指令类型触发对应事件
  switch (type) {
    case 'mousemove':
      event = new MouseEvent('mousemove', {
        screenX, screenY, clientX: screenX, clientY: screenY,
        bubbles: true, cancelable: true
      });
      break;
    case 'mousedown':
      event = new MouseEvent('mousedown', {
        screenX, screenY, clientX: screenX, clientY: screenY,
        bubbles: true, cancelable: true
      });
      break;
    case 'mouseup':
      event = new MouseEvent('mouseup', {
        screenX, screenY, clientX: screenX, clientY: screenY,
        bubbles: true, cancelable: true
      });
      break;
    case 'click':
      event = new MouseEvent('click', {
        screenX, screenY, clientX: screenX, clientY: screenY,
        bubbles: true, cancelable: true
      });
      break;
    case 'wheel':
      event = new WheelEvent('wheel', {
        screenX, screenY, deltaY: delta,
        bubbles: true, cancelable: true
      });
      break;
    case 'keydown':
      event = new KeyboardEvent('keydown', {
        key: key, bubbles: true, cancelable: true
      });
      break;
    case 'keyup':
      event = new KeyboardEvent('keyup', {
        key: key, bubbles: true, cancelable: true
      });
      break;
  }

  // 触发事件（即使是外部网页，也能生效）
  if (event) {
    target.dispatchEvent(event);
  }
};

// 接收方：鼠标/键盘事件处理（坐标校准）
const handleMouseMove = (e) => {
  if (!remoteVideo.value) return;
  const rect = remoteVideo.value.getBoundingClientRect();
  // 调试日志：打印所有关键数值
  console.log('鼠标事件参数：', {
    clientX: e.clientX,
    clientY: e.clientY,
    rectWidth: rect.width,
    rectHeight: rect.height,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    scaleX: window.screen.width / rect.width,
    scaleY: window.screen.height / rect.height
  });
  // 1. 校验视频元素是否已渲染（宽高>0）
  if (rect.width <= 0 || rect.height <= 0) {
    console.warn('视频元素未加载完成，跳过鼠标事件');
    return;
  }
  // 2. 计算相对坐标（确保是数字）
  const relativeX = Number.isFinite(e.clientX) ? (e.clientX - rect.left) : 0;
  const relativeY = Number.isFinite(e.clientY) ? (e.clientY - rect.top) : 0;
  // 3. 计算缩放比例（避免除以0）
  const scaleX = window.screen.width / rect.width;
  const scaleY = window.screen.height / rect.height;
  // 4. 校验缩放比例是否为有限数值
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) {
    console.warn('缩放比例非法，跳过鼠标事件');
    return;
  }
  // 5. 计算最终坐标并校验
  const x = relativeX * scaleX;
  const y = relativeY * scaleY;
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    console.warn('最终坐标非法，跳过鼠标事件');
    return;
  }
  // 发送控制指令
  sendControlEvent({
    type: 'mousemove',
    x: x,
    y: y
  });
};

const handleMouseDown = (e) => {
  if (!remoteVideo.value) return;
  const rect = remoteVideo.value.getBoundingClientRect();

  // 核心校验（和handleMouseMove一致）
  if (rect.width <= 0 || rect.height <= 0) return;
  const relativeX = Number.isFinite(e.clientX) ? (e.clientX - rect.left) : 0;
  const relativeY = Number.isFinite(e.clientY) ? (e.clientY - rect.top) : 0;
  const scaleX = window.screen.width / rect.width;
  const scaleY = window.screen.height / rect.height;
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;
  const x = relativeX * scaleX;
  const y = relativeY * scaleY;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;

  // 发送控制指令
  sendControlEvent({
    type: 'mousedown',
    x: x,
    y: y
  });
};

const handleMouseUp = (e) => {
  if (!remoteVideo.value) return;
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
  if (!remoteVideo.value) return;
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

// -------------------------- 4. 组件销毁清理 --------------------------
onUnmounted(() => {
  leaveRoom(); // 离开房间
});

// -------------------------- 5. WebRTC事件监听（初始化） --------------------------
// 接收方：监听远程流（显示发送方的屏幕）
pc.value.ontrack = (e) => {
  if (role.value === 'receiver') {
    remoteVideo.value.srcObject = e.streams[0];
    statusText.value = 'WebRTC连接成功，已接收屏幕共享流！';
  }
};

// WebRTC：ICE候选（网络协商）
pc.value.onicecandidate = (e) => {
  if (e.candidate && ws.value && ws.value.readyState === WebSocket.OPEN) {
    // 发送ICE候选给对方
    ws.value.send(JSON.stringify({
      type: 'candidate',
      data: e.candidate.toJSON(),
      roomId: roomId.value
    }));
  }
};

// WebRTC连接状态变化
pc.value.onconnectionstatechange = () => {
  switch (pc.value.connectionState) {
    case 'connected':
      statusText.value = 'WebRTC连接已建立，可正常控制！';
      break;
    case 'disconnected':
      statusText.value = 'WebRTC连接已断开';
      break;
    case 'failed':
      statusText.value = 'WebRTC连接失败，请重新配对';
      break;
  }
};
</script>