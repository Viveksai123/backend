from __future__ import annotations

import io
import statistics
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageStat


def _import_cv2():
    try:
        import cv2

        return cv2
    except ImportError:
        return None


def _clamp(value: float, minimum: float = 0.0, maximum: float = 1.0) -> float:
    return max(minimum, min(maximum, float(value)))


def _safe_ratio(value: float, minimum: float, maximum: float) -> float:
    if maximum <= minimum:
        return 0.0
    return _clamp((value - minimum) / (maximum - minimum))


def _entropy(gray_array: np.ndarray) -> float:
    histogram, _ = np.histogram(gray_array.flatten(), bins=256, range=(0, 256), density=True)
    histogram = histogram[histogram > 0]
    return float(-(histogram * np.log2(histogram)).sum())


def _analyze_image_array(image_bgr: np.ndarray) -> dict:
    if image_bgr is None or image_bgr.size == 0:
        raise ValueError("Unable to decode image")

    cv2 = _import_cv2()
    if cv2 is None:
        raise RuntimeError("OpenCV is required for full image-array analysis")

    rgb_image = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
    pil_image = Image.fromarray(rgb_image)
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)

    width, height = pil_image.size
    pixel_count = max(width * height, 1)

    laplacian_variance = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    edges = cv2.Canny(gray, 100, 200)
    edge_density = float(np.count_nonzero(edges) / pixel_count)
    entropy = _entropy(gray)

    stat = ImageStat.Stat(pil_image)
    channel_stddev = stat.stddev
    color_stddev = float(sum(channel_stddev) / len(channel_stddev))

    suspicious_score = 0.0
    reasons = []

    blur_score = 1.0 - _safe_ratio(laplacian_variance, 80.0, 650.0)
    if blur_score > 0.65:
        suspicious_score += 0.24
        reasons.append("low texture detail suggests heavy smoothing or blur")

    edge_score = 1.0 - _safe_ratio(edge_density, 0.04, 0.22)
    if edge_score > 0.7:
        suspicious_score += 0.18
        reasons.append("weak edge density can indicate overprocessed media")

    entropy_score = 1.0 - _safe_ratio(entropy, 5.0, 7.5)
    if entropy_score > 0.7:
        suspicious_score += 0.18
        reasons.append("limited visual entropy suggests unusually uniform regions")

    color_score = 1.0 - _safe_ratio(color_stddev, 18.0, 70.0)
    if color_score > 0.72:
        suspicious_score += 0.14
        reasons.append("low color variation can be consistent with synthetic or altered imagery")

    min_side = min(width, height)
    if min_side < 224:
        suspicious_score += 0.12
        reasons.append("very small resolution reduces authenticity confidence")

    confidence = round(max(suspicious_score, 0.12 if not reasons else suspicious_score), 4)
    prediction = "malicious" if suspicious_score >= 0.45 else "original"

    if not reasons:
        reasons.append("no strong manipulation indicators were detected in this scan")

    return {
        "prediction": prediction,
        "confidence": confidence,
        "source": "forensic-heuristic-v1",
        "media_type": "image",
        "metrics": {
            "width": width,
            "height": height,
            "laplacian_variance": round(laplacian_variance, 3),
            "edge_density": round(edge_density, 4),
            "entropy": round(entropy, 4),
            "color_stddev": round(color_stddev, 4),
        },
        "reasons": reasons,
    }


