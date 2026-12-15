/** Administración de categorías pertenecientes al área del usuario. */

import { useEffect, useState } from 'react'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorCarga } from '@/components/error-carga'
import { clasificarErrorCarga, mensajeErrorApi, type ErrorCarga as ErrorCargaTipo } from '@/lib/errores-api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { CategoriaDialog } from '@/components/categoria-dialog'
import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog'
import {
  listarCategorias,
  crearCategoria,
  actualizarCategoria,
  eliminarCategoria,
  type Categoria,
  type CategoriaInput,
} from '@/api/categorias'
import { SearchInput } from '@/components/search-input'
import { coincide } from '@/lib/normalizar-texto'

export default function CategoriasPage() {
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [loading, setLoading] = useState(true)
  const [errorCarga, setErrorCarga] = useState<ErrorCargaTipo | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [categoriaEditando, setCategoriaEditando] = useState<Categoria | null>(null)
  const [categoriaAEliminar, setCategoriaAEliminar] = useState<Categoria | null>(null)
  const [busqueda, setBusqueda] = useState('')

  const cargarCategorias = async () => {
    setLoading(true)
    setErrorCarga(null)
    try {
      const data = await listarCategorias()
      setCategorias(data)
    } catch (err) {
      setErrorCarga(clasificarErrorCarga(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    cargarCategorias()
  }, [])

  const categoriasFiltradas = categorias.filter(
    (c) => coincide(c.nombre, busqueda) || coincide(c.prefijo, busqueda),
  )

  const abrirCrear = () => {
    setCategoriaEditando(null)
    setDialogOpen(true)
  }

  const abrirEditar = (categoria: Categoria) => {
    setCategoriaEditando(categoria)
    setDialogOpen(true)
  }

  const handleSubmit = async (payload: CategoriaInput) => {
    try {
      if (categoriaEditando) {
        await actualizarCategoria(categoriaEditando.id, payload)
        toast.success('Categoría actualizada')
      } else {
        await crearCategoria(payload)
        toast.success('Categoría creada')
      }
      await cargarCategorias()
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo guardar la categoría.'))
      throw err
    }
  }

  const confirmarEliminar = async () => {
    if (!categoriaAEliminar) return
    try {
      await eliminarCategoria(categoriaAEliminar.id)
      toast.success('Categoría eliminada')
      setCategoriaAEliminar(null)
      await cargarCategorias()
    } catch (err) {
      toast.error(await mensajeErrorApi(err, 'No se pudo eliminar la categoría. Puede tener activos asociados.'))
      throw err
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Categorías</h1>
          <p className="text-sm text-muted-foreground">Tipos de activo del inventario</p>
        </div>
        <Button size="sm" onClick={abrirCrear}>
          <Plus className="size-3.5" />
          Nueva categoría
        </Button>
      </div>

      <SearchInput
        value={busqueda}
        onChange={setBusqueda}
        placeholder="Buscar por nombre o prefijo..."
      />

      {errorCarga && <ErrorCarga error={errorCarga} onReintentar={cargarCategorias} />}
      <div className={errorCarga ? 'hidden' : 'max-w-2xl rounded-md border'}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 text-xs">Nombre</TableHead>
              <TableHead className="h-9 text-xs">Prefijo</TableHead>
              <TableHead className="h-9 text-xs">Área</TableHead>
              <TableHead className="h-9 text-xs">Custodio único</TableHead>
              <TableHead className="h-9 w-20 text-right text-xs">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                  Cargando...
                </TableCell>
              </TableRow>
            )}

            {!loading && categoriasFiltradas.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                  {busqueda
                    ? 'No se encontraron categorías con ese criterio.'
                    : 'No hay categorías todavía. Crea la primera.'}
                </TableCell>
              </TableRow>
            )}

            {categoriasFiltradas.map((categoria) => (
              <TableRow key={categoria.id}>
                <TableCell className="py-2 text-sm font-medium">{categoria.nombre}</TableCell>
                <TableCell className="py-2 text-sm font-mono text-muted-foreground">
                  {categoria.prefijo}
                </TableCell>
                <TableCell className="py-2 text-sm">{categoria.area_nombre}</TableCell>
                <TableCell className="py-2">
                  <Badge
                    variant={categoria.requiere_custodio_unico ? 'default' : 'secondary'}
                    className="text-xs"
                  >
                    {categoria.requiere_custodio_unico ? 'Único' : 'Compartido'}
                  </Badge>
                </TableCell>
                <TableCell className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    onClick={() => abrirEditar(categoria)}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    onClick={() => setCategoriaAEliminar(categoria)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <CategoriaDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        categoria={categoriaEditando}
        onSubmit={handleSubmit}
      />

      <ConfirmDeleteDialog
        open={!!categoriaAEliminar}
        onOpenChange={(open) => !open && setCategoriaAEliminar(null)}
        titulo="¿Eliminar esta categoría?"
        descripcion={`Vas a eliminar "${categoriaAEliminar?.nombre}".`}
        onConfirm={confirmarEliminar}
      />
    </div>
  )
}
