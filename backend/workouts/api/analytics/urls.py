from django.urls import path
from . import views

urlpatterns = [
    path('weekly-volume/', views.weekly_volume_analytics, name='weekly-volume-analytics'),
    path('muscle-balance/', views.muscle_balance, name='muscle-balance'),
    path('muscle-balance/<str:group>/', views.muscle_group, name='muscle-group'),
    path('best-lifts/', views.best_lifts, name='best-lifts'),
]
