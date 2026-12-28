from django.test import SimpleTestCase
from rest_framework.exceptions import ValidationError

from .models import Movimiento
from .views import MovimientoFilter


class MovimientoFilterTests(SimpleTestCase):
    def test_rechaza_rango_de_fechas_invertido(self):
        filtros = MovimientoFilter(
            data={'fecha_desde': '2026-01-10', 'fecha_hasta': '2026-01-09'},
            queryset=Movimiento.objects.none(),
        )
        self.assertTrue(filtros.is_valid())
        with self.assertRaises(ValidationError):
            filtros.qs

    def test_rechaza_fecha_invalida(self):
        filtros = MovimientoFilter(
            data={'fecha_desde': 'no-es-fecha'},
            queryset=Movimiento.objects.none(),
        )
        self.assertFalse(filtros.is_valid())
        self.assertIn('fecha_desde', filtros.errors)

    def test_limita_la_busqueda_a_cien_caracteres(self):
        filtros = MovimientoFilter(
            data={'search': 'x' * 101},
            queryset=Movimiento.objects.none(),
        )
        self.assertFalse(filtros.is_valid())
        self.assertIn('search', filtros.errors)
