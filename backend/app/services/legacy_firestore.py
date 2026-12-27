"""Erase chats that versions before M5 kept in Firestore, when their owner deletes the account.

New data goes to PostgreSQL only. Remove this module once the old `advisorChats` and
`advisorUsage` collections are empty.
"""

from firebase_admin import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

from app.services.firebase import get_firebase_app


def delete_legacy_chats(uid: str) -> None:
    app = get_firebase_app()
    if app is None:
        return
    db = firestore.client(app=app)
    chat = db.collection("advisorChats").document(uid)
    for item in chat.collection("sessions").list_documents():
        item.delete()
    chat.delete()
    usage = db.collection("advisorUsage")
    for item in usage.where(filter=FieldFilter("uid", "==", uid)).stream():
        item.reference.delete()
