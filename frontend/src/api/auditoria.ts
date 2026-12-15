/** Solicitudes de búsqueda y detalle del historial de auditoría. */

import { api } from './client'

export type AccionAuditoria =
  | 'crear'
  | 'editar'
  | 'eliminar'
  | 'login'
  | 'login_fallido'
  | 'logout'
  | 'cambio_permisos'
  | 'ver_escaneo'

export interface CambioCampo {
  antes: string | null
  despues: string | null
}

export interface RegistroAuditoria {
  id: string
  usuario: string | null
  usuario_username: string
  accion: AccionAuditoria
  accion_display: string
  modelo: string
  objeto_id: string
  objeto_repr: string
  cambios: Record<string, CambioCampo> | null
  ip_address: string | null
  user_agent: string
  fecha_hora: string
}

export interface FiltrosAuditoria {
  search?: string
  accion?: string
  modelo?: string
  fecha_hora_after?: string
  fecha_hora_before?: string
}

export interface PaginaAuditoria {
  count: number
  next: string | null
  previous: string | null
  results: RegistroAuditoria[]
}

export const ACCIONES: { value: AccionAuditoria; label: string }[] = [
  { value: 'crear', label: 'Creación' },
  { value: 'editar', label: 'Edición' },
  { value: 'eliminar', label: 'Eliminación' },
  { value: 'login', label: 'Inicio de sesión' },
  { value: 'login_fallido', label: 'Login fallido' },
  { value: 'logout', label: 'Cierre de sesión' },
  { value: 'cambio_permisos', label: 'Cambio de permisos' },
  { value: 'ver_escaneo', label: 'Consulta de acta escaneada' },
]

export const MODELOS: string[] = [
  'Activo',
  'Categoria',
  'Ubicacion',
  'Custodia',
  'Persona',
  'Usuario',
  'Proveedor',
  'Area',
  'ActaEntrega',
  'ActaEscaneo',
  'Mantenimiento',
]

export async function listarAuditoria(filtros: FiltrosAuditoria, page = 1): Promise<PaginaAuditoria> {
  const params: Record<string, string> = {}
  Object.entries(filtros).forEach(([k, v]) => {
    if (v) params[k] = v
  })
  params.page = String(page)
  const { data } = await api.get('/auditoria/registros/', { params })
  return data
}
