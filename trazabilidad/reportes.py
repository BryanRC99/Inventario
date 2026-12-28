"""Generación de reportes de movimientos en archivos privados."""

from html import escape
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from django.conf import settings
from django.core.files import File
from django.template.loader import render_to_string
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Font, PatternFill

from actas.almacenamiento import almacen_privado
from .models import Movimiento, ReporteMovimiento
from .views import MovimientoFilter, _filtrar_por_rol


CABECERAS = [
    'Fecha y hora', 'Código', 'Etiqueta de origen', 'Activo', 'Evento',
    'Usuario', 'Ubicación de origen', 'Ubicación de destino', 'Detalle',
]


def _movimientos_filtrados(reporte):
    base = Movimiento.objects.select_related(
        'activo', 'usuario', 'ubicacion_origen', 'ubicacion_destino'
    ).order_by('-fecha_hora', '-pk')
    base = _filtrar_por_rol(reporte.solicitado_por, base)
    filtro = MovimientoFilter(
        data=reporte.filtros,
        queryset=base,
        request=SimpleNamespace(user=reporte.solicitado_por),
    )
    if not filtro.is_valid():
        raise ValueError('Los filtros guardados ya no son válidos.')
    return filtro.qs


def _fecha_local(movimiento):
    return timezone.localtime(movimiento.fecha_hora).strftime('%d/%m/%Y %H:%M')


def _fila(movimiento):
    return [
        _fecha_local(movimiento),
        movimiento.activo.codigo_interno,
        movimiento.activo.etiqueta_origen or '—',
        movimiento.activo.nombre,
        movimiento.get_tipo_evento_display(),
        movimiento.usuario.username if movimiento.usuario else '—',
        movimiento.ubicacion_origen.nombre if movimiento.ubicacion_origen else '—',
        movimiento.ubicacion_destino.nombre if movimiento.ubicacion_destino else '—',
        movimiento.observaciones or '—',
    ]


def _descripcion_filtros(reporte):
    etiquetas = {
        'activo': 'Activo (ID)',
        'tipo_evento': 'Tipo de evento',
        'fecha_desde': 'Desde',
        'fecha_hasta': 'Hasta',
        'search': 'Búsqueda',
        'creador': 'Creador',
    }
    tipos = dict(Movimiento.TipoEvento.choices)
    resultado = []
    for clave, valor in reporte.filtros.items():
        texto = ', '.join(str(item) for item in valor) if isinstance(valor, list) else str(valor)
        if clave == 'tipo_evento':
            texto = tipos.get(texto, texto)
        if clave == 'creador':
            texto = {'admin': 'Sistemas y relacionados', 'todos': 'Todos los movimientos'}.get(texto, texto)
        resultado.append((etiquetas.get(clave, clave), texto))
    return resultado


def _celda(hoja, valor, encabezado=False, relleno=None):
    celda = WriteOnlyCell(hoja, value=valor)
    celda.alignment = Alignment(vertical='top', wrap_text=not encabezado)
    if encabezado:
        celda.font = Font(bold=True, color='FFFFFF')
        celda.fill = PatternFill('solid', fgColor='111827')
        celda.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
    elif relleno:
        celda.fill = PatternFill('solid', fgColor=relleno)
    return celda


def _generar_excel(queryset, reporte, destino):
    libro = Workbook(write_only=True)
    hoja = libro.create_sheet('Movimientos')
    hoja.freeze_panes = 'A2'
    for indice, ancho in enumerate([19, 18, 20, 34, 22, 22, 24, 24, 65], start=1):
        from openpyxl.utils import get_column_letter
        hoja.column_dimensions[get_column_letter(indice)].width = ancho
    hoja.append([_celda(hoja, nombre, encabezado=True) for nombre in CABECERAS])
    hoja.row_dimensions[1].height = 30

    total = 0
    for indice, movimiento in enumerate(queryset.iterator(chunk_size=2000), start=2):
        relleno = 'F9FAFB' if indice % 2 == 0 else None
        hoja.append([_celda(hoja, valor, relleno=relleno) for valor in _fila(movimiento)])
        total += 1
    hoja.auto_filter.ref = f'A1:I{max(total + 1, 2)}'

    criterios = libro.create_sheet('Filtros')
    criterios.column_dimensions['A'].width = 22
    criterios.column_dimensions['B'].width = 60
    criterios.append([_celda(criterios, 'Filtro', encabezado=True), _celda(criterios, 'Valor', encabezado=True)])
    filtros = _descripcion_filtros(reporte)
    if not filtros:
        filtros = [('Alcance', 'Todos los movimientos visibles para el usuario solicitante')]
    for etiqueta, valor in filtros:
        criterios.append([etiqueta, valor])
    criterios.append(['Total de movimientos', total])
    libro.save(destino)


def _generar_pdf(queryset, reporte, destino, html_destino):
    filtros = _descripcion_filtros(reporte)
    fecha_generacion = timezone.localtime().strftime('%d/%m/%Y %H:%M')
    inicio = render_to_string(
        'trazabilidad/reporte_movimientos_inicio.html',
        {'filtros': filtros, 'fecha_generacion': fecha_generacion, 'total': reporte.total_registros},
    )
    with open(html_destino, 'w', encoding='utf-8') as documento:
        documento.write(inicio)
        for movimiento in queryset.iterator(chunk_size=1000):
            valores = ''.join(f'<td>{escape(str(valor))}</td>' for valor in _fila(movimiento))
            documento.write(f'<tr>{valores}</tr>\n')
        documento.write('</tbody></table></body></html>')

    from weasyprint import HTML
    HTML(filename=str(html_destino), base_url=str(settings.BASE_DIR)).write_pdf(str(destino))


def generar_archivo_reporte(reporte):
    """Escribe un PDF/XLSX en disco temporal y lo guarda en almacenamiento privado."""
    queryset = _movimientos_filtrados(reporte)
    # Recalcula el total usando la consulta del usuario y los filtros actualmente válidos.
    reporte.total_registros = queryset.count()
    if reporte.total_registros == 0:
        raise ValueError('No hay movimientos disponibles para este reporte.')

    extension = 'xlsx' if reporte.formato == ReporteMovimiento.Formato.EXCEL else 'pdf'
    nombre_privado = f'reportes/movimientos/{reporte.pk}.{extension}'
    with TemporaryDirectory(prefix='reporte_movimientos_') as temporal:
        raiz = Path(temporal)
        destino = raiz / f'reporte.{extension}'
        if reporte.formato == ReporteMovimiento.Formato.EXCEL:
            _generar_excel(queryset, reporte, destino)
        else:
            _generar_pdf(queryset, reporte, destino, raiz / 'reporte.html')

        if almacen_privado.exists(nombre_privado):
            almacen_privado.delete(nombre_privado)
        with open(destino, 'rb') as archivo:
            nombre_privado = almacen_privado.save(nombre_privado, File(archivo))
    return nombre_privado
