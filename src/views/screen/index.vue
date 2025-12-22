<template>
  <div>
    <h2>屏幕共享系统</h2>
    <div class="nav-buttons">
      <button @click="$router.push('/sender')">切换到发送端</button>
      <button @click="$router.push('/receiver')">切换到接收端</button>
    </div>
    <div class="info">
      <p>请选择您的角色：</p>
      <ul>
        <li><strong>发送端</strong> - 共享您的屏幕给其他用户</li>
        <li><strong>接收端</strong> - 观看他人共享的屏幕</li>
      </ul>
    </div>
    <router-view />
  </div>
</template>

<script setup>
// 主页不包含具体的发送或接收逻辑，仅用于导航
</script>

<style scoped>
.nav-buttons {
  margin: 20px 0;
}

.nav-buttons button {
  margin: 0 10px;
  padding: 10px 20px;
  font-size: 16px;
  cursor: pointer;
}

.info {
  margin: 20px 0;
  padding: 20px;
  background-color: #f5f5f5;
  border-radius: 5px;
}

.info ul {
  margin-top: 10px;
}

.info li {
  margin-bottom: 5px;
}
</style>