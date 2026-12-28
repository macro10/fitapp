"""
URL configuration for backend project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path, re_path, include
from django.conf import settings
from django.conf.urls.static import static
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework_simplejwt.views import (
  TokenObtainPairView,
  TokenRefreshView,
)
from django.views.generic import TemplateView
from health.admin import summary_view as health_summary
from workouts.admin import strength_check_view
from .views import FrontendAppView, service_worker

urlpatterns = [
    path('admin/health/summary/', admin.site.admin_view(health_summary), name='health-summary'),
    path('admin/strength-check/', admin.site.admin_view(strength_check_view), name='strength-check'),
    path('admin/', admin.site.urls),
    path('api/health/', include('health.urls')),
    path('api/', include('workouts.urls')),
    path('api/login/', TokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/login/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    # Serve your React app at the root URL
    path('', FrontendAppView.as_view(), name='home'),
    path('sw.js', service_worker, name='service-worker'),
    # Catch all other frontend routes EXCEPT admin and api
    re_path(r'^(?!admin|api).*$', TemplateView.as_view(template_name='index.html')),
] + static(settings.STATIC_URL, document_root=settings.STATIC_ROOT) \
  + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)