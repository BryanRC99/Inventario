/** Confirmación que conserva el diálogo si el servidor rechaza el borrado. */

import { useState, type MouseEvent } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

interface ConfirmDeleteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  titulo: string
  descripcion: string
  onConfirm: () => Promise<void> | void
  confirmando?: boolean
}

export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  titulo,
  descripcion,
  onConfirm,
  confirmando = false,
}: ConfirmDeleteDialogProps) {
  const [enviando, setEnviando] = useState(false)

  const confirmar = async (event: MouseEvent<HTMLButtonElement>) => {
    // AlertDialogAction se cierra al pulsarlo; se evita el cierre hasta confirmar el borrado.
    event.preventDefault()
    if (confirmando || enviando) return
    setEnviando(true)
    try {
      await onConfirm()
    } catch {
      // La página muestra el motivo en un toast y conserva abierto el diálogo.
    } finally {
      setEnviando(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>
            {descripcion} Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => void confirmar(event)}
            disabled={confirmando || enviando}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            {confirmando || enviando ? 'Eliminando...' : 'Eliminar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
