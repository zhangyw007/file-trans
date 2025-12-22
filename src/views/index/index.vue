<!-- src/views/Home.vue -->
<template>
  <div class="home-container">
    <!-- 顶部导航栏 -->
    <header class="header">
      <div class="logo">
        <h1>屏幕共享与文件传输</h1>
      </div>
      <nav class="main-nav">
        <ul class="nav-menu">
          <li 
            v-for="item in menuItems" 
            :key="item.key"
            :class="['nav-item', { active: currentView === item.key }]"
            @click="switchView(item)"
          >
            <i :class="item.icon"></i>
            <span>{{ item.label }}</span>
          </li>
        </ul>
      </nav>
    </header>
    <!-- 主内容区域 -->
    <main class="main-content">
      <div class="content-wrapper">
        
        <!-- 默认欢迎页面 -->
        <div class="welcome-view">
          <div class="welcome-content">
            <h2>欢迎使用屏幕共享与文件传输应用</h2>
            <p>请选择左侧菜单中的功能开始使用</p>
            <div class="feature-list">
              <div class="feature-item">
                <i class="icon-screen"></i>
                <h3>屏幕共享</h3>
                <p>实时共享您的屏幕给其他用户</p>
              </div>
              <div class="feature-item">
                <i class="icon-file"></i>
                <h3>文件传输</h3>
                <p>快速在用户间传输文件</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup>
import { ref, markRaw } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

// 当前视图
const currentView = ref('')

// 菜单配置
const menuItems = ref([
  {
    key: 'screen',
    label: '屏幕共享',
    icon: 'icon-monitor',
    route: '/screen',
  },
  {
    key: 'file',
    label: '文件传输',
    icon: 'icon-folder',
    route: '/file-trans',
  }
])

// 切换视图
const switchView = (viewKey) => {
    router.push(viewKey.route)
}
</script>

<style scoped>
.home-container {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.header {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  padding: 0;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
}

.logo {
  padding: 1rem 2rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}

.logo h1 {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 600;
}

.main-nav {
  background: rgba(255, 255, 255, 0.1);
}

.nav-menu {
  list-style: none;
  display: flex;
  padding: 0;
  margin: 0;
}

.nav-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  cursor: pointer;
  transition: all 0.3s ease;
  border-bottom: 3px solid transparent;
}

.nav-item:hover {
  background: rgba(255, 255, 255, 0.2);
}

.nav-item.active {
  background: rgba(255, 255, 255, 0.3);
  border-bottom-color: #fff;
}

.nav-item i {
  margin-right: 0.5rem;
  font-size: 1.2rem;
}

.main-content {
  flex: 1;
  background: #f5f7fa;
  padding: 2rem;
}

.content-wrapper {
  /* max-width: 1200px; */
  margin: 0 auto;
  background: white;
  border-radius: 8px;
  box-shadow: 0 2px 20px rgba(0, 0, 0, 0.1);
  min-height: 600px;
  overflow: hidden;
}

.view-container {
  height: 100%;
}

.welcome-view {
  padding: 3rem;
  text-align: center;
}

.welcome-content h2 {
  color: #333;
  margin-bottom: 1rem;
}

.welcome-content p {
  color: #666;
  margin-bottom: 3rem;
  font-size: 1.1rem;
}

.feature-list {
  display: flex;
  justify-content: center;
  gap: 3rem;
  flex-wrap: wrap;
}

.feature-item {
  flex: 1;
  /* min-width: 250px;
  max-width: 300px; */
  padding: 2rem;
  background: #f8f9fa;
  border-radius: 8px;
  transition: transform 0.3s ease;
}

.feature-item:hover {
  transform: translateY(-5px);
  box-shadow: 0 5px 15px rgba(0, 0, 0, 0.1);
}

.feature-item i {
  font-size: 3rem;
  color: #667eea;
  margin-bottom: 1rem;
}

.feature-item h3 {
  color: #333;
  margin-bottom: 0.5rem;
}

.feature-item p {
  color: #666;
  margin: 0;
}

/* 图标字体模拟 */
.icon-monitor::before {
  content: "🖥️";
}

.icon-folder::before {
  content: "📁";
}

.icon-screen::before {
  content: "💻";
}

.icon-file::before {
  content: "📄";
}

/* 响应式设计 */
@media (max-width: 768px) {
  .nav-menu {
    flex-direction: column;
  }
  
  .nav-item {
    justify-content: flex-start;
  }
  
  .main-content {
    padding: 1rem;
  }
  
  .welcome-view {
    padding: 1rem;
  }
  
  .feature-list {
    flex-direction: column;
    align-items: center;
    gap: 1.5rem;
  }
}
</style>