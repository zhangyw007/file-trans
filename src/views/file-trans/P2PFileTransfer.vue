<!-- src/components/PeerJSFileTransfer.vue -->
<template>
  <div class="peerjs-transfer">
    <h2>基于WebSocket的文件传输</h2>

    <div v-if="!isConnected">
      <div class="setup">
        <div class="setup-row">
          <label>信令服务器:</label>
          <div class="input-group">
            <input v-model="signalingServer" placeholder="输入信令服务器地址，如: ws://localhost:8080" />
          </div>
        </div>
        
        <div class="setup-row">
          <label>房间ID:</label>
          <div class="input-group">
            <input v-model="roomId" placeholder="输入房间ID" />
            <button @click="joinRoom" :disabled="!signalingServer || !roomId">加入房间</button>
          </div>
        </div>

        <div class="setup-row" style="margin-top: 20px;">
          <label>或</label>
          <div class="input-group">
            <button @click="createRoom" :disabled="!signalingServer">创建新房间</button>
          </div>
        </div>
      </div>

      <div v-if="myRoomId" class="my-id">
        房间 ID: <strong>{{ myRoomId }}</strong>
      </div>
    </div>

    <div v-else>
      <!-- 双向文件传输界面 -->
      <div class="transfer-section">
        <h3>发送文件</h3>
        <div class="file-input-container">
          <input type="file" @change="handleFileSelect" ref="fileInput" />
          <button @click="sendFile" :disabled="!selectedFile || sending">发送文件</button>
        </div>
        <div v-if="sendProgress > 0" class="progress-info">
          发送进度: {{ sendProgress }}%
        </div>
        <div v-if="sendingFile" class="sending-file-info">
          {{ sendProgress == 100 ? "发送完成" : "正在发送"}}: {{ sendingFile.name }} ({{ formatFileSize(sendingFile.size) }})
        </div>
      </div>

      <div class="transfer-section">
        <h3>接收文件</h3>
        <div v-if="receivingFile" class="receiving-file-info">
          正在接收: {{ receivingFile.name }} ({{ formatFileSize(receivingFile.size) }})
          <div>进度: {{ receiveProgress }}%</div>
        </div>
        <div v-if="receivedFileUrl">
          <p>文件接收完成!</p>
          <a :href="receivedFileUrl" :download="receivedFileName" class="download-btn">下载文件</a>
          <button @click="resetReceivedFile" class="reset-btn">清除</button>
        </div>
      </div>
      
      <div class="room-info">
        <p>当前房间: {{ roomId }}</p>
        <button @click="leaveRoom">离开房间</button>
      </div>
    </div>

    <div v-if="statusMessage" class="status">
      状态: {{ statusMessage }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

// WebSocket 对象
const ws = ref<WebSocket | null>(null);

// 状态
const roomId = ref('');
const myRoomId = ref(''); // 自己创建的房间ID
const isConnected = ref(false);
const statusMessage = ref('');
const signalingServer = ref('ws://192.168.3.73:8080'); // 默认使用本地信令服务器

// 文件传输
const selectedFile = ref<File | null>(null);
const sendingFile = ref<{ name: string, size: number } | null>(null);
const sendProgress = ref(0);
const receivingFile = ref<{ name: string, size: number } | null>(null);
const receiveProgress = ref(0);
const receivedFileUrl = ref('');
const receivedFileName = ref('');
const sending = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

// 1. 连接信令服务器
const connectSignaling = () => {
  updateSignalingStatus('connecting', '连接中...')
  
  // 使用相对安全的本地地址和端口，根据当前协议自动选择ws或wss
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const signalingServer = ref(`${protocol}//${window.location.hostname}:8555`)  // 修复硬编码IP，使用当前主机名和安全端口
  const ws = new WebSocket(signalingServer.value)
  
  ws.onopen = () => {
    console.log('信令服务器连接成功')
    updateSignalingStatus('connected', '已连接')
  };

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    handleMessage(data);
  };

  ws.onerror = (err) => {
    statusMessage.value = `WebSocket 错误: ${err}`;
    console.error('WebSocket error:', err);
  };
    
  ws.onclose = () => {
    statusMessage.value = 'WebSocket 连接已关闭';
    isConnected.value = false;
  };
}

// 2. 更新信令服务器状态
const updateSignalingStatus = (status: string, message: string) => {
  isConnected.value = status === 'connected'
  statusMessage.value = message
}

