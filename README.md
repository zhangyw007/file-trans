# 屏幕共享应用

这是一个基于 Vue 3 + WebRTC 的屏幕共享应用，允许局域网内的用户共享和观看屏幕。

## 功能特点

- 发送端可以共享自己的屏幕
- 接收端可以观看发送端的屏幕
- 通过房间ID机制实现发送端和接收端的关联
- 使用WebRTC实现P2P传输，低延迟
- 基于WebSocket的信令服务器协调连接

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 启动信令服务器

在局域网中的一台机器上运行信令服务器：

```bash
npm run server
```

默认情况下，服务器会在 `localhost:8080` 上运行。

### 3. 启动前端应用

```bash
npm run dev
```

这将在开发模式下启动应用程序，默认地址为 `http://localhost:5173`。

### 4. 局域网访问配置

为了让局域网中的其他设备也能访问，你需要：

1. 获取运行信令服务器的机器的IP地址（例如：192.168.1.100）
2. 修改 [src/views/screen/sender.vue](file:///e:/code/screen-share/src/views/screen/sender.vue) 和 [src/views/screen/receiver.vue](file:///e:/code/screen-share/src/views/screen/receiver.vue) 文件中的WebSocket连接地址：
   ```javascript
   // 将 localhost 替换为实际的IP地址
   ws = new WebSocket(`ws://192.168.1.100:8080`)
   ```

或者，在生产环境中，建议使用环境变量来配置服务器地址。

## 使用方法

### 发送端

1. 访问 `/sender` 页面
2. 输入或创建一个房间ID
3. 点击"加入房间"
4. 点击"开始投屏"并选择要共享的屏幕或窗口

### 接收端

1. 访问 `/receiver` 页面
2. 输入发送端提供的房间ID
3. 点击"加入房间"
4. 等待发送端开始共享屏幕

## 技术栈

- Vue 3 + Composition API
- WebRTC (用于P2P屏幕共享)
- WebSocket (用于信令传输)
- Vue Router (页面路由)
- Pinia (状态管理)

## 注意事项

1. 浏览器需要支持getDisplayMedia API
2. 需要授予屏幕共享权限
3. 信令服务器必须在发送端和接收端都能访问到
4. 局域网防火墙可能需要开放相应端口