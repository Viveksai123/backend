from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel

from app.ai.ml_service import predict_image, predict_text, predict_video

router = APIRouter(prefix="/ml", tags=["ML"])


class PredictRequest(BaseModel):
    text: str


@router.get("/health")
def health():
    return {"status": "ML API running"}


@router.post("/predict")
def predict_api(data: PredictRequest):

    result = predict_text(data.text)

    return result


@router.post("/predict-image")
async def predict_image_api(file: UploadFile = File(...)):
    try:
        image_bytes = await file.read()
        if not image_bytes:
            raise HTTPException(status_code=400, detail="image file is empty")

        result = predict_image(image_bytes)
        return {
            "filename": file.filename,
            **result,
        }
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=400, detail=f"image analysis failed: {error}") from error


@router.post("/predict-video")
async def predict_video_api(file: UploadFile = File(...)):
    try:
        video_bytes = await file.read()
        if not video_bytes:
            raise HTTPException(status_code=400, detail="video file is empty")

        suffix = Path(file.filename or "upload.mp4").suffix or ".mp4"
        result = predict_video(video_bytes, suffix=suffix)
        return {
            "filename": file.filename,
            **result,
        }
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=400, detail=f"video analysis failed: {error}") from error