// 创建房间
function createRoom() {
  if (!signalingServer.value) return;

  try {
    ws.value = new WebSocket(signalingServer.value);
    
    ws.value.onopen = () => {
      statusMessage.value = '已连接到信令服务器';
      
      // 发送创建房间消息
      const createMsg = {
        type: 'create_room',
        role:'participant'
      };
      
      ws.value!.send(JSON.stringify(createMsg));
    };

    ws.value.onmessage = (event) => {
      const data = JSON.parse(event.data);
      handleMessage(data);
    };

    ws.value.onerror = (err) => {
      statusMessage.value = `WebSocket 错误: ${err}`;
      console.error('WebSocket error:', err);
    };
    
    ws.value.onclose = () => {
      statusMessage.value = 'WebSocket 连接已关闭';
      isConnected.value = false;
    };
  } catch (error) {
    statusMessage.value = `连接失败: ${error}`;
  }
}

// 加入房间
function joinRoom() {
  if (!signalingServer.value || !roomId.value) return;

  try {
    ws.value = new WebSocket(signalingServer.value);
    
    ws.value.onopen = () => {
      statusMessage.value = '已连接到信令服务器';
      
      // 发送加入房间消息
      const joinMsg = {
        type: 'join',
        role: 'participant', // 在文件传输中，大家都作为参与者
        roomId: roomId.value
      };
      
      ws.value!.send(JSON.stringify(joinMsg));
    };

    ws.value.onmessage = (event) => {
      const data = JSON.parse(event.data);
      handleMessage(data);
    };

    ws.value.onerror = (err) => {
      statusMessage.value = `WebSocket 错误: ${err}`;
      console.error('WebSocket error:', err);
    };
    
    ws.value.onclose = () => {
      statusMessage.value = 'WebSocket 连接已关闭';
      isConnected.value = false;
    };
  } catch (error) {
    statusMessage.value = `连接失败: ${error}`;
  }
}

// 处理来自服务器的消息
function handleMessage(data: any) {
  console.log('收到服务器消息:', data);
  
  switch (data.type) {
    case 'room_created':
      myRoomId.value = data.roomId;
      roomId.value = data.roomId;
      isConnected.value = true;
      statusMessage.value = `房间已创建: ${data.roomId}`;
      break;
      
    case 'joined':
      isConnected.value = true;
      statusMessage.value = `已加入房间: ${data.roomId}`;
      break;
      
    case 'file_metadata':
      handleFileMetadata(data);
      break;
      
    case 'file_chunk':
      handleFileChunk(data);
      break;
      
    case 'file_complete':
      handleFileComplete(data);
      break;
      
    default:
      console.log('未知消息类型:', data.type);
  }
}

// 选择文件
function handleFileSelect(event: Event) {
  const target = event.target as HTMLInputElement;
  if (target.files && target.files[0]) {
    selectedFile.value = target.files[0];
  }
}

// 发送文件
function sendFile() {
  if (!selectedFile.value || !ws.value || sending.value) return;

  try {
    sending.value = true;
    sendingFile.value = {
      name: selectedFile.value.name,
      size: selectedFile.value.size
    };

    // 发送文件元数据
    const metadata = {
      type: 'file_metadata',
      name: selectedFile.value.name,
      size: selectedFile.value.size,
      roomId: roomId.value
    };

    console.log('发送文件元数据:', metadata);
    ws.value.send(JSON.stringify(metadata));

    // 发送文件内容
    const reader = new FileReader();
    const chunkSize = 16384; // 16KB chunks

    reader.onload = (e) => {
      const arrayBuffer = e.target?.result as ArrayBuffer;
      const totalChunks = Math.ceil(arrayBuffer.byteLength / chunkSize);
      
      statusMessage.value = `正在发送文件，共 ${totalChunks} 块`;

      for (let i = 0; i < totalChunks; i++) {
        const start = i * chunkSize;
        const end = Math.min(start + chunkSize, arrayBuffer.byteLength);
        const chunk = arrayBuffer.slice(start, end);

        // 添加进度信息到每个块中
        const chunkData = {
          type: 'file_chunk',
          index: i,
          total: totalChunks,
          data: Array.from(new Uint8Array(chunk)), // 转换为数组以便JSON序列化
          roomId: roomId.value
        };

        console.log(`发送文件块 ${i+1}/${totalChunks}`);
        ws.value!.send(JSON.stringify(chunkData));
        
        // 更新进度
        sendProgress.value = Math.round(((i + 1) / totalChunks) * 100);
      }

      // 发送完成信号
      const completeMsg = {
        type: 'file_complete',
        roomId: roomId.value
      };
      console.log('发送文件完成信号:', completeMsg);
      ws.value!.send(JSON.stringify(completeMsg));

      statusMessage.value = '文件发送完成';
      sendProgress.value = 100;
      sending.value = false;
      if (fileInput.value) {
        fileInput.value.value = '';
      }
      selectedFile.value = null;
    };

    reader.onerror = () => {
      statusMessage.value = '读取文件时出错';
      sending.value = false;
    };

    reader.readAsArrayBuffer(selectedFile.value);
  } catch (error) {
    statusMessage.value = `发送文件失败: ${error}`;
    sending.value = false;
  }
}

