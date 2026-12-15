/** Solicitudes de indicadores del panel principal. */

import { api } from './client'

export interface DashboardData {
  total_activos: number
  custodias_activas: number
  en_mantenimiento: number
  garantias_por_vencer: number
  /** Actas visibles para el usuario que aún no tienen ningún escaneo de respaldo. */
  actas_sin_escaneo: number
  por_estado: { estado: string; label: string; total: number }[]
  por_categoria: { categoria: string; total: number }[]
  por_ubicacion: { ubicacion: string; total: number }[]
}

export async function obtenerDashboard(): Promise<DashboardData> {
  const { data } = await api.get('/inventario/dashboard/')
  return data
}