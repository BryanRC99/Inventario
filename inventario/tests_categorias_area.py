from rest_framework.test import APITestCase

from areas.models import Area
from empresas.models import Empresa
from inventario.models import Activo, Categoria, Ubicacion
from usuarios.models import Usuario


class CategoriasPorAreaTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.sistemas, _ = Area.objects.get_or_create(nombre='Sistemas')
        cls.mantenimiento = Area.objects.create(nombre='Mantenimiento')
        cls.empresa = Empresa.objects.create(nombre='Empresa de prueba')
        cls.ubicacion = Ubicacion.objects.create(nombre='Bodega', tipo='bodega')
        cls.cat_sistemas = Categoria.objects.create(
            nombre='Equipo', prefijo='SYS', area=cls.sistemas,
        )
        cls.cat_mantenimiento = Categoria.objects.create(
            nombre='Equipo', prefijo='MAN', area=cls.mantenimiento,
        )
        cls.admin = Usuario.objects.create_user(
            'admin_area', password='x', rol='admin', area=cls.sistemas,
        )
        cls.operador_sistemas = Usuario.objects.create_user(
            'operador_sistemas', password='x', rol='operador', area=cls.sistemas,
            empresa=cls.empresa,
        )
        cls.operador_mantenimiento = Usuario.objects.create_user(
            'operador_mantenimiento', password='x', rol='operador', area=cls.mantenimiento,
            empresa=cls.empresa,
        )

    def test_catalogo_solo_muestra_categorias_de_su_area(self):
        self.client.force_authenticate(self.operador_mantenimiento)
        response = self.client.get('/api/inventario/categorias/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.json()], [str(self.cat_mantenimiento.pk)])
        self.assertEqual(response.json()[0]['area_nombre'], 'Mantenimiento')

        self.client.force_authenticate(self.admin)
        response = self.client.get('/api/inventario/categorias/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.json()], [str(self.cat_sistemas.pk)])

    def test_area_no_puede_ver_modificar_ni_borrar_categoria_ajena(self):
        self.client.force_authenticate(self.operador_mantenimiento)
        url = f'/api/inventario/categorias/{self.cat_sistemas.pk}/'
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.patch(url, {'nombre': 'Modificada'}, format='json').status_code, 404)
        self.client.force_authenticate(self.admin)
        url = f'/api/inventario/categorias/{self.cat_mantenimiento.pk}/'
        self.assertEqual(self.client.delete(url).status_code, 404)

    def test_categoria_nueva_se_asigna_al_area_del_usuario_y_no_al_payload(self):
        self.client.force_authenticate(self.operador_mantenimiento)
        response = self.client.post('/api/inventario/categorias/', {
            'nombre': 'Herramienta',
            'prefijo': 'HER',
            'area': str(self.sistemas.pk),
        }, format='json')
        self.assertEqual(response.status_code, 201, response.content)
        creada = Categoria.objects.get(pk=response.json()['id'])
        self.assertEqual(creada.area_id, self.mantenimiento.pk)

        duplicada = self.client.post('/api/inventario/categorias/', {
            'nombre': 'Herramienta', 'prefijo': 'HER2',
        }, format='json')
        self.assertEqual(duplicada.status_code, 400, duplicada.content)

    def test_activo_no_acepta_categoria_de_otra_area(self):
        self.client.force_authenticate(self.operador_mantenimiento)
        response = self.client.post('/api/inventario/activos/', {
            'categoria': str(self.cat_sistemas.pk),
            'nombre': 'Activo fuera de área',
            'ubicacion': str(self.ubicacion.pk),
            'empresa': str(self.empresa.pk),
        }, format='json')
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(Activo.objects.count(), 0)

        response = self.client.post('/api/inventario/activos/', {
            'categoria': str(self.cat_mantenimiento.pk),
            'nombre': 'Activo correcto',
            'ubicacion': str(self.ubicacion.pk),
            'empresa': str(self.empresa.pk),
        }, format='json')
        self.assertEqual(response.status_code, 201, response.content)

    def test_filtro_de_activos_no_permite_filtrar_categoria_de_otra_area(self):
        self.client.force_authenticate(self.operador_mantenimiento)
        response = self.client.get('/api/inventario/activos/', {'categoria': str(self.cat_sistemas.pk)})
        self.assertEqual(response.status_code, 400)
