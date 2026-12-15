/** Gestión de actas independientes que no alteran activos ni custodias. */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ActaEmergenteDialog } from '@/components/acta-emergente-dialog'
import { BotonEscaneos } from '@/components/boton-escaneos'
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog'
import { ErrorCarga } from '@/components/error-carga'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  abrirPdfActa,
  actualizarActaEmergente,
  crearActaEmergente,
  eliminarActaEmergente,
  listarActasEmergentes,
  type ActaEmergente,
  type ActaEmergenteInput,
} from '@/api/actas'
import { listarEmpresas, type Empresa } from '@/api/empresas'
import { clasificarErrorCarga, mensajeErrorApi, type ErrorCarga as ErrorCargaTipo } from '@/lib/errores-api'
import { coincide } from '@/lib/normalizar-texto'
import { SearchInput } from '@/components/search-input'
import { useAuth } from '@/context/AuthContext'

export default function ActasEmergentesPage() {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  const [actas, setActas] = useState<ActaEmergente[]>([])
  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [filtroRespaldo, setFiltroRespaldo] = useState<'todas' | 'pendientes' | 'respaldadas'>('todas')
  const [incluirTodas, setIncluirTodas] = useState(false)
  const [editorAbierto, setEditorAbierto] = useState(false)
  const [editando, setEditando] = useState<ActaEmergente | null>(null)
  const [paraEliminar, setParaEliminar] = useState<ActaEmergente | null>(null)
  const [eliminando, setEliminando] = useState(false)

  const cargar = useCallback(async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const [actasData, empresasData] = await Promise.all([
        listarActasEmergentes(esAdmin && incluirTodas),
        listarEmpresas(),
      ])
      setActas(actasData)
      const disponibles = esAdmin
        ? empresasData
        : empresasData.filter((empresa) => usuario?.empresas.some((autorizada) => autorizada.id === empresa.id))
      setEmpresas(disponibles)
    } catch (err) {
      setErrorCarga(clasificarErrorCarga(err))
    } finally {
      setLoading(false)
    }
  }, [esAdmin, incluirTodas, usuario])

  useEffect(() => { void cargar() }, [cargar])

  const pendientes = useMemo(() => actas.filter((acta) => acta.escaneos_count === 0).length, [actas])
  const filtradas = actas.filter((acta) => {
    const coincideRespaldo = filtroRespaldo === 'todas'
      || (filtroRespaldo === 'pendientes' ? acta.escaneos_count === 0 : acta.escaneos_count > 0)
    const texto = [acta.tipo_display, acta.persona_nombre, acta.fecha, ...acta.activos_detalle.flatMap((item) => [item.nombre, item.codigo_interno, item.etiqueta_origen])]
    return coincideRespaldo && (!busqueda || texto.some((item) => coincide(item, busqueda)))
  })

  const guardar = async (payload: ActaEmergenteInput) => {
    try {
      if (editando) {
        const actualizada = await actualizarActaEmergente(editando.id, payload)
        setActas((lista) => lista.map((acta) => acta.id === actualizada.id ? actualizada : acta))
        toast.success('Acta actualizada')
      } else {
        const creada = await crearActaEmergente(payload)
        setActas((lista) => [creada, ...lista])
        toast.success('Acta generada')
        if (creada.pdf) void abrirPdfActa(creada.id, 'emergente')
      }
      setEditorAbierto(false)
      setEditando(null)
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo guardar el acta.'))
      throw err
    }
  }

  const borrar = async () => {
    if (!paraEliminar) return
    setEliminando(true)
    try {
      await eliminarActaEmergente(paraEliminar.id)
      setActas((lista) => lista.filter((acta) => acta.id !== paraEliminar.id))
      setParaEliminar(null)
      toast.success('Acta eliminada')
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo eliminar el acta.'))
      throw err
    } finally {
      setEliminando(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Actas emergentes</h1>
          <p className="text-sm text-muted-foreground">Documentos independientes; no cambian activos, custodias ni movimientos.</p>
        </div>
        <Button size="sm" onClick={() => { setEditando(null); setEditorAbierto(true) }}><Plus className="size-4" />Nueva acta</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar por equipo, código o responsable..." />
        {esAdmin && (
          <div className="flex gap-1" role="group" aria-label="Filtrar por creador del acta">
            <Button size="sm" variant={!incluirTodas ? 'default' : 'outline'} onClick={() => setIncluirTodas(false)}>
              Sistemas
            </Button>
            <Button size="sm" variant={incluirTodas ? 'default' : 'outline'} onClick={() => setIncluirTodas(true)}>
              Todas las actas
            </Button>
          </div>
        )}
        {([
          ['todas', `Todas (${actas.length})`],
          ['pendientes', `Pendientes (${pendientes})`],
          ['respaldadas', `Respaldadas (${actas.length - pendientes})`],
        ] as const).map(([valor, label]) => (
          <Button key={valor} size="sm" variant={filtroRespaldo === valor ? 'default' : 'outline'} onClick={() => setFiltroRespaldo(valor)}>{label}</Button>
        ))}
      </div>

      {errorCarga && <ErrorCarga error={errorCarga} onReintentar={() => void cargar()} />}
      <div className={errorCarga ? 'hidden' : 'rounded-md border'}>
        <Table>
          <TableHeader><TableRow>
            <TableHead className="h-9 text-xs">Acta / operación</TableHead>
            <TableHead className="h-9 text-xs">Equipos</TableHead>
            <TableHead className="h-9 text-xs">Empresa</TableHead>
            <TableHead className="h-9 text-xs">Responsable</TableHead>
            <TableHead className="h-9 text-xs">Fecha</TableHead>
            <TableHead className="h-9 text-xs">Respaldo</TableHead>
            <TableHead className="h-9 w-32 text-right text-xs">Acciones</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {loading && <TableRow><TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">Cargando...</TableCell></TableRow>}
            {!loading && filtradas.length === 0 && <TableRow><TableCell colSpan={7} className="py-6 text-center text-sm text-muted-foreground">No se encontraron actas.</TableCell></TableRow>}
            {filtradas.map((acta) => (
              <TableRow key={acta.id}>
                <TableCell className="py-2 text-sm"><div className="font-mono text-xs text-muted-foreground">N.º {acta.id.slice(0, 8)}</div><Badge variant="outline" className="mt-1 text-[10px]">{acta.tipo_display}</Badge></TableCell>
                <TableCell className="py-2 text-sm"><div className="flex flex-col gap-1">{acta.activos_detalle.map((item) => <span key={item.id}><span className="font-mono text-xs text-muted-foreground">{item.etiqueta_origen || item.codigo_interno}</span> {item.nombre}</span>)}</div></TableCell>
                <TableCell className="py-2 text-sm">{empresas.find((empresa) => empresa.id === acta.empresa_emergente)?.nombre || '—'}</TableCell>
                <TableCell className="py-2 text-sm">{acta.persona_nombre}</TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">{acta.fecha}</TableCell>
                <TableCell className="py-2">{acta.escaneos_count > 0
                  ? <Badge variant="secondary">Respaldada ({acta.escaneos_count})</Badge>
                  : <Badge variant="outline">Pendiente de escaneo</Badge>}</TableCell>
                <TableCell className="py-2 text-right">
                  {acta.pdf && <Button variant="ghost" size="icon" className="size-7" title="Ver PDF" onClick={() => void abrirPdfActa(acta.id, 'emergente')}><FileText className="size-3.5" /></Button>}
                  <BotonEscaneos acta={acta} tipoActa="emergente" compacto onConteo={(id, cantidad) => setActas((lista) => lista.map((item) => item.id === id ? { ...item, escaneos_count: cantidad, puede_editar: cantidad > 0 ? false : item.puede_editar } : item))} />
                  {acta.puede_editar && <Button variant="ghost" size="icon" className="size-7" title="Editar acta" onClick={() => { setEditando(acta); setEditorAbierto(true) }}><Pencil className="size-3.5" /></Button>}
                  {esAdmin && acta.puede_eliminar && <Button variant="ghost" size="icon" className="size-7 text-destructive hover:text-destructive" title="Eliminar acta sin respaldo" onClick={() => setParaEliminar(acta)}><Trash2 className="size-3.5" /></Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ActaEmergenteDialog
        open={editorAbierto}
        onOpenChange={(open) => { setEditorAbierto(open); if (!open) setEditando(null) }}
        empresas={empresas}
        empresaInicial={usuario?.rol === 'admin' ? empresas[0]?.id : usuario?.empresas[0]?.id}
        acta={editando}
        onSubmit={guardar}
      />

      <ConfirmDeleteDialog
        open={!!paraEliminar}
        onOpenChange={(open) => { if (!open && !eliminando) setParaEliminar(null) }}
        titulo="Eliminar acta sin respaldo"
        descripcion={paraEliminar ? `Se eliminará el acta ${paraEliminar.id.slice(0, 8)} y su PDF. No se modificará ningún activo ni custodio.` : ''}
        onConfirm={borrar}
        confirmando={eliminando}
      />
    </div>
  )
}
