from django.urls import path
from . import views

from .views import VideoUploadView, user_videos_view, feed_videos_view, video_stream_view, delete_video_view
from .views import submit_post_report_view, admin_post_reports_view, update_post_report_status_view
from .views import toggle_favorite_view, my_favorites_view, check_favorite_view
from .views import download_video_with_watermark
from .views import (
    my_groups_view, create_group_view, group_detail_view, group_messages_view,
    send_group_message_view, get_group_invite_link_view, join_group_by_invite_view,
    pending_members_view, admit_member_view, remove_member_view, make_admin_view, leave_group_view,
    add_members_to_group_view
)
from .views import PhotoUploadView, posts_feed_view, delete_photo_post_view

urlpatterns = [
    path('register/user/', views.register_user_view, name='register_user'),
    path('register/talent/', views.register_talent_view, name='register_talent'),
    path('register/agency/', views.register_agency_view, name='register_agency'),
    path('register/agency-talent/', views.register_agency_talent_view, name='register_agency_talent'),
    path('agencies/', views.agencies_list_view, name='agencies_list'),
    path('users/', views.users_list_view, name='users_list'),
    path('account/switch/', views.switch_account_type_view, name='switch_account_type'),
    path('login/', views.login_view, name='login'),
    path('login/admin/', views.login_admin_view, name='login_admin'),
    path('logout/', views.logout_view, name='logout'),
    path('me/', views.current_user_view, name='current_user'),
    # Messaging endpoints
    path('messages/conversations/', views.conversations_list_view, name='conversations_list'),
    path('messages/conversations/create/', views.create_or_get_conversation_view, name='create_conversation'),
    path('messages/conversations/<int:conversation_id>/messages/', views.conversation_messages_view, name='conversation_messages'),
    path('messages/conversations/<int:conversation_id>/send/', views.send_message_view, name='send_message'),
    path('messages/messages/<int:message_id>/read/', views.mark_message_read_view, name='mark_message_read'),

    # Video endpoints
    path('videos/upload/', VideoUploadView.as_view(), name='video_upload'),
    path('videos/my/', user_videos_view, name='user_videos'),
    path('videos/feed/', feed_videos_view, name='feed_videos'),
    path('videos/<int:video_id>/stream/', video_stream_view, name='video_stream'),
    path('videos/<int:video_id>/', delete_video_view, name='delete_video'),
    # Photo endpoints
    path('photos/upload/', PhotoUploadView.as_view(), name='photo_upload'),
    path('photos/posts/<int:post_id>/', delete_photo_post_view, name='delete_photo_post'),
    # Unified feed
    path('posts/feed/', posts_feed_view, name='posts_feed'),
    # Post Report endpoints
    path('post-reports/', submit_post_report_view, name='submit_post_report'),
    path('post-reports/admin/', admin_post_reports_view, name='admin_post_reports'),
    path('post-reports/<int:report_id>/status/', update_post_report_status_view, name='update_post_report_status'),
    # Favorite endpoints
    path('favorites/toggle/', toggle_favorite_view, name='toggle_favorite'),
    path('favorites/my/', my_favorites_view, name='my_favorites'),
    path('favorites/check/<int:video_id>/', check_favorite_view, name='check_favorite'),
    # Video download with watermark
    path('videos/<int:video_id>/download/', download_video_with_watermark, name='download_video_watermark'),
    # Group messaging endpoints
    path('groups/', my_groups_view, name='my_groups'),
    path('groups/create/', create_group_view, name='create_group'),
    path('groups/join/', join_group_by_invite_view, name='join_group'),
    path('groups/<int:group_id>/', group_detail_view, name='group_detail'),
    path('groups/<int:group_id>/messages/', group_messages_view, name='group_messages'),
    path('groups/<int:group_id>/send/', send_group_message_view, name='send_group_message'),
    path('groups/<int:group_id>/invite-link/', get_group_invite_link_view, name='group_invite_link'),
    path('groups/<int:group_id>/pending/', pending_members_view, name='pending_members'),
    path('groups/<int:group_id>/admit/<int:user_id>/', admit_member_view, name='admit_member'),
    path('groups/<int:group_id>/remove/<int:user_id>/', remove_member_view, name='remove_member'),
    path('groups/<int:group_id>/make-admin/<int:user_id>/', make_admin_view, name='make_admin'),
    path('groups/<int:group_id>/leave/', leave_group_view, name='leave_group'),
    path('groups/<int:group_id>/add-members/', add_members_to_group_view, name='add_members_to_group'),
]
