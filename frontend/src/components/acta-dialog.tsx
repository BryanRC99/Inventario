/** Formulario para crear actas de entrega, devolución o traslado. */

import { useEffect, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { TIPOS_ACTA, type ActaEntregaInput, type TipoActa } from '@/api/actas'
import { hoyLocal } from '@/lib/fechas'
import { listarActivosPagina, type Activo } from '@/api/activos'
import type { Custodia } from '@/api/custodias'
import { mensajeErrorApi } from '@/lib/errores-api'

interface ActaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activoId: string
  activoNombre: string
  activoCodigo: string
  personaId: string
  personaNombre: string
  personaEmpresaId?: string | null
  custodiaId: string | null
  custodias?: Custodia[]
  tipoSugerido?: TipoActa
  onSubmit: (payload: ActaEntregaInput) => Promise<void>
  onSkip: () => void
}

const hoy = hoyLocal

export function ActaDialog({
  open,
  onOpenChange,
  activoId,
  activoNombre,
  activoCodigo,
  personaId,
  personaNombre,
  personaEmpresaId,
  custodiaId,
  custodias = [],
  tipoSugerido = 'entrega',
  onSubmit,
  onSkip,
}: ActaDialogProps) {
  const [fecha, setFecha] = useState(hoy())
  const [tipo, setTipo] = useState<TipoActa>(tipoSugerido)
  const [observaciones, setObservaciones] = useState('')
  const [entregadoPor, setEntregadoPor] = useState('')
  const [recibidoPor, setRecibidoPor] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [busquedaActivo, setBusquedaActivo] = useState('')
  const [activosEncontrados, setActivosEncontrados] = useState<Activo[]>([])
  const [activosExtra, setActivosExtra] = useState<Activo[]>([])
  const [paginaActivos, setPaginaActivos] = useState(1)
  const [totalActivos, setTotalActivos] = useState(0)
  const [buscandoActivos, setBuscandoActivos] = useState(false)
  const [errorBusqueda, setErrorBusqueda] = useState('')
  const [errorEnvio, setErrorEnvio] = useState('')

  useEffect(() => {
    if (!open) return
    setFecha(hoy())
    setTipo(tipoSugerido)
    setObservaciones('')
    setEntregadoPor('')
    setRecibidoPor('')
    setBusquedaActivo('')
    setActivosEncontrados([])
    setActivosExtra([])
    setPaginaActivos(1)
    setTotalActivos(0)
    setErrorEnvio('')
  }, [open, tipoSugerido])

  useEffect(() => {
    if (!open || tipo !== 'entrega') return
    let vigente = true
    const timer = window.setTimeout(async () => {
      setBuscandoActivos(true)
      setErrorBusqueda('')
      try {
        const pagina = await listarActivosPagina(
          {
            search: busquedaActivo.trim() || undefined,
            empresa: personaEmpresaId ? [personaEmpresaId] : undefined,
          },
          paginaActivos,
        )
        if (!vigente) return
        setActivosEncontrados((actuales) => paginaActivos === 1
          ? pagina.results
          : [...actuales, ...pagina.results.filter((activo) => !actuales.some((a) => a.id === activo.id))])
        setTotalActivos(pagina.count)
      } catch {
        if (vigente) setErrorBusqueda('No se pudieron buscar activos. Intenta de nuevo.')
      } finally {
        if (vigente) setBuscandoActivos(false)
      }
    }, 250)
    return () => {
      vigente = false
      window.clearTimeout(timer)
    }
  }, [open, tipo, busquedaActivo, paginaActivos, personaEmpresaId])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorEnvio('')
    setSubmitting(true)
    try {
      await onSubmit({
        activo: activoId,
        activos: [activoId, ...(tipo === 'entrega' ? activosExtra.map((activo) => activo.id) : [])],
        persona: personaId,
        custodia: custodiaId,
        fecha,
        tipo,
        entregado_por_nombre: entregadoPor,
        recibido_por_nombre: recibidoPor,
        observaciones,
      })
      onOpenChange(false)
    } catch (err) {
      setErrorEnvio(await mensajeErrorApi(err, 'No se pudo generar el acta. Revisa los datos e inténtalo de nuevo.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              Generar acta de {TIPOS_ACTA.find((t) => t.value === tipo)?.label.toLowerCase()}
            </DialogTitle>
            <DialogDescription>
              El PDF se genera al instante. En una entrega puedes incluir varios activos en la misma acta.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-4">
            {errorEnvio && (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {errorEnvio}
              </p>
            )}
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <p>
                <span className="text-muted-foreground">Activo:</span>{' '}
                <span className="font-mono text-xs">{activoCodigo}</span> {activoNombre}
              </p>
              <p>
                <span className="text-muted-foreground">Custodio:</span> {personaNombre}
              </p>
            </div>

            {tipo === 'entrega' && (
              <div className="grid gap-2">
                <Label htmlFor="buscar-activos-acta">Agregar otros activos (opcional)</Label>
                <Input
                  id="buscar-activos-acta"
                  value={busquedaActivo}
                  onChange={(e) => {
                    setBusquedaActivo(e.target.value)
                    setPaginaActivos(1)
                    setActivosEncontrados([])
                    setTotalActivos(0)
                  }}
                  placeholder="Buscar por código, etiqueta, nombre o serie..."
                />
                {activosExtra.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {activosExtra.map((activo) => (
                      <span key={activo.id} className="inline-flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-xs">
                        <span className="truncate"><span className="font-mono">{activo.etiqueta_origen || activo.codigo_interno}</span> — {activo.nombre}</span>
                        <button type="button" className="shrink-0 rounded p-0.5 hover:bg-muted" aria-label={`Quitar ${activo.nombre}`} onClick={() => setActivosExtra((items) => items.filter((item) => item.id !== activo.id))}>
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {(buscandoActivos || errorBusqueda || activosEncontrados.length > 0 || busquedaActivo) && (
                  <div className="max-h-48 overflow-y-auto rounded-md border">
                    {errorBusqueda ? (
                      <p className="p-3 text-sm text-destructive">{errorBusqueda}</p>
                    ) : activosEncontrados.length === 0 ? (
                      <p className="p-3 text-sm text-muted-foreground">{buscandoActivos ? 'Buscando activos...' : 'No se encontraron activos.'}</p>
                    ) : activosEncontrados.map((activo) => {
                      const yaAgregado = activo.id === activoId || activosExtra.some((item) => item.id === activo.id)
                      const empresaIncorrecta = personaEmpresaId !== undefined && activo.empresa !== personaEmpresaId
                      const custodiaActiva = custodias.find((c) => c.activo === activo.id && c.activa)
                      const yaAsignadoPersona = custodias.some((c) => c.activo === activo.id && c.activa && c.persona === personaId)
                      const bloqueado = yaAgregado || activosExtra.length >= 49 || activo.estado !== 'activo' || yaAsignadoPersona || Boolean(custodiaActiva && activo.categoria_requiere_custodio_unico) || empresaIncorrecta
                      return (
                        <button
                          key={activo.id}
                          type="button"
                          disabled={bloqueado}
                          onClick={() => setActivosExtra((items) => [...items, activo])}
                          className="flex w-full flex-col gap-0.5 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span><span className="font-mono text-xs">{activo.etiqueta_origen || activo.codigo_interno}</span> — {activo.nombre}</span>
                          <span className="text-xs text-muted-foreground">{[activo.empresa_nombre, activo.categoria_nombre, activo.marca, activo.modelo].filter(Boolean).join(' · ')}</span>
                          {activo.estado !== 'activo' && <span className="text-xs text-destructive">El activo no está disponible para entrega.</span>}
                          {custodiaActiva && activo.categoria_requiere_custodio_unico && <span className="text-xs text-amber-700">Ya tiene una custodia activa.</span>}
                          {yaAsignadoPersona && <span className="text-xs text-amber-700">Ya está asignado a esta persona.</span>}
                          {empresaIncorrecta && <span className="text-xs text-destructive">Pertenece a una empresa distinta.</span>}
                          {yaAgregado && <span className="text-xs text-muted-foreground">Ya está incluido en el acta.</span>}
                        </button>
                      )
                    })}
                    {activosEncontrados.length < totalActivos && (
                      <Button type="button" variant="ghost" className="w-full" disabled={buscandoActivos} onClick={() => setPaginaActivos((page) => page + 1)}>
                        {buscandoActivos ? 'Cargando...' : 'Cargar más resultados'}
                      </Button>
                    )}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">Los activos deben estar disponibles y pertenecer a la misma empresa que la persona.</p>
                <p className="text-xs text-muted-foreground">{activosExtra.length + 1} de 50 activos incluidos como máximo.</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="fecha">Fecha</Label>
                <Input
                  id="fecha"
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  required
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="tipo">Tipo</Label>
                <Select value={tipo} onValueChange={(v) => {
                  const siguiente = v as TipoActa
                  setTipo(siguiente)
                  if (siguiente !== 'entrega') setActivosExtra([])
                }}>
                  <SelectTrigger id="tipo" className="w-full">
                    <SelectValue>{TIPOS_ACTA.find((t) => t.value === tipo)?.label}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {TIPOS_ACTA.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {tipo === 'devolucion' ? (
              <div className="grid gap-2">
                <Label htmlFor="recibidoPor">Recibe</Label>
                <Input
                  id="recibidoPor"
                  value={recibidoPor}
                  onChange={(e) => setRecibidoPor(e.target.value)}
                  maxLength={150}
                  placeholder="Nombre de quien recibe el activo"
                  required
                />
              </div>
            ) : (
              <div className="grid gap-2">
                <Label htmlFor="entregadoPor">Entregado por</Label>
                <Input
                  id="entregadoPor"
                  value={entregadoPor}
                  onChange={(e) => setEntregadoPor(e.target.value)}
                  maxLength={150}
                  placeholder="Nombre de quien entrega el activo"
                  required
                />
              </div>
            )}

            <div className="grid gap-2">
              <Label htmlFor="observaciones">Observaciones (opcional)</Label>
              <Textarea
                id="observaciones"
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                rows={2}
              />
            </div>
          </div>

          <DialogFooter className="sm:justify-between">
            <Button type="button" variant="ghost" onClick={onSkip}>
              Más tarde
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Generando PDF...' : 'Generar acta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
