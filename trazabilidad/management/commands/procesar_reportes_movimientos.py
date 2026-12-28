"""Trabajador durable que genera los reportes de movimientos pendientes."""

import logging
import time
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from actas.almacenamiento import almacen_privado
from trazabilidad.models import ReporteMovimiento
from trazabilidad.reportes import generar_archivo_reporte

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'Genera en segundo plano los reportes de movimientos solicitados por usuarios.'

    def add_arguments(self, parser):
        parser.add_argument('--poll-seconds', type=float, default=2.0)

    def handle(self, *args, **options):
        intervalo = max(options['poll_seconds'], 0.5)
        ultima_limpieza = 0.0
        self.stdout.write('Trabajador de reportes de movimientos iniciado.')
        while True:
            if time.monotonic() - ultima_limpieza >= 300:
                self._limpiar_vencidos()
                ultima_limpieza = time.monotonic()
            reporte = self._tomar_siguiente()
            if reporte:
                self._procesar(reporte)
            else:
                time.sleep(intervalo)

    @staticmethod
    def _tomar_siguiente():
        limite_reintento = timezone.now() - timedelta(hours=1)
        with transaction.atomic():
            reporte = (
                ReporteMovimiento.objects.select_for_update(skip_locked=True)
                .filter(
                    Q(estado=ReporteMovimiento.Estado.PENDIENTE)
                    | Q(estado=ReporteMovimiento.Estado.PROCESANDO, actualizado_en__lt=limite_reintento)
                )
                .order_by('creado_en')
                .first()
            )
            if reporte is None:
                return None
            reporte.estado = ReporteMovimiento.Estado.PROCESANDO
            reporte.mensaje_error = ''
            reporte.save(update_fields=['estado', 'mensaje_error', 'actualizado_en'])
            return reporte

    @staticmethod
    def _procesar(reporte):
        try:
            nombre = generar_archivo_reporte(reporte)
            reporte.nombre_archivo = nombre
            reporte.estado = ReporteMovimiento.Estado.LISTO
            reporte.mensaje_error = ''
            reporte.save(update_fields=['nombre_archivo', 'estado', 'total_registros', 'mensaje_error', 'actualizado_en'])
            logger.info('Reporte de movimientos %s generado (%s filas).', reporte.pk, reporte.total_registros)
        except Exception:
            logger.exception('Falló la generación del reporte de movimientos %s.', reporte.pk)
            reporte.estado = ReporteMovimiento.Estado.ERROR
            reporte.mensaje_error = 'No se pudo generar el reporte. Solicítalo nuevamente o contacta a Sistemas.'
            reporte.save(update_fields=['estado', 'mensaje_error', 'actualizado_en'])

    @staticmethod
    def _limpiar_vencidos():
        vencidos = list(
            ReporteMovimiento.objects.filter(vence_en__lte=timezone.now())
            .order_by('vence_en')
            .values_list('pk', 'nombre_archivo')[:100]
        )
        for reporte_id, nombre_archivo in vencidos:
            if nombre_archivo:
                try:
                    almacen_privado.delete(nombre_archivo)
                except OSError:
                    logger.exception('No se pudo eliminar el archivo vencido del reporte %s.', reporte_id)
            ReporteMovimiento.objects.filter(pk=reporte_id).delete()