// 处理接收的文件元数据
function handleFileMetadata(data: any) {
  console.log('收到文件元数据:', data);
  // 处理文件元数据
  receivingFile.value = {
    name: data.name,
    size: data.size
  };
  receiveProgress.value = 0;
  statusMessage.value = `开始接收文件: ${data.name}`;
}

// 处理接收的文件数据块
function handleFileChunk(data: any) {
  console.log('收到文件块:', data.index, '总共:', data.total);
  if (data.index === 0) {
    // 初始化接收缓冲区
    (window as any).receivedChunks = [];
  }

  // 存储接收到的数据块
  (window as any).receivedChunks.push(new Uint8Array(data.data));

  // 更新进度
  receiveProgress.value = Math.round(((data.index + 1) / data.total) * 100);

  if (data.index === data.total - 1) {
    // 最后一块，组合所有数据块
    const allChunks = (window as any).receivedChunks;
    const blob = new Blob(allChunks);
    receivedFileUrl.value = URL.createObjectURL(blob);
    receivedFileName.value = receivingFile.value?.name || 'received_file';
    statusMessage.value = '文件接收完成';
    console.log('文件接收完成，可以下载:', receivedFileName.value);
    delete (window as any).receivedChunks;
  }
}

// 处理文件完成消息
function handleFileComplete(data: any) {
  console.log('文件传输完成');
  // 文件传输完成
  statusMessage.value = '文件接收完成';
}

// 格式化文件大小
function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// 清除已接收的文件
function resetReceivedFile() {
  if (receivedFileUrl.value) {
    URL.revokeObjectURL(receivedFileUrl.value);
  }
  receivedFileUrl.value = '';
  receivedFileName.value = '';
  receivingFile.value = null;
  receiveProgress.value = 0;
}

// 离开房间
function leaveRoom() {
  if (ws.value) {
    ws.value.close();
  }
  isConnected.value = false;
  roomId.value = '';
  myRoomId.value = '';
  statusMessage.value = '已离开房间';
}
</script>

<style scoped>
.peerjs-transfer {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
  font-family: Arial, sans-serif;
}

.setup {
  background-color: #f8f9fa;
  padding: 20px;
  border-radius: 5px;
  margin-bottom: 20px;
}

.setup-row {
  display: flex;
  flex-direction: column;
  margin-bottom: 15px;
}

.setup-row label {
  font-weight: bold;
  margin-bottom: 5px;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.input-group input {
  padding: 8px;
  border: 1px solid #ced4da;
  border-radius: 4px;
}

.input-group button {
  align-self: flex-start;
}

.my-id {
  padding: 10px;
  background-color: #d4edda;
  border: 1px solid #c3e6cb;
  border-radius: 4px;
  margin-top: 15px;
}

.transfer-section {
  background-color: #f8f9fa;
  padding: 15px;
  border-radius: 5px;
  margin-bottom: 20px;
}

.transfer-section h3 {
  margin-top: 0;
}

.file-input-container {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 10px;
}

.progress-info,
.sending-file-info,
.receiving-file-info {
  margin: 10px 0;
  padding: 10px;
  background-color: #e9ecef;
  border-radius: 4px;
}

.download-btn {
  display: inline-block;
  background-color: #28a745;
  color: white;
  text-decoration: none;
  padding: 10px 15px;
  border-radius: 4px;
  margin-top: 10px;
  margin-right: 10px;
}

.reset-btn {
  background-color: #dc3545;
  color: white;
  border: none;
  padding: 10px 15px;
  border-radius: 4px;
  cursor: pointer;
}

.status {
  margin-top: 15px;
  padding: 10px;
  background-color: #d1ecf1;
  border: 1px solid #bee5eb;
  border-radius: 4px;
  color: #0c5460;
}

.room-info {
  padding: 15px;
  background-color: #fff3cd;
  border: 1px solid #ffeaa7;
  border-radius: 4px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

/* 平板及以上尺寸 */
@media (min-width: 768px) {
  .setup-row {
    flex-direction: row;
    align-items: center;
  }

  .setup-row label {
    margin-bottom: 0;
    width: 120px;
  }

  .input-group {
    flex-direction: row;
    flex: 1;
    gap: 10px;
  }

  .input-group input {
    flex: 1;
  }

  .file-input-container {
    flex-direction: row;
    align-items: center;
    gap: 15px;
  }
}

/* 大屏幕 */
@media (min-width: 1024px) {
  .peerjs-transfer {
    padding: 30px;
  }

  .setup {
    padding: 30px;
  }

  .transfer-section {
    padding: 20px;
  }
}
</style>