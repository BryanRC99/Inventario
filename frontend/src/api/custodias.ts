/** Solicitudes para crear, consultar, editar y cerrar custodias. */

import { api } from './client'

export type TipoCustodia = 'principal' | 'secundario'

export interface Custodia {
  id: string
  activo: string
  activo_nombre: string
  activo_codigo: string
  activo_ubicacion: string
  activo_empresa: string | null
  persona: string | null
  persona_nombre: string | null
  area: string | null
  area_nombre: string | null
  fecha_inicio: string
  fecha_fin: string | null
  tipo: TipoCustodia
  activa: boolean
  creado_por: string | null
}

export type CustodiaInput = {
  activo: string
  persona: string | null
  area: string | null
  fecha_inicio: string
  fecha_fin: string | null
  tipo: TipoCustodia
}

export type FiltrosCustodias = {
  search?: string
  activo?: string
  persona?: string
  area?: string
  empresa?: string
  tipo?: TipoCustodia
  activa?: boolean
  fecha_inicio_desde?: string
  fecha_inicio_hasta?: string
  creador?: 'admin' | 'todos'
}

export async function listarCustodias(filtros: FiltrosCustodias = {}): Promise<Custodia[]> {
  const params = Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor !== '' && valor !== undefined))
  const { data } = await api.get('/custodia/custodias/', { params })
  return data
}

export async function crearCustodia(payload: CustodiaInput): Promise<Custodia> {
  const { data } = await api.post('/custodia/custodias/', payload)
  return data
}

export async function actualizarCustodia(id: string, payload: CustodiaInput): Promise<Custodia> {
  const { data } = await api.put(`/custodia/custodias/${id}/`, payload)
  return data
}

export async function eliminarCustodia(id: string): Promise<void> {
  await api.delete(`/custodia/custodias/${id}/`)
}

export async function cerrarCustodia(
  id: string,
  fecha_fin: string,
  ubicacion_destino?: string,
): Promise<Custodia> {
  const { data } = await api.patch(`/custodia/custodias/${id}/`, {
    fecha_fin,
    ...(ubicacion_destino ? { ubicacion_destino } : {}),
  })
  return data
}

export async function listarCustodiasPorActivo(activoId: string): Promise<Custodia[]> {
  const { data } = await api.get('/custodia/custodias/', { params: { activo: activoId, creador: 'todos' } })
  return data
}
