import { createRouter, createWebHistory } from 'vue-router';

const routes = [
  {
    path: '/',
    name: 'Home',
    component: () => import('@/views/Home.vue')
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue')
  },
  {
    path: '/process',
    name: 'ProcessFlow',
    component: () => import('@/views/ProcessFlow.vue')
  },
  {
    path: '/qa',
    name: 'PolicyQA',
    component: () => import('@/views/PolicyQA.vue')
  },
  {
    path: '/admin',
    name: 'Admin',
    component: () => import('@/views/Admin.vue'),
    meta: { requiresAuth: true }
  },
  {
    path: '/procurement/:id',
    name: 'ProcurementType',
    component: () => import('@/views/ProcurementType.vue')
  },
  {
    path: '/animated-flow',
    name: 'AnimatedFlow',
    component: () => import('@/views/AnimatedFlow.vue')
  }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

// 路由守卫
router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('token');
  let user = null;
  
  // 安全解析用户数据
  try {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      user = JSON.parse(userStr);
    }
  } catch (e) {
    // 解析失败，清除无效数据
    localStorage.removeItem('user');
    localStorage.removeItem('token');
  }
  
  // 检查是否需要认证
  if (to.meta.requiresAuth) {
    if (!token || !user || user.role !== 'admin') {
      next({ name: 'Login', query: { redirect: to.fullPath } });
      return;
    }
  }
  
  // 已登录用户访问登录页，重定向到首页
  if (to.name === 'Login' && token && user) {
    next({ name: 'Home' });
    return;
  }
  
  next();
});

export default router;
