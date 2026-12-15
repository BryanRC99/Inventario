/** Solicitudes de actas, PDFs y archivos de respaldo. */

import { api } from './client'
import { toast } from 'sonner'
import { mensajeErrorApi } from '@/lib/errores-api'

export type TipoActa = 'entrega' | 'devolucion' | 'traslado'
export type TipoActaEmergente = 'entrega' | 'devolucion' | 'devolucion_proveedor'

export interface ActaEntrega {
  id: string
  activo: string
  activo_nombre: string
  activo_codigo: string
  activos_detalle: {
    id: string
    codigo_interno: string
    etiqueta_origen: string
    nombre: string
    categoria: string
    marca: string
    modelo: string
    numero_serie: string
  }[]
  persona: string
  persona_nombre: string
  custodia: string | null
  fecha: string
  tipo: TipoActa
  tipo_display: string
  entregado_por_nombre: string
  recibido_por_nombre: string
  pdf: string | null
  observaciones: string
  generado_por: string | null
  /** Cantidad de escaneos activos (copia firmada y digitalizada). 0 = pendiente de escaneo. */
  escaneos_count: number
  puede_eliminar: boolean
}

export type ActaEscaneable = Pick<ActaEntrega,
  'id' | 'activo_codigo' | 'activo_nombre' | 'persona_nombre' | 'fecha' | 'tipo_display' | 'escaneos_count'
>
export type TipoActaDocumento = 'normal' | 'emergente'

export interface ActaEscaneo {
  id: string
  nombre_original: string
  tipo_contenido: string
  tamano: number
  sha256: string
  subido_por_nombre: string | null
  fecha_subida: string
  eliminado: boolean
  eliminado_por_nombre: string | null
  fecha_eliminacion: string | null
  motivo_eliminacion: string
}

export interface CampoActaEmergente {
  nombre: string
  valor: string
}

export interface ActivoActaEmergente {
  activo_id: string | null
  codigo_interno: string
  etiqueta_origen: string
  nombre: string
  categoria: string
  marca: string
  modelo: string
  numero_serie: string
  campos_adicionales: CampoActaEmergente[]
  nota: string
}

export interface ParteActaEmergente {
  nombre: string
  documento: string
  cargo: string
  area: string
}

export interface DatosActaEmergente {
  partes: { entrega: ParteActaEmergente; recibe: ParteActaEmergente }
  activos: ActivoActaEmergente[]
}

export interface ActaEmergente extends Omit<ActaEntrega, 'tipo'> {
  tipo: TipoActaEmergente
  empresa_emergente: string
  datos_emergentes: DatosActaEmergente
  puede_editar: boolean
}

/** Límites que también valida el servidor (que es quien manda). */
export const ESCANEO_MAX_MB = 10
export const ESCANEO_MAX_ARCHIVOS = 10
export const ESCANEO_TIPOS_ACEPTADOS = ['application/pdf', 'image/jpeg', 'image/png']

export type ActaEntregaInput = {
  activo: string
  activos: string[]
  persona: string
  custodia: string | null
  fecha: string
  tipo: TipoActa
  entregado_por_nombre: string
  recibido_por_nombre: string
  observaciones: string
}

export const TIPOS_ACTA: { value: TipoActa; label: string }[] = [
  { value: 'entrega', label: 'Entrega' },
  { value: 'devolucion', label: 'Devolución' },
  { value: 'traslado', label: 'Traslado' },
]

export async function listarActas(incluirTodas = false): Promise<ActaEntrega[]> {
  const { data } = await api.get('/actas/actas/', {
    params: incluirTodas ? { creador: 'todos' } : undefined,
  })
  return data
}

export async function crearActa(payload: ActaEntregaInput): Promise<ActaEntrega> {
  const { data } = await api.post('/actas/actas/', payload)
  return data
}

export async function eliminarActa(actaId: string): Promise<void> {
  await api.delete(`/actas/actas/${actaId}/`)
}

export type ActaEmergenteInput = {
  tipo: TipoActaEmergente
  fecha: string
  empresa_emergente: string
  datos_emergentes: DatosActaEmergente
  observaciones: string
}

