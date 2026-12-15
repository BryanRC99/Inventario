/** Formulario de custodios y validación de sus datos empresariales. */

import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Persona, PersonaInput } from '@/api/personas'
import type { Area } from '@/api/areas'
import type { Empresa } from '@/api/empresas'
import { useAuth } from '@/context/AuthContext'

interface PersonaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  persona: Persona | null
  areas: Area[]
  empresas: Empresa[]
  onSubmit: (payload: PersonaInput) => Promise<void>
}

const valoresVacios: PersonaInput = {
  nombres: '',
  apellidos: '',
  documento: '',
  cargo: '',
  area: null,
  empresa: null,
  email: '',
  crear_acceso_consulta: false,
}

export function PersonaDialog({ open, onOpenChange, persona, areas, empresas, onSubmit }: PersonaDialogProps) {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  // Un operador solo registra personas en SUS empresas; si tiene una sola, se asigna sola.
  const empresasElegibles = esAdmin ? empresas : (usuario?.empresas ?? [])
  const mostrarEmpresa = esAdmin || empresasElegibles.length > 1
  const [form, setForm] = useState<PersonaInput>(valoresVacios)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(
        persona
          ? {
            nombres: persona.nombres,
            apellidos: persona.apellidos,
            documento: persona.documento,
            cargo: persona.cargo,
            area: persona.area,
            empresa: persona.empresa,
            email: persona.email,
          }
          : valoresVacios,
      )
    }
  }, [open, persona])

  const set = <K extends keyof PersonaInput>(key: K, value: PersonaInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const areaSeleccionada = areas.find((a) => a.id === form.area)
  const empresaSeleccionada = [...empresas, ...(usuario?.empresas ?? [])].find((e) => e.id === form.empresa)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      await onSubmit(form)
      onOpenChange(false)
    } catch {
      // El componente padre ya mostró el error en un toast; se mantiene abierto el formulario.
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{persona ? 'Editar persona' : 'Nueva persona'}</DialogTitle>
            <DialogDescription>
              Datos del custodio. Cargo, área y email son opcionales.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-4 py-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="nombres">Nombres</Label>
              <Input
                id="nombres"
                value={form.nombres}
                onChange={(e) => set('nombres', e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="apellidos">Apellidos</Label>
              <Input
                id="apellidos"
                value={form.apellidos}
                onChange={(e) => set('apellidos', e.target.value)}
                required
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="documento">Documento</Label>
              <Input
                id="documento"
                value={form.documento}
                onChange={(e) => set('documento', e.target.value)}
                placeholder="Cédula o pasaporte"
                required
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="cargo">Cargo</Label>
              <Input
                id="cargo"
                value={form.cargo}
                onChange={(e) => set('cargo', e.target.value)}
                placeholder="Ej. Analista de Sistemas"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="area">Área</Label>
              <Select
                value={form.area ?? 'none'}
                onValueChange={(v) => set('area', v === 'none' ? null : v)}
              >
                <SelectTrigger id="area" className="w-full">
                  <SelectValue placeholder="Sin área">
                    {areaSeleccionada?.nombre ?? (form.area ? undefined : 'Sin área')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin área</SelectItem>
                  {areas.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {mostrarEmpresa && (
            <div className="grid gap-2">
              <Label htmlFor="empresa">Empresa</Label>
              <Select
                value={form.empresa ?? 'none'}
                onValueChange={(v) => set('empresa', v === 'none' ? null : v)}
                disabled={!esAdmin && !!persona}
              >
                <SelectTrigger id="empresa" className="w-full">
                  <SelectValue placeholder="Sin empresa">
                    {empresaSeleccionada?.nombre ?? (form.empresa ? undefined : 'Sin empresa')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {esAdmin && <SelectItem value="none">Sin empresa</SelectItem>}
                  {empresasElegibles.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            )}

            {!persona && (
              <div className="flex items-start gap-2 rounded-lg border p-3 sm:col-span-2">
                <Checkbox
                  id="crear_acceso_consulta"
                  checked={form.crear_acceso_consulta}
                  onCheckedChange={(checked) => set('crear_acceso_consulta', checked === true)}
                />
                <div className="grid gap-1">
                  <Label htmlFor="crear_acceso_consulta" className="font-normal">
                    Crear acceso de consulta
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Genera un usuario (con el documento como nombre de usuario) para que esta
                    persona pueda entrar a ver solo sus activos asignados.
                  </p>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Guardando...' : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
