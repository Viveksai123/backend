def predict_text(text: str):
    from app.ai.predict import predict

    return predict(text)


def predict_image(image_bytes: bytes):
    from app.ai.media_analysis import analyze_image_bytes

    return analyze_image_bytes(image_bytes)


def predict_video(video_bytes: bytes, suffix: str = ".mp4"):
    from app.ai.media_analysis import analyze_video_bytes

    return analyze_video_bytes(video_bytes, suffix=suffix)
