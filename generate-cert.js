const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 检查是否已存在ssl目录
const sslDir = path.join(__dirname, 'ssl');
if (!fs.existsSync(sslDir)) {
  fs.mkdirSync(sslDir);
  console.log('创建ssl目录');
}

// 检查证书文件是否已存在
const certPath = path.join(sslDir, 'cert.pem');
const keyPath = path.join(sslDir, 'key.pem');

if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
  console.log('SSL证书已存在，无需重新生成');
  process.exit(0);
}

console.log('正在生成自签名SSL证书...');

// 生成私钥
const openssl = spawn('openssl', [
  'req', 
  '-newkey', 'rsa:2048', 
  '-new', 
  '-nodes', 
  '-x509', 
  '-days', '365', 
  '-keyout', keyPath,
  '-out', certPath
], {
  stdio: 'pipe'
});

// 自动填写证书信息
const certInfo = [
  'CN',      // 国家
  'Beijing', // 省份
  'Beijing', // 城市
  'Test',    // 组织
  'Test',    // 部门
  'localhost', // 通用名称
  'test@example.com' // 邮箱
].join('\n');

openssl.stdin.write(certInfo + '\n');
openssl.stdin.end();

openssl.on('close', (code) => {
  if (code === 0) {
    console.log('SSL证书生成成功！');
    console.log('证书路径:', certPath);
    console.log('私钥路径:', keyPath);
    console.log('\n现在你可以运行 `node server.js` 启动服务器了');
  } else {
    console.error('SSL证书生成失败，请确保已安装OpenSSL');
    console.log('Windows用户可以安装Git Bash，其中包含OpenSSL工具');
    console.log('或者从 https://slproweb.com/products/Win32OpenSSL.html 下载Windows版OpenSSL');
  }
});