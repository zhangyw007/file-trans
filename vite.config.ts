import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path';

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    // 1. 绑定局域网 IP（允许其他设备访问，0.0.0.0 监听所有网卡）
    host: '0.0.0.0',
    // 2. HTTPS 端口（推荐8443，避免和默认443冲突）
    port: 8443,
    // 3. 启用 HTTPS 并配置自签名证书
    https: {
      key: path.resolve(__dirname, './cert/server.key'), // 私钥路径（若放cert文件夹则改：./cert/server.key）
      cert: path.resolve(__dirname, './cert/server.crt'), // 证书路径
    },
    // 4. 禁用主机检查（避免局域网访问报 invalid host header）
    strictPort: false, // 端口被占用时自动换端口
    allowedHosts: true // 允许所有主机访问（Vite 4.x+ 支持）
  },
});
