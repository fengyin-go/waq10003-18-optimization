<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h2>运营概览</h2>
        <p class="page-desc">汇总各业务模块的关键指标，先看总量再看异常。</p>
      </div>
      <div class="page-actions">
        <button class="btn" type="button" @click="refresh">重新统计</button>
      </div>
    </header>
    <div class="dataset-bar">
      <label for="dataset-profile">校准台账数据档</label>
      <select id="dataset-profile" v-model="selectedProfile" data-testid="dataset-profile">
        <option value="small">小档（校准 24 条）</option>
        <option value="large">大档（校准 6000 条）</option>
      </select>
      <button class="btn" data-testid="apply-profile" type="button" @click="applyProfile">载入数据档</button>
      <span class="dataset-current" data-testid="current-profile">当前：{{ currentProfileLabel }}</span>
    </div>
    <div class="stat-row">
      <article v-for="card in cards" :key="card.label" class="stat-card">
        <span class="stat-label">{{ card.label }}</span>
        <strong class="stat-value">{{ card.value }}</strong>
      </article>
    </div>
    <table class="data-table">
      <thead>
        <tr><th>业务模块</th><th>记录总数</th><th>待处理</th><th>异常量</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in moduleRows" :key="row.name">
          <td>{{ row.name }}</td>
          <td>{{ row.created }}</td>
          <td>{{ row.pending }}</td>
          <td>{{ row.abnormal }}</td>
        </tr>
      </tbody>
    </table>
    <footer class="page-foot">
      <span>数据保存在本机浏览器里，换浏览器或清缓存会回到示例数据</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { datasetProfile, loadDatasetProfile, loadOverview } from '@/api/local-service'
import type { DatasetProfile } from '@/data/seed'
import type { OverviewResult } from '@/data/types'

const cards = ref<OverviewResult['cards']>([])
const moduleRows = ref<OverviewResult['modules']>([])
const selectedProfile = ref<DatasetProfile>(datasetProfile())
const activeProfile = ref<DatasetProfile>(datasetProfile())

const currentProfileLabel = computed(() =>
  activeProfile.value === 'large' ? '大档（校准 6000 条）' : '小档（校准 24 条）',
)

function refresh() {
  const payload = loadOverview()
  cards.value = payload.cards
  moduleRows.value = payload.modules
}

function applyProfile() {
  loadDatasetProfile(selectedProfile.value)
  activeProfile.value = datasetProfile()
  refresh()
}

onMounted(refresh)
</script>

<style scoped>
.dataset-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  padding: 10px 12px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 13px;
}
.dataset-bar select {
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  font: inherit;
}
.dataset-current {
  color: var(--muted);
  font-size: 12px;
}
</style>
