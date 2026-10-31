<script setup lang="ts">
// The active workspace tab is the visible module title. Keep one accessible h1.
defineProps<{ title: string; description?: string; listFocus?: boolean }>()
</script>
<template>
  <h1 class="sr-only" tabindex="-1" :data-supplier-list-focus="listFocus ? '' : undefined">
    {{ title }}
  </h1>
</template>
