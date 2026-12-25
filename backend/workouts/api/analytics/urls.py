from django.urls import path
from . import views

urlpatterns = [
    path('weekly-volume/', views.weekly_volume_analytics, name='weekly-volume-analytics'),
    path('muscle-balance/', views.muscle_balance, name='muscle-balance'),
    path('areas/<str:group>/', views.area, name='area'),
    path('best-lifts/', views.best_lifts, name='best-lifts'),
]
