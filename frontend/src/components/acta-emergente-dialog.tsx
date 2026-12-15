/** Formulario para generar actas manuales sin modificar el inventario. */

import { useEffect, useState, type FormEvent } from 'react'
import { Plus, Search, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import {
  type ActaEmergente,
  type ActaEmergenteInput,
  type ActivoActaEmergente,
  type CampoActaEmergente,
  type ParteActaEmergente,
  type TipoActaEmergente,
} from '@/api/actas'
import { listarActivosPagina, type Activo } from '@/api/activos'
import type { Empresa } from '@/api/empresas'
import { hoyLocal } from '@/lib/fechas'
import { mensajeErrorApi } from '@/lib/errores-api'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  empresas: Empresa[]
  empresaInicial?: string
  acta?: ActaEmergente | null
  onSubmit: (payload: ActaEmergenteInput) => Promise<void>
}

const PARTE_VACIA: ParteActaEmergente = { nombre: '', documento: '', cargo: '', area: '' }
const ACTIVO_VACIO: ActivoActaEmergente = {
  activo_id: null,
  codigo_interno: '',
  etiqueta_origen: '',
  nombre: '',
  categoria: '',
  marca: '',
  modelo: '',
  numero_serie: '',
  campos_adicionales: [],
  nota: '',
}
const TIPOS: { value: TipoActaEmergente; label: string }[] = [
  { value: 'entrega', label: 'Entrega a custodio' },
  { value: 'devolucion', label: 'Devolución de custodio' },
  { value: 'devolucion_proveedor', label: 'Devolución a proveedor' },
]

