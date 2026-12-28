/** Solicitudes de consulta al historial de movimientos. */

import { api } from './client'
import type { Pagina } from './paginacion'

export type TipoEvento =
  | 'creacion'
  | 'asignacion'
  | 'devolucion'
  | 'traslado'
  | 'mantenimiento'
  | 'baja'
  | 'cambio_estado'
  | 'cambio_empresa'
  | 'escaneo_validacion'

export interface Movimiento {
  id: string
  activo: string
  activo_nombre: string
  activo_codigo: string
  activo_etiqueta_origen: string
  tipo_evento: TipoEvento
  tipo_evento_display: string
  usuario: string | null
  usuario_username: string | null
  fecha_hora: string
  ubicacion_origen: string | null
  ubicacion_origen_nombre: string | null
  ubicacion_destino: string | null
  ubicacion_destino_nombre: string | null
  observaciones: string
}

export type FormatoReporteMovimientos = 'excel' | 'pdf'
export type EstadoReporteMovimientos = 'pendiente' | 'procesando' | 'listo' | 'error'

export interface ReporteMovimientos {
  id: string
  formato: FormatoReporteMovimientos
  estado: EstadoReporteMovimientos
  total_registros: number
  es_grande: boolean
  mensaje?: string
  mensaje_error?: string
  creado_en?: string
  vence_en?: string
}

export async function listarMovimientos(
  page: number,
  search: string,
  filtros: { tipo_evento?: TipoEvento; fecha_desde?: string; fecha_hasta?: string; creador?: 'admin' | 'todos' } = {},
): Promise<Pagina<Movimiento>> {
  const { data } = await api.get('/trazabilidad/movimientos/', {
    params: {
      page,
      ...(search.trim() ? { search: search.trim().slice(0, 100) } : {}),
      ...Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor)),
    },
  })
  return data
}

export async function solicitarReporteMovimientos(
  formato: FormatoReporteMovimientos,
  filtros: { tipo_evento?: TipoEvento; fecha_desde?: string; fecha_hasta?: string; search?: string; creador?: 'admin' | 'todos' },
): Promise<ReporteMovimientos> {
  const params = Object.fromEntries(
    Object.entries(filtros).filter(([, valor]) => valor !== undefined && valor !== ''),
  )
  const { data } = await api.post<ReporteMovimientos>(
    '/trazabilidad/movimientos/reportes/',
    { formato },
    { params },
  )
  return data
}

export async function obtenerReporteMovimientos(id: string): Promise<ReporteMovimientos> {
  const { data } = await api.get<ReporteMovimientos>(`/trazabilidad/reportes-movimientos/${id}/`)
  return data
}

export async function descargarReporteMovimientos(id: string): Promise<Blob> {
  const { data } = await api.get<Blob>(`/trazabilidad/reportes-movimientos/${id}/descargar/`, {
    responseType: 'blob',
  })
  return data
}
