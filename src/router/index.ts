import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'Home',
    component: () => import('../views/index/index.vue')
  },
  {
    path: '/screen',
    name: 'ScreenIndex',
    component: () => import('../views/screen/index.vue'),
    children: [
    ]
  },
  {
    path: '/sender',
    name: 'ScreenSender',
    component: () => import('../views/screen/sender.vue')
  },
  {
    path: '/receiver',
    name: 'ScreenReceiver',
    component: () => import('../views/screen/receiver.vue')
  },
  {
    path: '/file-trans',
    name: 'FileTrans',
    component: () => import('../views/file-trans/index.vue'),
    children: [
    ]
  },
  {
    path: '/p2p',
    name: 'p2p',
    component: () => import('../views/file-trans/P2PFileTransfer.vue')
  },
  {
    path: '/webrtc',
    name: 'webrtc',
    component: () => import('../views/webrtc/index.vue')
  },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

export default router