export async function listarActasEmergentes(incluirTodas = false): Promise<ActaEmergente[]> {
  const { data } = await api.get('/actas/actas-emergentes/', {
    params: incluirTodas ? { creador: 'todos' } : undefined,
  })
  return data
}

export async function crearActaEmergente(payload: ActaEmergenteInput): Promise<ActaEmergente> {
  const { data } = await api.post('/actas/actas-emergentes/', payload)
  return data
}

export async function actualizarActaEmergente(
  id: string,
  payload: ActaEmergenteInput,
): Promise<ActaEmergente> {
  const { data } = await api.put(`/actas/actas-emergentes/${id}/`, payload)
  return data
}

export async function eliminarActaEmergente(id: string): Promise<void> {
  await api.delete(`/actas/actas-emergentes/${id}/`)
}

/** Obtiene el PDF autenticado y lo abre sin exponer una URL pública de media. */
export async function abrirPdfActa(actaId: string, tipo: TipoActaDocumento = 'normal'): Promise<void> {
  const ventana = window.open('about:blank', '_blank')
  if (ventana) {
    ventana.document.title = 'Cargando acta'
    ventana.document.body.textContent = 'Cargando acta…'
  }

  try {
    const recurso = tipo === 'emergente' ? 'actas-emergentes' : 'actas'
    const { data } = await api.get<Blob>(`/actas/${recurso}/${actaId}/pdf/`, {
      responseType: 'blob',
    })
    const url = URL.createObjectURL(data)
    if (ventana) {
      ventana.location.href = url
    } else {
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.target = '_blank'
      enlace.rel = 'noopener'
      enlace.click()
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000)
  } catch (err) {
    ventana?.close()
    toast.error(await mensajeErrorApi(err, 'No se pudo abrir el PDF del acta.'))
  }
}

export async function listarActasPorCustodia(custodiaId: string): Promise<ActaEntrega[]> {
  const { data } = await api.get('/actas/actas/', { params: { custodia: custodiaId } })
  return data
}

export async function listarActasPorActivoAsignado(activoId: string): Promise<ActaEntrega[]> {
  const { data } = await api.get('/actas/actas/', { params: { activo: activoId } })
  return data
}

function rutaEscaneos(actaId: string, tipo: TipoActaDocumento) {
  const recurso = tipo === 'emergente' ? 'actas-emergentes' : 'actas'
  return `/actas/${recurso}/${actaId}/escaneos/`
}

export async function listarEscaneos(actaId: string, incluirEliminados = false, tipo: TipoActaDocumento = 'normal'): Promise<ActaEscaneo[]> {
  const { data } = await api.get(rutaEscaneos(actaId, tipo), {
    params: incluirEliminados ? { incluir_eliminados: 1 } : undefined,
  })
  return data
}

export async function subirEscaneos(
  actaId: string,
  archivos: File[],
  onProgreso?: (porcentaje: number) => void,
  tipo: TipoActaDocumento = 'normal',
): Promise<ActaEscaneo[]> {
  const formData = new FormData()
  archivos.forEach((a) => formData.append('archivos', a))
  const { data } = await api.post(rutaEscaneos(actaId, tipo), formData, {
    onUploadProgress: (e) => {
      if (onProgreso && e.total) onProgreso(Math.round((e.loaded / e.total) * 100))
    },
  })
  return data
}

/** El archivo solo sale con sesión válida: se pide con el token y se muestra como blob (sin URL pública). */
export async function obtenerArchivoEscaneo(actaId: string, escaneoId: string, tipo: TipoActaDocumento = 'normal'): Promise<Blob> {
  const { data } = await api.get(`${rutaEscaneos(actaId, tipo)}${escaneoId}/archivo/`, {
    responseType: 'blob',
  })
  return data
}

export async function eliminarEscaneo(actaId: string, escaneoId: string, motivo: string, tipo: TipoActaDocumento = 'normal'): Promise<ActaEscaneo> {
  const { data } = await api.delete(`${rutaEscaneos(actaId, tipo)}${escaneoId}/`, { data: { motivo } })
  return data
}

export async function restaurarEscaneo(actaId: string, escaneoId: string, tipo: TipoActaDocumento = 'normal'): Promise<ActaEscaneo> {
  const { data } = await api.post(`${rutaEscaneos(actaId, tipo)}${escaneoId}/restaurar/`)
  return data
}
