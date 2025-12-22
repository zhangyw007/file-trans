<template>
  <div class="home-page">
    <h2>欢迎使用文件传输应用</h2>
    <div class="features">
      <div class="feature-card">
        <h4>P2P 文件传输</h4>
        <p>通过点对点连接直接在浏览器之间传输文件</p>
        <router-link to="/p2p" class="btn">开始传输</router-link>
      </div>
      <div class="feature-card">
        <h4>如何使用</h4>
        <ol>
          <li>点击"初始化"生成您的唯一ID</li>
          <li>将您的ID分享给朋友或同事</li>
          <li>输入对方的ID以建立连接</li>
          <li>选择文件并发送</li>
        </ol>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
</script>

<style scoped>
.home-page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

.features {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 30px;
}

/* 平板及以上尺寸 */
@media (min-width: 768px) {
  .features {
    flex-direction: row;
  }
  
  .feature-card {
    flex: 1;
  }
}

/* 大屏幕 */
@media (min-width: 1024px) {
  .features {
    gap: 30px;
  }
  
  .feature-card {
    padding: 30px;
  }
}

.feature-card {
  background-color: #f8f9fa;
  border-radius: 8px;
  padding: 20px;
  box-shadow: 0 2px 4px rgba(0,0,0,0.1);
  transition: transform 0.3s ease, box-shadow 0.3s ease;
}

.feature-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 4px 8px rgba(0,0,0,0.15);
}

.feature-card h2 {
  margin-top: 0;
  color: #333;
}

.btn {
  display: inline-block;
  background-color: #007bff;
  color: white;
  text-decoration: none;
  padding: 10px 20px;
  border-radius: 4px;
  margin-top: 10px;
  transition: background-color 0.3s ease;
}

.btn:hover {
  background-color: #0056b3;
}

h1 {
  text-align: center;
  color: #333;
}
</style>