import os
import uuid
from fastapi import APIRouter, UploadFile, File

from app.ai.ml_service import predict_image, predict_video
from app.crypto.aes import encrypt_data
from app.crypto.hash import sha256
from app.ipfs.ipfs_client import upload
from app.config import TEMP_DIR, ENCRYPTED_DIR
from app.database import save_record

router = APIRouter()


def analyze_media(filename: str, content_type: str, data: bytes):
    normalized_type = (content_type or "").lower()
    extension = os.path.splitext(filename or "")[1].lower()

    image_extensions = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tiff"}
    video_extensions = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"}

    if normalized_type.startswith("image/") or extension in image_extensions:
        return predict_image(data)

    if normalized_type.startswith("video/") or extension in video_extensions:
        suffix = extension or ".mp4"
        return predict_video(data, suffix=suffix)

    return {
        "prediction": "not-analyzed",
        "confidence": 0.0,
        "source": "unsupported-media-type",
        "media_type": "unknown",
        "reasons": ["automatic analysis currently supports image and video files only"],
        "metrics": {},
    }


@router.post("/submit")
async def submit(file: UploadFile = File(...)):

    data = await file.read()
    file_id = str(uuid.uuid4())

    temp_path = f"{TEMP_DIR}/{file_id}.tmp"
    enc_path = f"{ENCRYPTED_DIR}/{file_id}.bin"

    # ✅ ensure directories exist
    os.makedirs(TEMP_DIR, exist_ok=True)
    os.makedirs(ENCRYPTED_DIR, exist_ok=True)

    # Save temp
    with open(temp_path, "wb") as f:
        f.write(data)

    # Encrypt
    key = b"0" * 32  # ⚠️ replace with secure key management later
    nonce, cipher = encrypt_data(data, key)

    with open(enc_path, "wb") as f:
        f.write(cipher)

    # Upload to IPFS
    cid = upload(enc_path)

    # Hash
    file_hash = sha256(cipher)
    media_analysis = analyze_media(file.filename or "", file.content_type or "", data)

    # Save DB
    save_record({
        "id": file_id,
        "filename": file.filename,
        "content_type": file.content_type,
        "cid": cid,
        "hash": file_hash,
        "media_analysis": media_analysis,
    })

    return {
        "id": file_id,
        "filename": file.filename,
        "content_type": file.content_type,
        "cid": cid,
        "hash": file_hash,
        "media_analysis": media_analysis,
        "status": "success"
    }
