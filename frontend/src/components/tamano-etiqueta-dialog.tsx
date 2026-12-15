/** Selector de tamaño y código que se imprimirá en las etiquetas. */

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'

interface TamanoEtiquetaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  cantidad: number
  onConfirm: (tamano: 'normal' | 'pequena', codigo: 'origen' | 'interno') => Promise<void>
}

export function TamanoEtiquetaDialog({ open, onOpenChange, cantidad, onConfirm }: TamanoEtiquetaDialogProps) {
  const [tamano, setTamano] = useState<'normal' | 'pequena'>('normal')
  const [codigo, setCodigo] = useState<'origen' | 'interno'>('origen')
  const [generando, setGenerando] = useState(false)

  const handleConfirm = async () => {
    setGenerando(true)
    try {
      await onConfirm(tamano, codigo)
      onOpenChange(false)
    } catch {
      // La página ya explicó el error en un toast; permite ajustar y volver a generar.
    } finally {
      setGenerando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Imprimir {cantidad > 1 ? `${cantidad} etiquetas` : 'etiqueta'}</DialogTitle>
          <DialogDescription>Elige el tamaño y qué código aparecerá impreso y dentro del QR.</DialogDescription>
        </DialogHeader>

        <RadioGroup value={tamano} onValueChange={(v) => setTamano(v as 'normal' | 'pequena')} className="gap-3 py-2">
          <div className="flex items-center gap-2 rounded-lg border p-3">
            <RadioGroupItem value="normal" id="tamano-normal" />
            <Label htmlFor="tamano-normal" className="flex-1 font-normal">
              <span className="block font-medium">Normal (50 x 25 mm)</span>
              <span className="text-xs text-muted-foreground">QR + código + nombre + logo</span>
            </Label>
          </div>
          <div className="flex items-center gap-2 rounded-lg border p-3">
            <RadioGroupItem value="pequena" id="tamano-pequena" />
            <Label htmlFor="tamano-pequena" className="flex-1 font-normal">
              <span className="block font-medium">Pequeña (30 x 15 mm)</span>
              <span className="text-xs text-muted-foreground">
                Solo QR + código. Ideal para mouse, teclados, accesorios.
              </span>
            </Label>
          </div>
        </RadioGroup>

        <div className="grid gap-2">
          <Label>Código de la etiqueta</Label>
          <RadioGroup value={codigo} onValueChange={(v) => setCodigo(v as 'origen' | 'interno')} className="gap-2">
            <div className="flex items-center gap-2 rounded-lg border p-3">
              <RadioGroupItem value="origen" id="codigo-origen" />
              <Label htmlFor="codigo-origen" className="flex-1 font-normal">
                <span className="block font-medium">Etiqueta de origen</span>
                <span className="text-xs text-muted-foreground">Si no tiene, usa el código interno.</span>
              </Label>
            </div>
            <div className="flex items-center gap-2 rounded-lg border p-3">
              <RadioGroupItem value="interno" id="codigo-interno" />
              <Label htmlFor="codigo-interno" className="flex-1 font-normal">
                <span className="block font-medium">Código interno</span>
                <span className="text-xs text-muted-foreground">El código generado por el sistema.</span>
              </Label>
            </div>
          </RadioGroup>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={generando}>
            {generando ? 'Generando...' : 'Generar PDF'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
