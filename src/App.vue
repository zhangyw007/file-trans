<script setup lang="ts">
// Removed HelloWorld import since we're using router-view
</script>

<template>
  <router-view />
</template>

<style scoped>
.logo {
  /* height: 6em; */
  padding: 1.5em;
  will-change: filter;
  transition: filter 300ms;
}
.logo:hover {
  filter: drop-shadow(0 0 2em #646cffaa);
}
.logo.vue:hover {
  filter: drop-shadow(0 0 2em #42b883aa);
}
</style>