from django.urls import path
from . import views

urlpatterns = [
    path('weekly-volume/', views.weekly_volume_analytics, name='weekly-volume-analytics'),
    path('muscle-balance/', views.muscle_balance, name='muscle-balance'),
    path('recent-records/', views.recent_records, name='recent-records'),
]