def analyze_image_bytes(image_bytes: bytes) -> dict:
    cv2 = _import_cv2()

    if cv2 is not None:
        array = np.frombuffer(image_bytes, dtype=np.uint8)
        decoded = cv2.imdecode(array, cv2.IMREAD_COLOR)
        return _analyze_image_array(decoded)

    pil_image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    gray_array = np.array(pil_image.convert("L"))

    width, height = pil_image.size
    pixel_count = max(width * height, 1)
    entropy = _entropy(gray_array)
    color_stddev = float(sum(ImageStat.Stat(pil_image).stddev) / 3)
    horizontal_diff = np.abs(np.diff(gray_array.astype(np.float32), axis=1))
    vertical_diff = np.abs(np.diff(gray_array.astype(np.float32), axis=0))
    edge_density = float(
        (
            np.count_nonzero(horizontal_diff > 18)
            + np.count_nonzero(vertical_diff > 18)
        ) / pixel_count
    )

    suspicious_score = 0.0
    reasons = ["OpenCV is unavailable, so this result uses a lightweight fallback scan"]

    if edge_density < 0.05:
        suspicious_score += 0.2
        reasons.append("low edge density can indicate overprocessed media")

    if entropy < 5.2:
        suspicious_score += 0.2
        reasons.append("limited image entropy suggests unusually uniform regions")

    if color_stddev < 20:
        suspicious_score += 0.14
        reasons.append("low color variation can be consistent with synthetic or altered imagery")

    if min(width, height) < 224:
        suspicious_score += 0.12
        reasons.append("very small resolution reduces authenticity confidence")

    prediction = "malicious" if suspicious_score >= 0.42 else "original"

    return {
        "prediction": prediction,
        "confidence": round(max(suspicious_score, 0.12), 4),
        "source": "forensic-heuristic-fallback",
        "media_type": "image",
        "metrics": {
            "width": width,
            "height": height,
            "edge_density": round(edge_density, 4),
            "entropy": round(entropy, 4),
            "color_stddev": round(color_stddev, 4),
        },
        "reasons": reasons,
    }


def analyze_video_bytes(video_bytes: bytes, suffix: str = ".mp4") -> dict:
    cv2 = _import_cv2()
    if cv2 is None:
        raise RuntimeError("OpenCV is not installed. Install opencv-python-headless to enable video analysis.")

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
        temp_file.write(video_bytes)
        temp_path = Path(temp_file.name)

    try:
        capture = cv2.VideoCapture(str(temp_path))
        if not capture.isOpened():
            raise ValueError("Unable to open video file")

        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = float(capture.get(cv2.CAP_PROP_FPS) or 0.0)

        sample_target = 12
        step = max(frame_count // sample_target, 1) if frame_count else 1
        sampled_scores = []
        frame_reasons = []
        transitions = []
        previous_gray = None
        sampled_frames = 0

        current_index = 0
        while True:
            ok, frame = capture.read()
            if not ok:
                break

            if current_index % step == 0:
                sampled_frames += 1
                frame_result = _analyze_image_array(frame)
                sampled_scores.append(frame_result["confidence"])
                frame_reasons.extend(frame_result["reasons"][:1])

                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                if previous_gray is not None:
                    difference = cv2.absdiff(gray, previous_gray)
                    transitions.append(float(np.mean(difference)))
                previous_gray = gray

            current_index += 1

        capture.release()

        if not sampled_scores:
            raise ValueError("No frames could be sampled from the video")

        average_score = float(sum(sampled_scores) / len(sampled_scores))
        transition_mean = float(sum(transitions) / len(transitions)) if transitions else 0.0
        transition_stddev = float(statistics.pstdev(transitions)) if len(transitions) > 1 else 0.0

        suspicious_score = average_score
        reasons = []

        if transition_stddev > 18:
            suspicious_score = min(1.0, suspicious_score + 0.12)
            reasons.append("frame-to-frame instability suggests possible editing artifacts")

        if transition_mean < 2 and sampled_frames > 3:
            suspicious_score = min(1.0, suspicious_score + 0.08)
            reasons.append("very low temporal variation can indicate synthetic or looped footage")

        for reason in frame_reasons[:2]:
            if reason not in reasons:
                reasons.append(reason)

        if not reasons:
            reasons.append("sampled frames did not show strong manipulation indicators")

        prediction = "malicious" if suspicious_score >= 0.5 else "original"

        return {
            "prediction": prediction,
            "confidence": round(suspicious_score, 4),
            "source": "forensic-heuristic-v1",
            "media_type": "video",
            "metrics": {
                "frame_count": frame_count,
                "fps": round(fps, 3),
                "sampled_frames": sampled_frames,
                "average_frame_score": round(average_score, 4),
                "transition_mean": round(transition_mean, 4),
                "transition_stddev": round(transition_stddev, 4),
            },
            "reasons": reasons,
        }
    finally:
        try:
            temp_path.unlink(missing_ok=True)
        except OSError:
            pass
