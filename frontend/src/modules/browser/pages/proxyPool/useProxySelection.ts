import { useMemo, useState } from 'react'
import { toast } from '../../../../shared/components'
import type { BrowserProxy, ProxyIPHealthResult } from '../../types'
import type { ProxySpeedResult } from '../../proxySpeedStore'
import { BUILTIN_PROXY_IDS, isSelectableProxyDisplay, type ProxyDisplayInfo } from './helpers'

interface UseProxySelectionOptions {
  proxies: BrowserProxy[]
  filteredList: ProxyDisplayInfo[]
  latencyMap: Record<string, number>
  ipHealthMap: Record<string, ProxyIPHealthResult>
  speedResults: Record<string, ProxySpeedResult>
  saveProxies: (list: BrowserProxy[]) => Promise<void>
}

export interface ConfirmedInvalidProxy {
  proxyId: string
  proxyName: string
  speedFailed: boolean
  ipHealthFailed: boolean
}

function parseTime(value?: string): number {
  if (!value) return 0
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timestamp : 0
}

export function useProxySelection({
  proxies,
  filteredList,
  latencyMap,
  ipHealthMap,
  speedResults,
  saveProxies,
}: UseProxySelectionOptions) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [batchDeleteConfirmOpen, setBatchDeleteConfirmOpen] = useState(false)
  const [invalidDeleteConfirmOpen, setInvalidDeleteConfirmOpen] = useState(false)
  const [deletingInvalid, setDeletingInvalid] = useState(false)

  const selectableFilteredList = filteredList.filter(isSelectableProxyDisplay)
  const allFilteredSelected = selectableFilteredList.length > 0 && selectableFilteredList.every(p => selectedIds.has(p.proxyId))
  const someFilteredSelected = selectableFilteredList.some(p => selectedIds.has(p.proxyId))
  const selectedCount = selectedIds.size

  // 判定口径（用户确认：IP 健康检测不到也算有问题）：
  // 1) IP 健康检测失败 -> 确定失效，直接删除，即使延迟正常。
  // 2) 测速超时/失败 + 没有更新的 IP 健康成功证据 -> 确定失效，可批量删除。
  // 3) 测速超时/失败 + IP 健康成功且不早于本次测速 -> 疑似失效，只提示不自动删。
  // 4) 未测速/测试中/协议不支持/内置直连 -> 一律不动。
  const invalidSummary = useMemo(() => {
    const confirmed: ConfirmedInvalidProxy[] = []
    let suspectedCount = 0
    let ipHealthFailedCount = 0

    proxies.forEach(proxy => {
      if (BUILTIN_PROXY_IDS.has(proxy.proxyId) || proxy.proxyConfig === 'direct://') return

      const latency = latencyMap[proxy.proxyId]
      const speedFailed = latency === -2 || latency === -4
      const health = ipHealthMap[proxy.proxyId]
      const healthFailed = !!health && !health.ok
      const healthOk = !!health?.ok

      if (healthFailed) {
        ipHealthFailedCount++
        confirmed.push({
          proxyId: proxy.proxyId,
          proxyName: proxy.proxyName || proxy.proxyId,
          speedFailed,
          ipHealthFailed: true,
        })
        return
      }

      if (speedFailed) {
        const speedTestedAt = speedResults[proxy.proxyId]?.testedAt || proxy.lastTestedAt
        const healthUpdatedAt = health?.updatedAt
        const healthStaleOrMissing = !healthOk || parseTime(healthUpdatedAt) === 0 || parseTime(healthUpdatedAt) < parseTime(speedTestedAt)
        if (healthStaleOrMissing) {
          confirmed.push({
            proxyId: proxy.proxyId,
            proxyName: proxy.proxyName || proxy.proxyId,
            speedFailed: true,
            ipHealthFailed: false,
          })
        } else {
          suspectedCount++
        }
      }
    })

    return { confirmed, suspectedCount, ipHealthFailedCount }
  }, [proxies, latencyMap, ipHealthMap, speedResults])

  const confirmedInvalidCount = invalidSummary.confirmed.length

  const handleToggleAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev)
        selectableFilteredList.forEach(p => next.delete(p.proxyId))
        return next
      })
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev)
        selectableFilteredList.forEach(p => next.add(p.proxyId))
        return next
      })
    }
  }

  const handleToggleOne = (proxyId: string) => {
    if (!filteredList.some(proxy => proxy.proxyId === proxyId && isSelectableProxyDisplay(proxy))) return
    setSelectedIds(prev => {
      const next = new Set(prev)
      next.has(proxyId) ? next.delete(proxyId) : next.add(proxyId)
      return next
    })
  }

  const handleBatchDeleteConfirm = async () => {
    try {
      const newProxies = proxies.filter(p => !selectedIds.has(p.proxyId))
      await saveProxies(newProxies)
      toast.success(`已删除 ${selectedIds.size} 个代理`)
      setSelectedIds(new Set())
    } catch (error: any) {
      toast.error(error?.message || '删除失败')
    }
  }

  const handleDeleteInvalidClick = () => {
    if (confirmedInvalidCount === 0) {
      toast.info('当前没有确定失效的代理')
      return
    }
    setInvalidDeleteConfirmOpen(true)
  }

  const handleDeleteInvalidConfirm = async () => {
    const ids = new Set(invalidSummary.confirmed.map(p => p.proxyId))
    if (ids.size === 0) return

    setDeletingInvalid(true)
    try {
      const newProxies = proxies.filter(p => !ids.has(p.proxyId))
      await saveProxies(newProxies)
      setSelectedIds(prev => {
        const next = new Set(prev)
        ids.forEach(id => next.delete(id))
        return next
      })
      toast.success(`已删除 ${ids.size} 个确定失效代理`)
    } catch (error: any) {
      toast.error(error?.message || '删除失效代理失败')
    } finally {
      setDeletingInvalid(false)
    }
  }

  const removeSelectedId = (proxyId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      next.delete(proxyId)
      return next
    })
  }

  return {
    selectedIds,
    selectedCount,
    allFilteredSelected,
    someFilteredSelected,
    batchDeleteConfirmOpen,
    setBatchDeleteConfirmOpen,
    handleToggleAll,
    handleToggleOne,
    handleBatchDeleteConfirm,
    removeSelectedId,
    confirmedInvalidList: invalidSummary.confirmed,
    confirmedInvalidCount,
    suspectedInvalidCount: invalidSummary.suspectedCount,
    ipHealthFailedCount: invalidSummary.ipHealthFailedCount,
    invalidDeleteConfirmOpen,
    setInvalidDeleteConfirmOpen,
    handleDeleteInvalidClick,
    handleDeleteInvalidConfirm,
    deletingInvalid,
  }
}
