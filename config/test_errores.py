"""Pruebas del contrato JSON de errores mostrado por el frontend."""

from django.db.models import ProtectedError
from django.test import override_settings
from rest_framework.test import APITestCase

from config.exceptions import manejador_excepciones


class ErroresJsonTests(APITestCase):
    """Comprueba el contrato JSON visible que usa la interfaz para mostrar fallos."""

    def test_url_inexistente_devuelve_json(self):
        with override_settings(DEBUG=False):
            r = self.client.get('/api/no-existe/')
        self.assertEqual(r.status_code, 404)
        self.assertEqual(r['Content-Type'], 'application/json')
        self.assertIn('detail', r.json())

    def test_registro_relacionado_devuelve_conflicto_con_mensaje(self):
        error = manejador_excepciones(ProtectedError('blocked', [object()]), {})
        self.assertEqual(error.status_code, 409)
        self.assertIn('detail', error.data)
        self.assertIn('registros asociados', error.data['detail'])