export function ActaEmergenteDialog({ open, onOpenChange, empresas, empresaInicial, acta, onSubmit }: Props) {
  const [tipo, setTipo] = useState<TipoActaEmergente>('entrega')
  const [fecha, setFecha] = useState(hoyLocal())
  const [empresa, setEmpresa] = useState('')
  const [entrega, setEntrega] = useState<ParteActaEmergente>({ ...PARTE_VACIA })
  const [recibe, setRecibe] = useState<ParteActaEmergente>({ ...PARTE_VACIA })
  const [activos, setActivos] = useState<ActivoActaEmergente[]>([])
  const [observaciones, setObservaciones] = useState('')
  const [busquedaActivo, setBusquedaActivo] = useState('')
  const [resultados, setResultados] = useState<Activo[]>([])
  const [buscando, setBuscando] = useState(false)
  const [errorBusqueda, setErrorBusqueda] = useState('')
  const [manual, setManual] = useState(false)
  const [activoManual, setActivoManual] = useState<ActivoActaEmergente>({ ...ACTIVO_VACIO })
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!open) return
    if (acta) {
      setTipo(acta.tipo)
      setFecha(acta.fecha)
      setEmpresa(acta.empresa_emergente)
      setEntrega({ ...acta.datos_emergentes.partes.entrega })
      setRecibe({ ...acta.datos_emergentes.partes.recibe })
      setActivos(acta.datos_emergentes.activos.map((item) => ({ ...item, campos_adicionales: [...item.campos_adicionales] })))
      setObservaciones(acta.observaciones)
    } else {
      setTipo('entrega')
      setFecha(hoyLocal())
      setEmpresa(empresaInicial || empresas[0]?.id || '')
      setEntrega({ ...PARTE_VACIA })
      setRecibe({ ...PARTE_VACIA })
      setActivos([])
      setObservaciones('')
    }
    setBusquedaActivo('')
    setResultados([])
    setManual(false)
    setActivoManual({ ...ACTIVO_VACIO })
    setError('')
  }, [open, acta, empresaInicial, empresas])

  useEffect(() => {
    if (!open || !empresa || busquedaActivo.trim().length < 2) {
      setResultados([])
      return
    }
    let vigente = true
    const timer = window.setTimeout(async () => {
      setBuscando(true)
      setErrorBusqueda('')
      try {
        const pagina = await listarActivosPagina({ search: busquedaActivo.trim(), empresa: [empresa] }, 1)
        if (vigente) setResultados(pagina.results)
      } catch {
        if (vigente) setErrorBusqueda('No se pudieron buscar los activos.')
      } finally {
        if (vigente) setBuscando(false)
      }
    }, 250)
    return () => {
      vigente = false
      window.clearTimeout(timer)
    }
  }, [open, empresa, busquedaActivo])

  const tipoLabel = TIPOS.find((item) => item.value === tipo)?.label ?? 'Entrega a custodio'
  const custodioLado = tipo === 'entrega' ? 'recibe' : tipo === 'devolucion' ? 'entrega' : null
  const quienEntrega = tipo === 'devolucion' ? 'Custodio que devuelve' : 'Quien entrega'
  const quienRecibe = tipo === 'entrega' ? 'Custodio que recibe' : tipo === 'devolucion_proveedor' ? 'Contacto del proveedor que recibe' : 'Quien recibe'

  const agregarRegistrado = (activo: Activo) => {
    if (activos.length >= 50 || activos.some((item) => item.activo_id === activo.id)) return
    setActivos((items) => [...items, {
      ...ACTIVO_VACIO,
      activo_id: activo.id,
      codigo_interno: activo.codigo_interno,
      etiqueta_origen: activo.etiqueta_origen,
      nombre: activo.nombre,
      categoria: activo.categoria_nombre,
      marca: activo.marca,
      modelo: activo.modelo,
      numero_serie: activo.numero_serie,
    }])
    setBusquedaActivo('')
    setResultados([])
  }

  const agregarManual = () => {
    if (!activoManual.nombre.trim()) {
      setError('Escribe el nombre del activo manual antes de agregarlo.')
      return
    }
    if (activos.length >= 50) return
    setActivos((items) => [...items, { ...activoManual, activo_id: null, nombre: activoManual.nombre.trim() }])
    setActivoManual({ ...ACTIVO_VACIO })
    setManual(false)
    setError('')
  }

  const actualizarActivo = <K extends keyof ActivoActaEmergente>(index: number, campo: K, valor: ActivoActaEmergente[K]) =>
    setActivos((items) => items.map((item, i) => i === index ? { ...item, [campo]: valor } : item))

  const actualizarCampoExtra = (index: number, campoIndex: number, campo: keyof CampoActaEmergente, valor: string) =>
    setActivos((items) => items.map((item, i) => i === index ? {
      ...item,
      campos_adicionales: item.campos_adicionales.map((extra, j) => j === campoIndex ? { ...extra, [campo]: valor } : extra),
    } : item))

  const agregarCampoExtra = (index: number) => {
    setActivos((items) => items.map((item, i) => i === index && item.campos_adicionales.length < 30
      ? { ...item, campos_adicionales: [...item.campos_adicionales, { nombre: '', valor: '' }] }
      : item))
  }

  const actualizarParte = (
    lado: 'entrega' | 'recibe',
    campo: keyof ParteActaEmergente,
    valor: string,
  ) => {
    const cambiar = lado === 'entrega' ? setEntrega : setRecibe
    cambiar((parte) => ({ ...parte, [campo]: valor }))
  }

  const guardar = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (!activos.length) {
      setError('Agrega al menos un activo, registrado o manual.')
      return
    }
    setGuardando(true)
    try {
      await onSubmit({
        tipo,
        fecha,
        empresa_emergente: empresa,
        datos_emergentes: { partes: { entrega, recibe }, activos },
        observaciones,
      })
      onOpenChange(false)
    } catch (err) {
      setError(await mensajeErrorApi(err, 'No se pudo guardar el acta.'))
    } finally {
      setGuardando(false)
    }
  }

  const renderParte = (lado: 'entrega' | 'recibe', titulo: string, parte: ParteActaEmergente) => (
    <section className="grid gap-3 rounded-md border p-3">
      <h3 className="text-sm font-medium">{titulo}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label>{titulo} — nombre</Label>
          <Input value={parte.nombre} maxLength={150} required onChange={(e) => actualizarParte(lado, 'nombre', e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label>Cédula (opcional)</Label>
          <Input value={parte.documento} maxLength={150} onChange={(e) => actualizarParte(lado, 'documento', e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label>Cargo {custodioLado === lado ? '(obligatorio para el custodio)' : '(opcional)'}</Label>
          <Input value={parte.cargo} maxLength={150} required={custodioLado === lado} onChange={(e) => actualizarParte(lado, 'cargo', e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label>Área / Departamento (opcional)</Label>
          <Input value={parte.area} maxLength={150} onChange={(e) => actualizarParte(lado, 'area', e.target.value)} />
        </div>
      </div>
    </section>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94dvh] w-[96vw] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw] xl:max-w-6xl">
        <form onSubmit={guardar} className="flex min-h-0 w-full flex-col">
          <DialogHeader className="shrink-0 border-b px-6 py-4 pr-14">
            <DialogTitle>{acta ? 'Editar acta' : 'Nueva acta'}</DialogTitle>
            <DialogDescription>
              Este registro es independiente de custodias y movimientos. El PDF conserva la cabecera y el número habituales.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-6 py-4">
            {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            <div className="grid min-w-0 gap-3 sm:grid-cols-[1fr_1.5fr_1fr]">
              <div className="grid gap-2">
                <Label>Operación</Label>
                <Select value={tipo} onValueChange={(value) => value && setTipo(value as TipoActaEmergente)}>
                  <SelectTrigger className="w-full min-w-0"><SelectValue>{tipoLabel}</SelectValue></SelectTrigger>
                  <SelectContent>{TIPOS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>Empresa</Label>
                <Select value={empresa || undefined} onValueChange={(value) => {
                  if (!value) return
                  setEmpresa(value)
                  setActivos((items) => items.filter((item) => !item.activo_id))
                }}>
                  <SelectTrigger className="w-full min-w-0"><SelectValue placeholder="Selecciona empresa">{empresas.find((item) => item.id === empresa)?.nombre}</SelectValue></SelectTrigger>
                  <SelectContent>{empresas.map((item) => <SelectItem key={item.id} value={item.id}>{item.nombre}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>Fecha</Label>
                <Input type="date" value={fecha} required onChange={(e) => setFecha(e.target.value)} />
              </div>
            </div>

            <div className="grid gap-3 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium">Equipos incluidos ({activos.length}/50)</h3>
                  <p className="text-xs text-muted-foreground">Selecciona equipos registrados o describe una excepción manual.</p>
                </div>
                <Button type="button" variant={manual ? 'secondary' : 'outline'} size="sm" disabled={activos.length >= 50} onClick={() => setManual((actual) => !actual)}>
                  <Plus className="size-4" /> Equipo manual
                </Button>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input className="pl-9" value={busquedaActivo} onChange={(e) => setBusquedaActivo(e.target.value)} disabled={!empresa || activos.length >= 50} placeholder={empresa ? 'Buscar en los activos de esta empresa...' : 'Primero selecciona una empresa'} />
              </div>
              {(buscando || errorBusqueda || resultados.length > 0 || busquedaActivo.trim().length >= 2) && (
                <div className="max-h-44 overflow-y-auto rounded-md border">
                  {errorBusqueda ? <p className="p-3 text-sm text-destructive">{errorBusqueda}</p>
                    : buscando && resultados.length === 0 ? <p className="p-3 text-sm text-muted-foreground">Buscando...</p>
                      : resultados.length === 0 ? <p className="p-3 text-sm text-muted-foreground">Sin coincidencias.</p>
                        : resultados.map((item) => {
                          const agregado = activos.some((fila) => fila.activo_id === item.id)
                          return <button key={item.id} type="button" disabled={agregado || activos.length >= 50} onClick={() => agregarRegistrado(item)} className="flex w-full flex-col border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-accent disabled:opacity-50">
                            <span><span className="font-mono text-xs">{item.etiqueta_origen || item.codigo_interno}</span> — {item.nombre}</span>
                            <span className="text-xs text-muted-foreground">{[item.categoria_nombre, item.marca, item.modelo, item.numero_serie && `Serie: ${item.numero_serie}`, item.estado_display].filter(Boolean).join(' · ')}</span>
                          </button>
                        })}
                </div>
              )}

              {manual && (
                <div className="grid gap-3 rounded-md border border-dashed p-3">
                  <h4 className="text-sm font-medium">Datos del equipo manual</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-2"><Label>Nombre del activo *</Label><Input value={activoManual.nombre} onChange={(e) => setActivoManual((item) => ({ ...item, nombre: e.target.value }))} /></div>
                    <div className="grid gap-2"><Label>Categoría</Label><Input value={activoManual.categoria} onChange={(e) => setActivoManual((item) => ({ ...item, categoria: e.target.value }))} /></div>
                    <div className="grid gap-2"><Label>Marca</Label><Input value={activoManual.marca} onChange={(e) => setActivoManual((item) => ({ ...item, marca: e.target.value }))} /></div>
                    <div className="grid gap-2"><Label>Modelo</Label><Input value={activoManual.modelo} onChange={(e) => setActivoManual((item) => ({ ...item, modelo: e.target.value }))} /></div>
                    <div className="grid gap-2"><Label>Número de serie</Label><Input value={activoManual.numero_serie} onChange={(e) => setActivoManual((item) => ({ ...item, numero_serie: e.target.value }))} /></div>
                    <div className="grid gap-2"><Label>Código interno (opcional)</Label><Input value={activoManual.codigo_interno} onChange={(e) => setActivoManual((item) => ({ ...item, codigo_interno: e.target.value }))} /></div>
                    <div className="grid gap-2"><Label>Etiqueta o código de origen (opcional)</Label><Input value={activoManual.etiqueta_origen} onChange={(e) => setActivoManual((item) => ({ ...item, etiqueta_origen: e.target.value }))} /></div>
                  </div>
                  <div className="grid gap-2"><Label>Nota del equipo (opcional)</Label><Textarea value={activoManual.nota} rows={2} onChange={(e) => setActivoManual((item) => ({ ...item, nota: e.target.value }))} /></div>
                  <Button type="button" size="sm" className="w-fit" onClick={agregarManual}><Plus className="size-4" />Agregar equipo</Button>
                </div>
              )}

              {activos.map((item, index) => (
                <article key={`${item.activo_id ?? 'manual'}-${index}`} className="grid gap-3 rounded-md border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div><p className="font-medium text-sm">{item.nombre}</p><p className="text-xs text-muted-foreground">{item.activo_id ? `Registrado · ${item.etiqueta_origen || item.codigo_interno}` : 'Descripción manual'}</p></div>
                    <Button type="button" variant="ghost" size="icon" className="size-7 text-destructive" aria-label={`Quitar ${item.nombre}`} onClick={() => setActivos((rows) => rows.filter((_, i) => i !== index))}><X className="size-4" /></Button>
                  </div>
                  {!item.activo_id && <div className="grid gap-3 sm:grid-cols-2">
                    {(['nombre', 'categoria', 'marca', 'modelo', 'numero_serie'] as const).map((field) => <div key={field} className="grid gap-1"><Label className="text-xs">{{ nombre: 'Nombre', categoria: 'Categoría', marca: 'Marca', modelo: 'Modelo', numero_serie: 'Número de serie' }[field]}</Label><Input value={item[field]} maxLength={150} onChange={(e) => actualizarActivo(index, field, e.target.value)} /></div>)}
                  </div>}
                  {item.campos_adicionales.map((extra, extraIndex) => <div key={extraIndex} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                    <div className="grid gap-1"><Label className="text-xs">Campo</Label><Input value={extra.nombre} maxLength={80} placeholder="IMEI" onChange={(e) => actualizarCampoExtra(index, extraIndex, 'nombre', e.target.value)} /></div>
                    <div className="grid gap-1"><Label className="text-xs">Valor</Label><Input value={extra.valor} maxLength={500} placeholder="123..." onChange={(e) => actualizarCampoExtra(index, extraIndex, 'valor', e.target.value)} /></div>
                    <Button type="button" variant="ghost" size="icon" className="size-9 text-destructive" aria-label="Quitar campo" onClick={() => actualizarActivo(index, 'campos_adicionales', item.campos_adicionales.filter((_, i) => i !== extraIndex))}><Trash2 className="size-4" /></Button>
                  </div>)}
                  <Button type="button" variant="outline" size="sm" className="w-fit" disabled={item.campos_adicionales.length >= 30} onClick={() => agregarCampoExtra(index)}><Plus className="size-3.5" /> Campo adicional</Button>
                  <div className="grid gap-1"><Label className="text-xs">Nota del equipo</Label><Textarea value={item.nota} maxLength={1000} rows={2} onChange={(e) => actualizarActivo(index, 'nota', e.target.value)} /></div>
                </article>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {renderParte('entrega', quienEntrega, entrega)}
              {renderParte('recibe', quienRecibe, recibe)}
            </div>

            <div className="grid gap-2">
              <Label>Observaciones generales (opcional)</Label>
              <Textarea value={observaciones} rows={3} onChange={(e) => setObservaciones(e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">Operación: {tipoLabel}. Esta acta no asigna, da de baja ni mueve activos.</p>
          </div>

          <DialogFooter className="shrink-0 border-t px-6 py-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={guardando || !empresa || activos.length === 0}>{guardando ? 'Guardando...' : acta ? 'Guardar cambios' : 'Generar acta'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
